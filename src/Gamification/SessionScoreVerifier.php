<?php

namespace App\Gamification;

use App\Entity\LaunchToken;
use App\Partie\ConfigurationPartie;
use App\Partie\Difficultes;
use App\Partie\Epreuve\Activite;
use App\Partie\Epreuve\Cooperation;
use App\Partie\Epreuve\Deroulement;
use App\Partie\Epreuve\Enchainement;
use App\Partie\Epreuve\Regles;
use App\Partie\Epreuve\Tirage;
use App\Partie\Parties;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/**
 * Contrôle anti-triche des événements de fin de partie multijoueur.
 *
 * Pour les événements listés dans `scoreSession` des règles de l'interactif, le payload déclaré par le navigateur est
 * complété par les valeurs que le serveur contrôle, qui l'emportent toujours. La partie est celle du groupe
 * `payload.groupe` pour l'interactif lancé (#146) ; le joueur est le visiteur crédité par l'événement (#58).
 *
 * - Partie avec une **épreuve** (éléments secrets vérifiés par le serveur, `Partie/Epreuve`) : `score` (éléments
 *   trouvés par le joueur), `total`, `trouvesEquipe`, `erreurs`, `indices`, `mode`, `victoire` (course : seul meilleur
 *   score ; coopératif : tout trouvé à temps), `termine`, `duree` (secondes, début → fin côté serveur), `restant` (secondes
 *   qui restaient avant l'échéance à la fin, null sans échéance ou partie en cours), `indicesEquipe` (indices demandés
 *   par tout le groupe), `cooperation` (indice de coopération du joueur, #283), `joueurs`, `lotsTrouves` et
 *   `lotsSansErreur` (tirage par lots d'une épreuve partagée, #348 : lots tout trouvés par le groupe, et ceux-là sans
 *   aucune réponse fausse ; null sans lots), `activitesReussies` et `activitesPassees` (#850, par le groupe dans une épreuve partagée ; 0 sans
 *   activité), et les seuils
 *   `medailles.*` de la configuration de la partie, gardée à son départ (#821) (les règles de médailles peuvent ainsi être réglées par
 *   `configSchema`) ; `gagnant` (libellé, null à égalité, en coopératif ou avant la fin), seulement si le jeu l'envoie (#629) ;
 * - partie sans épreuve : seuls `score` (contrôlé point par point, +1 au plus par appel) et `joueurs` sont fiables ;
 *   `total` (null) et `victoire` (false) déclarés par le navigateur sont ignorés, `verifie` false. Un jeu qui veut des
 *   récompenses au total ou à la victoire déclare une épreuve ; si sa configuration déclare des éléments à trouver, une
 *   partie lancée sans épreuve (entraînement, exploration) a un `score` de 0 (#587) ;
 * - épreuves enchaînées (#467, `x-navinum.partie.enchainement`) : chaque épreuve compte à part ; ces valeurs sont
 *   celles de l'épreuve **en cours ou juste terminée** (`epreuveRang` : son rang, 1 pour la première ; `duree` depuis son
 *   propre début) : le jeu envoie son événement de fin d'épreuve avant de lancer la suivante ;
 * - résultat envoyé en retard (#481) : un événement qui nomme son épreuve (`epreuveRang` déclaré, entier) est jugé sur
 *   elle. Une épreuve déjà remplacée par la suivante l'est telle qu'à sa fin si elle a fini depuis moins de
 *   `Enchainement::RETARD_MAX` (10 min) ; plus ancienne, inconnue ou pas encore commencée : score 0, `verifie` false.
 *   Sans `epreuveRang`, l'épreuve en cours ou juste terminée, comme avant ;
 * - joueur qui a fini avant les autres (#609) : son résultat est jugé à la fin de l'épreuve ({@see ResultatsEnAttente}) ;
 * - même résultat envoyé plusieurs fois (#563, #577, #587) : compté une fois ({@see self::uneFois()}) ;
 * - session ou joueur introuvable : score 0, pas de victoire, `verifie` false, et rien n'est rapporté, même par une règle
 *   fixe (#587).
 *
 * Découvertes (#587, `x-navinum.decouvertes`) : événements traités par {@see Decouvertes}, une fois par partie.
 *
 * Niveau de difficulté (#571, `x-navinum.difficultes`) : `difficulte` = `id` du niveau de la partie, null si le jeu n'en
 * déclare pas ou si la partie ou le joueur est introuvable ; un niveau déclaré par le navigateur est ignoré.
 *
 * Les autres événements sont transmis tels quels, sauf `difficulte` si le jeu déclare des niveaux
 * ({@see self::niveauHorsPartie()}) : valeur **bornée**, seule donnée d'un événement hors `scoreSession` lue par les règles.
 *
 * Récompenses (#477, décision du porteur du 16/12) : XP, médailles et classement ne se fondent que sur les valeurs
 * contrôlées par le serveur (`controle` de {@see self::controler()}). Un événement absent de `scoreSession` est
 * enregistré dans le journal mais ses données (niveau de difficulté borné excepté) ne donnent rien ; une règle sans
 * condition ni calcul sur les données (ex. `"points": "10"`) s'applique toujours. Dans un événement de `scoreSession`,
 * les champs déclarés que le serveur ne contrôle pas restent au journal sans compter pour les récompenses.
 */
