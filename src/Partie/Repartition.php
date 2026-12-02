<?php

namespace App\Partie;

use App\Service\ConfigSchema;

/**
 * Informations réparties entre les joueurs d'une partie (#257) : logique pure, commune à tous les jeux.
 *
 * Une liste **secrète** de la configuration déclarée `x-navinum.repartition` (`true`, ou `{ "absence": N }`) est
 * répartie au démarrage : chaque élément est attribué à un joueur (tourniquet dans l'ordre des joueurs ; un seul joueur
 * reçoit tout). Chaque joueur ne reçoit que **sa part** (`part()`), jamais celle d'un autre ; il peut **partager** un
 * élément de sa part, qui devient public dans la partie. Plusieurs listes (ex. une par étape d'une mission) sont
 * réparties ensemble, élément après élément, dans l'ordre de la configuration.
 *
 * Un élément est désigné par son pointeur JSON dans la configuration (`/etapes/2/indices/1`) : son contenu n'est jamais
 * copié dans la partie tant qu'il n'est pas partagé (il est relu dans la configuration à chaque lecture de part).
 *
 * Un joueur parti, ou absent depuis `absence` secondes (défaut ABSENCE, présence du canal temps réel constatée par le
 * serveur), voit ses éléments **redistribués** aux autres : un élément dont plus aucun détenteur n'est là est donné au
 * joueur présent qui en détient le moins (pas de blocage définitif). Un joueur absent qui revient garde sa part.
 *
 * État dans la partie (jamais publié tel quel, voir `publique()`) : `repartition = { attribution: { pointeur: [visiteurs] },
 * partages: { pointeur: { joueur, valeur, a } }, absence, absents: { visiteur: depuis (ms) } }`.
 */
final class Repartition
{
    /** Absence (secondes) au-delà de laquelle la part d'un joueur est redistribuée, sans réglage de l'interactif. */
    public const ABSENCE = 30;

    /**
     * Éléments à répartir de la configuration : pointeur → valeur, dans l'ordre de la configuration, et absence réglée
     * (la plus courte des déclarations). Null si la configuration n'en déclare aucun.
     *
     * @return array{elements: array<string, mixed>, absence: int}|null
     */
    public static function elements(array $schema, mixed $config): ?array
    {
        $elements = [];
        $absence = null;
        self::parcourir($schema, $config, '', $elements, $absence);

        return [] === $elements ? null : ['elements' => $elements, 'absence' => $absence ?? self::ABSENCE];
    }

    private static function parcourir(array $schema, mixed $valeur, string $chemin, array &$elements, ?int &$absence): void
    {
        $declaration = $schema['x-navinum']['repartition'] ?? null;
        if (null !== $declaration && false !== $declaration) {
            // Seulement une liste secrète : une liste publique serait déjà envoyée à tous les joueurs
            if (ConfigSchema::estSecret($schema) && \is_array($valeur) && array_is_list($valeur)) {
                foreach ($valeur as $i => $element) {
                    $elements[$chemin.'/'.$i] = $element;
                }
                $n = \is_array($declaration) && \is_int($declaration['absence'] ?? null) ? max(0, $declaration['absence']) : self::ABSENCE;
                $absence = null === $absence ? $n : min($absence, $n);
            }

            return;
        }
        if (!\is_array($valeur)) {
            return;
        }
        if (array_is_list($valeur)) {
            $items = \is_array($schema['items'] ?? null) ? $schema['items'] : [];
            foreach ($valeur as $i => $v) {
                self::parcourir($items, $v, $chemin.'/'.$i, $elements, $absence);
            }

            return;
        }
        foreach ($schema['properties'] ?? [] as $nom => $sous) {
            if (\is_string($nom) && \is_array($sous) && \array_key_exists($nom, $valeur)) {
                self::parcourir($sous, $valeur[$nom], $chemin.'/'.str_replace(['~', '/'], ['~0', '~1'], $nom), $elements, $absence);
            }
        }
    }

