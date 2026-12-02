<?php

namespace App\Partie;

use App\Service\ConfigSchema;

/**
 * Épreuve d'une partie multijoueur : le groupe doit trouver des **éléments secrets** de la configuration, que seul le
 * serveur connaît et vérifie. Mécanique commune à tous les jeux, réglée par la déclaration du secret, jamais par le
 * nom du jeu (logique pure : ni base, ni horloge propre).
 *
 * ## Éléments
 * `cle` (pointeur JSON) désigne soit un **secret** (une liste d'éléments, ex. des zones à trouver dans une image), soit
 * une **liste non secrète dont chaque élément porte un champ secret** (ex. une suite
 * d'éléments à deviner, chacun avec sa solution).
 *
 * ## Règles (`x-navinum.epreuve` du secret, toutes facultatives)
 * - `partage` (défaut `true`) : un élément trouvé l'est pour tout le groupe (le premier le marque, il se révèle chez
 *   tous) ; `false` : chaque joueur joue chaque élément pour lui (rien n'est révélé aux autres) ;
 * - `essais` : réponses permises par joueur et par élément visé ; épuisées, l'élément est réglé pour le joueur (sans
 *   point). Absent : essais illimités (les réponses fausses sont comptées dans `erreurs`) ;
 * - `nombre` : pointeur vers le nombre d'éléments joués (les premiers de la liste), ou un entier ; défaut : tous ;
 * - `mode` (défaut `/mode`) et `duree` (défaut `/duree`, secondes) : pointeurs vers le mode et la durée ;
 * - `requiert` (#256) : nom du champ de chaque élément qui liste les éléments à régler avant lui (`true` : champ
 *   `requiert`) ; chaque entrée est l'identifiant d'un élément (champ `identifiant`, défaut `id`) ou son rang. Un
 *   élément dont un prérequis n'est pas réglé pour le joueur est **verrouillé** : le vérifier est refusé (409
 *   `VERROUILLE`), une réponse sans élément visé ne le désigne jamais, aucun indice n'est donné pour lui. Entrées
 *   inconnues, hors des éléments joués ou formant un cycle : ignorées (jamais de blocage définitif). Un prérequis
 *   réglé sans être trouvé (essais épuisés) compte comme réglé.
 *
 * ## Modes
 * - **course** : chaque élément trouvé vaut +1 au joueur ; à la fin, le meilleur score gagne (égalité : pas de
 *   gagnant). Sans partage, le premier qui trouve tous les éléments termine la partie ;
 * - **cooperatif** : tout trouvé avant l'échéance → `gagne`, sinon `perdu`.
 *
 * Fin : tout est réglé (partage : tous les éléments trouvés ; sinon : chaque joueur a réglé tous ses éléments), ou
 * l'échéance (heure absolue du serveur, ms) est passée : plus rien n'est accepté après.
 *
 * État ajouté à la partie : `epreuve = { cle, total, mode, partage, essais, echeance, resolus, fin, resultat,
 * gagnant }` (`resolus` : éléments trouvés par le groupe, partage seulement), plus `requiert` (rang → rangs requis)
 * s'il y a des dépendances ; et, par joueur, `score`, `erreurs`, `indices`, `resolus` (rangs des éléments réglés par
 * le joueur), `essais` (réponses fausses par élément visé). L'état publié ajoute à chaque joueur ses `verrouilles`
 * (rangs encore verrouillés pour lui, `verrouilles()`) quand l'épreuve a des dépendances.
 */
final class Epreuve
{
    public const MODES = ['course', 'cooperatif'];