final class SessionScoreVerifier
{
    /** Résultats gardés par joueur jusqu'à la fin de l'épreuve (#609), et taille des données gardées de chacun. */
    private const GARDES_MAX = 5;
    private const GARDE_OCTETS = 4096;

    public function __construct(
        private readonly Parties $sessions,
        private readonly ClockInterface $clock,
        private readonly ConfigurationPartie $configurations,
    ) {
    }

    /**
     * @param string|null $visiteur Identifiant du visiteur crédité (celui qui joue), null si personne ne l'est
     */
    public function verifier(LaunchToken $token, string $type, array $payload, ?string $visiteur): array
    {
        return $this->controler($token, $type, $payload, $visiteur)['payload'];
    }

    /**
     * Données de l'événement pour le journal (`payload` : déclarées, complétées par les valeurs contrôlées, qui
     * l'emportent) et pour les récompenses (`controle` : valeurs contrôlées par le serveur seulement ; pour un événement
     * absent de `scoreSession`, le niveau de difficulté si le jeu en déclare, sinon rien).
     *
     * @param string|null $visiteur Identifiant du visiteur crédité (celui qui joue), null si personne ne l'est
     *
     * @return array{payload: array, controle: array}
     */
    public function controler(LaunchToken $token, string $type, array $payload, ?string $visiteur): array
    {
        $controle = self::controle($token, $type)
            ? $this->valeurs($token, $payload, $visiteur)
            : $this->niveauHorsPartie($token, $payload, $visiteur);

        return ['payload' => $controle + $payload, 'controle' => $controle];
    }

    /** L'événement est-il listé dans `scoreSession` des règles de l'interactif ? */
    public static function controle(LaunchToken $token, string $type): bool
    {
        $types = $token->getInteractif()->getGamification()['scoreSession'] ?? [];
        foreach (\is_array($types) ? $types : [] as $pattern) {
            if (\is_string($pattern) && GamificationEngine::matches($pattern, $type)) {
                return true;
            }
        }

        return false;
    }

    /** Identifiant de la partie nommée par l'événement (`payload.groupe`, pour l'interactif lancé), ou null. */
    public static function partie(LaunchToken $token, array $payload): ?string
    {
        $groupe = $payload['groupe'] ?? null;

        return \is_string($groupe) && '' !== $groupe ? Parties::id($groupe, $token->getInteractif()->getId()->toRfc4122()) : null;
    }

