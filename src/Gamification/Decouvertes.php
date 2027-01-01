<?php

namespace App\Gamification;

use App\Entity\LaunchToken;
use App\Partie\Parties;
use App\Schedule;
use App\Service\ConfigSchema;
use App\Service\ParcoursSchema;
use Doctrine\DBAL\Connection;
use Psr\Clock\ClockInterface;

/**
 * Découvertes (#587) : un événement qui dit « le joueur a découvert tel élément » (un élément vu, une zone parcourue)
 * rapporte ses points **une fois par partie** et par élément. L'interactif les déclare à la racine de son `configSchema`,
 * `x-navinum.decouvertes` (exemple en tête de la classe) :
 *
 * - clé : type exact de l'événement ;
 * - `champ` : champ du payload qui porte l'identifiant de l'élément découvert ;
 * - `parmi` : où sont les identifiants permis dans la configuration du lancement (pointeur JSON, `*` = chaque élément
 *   d'une liste). Jamais un champ secret ;
 * - `premier` (facultatif, #770) : vrai si l'élément ne compte que pour le **premier joueur** de la partie qui le découvre,
 *   et seulement dans une partie commencée à plusieurs. L'ordre est celui des enregistrements du serveur ;
 * - `parJour` (facultatif, #854) : vrai si l'élément compte **une fois par jour** et par joueur pour cet interactif, quels que
 *   soient le lancement et la partie. Le jour est celui du serveur, à l'heure de Paris. Incompatible avec `premier`.
 *
 * Portée : la partie commencée du `groupe` nommé par l'événement, si le visiteur crédité y joue (reconnu par le serveur,
 * jamais par le nom annoncé) ; sinon le lancement. Rejouer (nouvelle partie, même dans le même groupe) compte à nouveau.
 * Avec `parJour`, la portée est le jour et l'interactif.
 *
 * Une découverte déjà comptée, ou dont l'identifiant n'est pas dans la configuration, est gardée au journal sans rien
 * rapporter. La réponse à l'interactif porte `decouverte` : `nouvelle`, `deja` (avec `premier` : par n'importe quel joueur
 * de la partie), `inconnue`, ou `seul` (`premier` hors d'une partie à plusieurs).
 */
final class Decouvertes
{
    // "x-navinum": { "decouvertes": {
    //     "element.vu":     { "champ": "element", "parmi": "/elements/*/id" },
    //     "zone.parcourue": { "champ": "zone", "parmi": "/zones/*/id", "premier": true }
    // } }

    /** Au-delà, la partie (2 jours sans activité) et le lancement (12 heures) n'existent plus. */
    public const CONSERVATION = '-30 days';

    /** Longueur maximale d'un identifiant d'élément (colonne `decouverte.element`). */
    public const ELEMENT_MAX = 255;

    public function __construct(
        private readonly Connection $connexion,
        private readonly Parties $parties,
        private readonly ClockInterface $clock,
    ) {
    }

    /**
     * Déclaration de l'événement `$type`, ou null si ce n'est pas une découverte.
     *
     * @return array{champ: string, parmi: string, premier?: bool, parJour?: bool}|null
     */
    public static function declaration(?array $schema, string $type): ?array
    {
        $declaration = $schema['x-navinum']['decouvertes'][$type] ?? null;

        return \is_array($declaration) && [] === self::erreurs($schema) ? $declaration : null;
    }

