<?php

namespace App\Partie\Epreuve;

use App\Partie\Verification;
use Random\Randomizer;

/**
 * Tirage des éléments joués (#345), règle `tirage = { lots, propositions?, distinct? }` de l'épreuve (`Regles`).
 * `lots` : pointeur vers une liste d'entiers ≥ 1, ou la liste.
 * Au démarrage, le serveur tire au hasard, sans remise, autant d'éléments que la somme des lots (`tirer()`) et les
 * publie par lot (`epreuve.lots = [{ elements: [rangs] }]`) ; seuls ces éléments sont joués (`total` = la somme),
 * les autres sont inconnus de la partie. `propositions: true` (comparateur `egalite`) : chaque lot publie aussi les
 * bonnes réponses de ses éléments, mélangées à part (`propositions`), sans dire laquelle va avec quel élément.
 * `distinct` : deux éléments d'un même lot n'ont jamais la même bonne réponse (`true`), ou la même valeur du champ
 * nommé (texte). Tirage impossible (lots invalides, pas assez d'éléments, réponses distinctes introuvables) : la
 * partie ne démarre pas. Fin de partie : lots trouvés et lots sans erreur (#348, `lotsTrouves()`).
 */
final class Tirage
{
    /**
     * Règles du tirage (#345), ou null sans tirage. `lots` est lu dans la configuration s'il est un pointeur ; il est
     * contrôlé au tirage (`tirer()`).
     *
     * @param callable(mixed, string): mixed $lire
     *
     * @return array{lots: mixed, propositions: bool, distinct: bool|string}|null
     */
    public static function reglesTirage(mixed $option, callable $lire): ?array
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
}