    /**
     * Éléments et règles de l'épreuve désignée par `$cle`, ou null si `$cle` ne désigne pas un secret vérifiable.
     *
     * @return array{elements: list<array{schema: array, valeur: mixed, element: mixed}>, regles: array{partage: bool, essais: ?int, nombre: int, mode: string, duree: int, requiert: array<int, list<int>>}}|null
     */
    public static function resoudre(array $schema, array $config, string $cle): ?array
    {
        $noeud = ConfigSchema::noeud($schema, $config, $cle);
        if (null === $noeud) {
            return null;
        }
        $elements = [];
        $declaration = null;
        if (ConfigSchema::estSecret($noeud['schema'])) {
            // Le secret est la liste des éléments (un secret simple compte pour un élément)
            if (null === Verification::comparateur($noeud['schema'])) {
                return null;
            }
            $declaration = $noeud['schema'];
            foreach (Verification::elements($noeud['valeur']) as $element) {
                $elements[] = ['schema' => $noeud['schema'], 'valeur' => $element, 'element' => $element];
            }
        } elseif (\is_array($noeud['valeur']) && array_is_list($noeud['valeur'])) {
            // Liste dont chaque élément porte un champ secret vérifiable
            foreach ($noeud['schema']['items']['properties'] ?? [] as $champ => $sous) {
                if (\is_string($champ) && \is_array($sous) && ConfigSchema::estSecret($sous) && null !== Verification::comparateur($sous)) {
                    $declaration = $sous;
                    foreach ($noeud['valeur'] as $element) {
                        $elements[] = ['schema' => $sous, 'valeur' => \is_array($element) ? ($element[$champ] ?? null) : null, 'element' => $element];
                    }
                    break;
                }
            }
        }
        if (null === $declaration || [] === $elements) {
            return null;
        }

        $regles = \is_array($declaration['x-navinum']['epreuve'] ?? null) ? $declaration['x-navinum']['epreuve'] : [];
        $lire = static fn (mixed $pointeur, string $defaut): mixed => (ConfigSchema::noeud($schema, $config, \is_string($pointeur) ? $pointeur : $defaut) ?? ['valeur' => null])['valeur'];
        $nombre = \is_int($regles['nombre'] ?? null) ? $regles['nombre'] : (\is_string($regles['nombre'] ?? null) ? $lire($regles['nombre'], '') : null);
        $mode = $lire($regles['mode'] ?? null, '/mode');
        $duree = $lire($regles['duree'] ?? null, '/duree');
        $elements = \array_slice($elements, 0, is_numeric($nombre) ? max(1, (int) $nombre) : \count($elements));

        return [
            'elements' => $elements,
            'regles' => [
                'partage' => false !== ($regles['partage'] ?? true),
                'essais' => \is_int($regles['essais'] ?? null) && $regles['essais'] > 0 ? $regles['essais'] : null,
                'nombre' => \count($elements),
                'mode' => \in_array($mode, self::MODES, true) ? $mode : 'course',
                'duree' => is_numeric($duree) ? max(0, (int) $duree) : 0,
                'requiert' => self::dependances($elements, $regles['requiert'] ?? null, $regles['identifiant'] ?? null),
            ],
        ];
    }

    /**
     * Dépendances entre les éléments joués : rang → rangs requis (seulement les éléments qui en ont). Les entrées
     * inconnues, l'élément lui-même et les dépendances qui forment un cycle sont ignorées.
     *
     * @param list<array{element: mixed}> $elements
     *
     * @return array<int, list<int>>
     */
    public static function dependances(array $elements, mixed $champ, mixed $identifiant): array
    {
        $champ = true === $champ ? 'requiert' : $champ;
        if (!\is_string($champ) || '' === $champ) {
            return [];
        }
        $identifiant = \is_string($identifiant) && '' !== $identifiant ? $identifiant : 'id';
        $rangs = [];
        foreach ($elements as $i => $e) {
            $id = \is_array($e['element']) ? ($e['element'][$identifiant] ?? null) : null;
            if ((\is_string($id) || \is_int($id)) && !isset($rangs[(string) $id])) {
                $rangs[(string) $id] = $i;
            }
        }
        $requiert = [];
        foreach ($elements as $i => $e) {
            $liste = \is_array($e['element']) ? ($e['element'][$champ] ?? null) : null;
            $liste = \is_string($liste) || \is_int($liste) ? [$liste] : (\is_array($liste) ? $liste : []);
            $requis = [];
            foreach ($liste as $entree) {
                $rang = \is_string($entree) ? ($rangs[$entree] ?? null) : (\is_int($entree) && isset($elements[$entree]) ? $entree : null);
                if (null !== $rang && $rang !== $i) {
                    $requis[] = $rang;
                }
            }
            if ([] !== $requis) {
                $requiert[$i] = array_values(array_unique($requis));
            }
        }

        // Cycles : un élément qui ne peut jamais s'ouvrir perd ses dépendances (tri topologique de Kahn)
        $restants = $requiert;
        do {
            $avance = false;
            foreach ($restants as $i => $requis) {
                if ([] === array_intersect($requis, array_keys($restants))) {
                    unset($restants[$i]);
                    $avance = true;
                }
            }
        } while ($avance);
        foreach (array_keys($restants) as $i) {
            unset($requiert[$i]);
        }
        ksort($requiert);

        return $requiert;
    }

