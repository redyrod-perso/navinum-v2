<?php

namespace App\Admin;

use Twig\Attribute\AsTwigFunction;

/**
 * Numéros de page des listes de l'admin (#227) : la première, la dernière et quelques pages autour de la page
 * courante, avec une ellipse (null) entre deux numéros éloignés. 3 736 parcours ne donnent plus 125 liens, mais 9 au
 * plus.
 */
final class Pagination
{
    /**
     * @param int $fenetre pages affichées de chaque côté de la page courante
     *
     * @return list<int|null> numéros dans l'ordre ; null : ellipse
     */
    #[AsTwigFunction('pagination_admin')]
    public static function numeros(int $page, int $pages, int $fenetre = 2): array
    {
        if ($pages <= 1) {
            return [];
        }
        $page = max(1, min($page, $pages));
        $numeros = [];
        $precedent = 0;
        foreach (array_unique([1, ...range(max(1, $page - $fenetre), min($pages, $page + $fenetre)), $pages]) as $p) {
            if ($p - $precedent === 2) {
                $numeros[] = $p - 1; // un seul numéro manquant : affiché plutôt qu'une ellipse
            } elseif ($p - $precedent > 2) {
                $numeros[] = null;
            }
            $numeros[] = $p;
            $precedent = $p;
        }

        return $numeros;
    }
}
