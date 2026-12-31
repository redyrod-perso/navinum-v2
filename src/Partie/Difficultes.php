<?php

namespace App\Partie;

use Twig\Attribute\AsTwigFunction;

/**
 * Niveaux de difficulté au choix du joueur (#544). Un interactif les déclare à la racine de son `configSchema` :
 *
 * ```json
 * "x-navinum": { "difficultes": {
 *   "niveaux": [
 *     { "id": "niveau-1", "nom": "Niveau 1", "description": "Pour commencer.", "duree": "environ 20 min",
 *       "details": ["Deux missions courtes", "Des indices en plus"] },
 *     { "id": "niveau-2", "nom": "Niveau 2" }
 *   ],
 *   "defaut": "niveau-1",
 *   "champs": { "proposes": "niveauxProposes", "defaut": "niveauParDefaut" }
 * } }
 * ```
 *
 * - `niveaux` : de 2 à 6 niveaux, dans l'ordre d'affichage (du plus léger au plus difficile, conseillé). `id` et `nom`
 *   sont obligatoires ; `description`, `duree` (texte libre) et `details` (contenu en clair) sont facultatifs ;
 * - `optionnel` (booléen, #760), dans un niveau : proposé seulement là où la configuration le nomme. Un jeu ajoute ainsi un
 *   niveau à certains contenus sans rien changer aux placements déjà en ligne, qui n'ont souvent aucun réglage ;
 * - `defaut` : niveau par défaut (le premier si absent), jamais un niveau optionnel ;
 * - `champs` : champs de la configuration, réglés par placement, qui disent les niveaux proposés (liste d'`id`) et le
 *   niveau par défaut. Ces noms sont réservés dès que l'interactif déclare des niveaux.
 *
 * Le serveur ne connaît que les `id` : ce que change un niveau est l'affaire de l'interactif.
 *
 * Une partie retient le sien (#571) : `session.difficulte = { id, figee }`, réglé par l'hôte tant qu'il n'est pas figé
 * ({@see \App\Controller\SessionController::reglages()}).
 */
final class Difficultes
{
    public const NIVEAUX_MIN = 2;
    public const NIVEAUX_MAX = 6;

    /** Longueur maximale des textes d'un niveau. */
    public const NOM_MAX = 40;
    public const DESCRIPTION_MAX = 200;
    public const DUREE_MAX = 30;

    /** Nombre maximal de lignes de `details`, et longueur d'une ligne. */
    public const DETAILS_MAX = 8;
    public const DETAIL_MAX = 160;

    /** Champs de la configuration qui règlent les niveaux proposés et le niveau par défaut, si `champs` ne les nomme pas. */
    public const CHAMPS_DEFAUT = ['proposes' => 'niveauxProposes', 'defaut' => 'niveauParDefaut'];

    /** Autres réglages lus par le socle (onglet Général) : ils gardent leur sens, `champs` ne peut pas les reprendre. */
    private const CHAMPS_DU_SOCLE = ['joueursMax', 'vocal', 'modeBorne', 'bandeau'];

    /**
     * Déclaration normalisée `x-navinum.difficultes` du schéma, ou null (pas de niveaux, ou déclaration refusée).
     * En Twig : `niveaux_difficulte(schema)` (fiche de l'interactif dans l'admin).
     *
     * @return array{niveaux: list<array{id: string, nom: string, description: string, duree: string, details: list<string>, optionnel: bool}>, defaut: string, champs: array{proposes: string, defaut: string}}|null
     */
    #[AsTwigFunction('niveaux_difficulte')]
    public static function declaration(?array $schema): ?array
    {
        $difficultes = $schema['x-navinum']['difficultes'] ?? null;
        if (!\is_array($difficultes) || [] !== self::erreurs($schema)) {
            return null;
        }
        $niveaux = array_map(static fn (array $n): array => [
            'id' => $n['id'],
            'nom' => trim($n['nom']),
            'description' => trim($n['description'] ?? ''),
            'duree' => trim($n['duree'] ?? ''),
            'details' => array_map('trim', $n['details'] ?? []),
            'optionnel' => $n['optionnel'] ?? false,
        ], $difficultes['niveaux']);

        return [
            'niveaux' => $niveaux,
            'defaut' => $difficultes['defaut'] ?? $niveaux[0]['id'],
            'champs' => self::champs($difficultes),
        ];
    }