    /**
     * Erreurs de la déclaration `x-navinum.decouvertes` (import du manifeste, champ « Configuration » de l'admin).
     *
     * @return list<string>
     */
    public static function erreurs(array $schema): array
    {
        if (!\array_key_exists('decouvertes', \is_array($schema['x-navinum'] ?? null) ? $schema['x-navinum'] : [])) {
            return [];
        }
        $ou = 'x-navinum.decouvertes';
        $declarations = $schema['x-navinum']['decouvertes'];
        if (!\is_array($declarations) || ([] !== $declarations && array_is_list($declarations))) {
            return ["$ou : un objet est attendu ({ \"<événement>\": { \"champ\": \"…\", \"parmi\": \"/…/*/id\" } })."];
        }
        $erreurs = [];
        foreach ($declarations as $type => $declaration) {
            if (!preg_match('/^[a-z0-9_.-]{1,64}$/i', (string) $type)) {
                $erreurs[] = "$ou : type d'événement « $type » refusé (lettres, chiffres, « . _ - », 64 au plus, sans joker).";
                continue;
            }
            if (!\is_string($declaration['champ'] ?? null) || '' === $declaration['champ']) {
                $erreurs[] = "$ou.$type.champ : nom du champ de l'événement qui porte l'identifiant attendu.";
            }
            $parmi = $declaration['parmi'] ?? null;
            if (!\is_string($parmi) || !self::cheminPublic($schema, $parmi)) {
                $erreurs[] = "$ou.$type.parmi : chemin d'identifiants de la configuration attendu (ex. « /elements/*/id »), hors des champs secrets.";
            }
            foreach (['premier', 'parJour'] as $option) {
                if (!\is_bool($declaration[$option] ?? false)) {
                    $erreurs[] = "$ou.$type.$option : vrai ou faux attendu.";
                }
            }
            if (true === ($declaration['premier'] ?? false) && true === ($declaration['parJour'] ?? false)) {
                $erreurs[] = "$ou.$type : « premier » (par partie) et « parJour » ne vont pas ensemble.";
            }
        }

        return $erreurs;
    }

    /**
     * Traite une découverte : `$traiter` est appelé avec `true` si elle compte (première fois pour cette partie, ce
     * lancement ou ce jour), `false` sinon. L'enregistrement et les gains sont dans la même transaction : deux envois simultanés
     * n'en comptent qu'un (le second attend le premier), et un échec n'enregistre rien.
     *
     * @param array{champ: string, parmi: string, premier?: bool, parJour?: bool} $declaration
     * @param string|null                              $visiteur visiteur crédité, null si personne ne l'est
     * @param callable(bool): array<string, mixed>     $traiter  enregistre l'événement et rend la réponse à l'interactif
     *
     * @return array<string, mixed>
     */
    public function compter(LaunchToken $token, string $type, array $declaration, array $payload, ?string $visiteur, callable $traiter): array
    {
        $element = $payload[$declaration['champ']] ?? null;
        $element = \is_string($element) || \is_int($element) ? (string) $element : '';
        $session = null === $visiteur ? null : $this->partieJouee($token, $payload, $visiteur);
        // Réglages de la partie, gardés à son départ (#821) ; hors d'une partie, ceux du lancement
        $gardes = \is_string($session['reglages'] ?? null) ? $this->parties->reglages($session['reglages']) : null;
        if ('' === $element || mb_strlen($element) > self::ELEMENT_MAX || !\in_array($element, self::identifiants($gardes['config'] ?? $token->getConfig(), $declaration['parmi']), true)) {
            return $traiter(false) + ['decouverte' => 'inconnue'];
        }
        if (null === $visiteur) {
            return $traiter(true); // personne à créditer : rien à retenir
        }

        $portee = ($declaration['parJour'] ?? false) ? $this->porteeDuJour($token) : $this->portee($token, $payload, $session);
        $premier = $declaration['premier'] ?? false;
        if ($premier && \count($session['players'] ?? []) < 2) {
            return $traiter(false) + ['decouverte' => 'seul'];
        }

        return $this->connexion->transactional(function () use ($portee, $premier, $type, $element, $visiteur, $traiter): array {
            if ($premier && $this->dejaDansLaPartie($portee, $type, $element)) {
                return $traiter(false) + ['decouverte' => 'deja'];
            }
            $nouvelle = 1 === (int) $this->connexion->executeStatement(
                'INSERT INTO decouverte (visiteur_id, portee, evenement, element, creee_le) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
                [$visiteur, $portee, $type, $element, (new \DateTimeImmutable())->format('Y-m-d H:i:s')],
            );

            return $traiter($nouvelle) + ['decouverte' => $nouvelle ? 'nouvelle' : 'deja'];
        });
    }