    /**
     * Répartition au démarrage, en tourniquet sur les joueurs (dans leur ordre).
     *
     * @param list<string> $pointeurs
     * @param list<string> $visiteurs
     */
    public static function demarrer(array $pointeurs, array $visiteurs, int $absence): array
    {
        $attribution = [];
        $n = \count($visiteurs);
        foreach (array_values($pointeurs) as $k => $pointeur) {
            $attribution[$pointeur] = 0 === $n ? [] : [$visiteurs[$k % $n]];
        }

        return ['attribution' => $attribution, 'partages' => new \stdClass(), 'absence' => $absence, 'absents' => new \stdClass()];
    }

    /** Pointeurs des éléments de ce joueur, dans l'ordre. @return list<string> */
    public static function pointeurs(array $repartition, string $visiteur): array
    {
        $miens = [];
        foreach ($repartition['attribution'] ?? [] as $pointeur => $detenteurs) {
            if (\in_array($visiteur, (array) $detenteurs, true)) {
                $miens[] = (string) $pointeur;
            }
        }

        return $miens;
    }

    /** Partage un élément : il devient public (contenu compris) dans la partie. */
    public static function partager(array $repartition, string $pointeur, string $joueur, mixed $valeur, int $maintenant): array
    {
        $partages = (array) ($repartition['partages'] ?? []);
        $partages[$pointeur] ??= ['joueur' => $joueur, 'valeur' => $valeur, 'a' => $maintenant];
        $repartition['partages'] = $partages;

        return $repartition;
    }

    /**
     * Joueurs présents constatés : met à jour les absences, et redistribue la part des joueurs partis (absents de
     * `$joueurs`) ou absents depuis `absence` secondes. `$presents` null : présence inconnue (seuls les départs
     * comptent).
     *
     * @param list<string>      $joueurs  visiteurs encore dans la partie, dans leur ordre
     * @param list<string>|null $presents visiteurs connectés au canal de la partie
     *
     * @return array{repartition: array, changes: list<string>} `changes` : visiteurs dont la part a changé
     */
    public static function redistribuer(array $repartition, array $joueurs, ?array $presents, int $maintenant): array
    {
        $absents = (array) ($repartition['absents'] ?? []);
        if (null !== $presents) {
            foreach ($joueurs as $v) {
                if (\in_array($v, $presents, true)) {
                    unset($absents[$v]);
                } else {
                    $absents[$v] ??= $maintenant;
                }
            }
        }
        $absents = array_intersect_key($absents, array_flip($joueurs));
        $repartition['absents'] = (object) $absents;
        $delai = 1000 * (int) ($repartition['absence'] ?? self::ABSENCE);
        $la = array_values(array_filter($joueurs, static fn (string $v): bool => !isset($absents[$v]) || $maintenant - $absents[$v] < $delai));
        if ([] === $la) {
            return ['repartition' => $repartition, 'changes' => []];
        }
        $compte = array_fill_keys($la, 0);
        foreach ($repartition['attribution'] ?? [] as $detenteurs) {
            foreach ((array) $detenteurs as $v) {
                if (isset($compte[$v])) {
                    ++$compte[$v];
                }
            }
        }
        $changes = [];
        foreach ($repartition['attribution'] ?? [] as $pointeur => $detenteurs) {
            $detenteurs = array_values(array_intersect((array) $detenteurs, $joueurs)); // les partis perdent leur part
            if ([] === array_intersect($detenteurs, $la)) {
                $moins = array_keys($compte, min($compte), true)[0]; // le présent qui en détient le moins (ordre des joueurs)
                $detenteurs[] = $moins;
                ++$compte[$moins];
                $changes[] = $moins;
            }
            $repartition['attribution'][$pointeur] = $detenteurs;
        }

        return ['repartition' => $repartition, 'changes' => array_values(array_unique($changes))];
    }

    /**
     * Ce que voient tous les joueurs : nombre d'éléments, délai d'absence (secondes) et éléments partagés ; jamais
     * l'attribution (qui détient quoi).
     */
    public static function publique(array $repartition): array
    {
        $partages = [];
        foreach ((array) ($repartition['partages'] ?? []) as $pointeur => $p) {
            $partages[] = ['element' => (string) $pointeur] + (array) $p;
        }
        usort($partages, static fn (array $a, array $b): int => $a['a'] <=> $b['a']);

        return ['total' => \count($repartition['attribution'] ?? []), 'absence' => (int) ($repartition['absence'] ?? self::ABSENCE), 'partages' => $partages];
    }
}