    /**
     * Erreurs de la déclaration `x-navinum.difficultes` (import du manifeste, champ « Configuration » de l'admin).
     *
     * @return list<string>
     */
    public static function erreurs(array $schema): array
    {
        if (!\array_key_exists('difficultes', \is_array($schema['x-navinum'] ?? null) ? $schema['x-navinum'] : [])) {
            return [];
        }
        $ou = 'x-navinum.difficultes';
        $difficultes = $schema['x-navinum']['difficultes'];
        if (!\is_array($difficultes) || array_is_list($difficultes)) {
            return ["$ou : un objet est attendu ({ \"niveaux\": […], \"defaut\": \"…\" })."];
        }
        $niveaux = $difficultes['niveaux'] ?? null;
        if (!\is_array($niveaux) || !array_is_list($niveaux) || \count($niveaux) < self::NIVEAUX_MIN || \count($niveaux) > self::NIVEAUX_MAX) {
            return [\sprintf('%s.niveaux : une liste de %d à %d niveaux { "id", "nom", "description", "duree", "details" } est attendue.', $ou, self::NIVEAUX_MIN, self::NIVEAUX_MAX)];
        }
        $erreurs = [];
        $ids = [];
        $optionnels = [];
        foreach ($niveaux as $i => $niveau) {
            array_push($erreurs, ...self::erreursDuNiveau($niveau, "$ou.niveaux[$i]", $ids));
            if (\is_string($niveau['id'] ?? null)) {
                $ids[] = $niveau['id'];
                if (true === ($niveau['optionnel'] ?? null)) {
                    $optionnels[] = $niveau['id'];
                }
            }
        }
        if (\array_key_exists('defaut', $difficultes) && !\in_array($difficultes['defaut'], $ids, true)) {
            $erreurs[] = "$ou.defaut : le niveau par défaut doit être l'« id » d'un des niveaux.";
        } elseif (\in_array($difficultes['defaut'] ?? $ids[0] ?? null, $optionnels, true)) {
            $erreurs[] = "$ou.defaut : le niveau par défaut ne peut pas être optionnel (le premier niveau, sans « defaut »).";
        }

        return [...$erreurs, ...self::erreursDesChamps($schema, $ids)];
    }

    /**
     * Identifiants des niveaux proposés sans réglage : tous, sauf les optionnels (#760).
     *
     * @param array{niveaux: list<array{id: string, optionnel?: bool}>} $declaration
     *
     * @return non-empty-list<string>
     */
    public static function proposesSansReglage(array $declaration): array
    {
        return array_column(array_filter($declaration['niveaux'], static fn (array $n): bool => !($n['optionnel'] ?? false)), 'id');
    }

    /**
     * Identifiants des niveaux proposés aux joueurs pour cette configuration, dans l'ordre de la déclaration. Sans
     * réglage, ou si aucun niveau réglé n'est connu : {@see proposesSansReglage()}.
     *
     * @param array{niveaux: list<array{id: string, optionnel?: bool}>, champs: array{proposes: string}} $declaration
     *
     * @return non-empty-list<string>
     */
    public static function proposes(array $config, array $declaration): array
    {
        $ids = array_column($declaration['niveaux'], 'id');
        $regles = $config[$declaration['champs']['proposes']] ?? null;
        $proposes = \is_array($regles) ? array_values(array_filter($ids, static fn (string $id): bool => \in_array($id, $regles, true))) : [];

        return [] === $proposes ? self::proposesSansReglage($declaration) : $proposes;
    }