    /** Supprime les découvertes des parties et lancements disparus depuis longtemps ; rend leur nombre. */
    public function nettoyer(): int
    {
        return (int) $this->connexion->executeStatement('DELETE FROM decouverte WHERE creee_le < ?', [(new \DateTimeImmutable(self::CONSERVATION))->format('Y-m-d H:i:s')]);
    }

    /**
     * Un joueur de la partie a-t-il déjà découvert cet élément ? À appeler dans la transaction : le verrou, tenu jusqu'à sa fin,
     * fait attendre un coéquipier qui envoie la même découverte au même instant.
     */
    private function dejaDansLaPartie(string $portee, string $type, string $element): bool
    {
        $this->connexion->executeStatement('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', [json_encode([$portee, $type, $element])]);

        return false !== $this->connexion->fetchOne('SELECT 1 FROM decouverte WHERE portee = ? AND evenement = ? AND element = ? LIMIT 1', [$portee, $type, $element]);
    }

    /** La partie commencée du `groupe` nommé par l'événement, si le visiteur y joue ; sinon null. */
    private function partieJouee(LaunchToken $token, array $payload, string $visiteur): ?array
    {
        $partie = SessionScoreVerifier::partie($token, $payload);
        $session = null !== $partie ? $this->parties->get($partie) : null;

        return \is_int($session['debut'] ?? null) && \in_array($visiteur, array_column($session['players'] ?? [], 'visiteur'), true) ? $session : null;
    }

    private function portee(LaunchToken $token, array $payload, ?array $session): string
    {
        // Début de la partie : distingue deux parties successives du même groupe
        return null !== $session
            ? 'partie:'.Parties::cle((string) SessionScoreVerifier::partie($token, $payload)).':'.$session['debut']
            : 'lancement:'.$token->getId()->toRfc4122();
    }

    /** Le jour du serveur, à l'heure de Paris, et l'interactif : ni le lancement ni la partie n'y changent rien. */
    private function porteeDuJour(LaunchToken $token): string
    {
        $jour = $this->clock->now()->setTimezone(new \DateTimeZone(Schedule::FUSEAU))->format('Y-m-d');

        return "jour:$jour:".$token->getInteractif()->getId()->toRfc4122();
    }

    /** @return list<string> identifiants de la configuration désignés par `$chemin` (`*` : chaque élément d'une liste) */
    private static function identifiants(array $config, string $chemin): array
    {
        $valeurs = [$config];
        foreach (self::segments($chemin) as $segment) {
            $suite = [];
            foreach ($valeurs as $valeur) {
                if ('*' === $segment && \is_array($valeur)) {
                    array_push($suite, ...array_values($valeur));
                } elseif (\is_array($valeur) && \array_key_exists($segment, $valeur)) {
                    $suite[] = $valeur[$segment];
                }
            }
            $valeurs = $suite;
        }

        return array_values(array_map('strval', array_filter($valeurs, static fn (mixed $v): bool => \is_string($v) || \is_int($v))));
    }

    /** Le chemin existe-t-il dans le schéma, sans passer par un champ secret ? */
    private static function cheminPublic(array $schema, string $chemin): bool
    {
        if (!str_starts_with($chemin, '/')) {
            return false;
        }
        $racine = $schema;
        foreach (self::segments($chemin) as $segment) {
            $schema = ParcoursSchema::resoudre($racine, $schema);
            // `*` : chaque élément d'une liste, ou d'un objet aux clés libres
            $schema = '*' === $segment
                ? ($schema['items'] ?? (isset($schema['properties']) ? null : $schema['additionalProperties'] ?? null))
                : ($schema['properties'][$segment] ?? $schema['additionalProperties'] ?? null);
            if (!\is_array($schema) || ([] !== $schema && array_is_list($schema)) || ConfigSchema::estSecret(ParcoursSchema::resoudre($racine, $schema))) {
                return false;
            }
        }

        return true;
    }

    /** @return list<string> */
    private static function segments(string $chemin): array
    {
        return array_map(static fn (string $s): string => str_replace(['~1', '~0'], ['/', '~'], $s), \array_slice(explode('/', $chemin), 1));
    }
}
