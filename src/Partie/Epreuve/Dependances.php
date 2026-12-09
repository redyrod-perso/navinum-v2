<?php

namespace App\Partie\Epreuve;

/**
 * Prérequis entre éléments (#256), règle `requiert` de l'épreuve (`Regles`) : nom du champ de chaque élément qui
 * liste les éléments à régler avant lui (`true` : champ `requiert`) ; chaque entrée est l'identifiant d'un élément
 * (champ `identifiant`, défaut `id`) ou son rang. Un élément dont un prérequis n'est pas réglé pour le joueur est
 * **verrouillé** : le vérifier est refusé (409 `VERROUILLE`), une réponse sans élément visé ne le désigne jamais,
 * aucun indice n'est donné pour lui. Entrées inconnues, hors des éléments joués ou formant un cycle : ignorées (jamais
 * de blocage définitif). Un prérequis réglé sans être trouvé (essais épuisés) compte comme réglé.
 */
final class Dependances
{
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
        $joues = Tirage::joues($session);
        foreach ((array) ($session['epreuve']['requiert'] ?? []) as $i => $requis) {
            if (null !== $joues && !\in_array((int) $i, $joues, true)) {
                continue; // élément non tiré : hors de la partie (#345)
            }
            foreach ((array) $requis as $rang) {
                // Un prérequis non tiré ne bloque jamais (#345)
                if ((null === $joues || \in_array((int) $rang, $joues, true)) && !Verdict::resolu($session, $joueur, (int) $rang)) {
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
}
