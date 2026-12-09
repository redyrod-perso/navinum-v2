<?php

namespace App\Partie\Epreuve;

/** Indice de coopération des joueurs (#283), déduit de l'état de l'épreuve (`Regles`). */
final class Cooperation
{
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
}