    /**
     * Niveau par défaut pour cette configuration : celui du placement, sinon celui de la déclaration ; s'il n'est pas
     * proposé, le premier niveau proposé.
     */
    public static function defaut(array $config, array $declaration): string
    {
        $proposes = self::proposes($config, $declaration);
        $defaut = $config[$declaration['champs']['defaut']] ?? $declaration['defaut'];

        return \in_array($defaut, $proposes, true) ? $defaut : $proposes[0];
    }

    /**
     * Le niveau par défaut de cette configuration est-il hors des niveaux qu'elle propose (réglage à corriger, admin et
     * jeu de données) ? Un réglage absent vaut celui de la déclaration ; une valeur mal formée ou un niveau inconnu est
     * l'affaire du schéma ({@see \App\Service\OngletsConfiguration::reglagesCommuns()}), pas de cette règle.
     */
    public static function defautNonPropose(array $config, array $declaration): bool
    {
        $ids = array_column($declaration['niveaux'], 'id');
        $defaut = $config[$declaration['champs']['defaut']] ?? $declaration['defaut'];
        $regles = $config[$declaration['champs']['proposes']] ?? self::proposesSansReglage($declaration);

        return \is_array($regles) && [] !== array_intersect($ids, array_filter($regles, 'is_string'))
            && \in_array($defaut, $ids, true) && !\in_array($defaut, $regles, true);
    }

    /** `$id` est-il un des niveaux proposés pour cette configuration ? */
    public static function valide(mixed $id, array $config, array $declaration): bool
    {
        return \in_array($id, self::proposes($config, $declaration), true);
    }

    /** `id` du niveau de la partie (#571), ou null si elle n'en a pas. */
    public static function niveau(array $session): ?string
    {
        $id = $session['difficulte']['id'] ?? null;

        return \is_string($id) ? $id : null;
    }

    /**
     * Fige le niveau de la partie (#571, `session.difficulte = { id, figee }`) : l'hôte ne peut plus le changer. Partie
     * sans niveau : inchangée.
     */
    public static function figer(array $session): array
    {
        if (isset($session['difficulte'])) {
            $session['difficulte']['figee'] = true;
        }

        return $session;
    }

    /**
     * @param list<string> $dejaPris identifiants des niveaux précédents
     *
     * @return list<string>
     */
    private static function erreursDuNiveau(mixed $niveau, string $ou, array $dejaPris): array
    {
        if (!\is_array($niveau) || array_is_list($niveau)) {
            return ["$ou : un objet { \"id\", \"nom\", \"description\", \"duree\", \"details\" } est attendu."];
        }
        $erreurs = [];
        $id = $niveau['id'] ?? null;
        if (!\is_string($id) || 1 !== preg_match('/^[a-z0-9-]{1,30}$/D', $id)) {
            $erreurs[] = "$ou.id : identifiant attendu (minuscules sans accent, chiffres et tirets, 30 caractères au plus).";
        } elseif (\in_array($id, $dejaPris, true)) {
            $erreurs[] = "$ou.id : le niveau « $id » est déclaré deux fois.";
        }
        if (!self::texte($niveau['nom'] ?? null, self::NOM_MAX) || '' === trim($niveau['nom'])) {
            $erreurs[] = \sprintf('%s.nom : un nom est attendu (%d caractères au plus).', $ou, self::NOM_MAX);
        }
        foreach (['description' => self::DESCRIPTION_MAX, 'duree' => self::DUREE_MAX] as $cle => $max) {
            if (\array_key_exists($cle, $niveau) && !self::texte($niveau[$cle], $max)) {
                $erreurs[] = "$ou.$cle : un texte de $max caractères au plus est attendu.";
            }
        }
        if (!\is_bool($niveau['optionnel'] ?? false)) {
            $erreurs[] = "$ou.optionnel : vrai ou faux attendu.";
        }
        if (\array_key_exists('details', $niveau)) {
            $details = $niveau['details'];
            if (!\is_array($details) || !array_is_list($details) || \count($details) > self::DETAILS_MAX) {
                $erreurs[] = \sprintf('%s.details : une liste de %d lignes au plus est attendue.', $ou, self::DETAILS_MAX);
            } else {
                foreach ($details as $i => $ligne) {
                    if (!self::texte($ligne, self::DETAIL_MAX) || '' === trim($ligne)) {
                        $erreurs[] = \sprintf('%s.details[%d] : une ligne de texte est attendue (%d caractères au plus).', $ou, $i, self::DETAIL_MAX);
                    }
                }
            }
        }

        return $erreurs;
    }

