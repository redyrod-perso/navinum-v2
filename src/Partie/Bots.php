<?php

namespace App\Partie;

/**
 * Bot qui joue avec un joueur seul (#332). Un interactif le déclare à la racine de son `configSchema` :
 *
 * ```json
 * "x-navinum": { "bot": { "mode": "navigateur", "noms": ["Pinceau", "Vernis"], "niveaux": ["facile", "moyen"],
 *                         "defaut": "facile", "champ": "niveauBot" } }
 * ```
 *
 * - `mode` : `navigateur`, l'appareil du joueur humain anime le bot (le « cerveau » est dans l'interactif). Le mode
 *   `serveur` (le serveur fait jouer le bot, pour les jeux aux réponses secrètes) est réservé et refusé tant qu'il
 *   n'existe pas ;
 * - `noms` : libellés possibles du bot (un libellé libre, différent de ceux des joueurs, est tiré au départ) ;
 * - `niveaux`, `defaut` : niveaux de jeu du bot et celui par défaut (le premier si absent) ;
 * - `champ` : champ de la configuration (réglé par placement dans l'admin, validé par le schéma) qui choisit le
 *   niveau ; `niveauBot` par défaut. Une valeur absente ou hors de `niveaux` donne `defaut`.
 *
 * Au départ d'une partie qui n'a qu'un joueur présent, le serveur ajoute un bot à `session.bots` (jamais à `players` :
 * présence, hôte, places, répartition, gamification et statistiques ne comptent que les humains, et un bot n'a pas de
 * visiteur, donc ni XP, ni médaille, ni mémoire). Le bot est **piloté** par l'appareil de ce joueur (`pilote`, son
 * visiteur, jamais publié) : lui seul envoie score et signaux au nom du bot.
 */
final class Bots
{
    /** Modes connus de la déclaration ; seul `navigateur` est disponible. */
    public const MODES = ['navigateur', 'serveur'];

    /** Champ de la configuration qui règle le niveau, par défaut. */
    public const CHAMP_DEFAUT = 'niveauBot';

    /** Longueur maximale d'un libellé ou d'un niveau. */
    public const LONGUEUR_MAX = 40;

    /** Identifiant du bot ajouté au départ. */
    public const ID = 'bot-1';

    /**
     * Déclaration normalisée `x-navinum.bot` du schéma, ou null (pas de bot, ou déclaration refusée).
     *
     * @return array{mode: string, noms: list<string>, niveaux: list<string>, defaut: string, champ: string}|null
     */
    public static function declaration(?array $schema): ?array
    {
        $bot = $schema['x-navinum']['bot'] ?? null;
        if (!\is_array($bot) || [] !== self::erreurs($schema)) {
            return null;
        }
        $niveaux = array_values($bot['niveaux']);

        return [
            'mode' => $bot['mode'],
            'noms' => array_values($bot['noms']),
            'niveaux' => $niveaux,
            'defaut' => $bot['defaut'] ?? $niveaux[0],
            'champ' => $bot['champ'] ?? self::CHAMP_DEFAUT,
        ];
    }

    /**
     * Erreurs de la déclaration `x-navinum.bot` (import du manifeste, champ « Configuration » de l'admin).
     *
     * @return list<string>
     */
    public static function erreurs(array $schema): array
    {
        if (!\array_key_exists('bot', \is_array($schema['x-navinum'] ?? null) ? $schema['x-navinum'] : [])) {
            return [];
        }
        $bot = $schema['x-navinum']['bot'];
        if (!\is_array($bot) || array_is_list($bot)) {
            return ['x-navinum.bot : un objet est attendu ({ "mode": "navigateur", "noms": […], "niveaux": […] }).'];
        }
        $erreurs = [];
        $mode = $bot['mode'] ?? null;
        if ('serveur' === $mode) {
            $erreurs[] = 'x-navinum.bot.mode : le mode « serveur » (le serveur fait jouer le bot) n\'est pas encore disponible ; utilisez « navigateur » (l\'appareil du joueur anime le bot).';
        } elseif (!\in_array($mode, self::MODES, true)) {
            $erreurs[] = 'x-navinum.bot.mode : « navigateur » attendu (l\'appareil du joueur anime le bot).';
        }
        if (!self::listeDeTextes($bot['noms'] ?? null)) {
            $erreurs[] = 'x-navinum.bot.noms : une liste non vide de libellés différents est attendue ('.self::LONGUEUR_MAX.' caractères au plus chacun).';
        }
        $niveaux = $bot['niveaux'] ?? null;
        if (!self::listeDeTextes($niveaux)) {
            $erreurs[] = 'x-navinum.bot.niveaux : une liste non vide de niveaux différents est attendue ('.self::LONGUEUR_MAX.' caractères au plus chacun).';
            $niveaux = [];
        }
        if (\array_key_exists('defaut', $bot) && !\in_array($bot['defaut'], $niveaux, true)) {
            $erreurs[] = 'x-navinum.bot.defaut : le niveau par défaut doit faire partie de « niveaux ».';
        }
        $champ = $bot['champ'] ?? self::CHAMP_DEFAUT;
        if (!\is_string($champ) || '' === $champ) {
            $erreurs[] = 'x-navinum.bot.champ : le nom du champ de configuration qui règle le niveau est attendu.';
        } elseif (\is_array($schema['properties'][$champ]['enum'] ?? null)) {
            $inconnus = array_diff(array_filter($schema['properties'][$champ]['enum'], '\is_string'), $niveaux);
            if ([] !== $inconnus) {
                $erreurs[] = \sprintf('x-navinum.bot.champ : le champ « %s » propose des niveaux absents de « niveaux » (%s).', $champ, implode(', ', $inconnus));
            }
        }

        return $erreurs;
    }