    /**
     * Traite un résultat **une seule fois** (#563 ; #577 : épreuve unique comprise ; #587 : partie sans épreuve comprise) :
     * le même résultat (même visiteur, même partie, même épreuve, même type d'événement) envoyé de nouveau n'est pas
     * retraité, il reçoit la réponse du premier envoi. Tout se fait sous le verrou de la partie : deux envois simultanés ne
     * comptent qu'une fois, et les valeurs contrôlées sont relues sous ce verrou (l'épreuve a pu finir entre-temps).
     *
     * Avant la fin de l'épreuve :
     * - joueur qui a fini sa part alors que d'autres jouent encore (épreuve sans partage, #609) : victoire et fin ne sont pas
     *   connues. Le résultat est gardé (`$patienter`) et jugé à la fin de l'épreuve ({@see ResultatsEnAttente}), même si le
     *   joueur est parti ;
     * - sinon (jeu un peu en avance sur le serveur), ou dans une partie sans épreuve : retenu seulement s'il a rapporté. Le
     *   premier gain est définitif, un envoi trop tôt qui ne donne rien n'empêche pas le résultat final.
     *
     * Hors de ce cas (événement absent de `scoreSession`, personne à créditer), `$traiter` est simplement appelé.
     * Résultat sans partie où joue le visiteur (#587) : gardé au journal, il ne rapporte rien (`$traiter(false, …)`).
     *
     * @param array                                              $payload   données de l'événement (`payload` de {@see self::controler()})
     * @param array                                              $controle  valeurs contrôlées ({@see self::controler()})
     * @param callable(bool, array, array): array<string, mixed> $traiter   enregistre l'événement (vrai : il peut rapporter)
     *                                                                      avec ses données et ses valeurs contrôlées, et rend
     *                                                                      la réponse à l'interactif
     * @param (callable(): array<string, mixed>)|null            $patienter réponse à un résultat gardé jusqu'à la fin
     *
     * @return array<string, mixed> la réponse, avec `resultat` (identifiant, le même à chaque envoi) pour un résultat retenu
     */
    public function uneFois(LaunchToken $token, string $type, array $payload, array $controle, ?string $visiteur, callable $traiter, ?callable $patienter = null): array
    {
        if (null === $visiteur || !self::controle($token, $type)) {
            return $traiter(true, $payload, $controle);
        }
        $partie = self::partie($token, $payload);
        if (null === $partie || !isset($controle['joueurs'])) {
            return $traiter(false, $payload, $controle); // joueur introuvable dans une partie : rien à récompenser
        }

        return $this->sessions->sousVerrou($partie, function () use ($token, $payload, $partie, $visiteur, $type, $traiter, $patienter): array {
            ['payload' => $payload, 'controle' => $controle] = $this->controler($token, $type, $payload, $visiteur);
            $rang = $controle['epreuveRang'] ?? null; // null : partie sans épreuve
            $session = $this->sessions->get($partie) ?? []; // relue sous le verrou
            if (null !== $recu = Enchainement::resultatRecu($session, $rang, $visiteur, $type)) {
                return $recu;
            }
            if (!isset($session['debut'], $controle['joueurs'])) {
                return $traiter(false, $payload, $controle); // partie pas encore commencée, ou joueur retiré : aucun résultat
            }
            $termine = true === ($controle['termine'] ?? null);
            if (!$termine && null !== $patienter && null !== $gardee = self::garder($session, $rang, $visiteur, $type, $token, $payload)) {
                $this->sessions->annoter($partie, $gardee);

                return $patienter();
            }
            $reponse = $traiter(true, $payload, $controle);
            if (!$termine && [] === ($reponse['gamification']['xp'] ?? []) && [] === ($reponse['gamification']['medailles'] ?? [])) {
                return $reponse; // trop tôt et sans gain : le résultat final reste à venir
            }
            $reponse += ['resultat' => Uuid::v7()->toRfc4122()];
            if (null !== $retenue = Enchainement::retenirResultat($session, $rang, $visiteur, $type, $reponse)) {
                $this->sessions->annoter($partie, $retenue); // pas une activité de la partie
            }

            return $reponse;
        });
    }