    /**
     * Champs réservés : nommés correctement, libres, et, si l'interactif les déclare lui-même, de même sens (une liste
     * de niveaux, un niveau) avec un `enum` pris dans les identifiants.
     *
     * @param list<string> $ids
     *
     * @return list<string>
     */
    private static function erreursDesChamps(array $schema, array $ids): array
    {
        $ou = 'x-navinum.difficultes.champs';
        $declares = $schema['x-navinum']['difficultes']['champs'] ?? [];
        if (!\is_array($declares) || ([] !== $declares && array_is_list($declares))) {
            return ["$ou : un objet { \"proposes\", \"defaut\" } est attendu."];
        }
        $champs = self::champs($schema['x-navinum']['difficultes']);
        $pris = self::CHAMPS_DU_SOCLE;
        $bot = $schema['x-navinum']['bot'] ?? null;
        if (\is_array($bot)) {
            $pris[] = $bot['champ'] ?? Bots::CHAMP_DEFAUT;
        }
        $erreurs = [];
        foreach ($champs as $cle => $champ) {
            if (!\is_string($champ) || 1 !== preg_match('/^[A-Za-z_][A-Za-z0-9_]*$/D', $champ)) {
                $erreurs[] = "$ou.$cle : le nom d'un champ de configuration est attendu (lettres, chiffres et « _ »).";
                continue;
            }
            if (\in_array($champ, $pris, true)) {
                $erreurs[] = "$ou.$cle : le champ « $champ » a déjà un autre rôle.";
                continue;
            }
            $pris[] = $champ;
            if (!\array_key_exists($champ, \is_array($schema['properties'] ?? null) ? $schema['properties'] : [])) {
                continue;
            }
            $noeud = $schema['properties'][$champ];
            $liste = 'proposes' === $cle;
            $enum = $liste ? ($noeud['items']['enum'] ?? null) : ($noeud['enum'] ?? null);
            if (($noeud['type'] ?? null) !== ($liste ? 'array' : 'string') || !\is_array($enum) || [] === $enum) {
                $erreurs[] = \sprintf('%s.%s : le champ « %s » est réservé aux niveaux de difficulté ; retirez-le du schéma ou déclarez %s.', $ou, $cle, $champ,
                    $liste ? 'une liste dont les éléments ont un « enum » pris dans les niveaux' : 'un texte avec un « enum » pris dans les niveaux');
                continue;
            }
            $inconnus = array_filter($enum, static fn (mixed $v): bool => !\in_array($v, $ids, true));
            if ([] !== $inconnus) {
                $erreurs[] = \sprintf('%s.%s : le champ « %s » propose des niveaux absents de « niveaux » (%s).', $ou, $cle, $champ,
                    implode(', ', array_map(static fn (mixed $v): string => \is_string($v) ? $v : (string) json_encode($v), $inconnus)));
            }
        }

        return $erreurs;
    }

    /** Noms des champs de la configuration, ceux de la déclaration l'emportant sur les noms par défaut. */
    private static function champs(array $difficultes): array
    {
        return array_replace(self::CHAMPS_DEFAUT, array_intersect_key($difficultes['champs'] ?? [], self::CHAMPS_DEFAUT));
    }

    private static function texte(mixed $texte, int $max): bool
    {
        return \is_string($texte) && mb_strlen(trim($texte)) <= $max;
    }
}