    /** Rangs des éléments encore verrouillés pour ce joueur (un prérequis n'est pas réglé). @return list<int> */
    public static function verrouilles(array $session, int $joueur): array
    {
        $verrouilles = [];
        foreach ((array) ($session['epreuve']['requiert'] ?? []) as $i => $requis) {
            foreach ((array) $requis as $rang) {
                if (!self::resolu($session, $joueur, (int) $rang)) {
                    $verrouilles[] = (int) $i;
                    break;
                }
            }
        }

        return $verrouilles;
    }

    public static function verrouille(array $session, int $joueur, int $index): bool
    {
        return \in_array($index, self::verrouilles($session, $joueur), true);
    }

    /**
     * Élément que désigne une réponse : l'élément visé (`$cible`) s'il est juste ; sans cible, l'élément le plus proche
     * parmi tous (zones qui se chevauchent : la plus proche l'emporte). Null : réponse fausse.
     *
     * @param list<array{schema: array, valeur: mixed}> $elements
     * @param list<int>                                  $exclus   rangs à ignorer sans cible (éléments verrouillés)
     */
    public static function chercher(array $elements, mixed $reponse, ?int $cible, array $exclus = []): ?int
    {
        if (null !== $cible) {
            return isset($elements[$cible]) && null !== Verification::ecart($elements[$cible]['schema'], $elements[$cible]['valeur'], $reponse) ? $cible : null;
        }
        $meilleur = null;
        $plusPetit = \INF;
        foreach ($elements as $i => $element) {
            if (\in_array($i, $exclus, true)) {
                continue;
            }
            $ecart = Verification::ecart($element['schema'], $element['valeur'], $reponse);
            if (null !== $ecart && $ecart < $plusPetit) {
                $meilleur = $i;
                $plusPetit = $ecart;
            }
        }

        return $meilleur;
    }

    /** Démarre l'épreuve (la partie passe à `playing` par ailleurs). */
    public static function demarrer(array $session, string $cle, array $regles, int $maintenant): array
    {
        $session['epreuve'] = [
            'cle' => $cle,
            'total' => $regles['nombre'],
            'mode' => $regles['mode'],
            'partage' => $regles['partage'],
            'essais' => $regles['essais'],
            'echeance' => $regles['duree'] > 0 ? $maintenant + 1000 * $regles['duree'] : null,
            'resolus' => new \stdClass(),
            'fin' => null,
            'resultat' => null,
            'gagnant' => null,
        ];
        if ([] !== ($regles['requiert'] ?? [])) {
            // Clés en texte : l'objet JSON garde les rangs (une liste se renumérote)
            $session['epreuve']['requiert'] = (object) array_combine(array_map('strval', array_keys($regles['requiert'])), array_values($regles['requiert']));
        }
        foreach ($session['players'] as $i => $joueur) {
            $session['players'][$i] = array_merge($joueur, ['score' => 0, 'erreurs' => 0, 'indices' => 0, 'resolus' => [], 'essais' => new \stdClass()]);
        }

        return $session;
    }

    public static function enCours(array $session): bool
    {
        return isset($session['epreuve']) && 'playing' === ($session['status'] ?? null) && null === $session['epreuve']['fin'];
    }

    public static function echue(array $session, int $maintenant): bool
    {
        $echeance = $session['epreuve']['echeance'] ?? null;

        return self::enCours($session) && null !== $echeance && $maintenant >= $echeance;
    }

    /** L'élément `$index` est-il réglé pour ce joueur (trouvé par le groupe, ou réglé par le joueur) ? */
    public static function resolu(array $session, int $joueur, int $index): bool
    {
        return isset(((array) ($session['epreuve']['resolus'] ?? []))[(string) $index])
            || \in_array($index, $session['players'][$joueur]['resolus'] ?? [], true);
    }

    /** Rangs des éléments réglés pour ce joueur. @return list<int> */
    public static function resolus(array $session, int $joueur): array
    {
        $groupe = array_map('intval', array_keys((array) ($session['epreuve']['resolus'] ?? [])));

        return array_values(array_unique([...$groupe, ...($session['players'][$joueur]['resolus'] ?? [])]));
    }