    /** Niveau du bot pour cette configuration (champ `champ`, sinon le niveau par défaut). */
    public static function niveau(array $declaration, array $config): string
    {
        $valeur = $config[$declaration['champ']] ?? null;

        return \in_array($valeur, $declaration['niveaux'], true) ? $valeur : $declaration['defaut'];
    }

    /**
     * Au départ de la partie : un bot s'ajoute s'il est déclaré et qu'un seul joueur est présent ; il est piloté par
     * l'appareil de ce joueur. Sinon, la partie n'a pas de bot.
     */
    public static function demarrer(array $session, ?array $declaration, array $config): array
    {
        unset($session['bots']);
        $presents = Retour::presents($session);
        if (null === $declaration || 1 !== \count($presents)) {
            return $session;
        }
        $humain = $session['players'][$presents[0]];
        $pris = array_map(static fn (array $j): string => mb_strtolower(trim((string) ($j['name'] ?? ''))), $session['players']);
        $libres = array_values(array_filter($declaration['noms'], static fn (string $nom): bool => !\in_array(mb_strtolower(trim($nom)), $pris, true)));
        $nom = [] !== $libres ? $libres[random_int(0, \count($libres) - 1)] : $declaration['noms'][0].' (robot)';
        $session['bots'] = [[
            'id' => self::ID,
            'name' => $nom,
            'bot' => true,
            'niveau' => self::niveau($declaration, $config),
            'score' => 0,
            'pilote' => (string) $humain['visiteur'],
        ]];

        return $session;
    }

    /** Rang du bot `$id` dans la partie, ou null. */
    public static function index(array $session, mixed $id): ?int
    {
        foreach (\is_array($session['bots'] ?? null) ? $session['bots'] : [] as $i => $bot) {
            if (\is_string($id) && ($bot['id'] ?? null) === $id) {
                return $i;
            }
        }

        return null;
    }

    /** Le visiteur pilote-t-il le bot de rang `$index` (seul son appareil agit en son nom) ? */
    public static function pilote(array $session, int $index, string $visiteur): bool
    {
        return ($session['bots'][$index]['pilote'] ?? null) === $visiteur;
    }

    /** Bots tels que les voient les joueurs : sans le visiteur qui les pilote, mais avec son libellé. */
    public static function publics(array $session): array
    {
        $bots = [];
        foreach (\is_array($session['bots'] ?? null) ? $session['bots'] : [] as $bot) {
            $pilote = null;
            foreach ($session['players'] ?? [] as $joueur) {
                if (($joueur['visiteur'] ?? null) === ($bot['pilote'] ?? null)) {
                    $pilote = (string) $joueur['name'];
                }
            }
            unset($bot['pilote']);
            $bots[] = $bot + ['pilotePar' => $pilote];
        }

        return $bots;
    }

    /** @param mixed $liste liste non vide de textes distincts, non vides et courts */
    private static function listeDeTextes(mixed $liste): bool
    {
        if (!\is_array($liste) || !array_is_list($liste) || [] === $liste) {
            return false;
        }
        foreach ($liste as $texte) {
            if (!\is_string($texte) || '' === trim($texte) || mb_strlen($texte) > self::LONGUEUR_MAX) {
                return false;
            }
        }

        return \count(array_unique(array_map('mb_strtolower', $liste))) === \count($liste);
    }
}