    /**
     * La partie avec ce résultat gardé jusqu'à la fin de l'épreuve (#609), ou null s'il n'a pas à attendre : autre épreuve
     * que celle en cours, ou joueur qui n'a pas fini sa part. Un nouvel envoi remplace le précédent.
     */
    private static function garder(array $session, ?int $rang, string $visiteur, string $type, LaunchToken $token, array $payload): ?array
    {
        if (!Deroulement::enCours($session) || $rang !== (int) ($session['epreuve']['rang'] ?? 1)) {
            return null;
        }
        $joueur = array_find($session['players'], static fn (array $j): bool => $visiteur === ($j['visiteur'] ?? null));
        $gardes = $session['epreuve']['aCrediter'][$visiteur] ?? [];
        if (null === $joueur || !Deroulement::aFiniSaPart($session, $joueur) || (!isset($gardes[$type]) && \count($gardes) >= self::GARDES_MAX)) {
            return null;
        }
        if (\strlen((string) json_encode($payload)) > self::GARDE_OCTETS) {
            $payload = array_intersect_key($payload, ['groupe' => 1, 'epreuveRang' => 1, 'gagnant' => 1]); // l'état de la partie reste léger
        }
        $session['epreuve']['aCrediter'][$visiteur][$type] = ['lancement' => $token->getId()->toRfc4122(), 'donnees' => $payload];

        return $session;
    }

    /**
     * Niveau de difficulté d'un événement hors `scoreSession` (#571) : celui de la partie si l'événement nomme un
     * `groupe` où joue ce visiteur ; sinon celui que déclare le jeu, s'il est proposé par le placement du lancement ;
     * sinon le niveau par défaut de ce placement. Vide si l'interactif ne déclare pas de niveaux.
     *
     * @return array{difficulte?: string}
     */
    private function niveauHorsPartie(LaunchToken $token, array $payload, ?string $visiteur): array
    {
        $niveaux = $this->configurations->difficultes(['lancement' => $token->getId()->toRfc4122()]);
        if (null === $niveaux) {
            return [];
        }
        $partie = self::partie($token, $payload);
        $session = null !== $partie && null !== $visiteur ? $this->sessions->get($partie) : null;
        $joue = null !== $session && \in_array($visiteur, array_column($session['players'] ?? [], 'visiteur'), true);
        $declare = $payload['difficulte'] ?? null;

        return ['difficulte' => ($joue ? Difficultes::niveau($session) : null)
            ?? (\in_array($declare, $niveaux['proposes'], true) ? $declare : $niveaux['defaut'])];
    }

    /** Valeurs contrôlées par le serveur pour un événement de `scoreSession`. */
    private function valeurs(LaunchToken $token, array $payload, ?string $visiteur): array
    {
        $partie = self::partie($token, $payload);
        $session = null !== $partie ? $this->sessions->get($partie) : null;
        // Épreuve nommée par le jeu (#481) : une autre que l'épreuve courante n'est jugée que telle qu'à sa fin récente
        $nommee = $payload['epreuveRang'] ?? null;
        if (\is_int($nommee) && \is_array($session['epreuve'] ?? null) && $nommee !== (int) ($session['epreuve']['rang'] ?? 1)) {
            $session = Enchainement::epreuveRecente($session, $nommee, (int) $this->clock->now()->format('Uv'), $visiteur);
        }
        $joueur = null;
        $rang = null;
        foreach ($session['players'] ?? [] as $i => $player) {
            if (null !== $visiteur && ($player['visiteur'] ?? null) === $visiteur) {
                $joueur = $player;
                $rang = $i;
            }
        }
        if (null === $joueur) {
            return ['score' => 0, 'activitesReussies' => 0, 'activitesPassees' => 0, 'victoire' => false, 'difficulte' => null, 'verifie' => false];
        }

        $score = max(0, (int) ($joueur['score'] ?? 0));
        if (isset($session['epreuve']) && \is_array($session['epreuve'])) {
            // Le gagnant qu'un jeu écrit au journal est celui du serveur, null tant que l'épreuve n'est pas finie (#629)
            $gagnant = \array_key_exists('gagnant', $payload) ? ['gagnant' => $session['epreuve']['gagnant'] ?? null] : [];

            return $gagnant + $this->epreuve($token, $session, $joueur, (int) $rang, $score);
        }

        // Sans épreuve, seul le score est contrôlé : ni total ni victoire déclarés par le navigateur ne sont crus. Si le jeu
        // a des éléments que le serveur sait vérifier, seule une épreuve donne des points (#587)
        return [
            'score' => Regles::declarees($token->getInteractif()->getConfigSchema() ?? []) ? 0 : $score,
            'total' => null,
            'activitesReussies' => 0, // jamais crues du navigateur (#850)
            'activitesPassees' => 0,
            'victoire' => false,
            'joueurs' => \count($session['players'] ?? []),
            'difficulte' => Difficultes::niveau($session),
            'verifie' => false,
        ];
    }