    /**
     * Réponse d'un joueur. `$trouve` : élément que la réponse désigne (`chercher()`), null si elle est fausse ;
     * `$cible` : élément visé, null si la réponse vaut pour n'importe lequel ; `$revele` : champs publics de l'élément,
     * gardés dans l'état (révélés au groupe) seulement si l'épreuve est partagée.
     *
     * @return array{session: array, deja: bool, resolu: bool} `resolu` : l'élément est réglé pour le joueur par cette
     *         réponse (trouvé, ou essais épuisés) ; `deja` : il l'était déjà, rien ne change
     */
    public static function jouer(array $session, int $joueur, ?int $cible, ?int $trouve, array $revele, int $maintenant): array
    {
        $index = $trouve ?? $cible;
        if (null !== $index && self::resolu($session, $joueur, $index)) {
            return ['session' => $session, 'deja' => true, 'resolu' => false];
        }
        $partage = (bool) $session['epreuve']['partage'];
        $resolu = false;
        if (null !== $trouve) {
            ++$session['players'][$joueur]['score'];
            $resolu = true;
            if ($partage) {
                $resolus = (array) $session['epreuve']['resolus'];
                $resolus[(string) $trouve] = ['joueur' => $session['players'][$joueur]['name'], 'a' => $maintenant, 'revele' => (object) $revele];
                $session['epreuve']['resolus'] = $resolus;
            }
        } else {
            ++$session['players'][$joueur]['erreurs'];
            $essais = $session['epreuve']['essais'];
            if (null !== $cible && null !== $essais) {
                $compte = (array) ($session['players'][$joueur]['essais'] ?? []);
                $compte[(string) $cible] = ($compte[(string) $cible] ?? 0) + 1;
                $session['players'][$joueur]['essais'] = $compte;
                $resolu = $compte[(string) $cible] >= $essais;
            }
        }
        if ($resolu && (!$partage || null === $trouve)) {
            $session['players'][$joueur]['resolus'][] = $index;
        }
        if (self::fini($session)) {
            $session = self::terminer($session, $maintenant);
        }

        return ['session' => $session, 'deja' => false, 'resolu' => $resolu];
    }

    public static function compterIndice(array $session, int $joueur): array
    {
        ++$session['players'][$joueur]['indices'];

        return $session;
    }

    /** Tout est-il réglé ? Partage : tout trouvé ; sinon chaque joueur a tout réglé, ou (course) un joueur a tout trouvé. */
    private static function fini(array $session): bool
    {
        $epreuve = $session['epreuve'];
        if ($epreuve['partage']) {
            return \count((array) $epreuve['resolus']) >= $epreuve['total'];
        }
        $tous = true;
        foreach (self::enJeu($session) as $joueur) {
            if ('course' === $epreuve['mode'] && ($joueur['score'] ?? 0) >= $epreuve['total']) {
                return true;
            }
            $tous = $tous && \count($joueur['resolus'] ?? []) >= $epreuve['total'];
        }

        return $tous;
    }

    /**
     * Joueurs dont on attend la part : les présents, sans ceux partis en gardant leur place (#276, `Retour`), qui ne
     * bloquent pas le groupe ; tous si personne n'est présent.
     *
     * @return list<array>
     */
    private static function enJeu(array $session): array
    {
        $presents = array_values(array_filter($session['players'], static fn (array $j): bool => !Retour::parti($j)));

        return [] === $presents ? array_values($session['players']) : $presents;
    }

    /** Fin de l'épreuve (tout réglé, ou échéance) : résultat et gagnant. */
    public static function terminer(array $session, int $maintenant): array
    {
        $epreuve = $session['epreuve'];
        $epreuve['fin'] = $maintenant;
        if ('cooperatif' === $epreuve['mode']) {
            $toutTrouve = $epreuve['partage']
                ? \count((array) $epreuve['resolus']) >= $epreuve['total']
                : [] === array_filter(self::enJeu($session), static fn (array $j): bool => ($j['score'] ?? 0) < $epreuve['total']);
            $epreuve['resultat'] = $toutTrouve ? 'gagne' : 'perdu';
            $epreuve['gagnant'] = null;
        } else {
            $epreuve['resultat'] = 'termine';
            $scores = array_column($session['players'], 'score', 'name');
            $max = [] === $scores ? 0 : max($scores);
            $meilleurs = array_keys($scores, $max, true);
            $epreuve['gagnant'] = $max > 0 && 1 === \count($meilleurs) ? (string) $meilleurs[0] : null;
        }
        $session['epreuve'] = $epreuve;
        $session['status'] = 'finished';

        return $session;
    }

    /** Le joueur a-t-il gagné ? Course : seul meilleur score ; coopératif : le groupe a tout trouvé à temps. */
    public static function victoire(array $session, string $nom): bool
    {
        $epreuve = $session['epreuve'] ?? null;
        if (null === $epreuve || null === $epreuve['fin']) {
            return false;
        }

        return 'cooperatif' === $epreuve['mode'] ? 'gagne' === $epreuve['resultat'] : $epreuve['gagnant'] === $nom;
    }
}
