<?php

namespace App\Partie;

use App\Service\ConfigSchema;
use Random\Randomizer;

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
 * - `conjoint` (#258) : `{ joueurs, fenetre, delai?, champ? }` : un élément n'est trouvé que quand `joueurs` joueurs
 *   **distincts** ont envoyé la bonne réponse dans une fenêtre de `fenetre` ms (horloge du serveur). Les activations
 *   en attente sont gardées dans l'état de la partie (en base : jamais en mémoire du serveur). Avec `champ`, seuls
 *   les éléments dont ce champ vaut `true` (ou un entier ≥ 2, qui remplace `joueurs`) sont conjoints. Groupe plus
 *   petit que `joueurs` (dont le solo) : un même joueur peut compter plusieurs fois, ses activations séparées d'au
 *   moins `delai` ms (défaut : la moitié de la fenêtre, 1 s au plus). Réglages invalides : option ignorée.
 *
 * - `indices` (#259) : indices progressifs en texte. Chaque élément peut porter une liste de textes (champ `indices`
 *   par défaut ; `"indices": "aide"` ou `{ champ, equipe }` pour un autre champ), **secrète** : tout le secret, ou un
 *   champ déclaré `x-navinum.secret` dans les éléments d'une liste publique (sinon ignorée). Révélés un par un à la
 *   demande (`indiceTexte()`), jamais avant ; `equipe: true` dans une épreuve partagée : la progression est commune et
 *   les textes révélés sont publiés au groupe (`epreuve.indices`).
 * - `tirage` (#345) : `{ lots, propositions?, distinct? }`. `lots` : pointeur vers une liste d'entiers ≥ 1, ou la liste.
 *   Au démarrage, le serveur tire au hasard, sans remise, autant d'éléments que la somme des lots (`tirer()`) et les
 *   publie par lot (`epreuve.lots = [{ elements: [rangs] }]`) ; seuls ces éléments sont joués (`total` = la somme),
 *   les autres sont inconnus de la partie. `propositions: true` (comparateur `egalite`) : chaque lot publie aussi les
 *   bonnes réponses de ses éléments, mélangées à part (`propositions`), sans dire laquelle va avec quel élément.
 *   `distinct` : deux éléments d'un même lot n'ont jamais la même bonne réponse (`true`), ou la même valeur du champ
 *   nommé (texte). Tirage impossible (lots invalides, pas assez d'éléments, réponses distinctes introuvables) : la
 *   partie ne démarre pas.
 * - `passer` (#345) : `true` permet de **passer** des éléments (`passer()`) : ils sont réglés sans point, comptés à
 *   part (`epreuve.passes` dans une épreuve partagée, sinon `passes` du joueur), et ne font jamais gagner le groupe.
 *
 * ## Modes
 * - **course** : chaque élément trouvé vaut +1 au joueur ; à la fin, le meilleur score gagne (égalité : pas de
 *   gagnant). Sans partage, le premier qui trouve tous les éléments termine la partie ;
 * - **cooperatif** : tout trouvé avant l'échéance → `gagne`, sinon `perdu`.
 *
 * Fin : tout est réglé (partage : tous les éléments trouvés ou passés ; sinon : chaque joueur a réglé tous ses éléments), ou
 * l'échéance (heure absolue du serveur, ms) est passée : plus rien n'est accepté après.
 *
 * État ajouté à la partie : `epreuve = { cle, total, mode, partage, essais, echeance, resolus, fin, resultat,
 * gagnant }` (`resolus` : éléments trouvés par le groupe, partage seulement, avec `participants` pour un élément
 * conjoint, #283), plus `requiert` (rang → rangs requis)
 * s'il y a des dépendances, `conjoint` (`{ fenetre, delai, joueurs: rang → joueurs requis }`) et `attentes` (rang →
 * activations `[{ joueur, a }]` encore dans la fenêtre) s'il y a des éléments conjoints ; et, par joueur, `score`, `erreurs`, `indices`, `resolus` (rangs des éléments réglés par
 * le joueur), `essais` (réponses fausses par élément visé), `indicesVus` (rang → indices texte révélés au joueur,
 * s'il en a demandé). Indices d'équipe : `epreuve.indices` (rang → `[{ texte, joueur, a }]`). Tirage (#345) :
 * `epreuve.lots` (`[{ elements, propositions? }]`) ; `passer` : `epreuve.passer = true` et `epreuve.passes` (rang →
 * `{ joueur, a, revele }`, épreuve partagée) ou `passes` du joueur (rangs). L'état publié ajoute à chaque joueur ses `verrouilles`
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
        $schemaElement = null; // schéma des éléments d'une liste non secrète (pour savoir quels champs sont secrets)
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
                    $schemaElement = $noeud['schema']['items'];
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
                'conjoint' => self::reglesConjoint($elements, $regles['conjoint'] ?? null),
                'indices' => self::indicesTexte($elements, $schemaElement, $regles['indices'] ?? null),
                'tirage' => self::reglesTirage($regles['tirage'] ?? null, $lire),
                'passer' => true === ($regles['passer'] ?? false),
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

    /**
     * Règles des éléments conjoints (#258) : `{ fenetre, delai, joueurs: rang → joueurs requis }`, ou null si l'option
     * est absente ou invalide.
     *
     * @param list<array{element: mixed}> $elements
     *
     * @return array{fenetre: int, delai: int, joueurs: array<int, int>}|null
     */
    public static function reglesConjoint(array $elements, mixed $option): ?array
    {
        if (!\is_array($option)) {
            return null;
        }
        $requis = $option['joueurs'] ?? null;
        $fenetre = $option['fenetre'] ?? null;
        if (!\is_int($requis) || $requis < 2 || !\is_int($fenetre) || $fenetre <= 0) {
            return null;
        }
        $delai = \is_int($option['delai'] ?? null) && $option['delai'] >= 0 ? min($option['delai'], $fenetre) : min(1000, intdiv($fenetre, 2));
        $champ = \is_string($option['champ'] ?? null) && '' !== $option['champ'] ? $option['champ'] : null;
        $joueurs = [];
        foreach ($elements as $i => $e) {
            $marque = null === $champ ? true : (\is_array($e['element']) ? ($e['element'][$champ] ?? null) : null);
            if (true === $marque) {
                $joueurs[$i] = $requis;
            } elseif (\is_int($marque) && $marque >= 2) {
                $joueurs[$i] = $marque;
            }
        }

        return [] === $joueurs ? null : ['fenetre' => $fenetre, 'delai' => $delai, 'joueurs' => $joueurs];
    }

    /**
     * Indices texte des éléments (#259) : `{ equipe, textes: rang → textes }`, ou null si aucun élément n'en a. Les
     * textes viennent d'un champ secret (tout le secret, ou champ `x-navinum.secret` des éléments d'une liste publique) ;
     * ils sont relus dans la configuration à chaque demande, jamais gardés dans l'état de la partie avant d'être révélés.
     *
     * @param list<array{element: mixed}> $elements
     * @param array|null                  $schemaElement schéma des éléments d'une liste publique ; null : le secret
     *                                                   est la liste elle-même
     *
     * @return array{equipe: bool, textes: array<int, list<string>>}|null
     */
    public static function indicesTexte(array $elements, ?array $schemaElement, mixed $option): ?array
    {
        $champ = \is_string($option) && '' !== $option ? $option : (\is_array($option) && \is_string($option['champ'] ?? null) && '' !== $option['champ'] ? $option['champ'] : 'indices');
        if (null !== $schemaElement && !ConfigSchema::estSecret(\is_array($schemaElement['properties'][$champ] ?? null) ? $schemaElement['properties'][$champ] : [])) {
            return null; // liste publique : un champ d'indices non secret serait déjà visible de tous
        }
        $textes = [];
        foreach ($elements as $i => $e) {
            $liste = \is_array($e['element']) ? ($e['element'][$champ] ?? null) : null;
            if (\is_array($liste)) {
                $liste = array_values(array_filter($liste, static fn (mixed $t): bool => \is_string($t) && '' !== trim($t)));
                if ([] !== $liste) {
                    $textes[$i] = $liste;
                }
            }
        }

        return [] === $textes ? null : ['equipe' => \is_array($option) && true === ($option['equipe'] ?? false), 'textes' => $textes];
    }

    /**
     * Règles du tirage (#345), ou null sans tirage. `lots` est lu dans la configuration s'il est un pointeur ; il est
     * contrôlé au tirage (`tirer()`).
     *
     * @param callable(mixed, string): mixed $lire
     *
     * @return array{lots: mixed, propositions: bool, distinct: bool|string}|null
     */
    private static function reglesTirage(mixed $option, callable $lire): ?array
    {
        if (!\is_array($option)) {
            return null;
        }
        $lots = $option['lots'] ?? null;
        $distinct = $option['distinct'] ?? false;

        return [
            'lots' => \is_string($lots) ? $lire($lots, '') : $lots,
            'propositions' => true === ($option['propositions'] ?? false),
            'distinct' => true === $distinct || (\is_string($distinct) && '' !== $distinct) ? $distinct : false,
        ];
    }

    /**
     * Tire les éléments joués (#345) : autant que la somme des lots, au hasard et sans remise, répartis en lots dans un
     * ordre tiré lui aussi. Avec `propositions`, chaque lot porte les bonnes réponses de ses éléments, mélangées à part.
     * Avec `distinct`, aucun lot ne contient deux éléments de même bonne réponse (ou de même valeur du champ nommé) :
     * la répartition est cherchée par chemins augmentants (`placer()`), elle échoue seulement si elle est impossible.
     * Null : lots invalides (liste d'entiers ≥ 1), pas assez d'éléments, propositions sans réponse lisible (comparateur
     * autre que `egalite`) ou réponses distinctes impossibles.
     *
     * @param list<array{schema: array, valeur: mixed, element: mixed}>     $elements
     * @param array{lots: mixed, propositions: bool, distinct: bool|string} $tirage
     *
     * @return list<array{elements: list<int>, propositions?: list<mixed>}>|null
     */
    public static function tirer(array $elements, array $tirage, ?Randomizer $hasard = null): ?array
    {
        $hasard ??= new Randomizer();
        $tailles = $tirage['lots'];
        if (!\is_array($tailles) || [] === $tailles || !array_is_list($tailles)) {
            return null;
        }
        foreach ($tailles as $taille) {
            if (!\is_int($taille) || $taille < 1) {
                return null;
            }
        }
        if (array_sum($tailles) > \count($elements)) {
            return null;
        }
        $reponses = array_map(self::bonneReponse(...), $elements);
        if ($tirage['propositions'] && \in_array(null, $reponses, true)) {
            return null;
        }

        if (false === $tirage['distinct']) {
            $ordre = $hasard->shuffleArray(array_keys($elements));
            $rangs = [];
            foreach ($tailles as $taille) {
                $rangs[] = array_splice($ordre, 0, $taille);
            }
        } else {
            $champ = $tirage['distinct'];
            $couleurs = [];
            foreach ($elements as $i => $e) {
                $valeur = true === $champ ? ($reponses[$i] ?? $e['valeur']) : (\is_array($e['element']) ? ($e['element'][$champ] ?? null) : null);
                // Sans valeur pour le champ : l'élément ne ressemble à aucun autre
                $couleurs[$i] = null === $valeur ? "#$i" : 'v:'.Verification::normaliser($valeur);
            }
            $rangs = self::repartir($couleurs, $tailles, $hasard);
            if (null === $rangs) {
                return null;
            }
        }

        $lots = [];
        foreach ($rangs as $lot) {
            $lot = $hasard->shuffleArray($lot);
            $lots[] = ['elements' => $lot] + ($tirage['propositions']
                ? ['propositions' => $hasard->shuffleArray(array_map(static fn (int $i): mixed => $reponses[$i], $lot))]
                : []);
        }

        return $lots;
    }

    /** Bonne réponse lisible d'un élément (comparateur `egalite`, première valeur acceptée), sinon null. */
    private static function bonneReponse(array $element): mixed
    {
        if ('egalite' !== Verification::comparateur($element['schema'])) {
            return null;
        }
        foreach (Verification::elements($element['valeur']) as $valeur) {
            if (\is_scalar($valeur)) {
                return $valeur;
            }
        }

        return null;
    }

    /**
     * Répartition sans deux éléments de même couleur dans un lot : chaque élément, pris au hasard, entre dans un lot
     * libre pour sa couleur, en déplaçant au besoin d'autres couleurs (chemin augmentant). Un élément qui ne trouve pas
     * de place n'en trouvera pas plus tard : le nombre d'éléments placés est le plus grand possible.
     *
     * @param array<int, string> $couleurs rang → couleur
     * @param list<int>          $tailles
     *
     * @return list<list<int>>|null
     */
    private static function repartir(array $couleurs, array $tailles, Randomizer $hasard): ?array
    {
        $places = array_fill(0, \count($tailles), []); // lot → couleur → true
        $parCouleur = [];
        $besoin = array_sum($tailles);
        $pris = 0;
        foreach ($hasard->shuffleArray(array_keys($couleurs)) as $rang) {
            if ($pris === $besoin) {
                break;
            }
            $vus = [];
            if (self::placer($couleurs[$rang], $places, $tailles, $vus, $hasard)) {
                $parCouleur[$couleurs[$rang]][] = $rang;
                ++$pris;
            }
        }
        if ($pris < $besoin) {
            return null;
        }
        $lots = [];
        foreach ($places as $lot) {
            $lots[] = array_map(static function (string $couleur) use (&$parCouleur): int {
                return array_shift($parCouleur[$couleur]);
            }, array_map('strval', array_keys($lot)));
        }

        return $lots;
    }

    /**
     * Place la couleur `$couleur` dans un lot qui ne l'a pas : un lot non plein, ou un lot plein dont une couleur peut
     * aller ailleurs (récursion ; `$vus` : lots déjà essayés sur ce chemin).
     *
     * @param list<array<string, true>> $places
     * @param list<int>                 $tailles
     * @param array<int, true>          $vus
     */
    private static function placer(string $couleur, array &$places, array $tailles, array &$vus, Randomizer $hasard): bool
    {
        foreach ($hasard->shuffleArray(array_keys($tailles)) as $j) {
            if (isset($vus[$j]) || isset($places[$j][$couleur])) {
                continue;
            }
            $vus[$j] = true;
            if (\count($places[$j]) < $tailles[$j]) {
                $places[$j][$couleur] = true;

                return true;
            }
            foreach (array_keys($places[$j]) as $autre) {
                if (self::placer((string) $autre, $places, $tailles, $vus, $hasard)) {
                    unset($places[$j][$autre]);
                    $places[$j][$couleur] = true;

                    return true;
                }
            }
        }

        return false;
    }

    /** Rangs des éléments joués (#345, tirage), ou null : tous les éléments de l'épreuve. @return list<int>|null */
    public static function joues(array $session): ?array
    {
        $lots = $session['epreuve']['lots'] ?? null;
        if (!\is_array($lots)) {
            return null;
        }

        $joues = [];
        foreach ($lots as $lot) {
            foreach ((array) ($lot['elements'] ?? []) as $rang) {
                $joues[] = (int) $rang;
            }
        }

        return $joues;
    }

    /**
     * Lots (#345, tirage) dont tous les éléments sont trouvés par le groupe (épreuve partagée), et parmi eux ceux sans
     * aucune réponse fausse (#348, `epreuve.erreurs` : rang → nombre). Un élément passé n'est pas trouvé. Null sans
     * tirage ou sans partage (les lots n'y sont pas communs au groupe).
     *
     * @return array{trouves: int, sansErreur: int}|null
     */
    public static function lotsTrouves(array $session): ?array
    {
        $epreuve = $session['epreuve'] ?? null;
        if (!\is_array($epreuve) || !\is_array($epreuve['lots'] ?? null) || !($epreuve['partage'] ?? false)) {
            return null;
        }
        $resolus = array_map('intval', array_keys((array) ($epreuve['resolus'] ?? [])));
        $erreurs = (array) ($epreuve['erreurs'] ?? []);
        $trouves = 0;
        $sansErreur = 0;
        foreach ($epreuve['lots'] as $lot) {
            $elements = array_map('intval', (array) ($lot['elements'] ?? []));
            if ([] === $elements || [] !== array_diff($elements, $resolus)) {
                continue;
            }
            ++$trouves;
            $fautes = array_sum(array_map(static fn (int $rang): int => (int) ($erreurs[(string) $rang] ?? 0), $elements));
            $sansErreur += 0 === $fautes ? 1 : 0;
        }

        return ['trouves' => $trouves, 'sansErreur' => $sansErreur];
    }

    /** L'élément `$index` fait-il partie de la partie (tiré, ou tous sans tirage) ? */
    public static function joue(array $session, int $index): bool
    {
        $joues = self::joues($session);

        return null === $joues || \in_array($index, $joues, true);
    }

    /**
     * Indice texte suivant de l'élément `$index` pour ce joueur (#259), compté dans ses `indices`. Progression commune
     * (`epreuve.indices`, publiée) si `$equipe` et l'épreuve est partagée, sinon propre au joueur (`indicesVus`).
     * Null : plus d'indice pour cet élément.
     *
     * @param list<string> $textes
     *
     * @return array{session: array, indice: array{texte: string, rang: int, reste: int, index: int}}|null
     */
    public static function indiceTexte(array $session, int $joueur, int $index, array $textes, bool $equipe, int $maintenant): ?array
    {
        $commun = $equipe && (bool) $session['epreuve']['partage'];
        $cle = (string) $index;
        if ($commun) {
            $reveles = (array) ($session['epreuve']['indices'] ?? []);
            $vus = \count((array) ($reveles[$cle] ?? []));
        } else {
            $parJoueur = (array) ($session['players'][$joueur]['indicesVus'] ?? []);
            $vus = (int) ($parJoueur[$cle] ?? 0);
        }
        if ($vus >= \count($textes)) {
            return null;
        }
        $texte = $textes[$vus];
        if ($commun) {
            $reveles[$cle] = [...(array) ($reveles[$cle] ?? []), ['texte' => $texte, 'joueur' => (string) $session['players'][$joueur]['name'], 'a' => $maintenant]];
            $session['epreuve']['indices'] = (object) $reveles;
        } else {
            $parJoueur[$cle] = $vus + 1;
            $session['players'][$joueur]['indicesVus'] = (object) $parJoueur;
        }

        return [
            'session' => self::compterIndice($session, $joueur),
            'indice' => ['texte' => $texte, 'rang' => $vus + 1, 'reste' => \count($textes) - $vus - 1, 'index' => $index],
        ];
    }

    /**
     * Indice de coopération du joueur `$joueur` (#283), calculé à partir d'actions vérifiables seulement (jamais des
     * clics ni des signaux), dans une partie d'au moins deux joueurs :
     * - +1 par élément réparti (#257) qu'il a **partagé** et qui appartient à un élément de l'épreuve **résolu ensuite**
     *   par le groupe (le pointeur de l'élément réparti est sous celui de l'élément : `<cle>/<rang>/…`) ;
     * - +1 par élément conjoint (#258) résolu auquel il a **participé**, avec au moins un autre joueur.
     * Déduit de l'état à chaque publication : rien à écrire, rien à recalculer après un retour (#276).
     */
    public static function cooperation(array $session, int $joueur): int
    {
        $joueurs = $session['players'] ?? [];
        $nom = $joueurs[$joueur]['name'] ?? null;
        if (!\is_string($nom) || \count($joueurs) < 2 || !isset($session['epreuve'])) {
            return 0;
        }
        $cle = rtrim((string) ($session['epreuve']['cle'] ?? ''), '/');
        $partages = (array) ($session['repartition']['partages'] ?? []);
        $points = 0;
        foreach ((array) ($session['epreuve']['resolus'] ?? []) as $rang => $resolution) {
            $resolution = (array) $resolution;
            $participants = array_values(array_unique(array_filter((array) ($resolution['participants'] ?? []), 'is_string')));
            if (\count($participants) >= 2 && \in_array($nom, $participants, true)) {
                ++$points;
            }
            $prefixe = "$cle/$rang/";
            foreach ($partages as $pointeur => $partage) {
                $partage = (array) $partage;
                if (str_starts_with((string) $pointeur, $prefixe) && ($partage['joueur'] ?? null) === $nom
                    && (int) ($partage['a'] ?? \PHP_INT_MAX) <= (int) ($resolution['a'] ?? 0)) {
                    ++$points;
                }
            }
        }

        return $points;
    }

    /**
     * Garde les joueurs qui ont activé un élément conjoint (#258) dans sa résolution (`participants`, noms sans
     * doublon) : les activations en attente sont effacées quand l'élément est trouvé, l'indice de coopération (#283)
     * en a besoin ensuite. Élément non résolu pour le groupe : rien ne change.
     *
     * @param list<string> $noms
     */
    public static function noterParticipants(array $session, int $index, array $noms): array
    {
        $resolus = (array) ($session['epreuve']['resolus'] ?? []);
        if (!isset($resolus[(string) $index])) {
            return $session;
        }
        $resolution = (array) $resolus[(string) $index];
        $resolution['participants'] = array_values(array_unique(array_filter($noms, 'is_string')));
        $resolus[(string) $index] = $resolution;
        $session['epreuve']['resolus'] = $resolus;

        return $session;
    }

    /** Nombre de joueurs requis pour l'élément `$index` s'il est conjoint, sinon null. */
    public static function requisConjoint(array $session, int $index): ?int
    {
        $requis = ((array) ($session['epreuve']['conjoint']['joueurs'] ?? []))[(string) $index] ?? null;

        return \is_int($requis) ? $requis : null;
    }

    /**
     * Activation d'un élément conjoint par un joueur qui a donné la bonne réponse (#258). Les activations sorties de la
     * fenêtre sont oubliées ; celle du joueur compte s'il n'en a pas déjà une dans la fenêtre, ou, quand le groupe est
     * plus petit que le nombre requis, si la sienne la plus récente date d'au moins `delai` ms. `complet` : assez
     * d'activations, l'élément peut être trouvé (`jouer()`), ses activations sont effacées.
     *
     * @return array{session: array, complet: bool, attente: array{index: int, joueur: string, prets: int, requis: int, joueurs: list<string>, compte: bool, expire: ?int}}
     */
    public static function activer(array $session, int $joueur, int $index, int $maintenant): array
    {
        $requis = self::requisConjoint($session, $index) ?? 1;
        $fenetre = (int) $session['epreuve']['conjoint']['fenetre'];
        $delai = (int) $session['epreuve']['conjoint']['delai'];
        $attentes = (array) ($session['epreuve']['attentes'] ?? []);
        $liste = array_values(array_filter((array) ($attentes[(string) $index] ?? []), static fn (mixed $a): bool => \is_array($a) && $maintenant - (int) $a['a'] <= $fenetre));
        $miennes = array_filter($liste, static fn (array $a): bool => $a['joueur'] === $joueur);
        $petitGroupe = \count(Retour::presents($session)) < $requis; // un joueur parti qui peut revenir (#276) n'est pas là
        $compte = [] === $miennes || ($petitGroupe && $maintenant - max(array_column($miennes, 'a')) >= $delai);
        if ($compte) {
            $liste[] = ['joueur' => $joueur, 'a' => $maintenant];
        }
        $complet = \count($liste) >= $requis;
        if ($complet || [] === $liste) {
            unset($attentes[(string) $index]);
        } else {
            $attentes[(string) $index] = $liste;
        }
        $session['epreuve']['attentes'] = (object) $attentes;
        $noms = array_values(array_unique(array_map(static fn (array $a): string => (string) ($session['players'][$a['joueur']]['name'] ?? ''), $liste)));

        return ['session' => $session, 'complet' => $complet, 'attente' => [
            'index' => $index,
            'joueur' => (string) ($session['players'][$joueur]['name'] ?? ''),
            'prets' => \count($liste),
            'requis' => $requis,
            'joueurs' => $noms,
            'compte' => $compte,
            'expire' => $complet || [] === $liste ? null : (int) min(array_column($liste, 'a')) + $fenetre,
        ]];
    }

    /** Rangs des éléments encore verrouillés pour ce joueur (un prérequis n'est pas réglé). @return list<int> */
    public static function verrouilles(array $session, int $joueur): array
    {
        $verrouilles = [];
        $joues = self::joues($session);
        foreach ((array) ($session['epreuve']['requiert'] ?? []) as $i => $requis) {
            if (null !== $joues && !\in_array((int) $i, $joues, true)) {
                continue; // élément non tiré : hors de la partie (#345)
            }
            foreach ((array) $requis as $rang) {
                // Un prérequis non tiré ne bloque jamais (#345)
                if ((null === $joues || \in_array((int) $rang, $joues, true)) && !self::resolu($session, $joueur, (int) $rang)) {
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

    /**
     * Démarre l'épreuve (la partie passe à `playing` par ailleurs). `$lots` : éléments tirés (#345, `tirer()`), ou null
     * sans tirage.
     *
     * @param list<array{elements: list<int>, propositions?: list<mixed>}>|null $lots
     */
    public static function demarrer(array $session, string $cle, array $regles, int $maintenant, ?array $lots = null): array
    {
        $session['epreuve'] = [
            'cle' => $cle,
            'total' => null === $lots ? $regles['nombre'] : array_sum(array_map(static fn (array $lot): int => \count($lot['elements']), $lots)),
            'mode' => $regles['mode'],
            'partage' => $regles['partage'],
            'essais' => $regles['essais'],
            'echeance' => $regles['duree'] > 0 ? $maintenant + 1000 * $regles['duree'] : null,
            'resolus' => new \stdClass(),
            'fin' => null,
            'resultat' => null,
            'gagnant' => null,
        ];
        if (null !== $lots) {
            $session['epreuve']['lots'] = $lots;
        }
        if (true === ($regles['passer'] ?? false)) {
            $session['epreuve']['passer'] = true;
            $session['epreuve']['passes'] = new \stdClass();
        }
        if ([] !== ($regles['requiert'] ?? [])) {
            // Clés en texte : l'objet JSON garde les rangs (une liste se renumérote)
            $session['epreuve']['requiert'] = (object) array_combine(array_map('strval', array_keys($regles['requiert'])), array_values($regles['requiert']));
        }
        if (null !== ($regles['conjoint'] ?? null)) {
            $conjoint = $regles['conjoint'];
            $conjoint['joueurs'] = (object) array_combine(array_map('strval', array_keys($conjoint['joueurs'])), array_values($conjoint['joueurs']));
            $session['epreuve']['conjoint'] = $conjoint;
            $session['epreuve']['attentes'] = new \stdClass();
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
            || isset(((array) ($session['epreuve']['passes'] ?? []))[(string) $index])
            || \in_array($index, $session['players'][$joueur]['resolus'] ?? [], true);
    }

    /** Rangs des éléments réglés pour ce joueur. @return list<int> */
    public static function resolus(array $session, int $joueur): array
    {
        $groupe = array_map('intval', [...array_keys((array) ($session['epreuve']['resolus'] ?? [])), ...array_keys((array) ($session['epreuve']['passes'] ?? []))]);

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
            if (null !== $cible && isset($session['epreuve']['lots'])) {
                // Tirage par lots (#345) : erreurs aussi comptées par élément, pour les lots sans erreur (#348)
                $erreurs = (array) ($session['epreuve']['erreurs'] ?? []);
                $erreurs[(string) $cible] = ($erreurs[(string) $cible] ?? 0) + 1;
                $session['epreuve']['erreurs'] = (object) $erreurs;
            }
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

    /**
     * Le joueur passe des éléments (#345, règle `passer`) : réglés sans point. Épreuve partagée : pour tout le groupe
     * (`epreuve.passes`, rang → `{ joueur, a, revele }`) ; sinon pour le joueur seul (ses `resolus` et ses `passes`).
     * Les éléments déjà réglés pour le joueur sont ignorés ; les activations conjointes en attente sont effacées.
     *
     * @param list<int>                 $rangs
     * @param array<int, array<string, mixed>> $reveles rang → champs publics de l'élément (`x-navinum.revele`)
     *
     * @return array{session: array, passes: list<int>} `passes` : éléments réglés par cet appel
     */
    public static function passer(array $session, int $joueur, array $rangs, array $reveles, int $maintenant): array
    {
        $passes = [];
        foreach (array_values(array_unique($rangs)) as $rang) {
            if (self::resolu($session, $joueur, $rang)) {
                continue;
            }
            $passes[] = $rang;
            if ($session['epreuve']['partage']) {
                $groupe = (array) ($session['epreuve']['passes'] ?? []);
                $groupe[(string) $rang] = ['joueur' => $session['players'][$joueur]['name'], 'a' => $maintenant, 'revele' => (object) ($reveles[$rang] ?? [])];
                $session['epreuve']['passes'] = $groupe;
            } else {
                $session['players'][$joueur]['resolus'][] = $rang;
                $session['players'][$joueur]['passes'] = [...($session['players'][$joueur]['passes'] ?? []), $rang];
            }
            if (isset($session['epreuve']['attentes'])) {
                $attentes = (array) $session['epreuve']['attentes'];
                unset($attentes[(string) $rang]);
                $session['epreuve']['attentes'] = (object) $attentes;
            }
        }
        if ([] !== $passes && self::fini($session)) {
            $session = self::terminer($session, $maintenant);
        }

        return ['session' => $session, 'passes' => $passes];
    }

    public static function compterIndice(array $session, int $joueur): array
    {
        ++$session['players'][$joueur]['indices'];

        return $session;
    }

    /** Tout est-il réglé ? Partage : tout trouvé ou passé ; sinon chaque joueur a tout réglé, ou (course) un joueur a tout trouvé. */
    private static function fini(array $session): bool
    {
        $epreuve = $session['epreuve'];
        if ($epreuve['partage']) {
            return \count((array) $epreuve['resolus']) + \count((array) ($epreuve['passes'] ?? [])) >= $epreuve['total'];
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