    /** Résultat contrôlé d'une épreuve (tout vient de la partie et de la configuration du lancement). */
    private function epreuve(LaunchToken $token, array $session, array $joueur, int $rang, int $score): array
    {
        $epreuve = $session['epreuve'];
        $fin = \is_int($epreuve['fin'] ?? null) ? $epreuve['fin'] : null;
        $echeance = \is_int($epreuve['echeance'] ?? null) ? $epreuve['echeance'] : null;
        // Épreuves enchaînées (#467) : chaque épreuve a son début ; sinon, celui de la partie
        $debut = \is_int($epreuve['debut'] ?? null) ? $epreuve['debut'] : (\is_int($session['debut'] ?? null) ? $session['debut'] : null);
        $lots = Tirage::lotsTrouves($session);
        $seuils = [];
        // Seuils des réglages gardés au départ de la partie (#821)
        $medailles = ($this->configurations->gardes($session)['config'] ?? $token->getConfig())['medailles'] ?? null;
        foreach (\is_array($medailles) ? $medailles : [] as $nom => $valeur) {
            if (\is_string($nom) && preg_match('/^[a-zA-Z][a-zA-Z0-9]*$/', $nom) && (is_numeric($valeur) || \is_bool($valeur))) {
                $seuils[$nom] = $valeur;
            }
        }

        $activites = Activite::comptes($session, $rang);

        return [
            'score' => $score,
            'total' => (int) ($epreuve['total'] ?? 0),
            'epreuveRang' => (int) ($epreuve['rang'] ?? 1),
            'trouvesEquipe' => $this->trouvesEquipe($session),
            'erreurs' => max(0, (int) ($joueur['erreurs'] ?? 0)),
            'indices' => max(0, (int) ($joueur['indices'] ?? 0)),
            'mode' => (string) ($epreuve['mode'] ?? 'course'),
            'victoire' => Deroulement::victoire($session, (string) $joueur['name']),
            'termine' => null !== $fin,
            'duree' => null !== $fin && null !== $debut ? (int) round(($fin - $debut) / 1000) : null,
            'restant' => null !== $fin && null !== $echeance ? max(0, intdiv($echeance - $fin, 1000)) : null,
            'indicesEquipe' => array_sum(array_map(static fn (array $j): int => max(0, (int) ($j['indices'] ?? 0)), $session['players'] ?? [])),
            'cooperation' => Cooperation::cooperation($session, $rang),
            'joueurs' => \count($session['players'] ?? []),
            'activitesReussies' => $activites['reussies'],
            'activitesPassees' => $activites['passees'],
            'lotsTrouves' => $lots['trouves'] ?? null,
            'lotsSansErreur' => $lots['sansErreur'] ?? null,
            'difficulte' => Difficultes::niveau($session),
            'verifie' => true,
        ] + $seuils; // les valeurs contrôlées l'emportent toujours sur un seuil du même nom
    }

    /** Éléments trouvés par le groupe : épreuve partagée, ceux du groupe ; sinon, la somme des scores. */
    private function trouvesEquipe(array $session): int
    {
        if ($session['epreuve']['partage'] ?? true) {
            return \count((array) ($session['epreuve']['resolus'] ?? []));
        }

        return array_sum(array_map(static fn (array $j): int => max(0, (int) ($j['score'] ?? 0)), $session['players'] ?? []));
    }
}
