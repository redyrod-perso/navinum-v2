<?php

namespace App\Portail;

use App\Entity\Poste;

/** Ce que le gabarit d'une exposition (`portail/exposition.html.twig`, ou `carte.html.twig`, #876) attend en plus du catalogue : portail, et aperçu de l'admin (#819). */
final class PageExposition
{
    /**
     * @param array<string, mixed> $exposition une exposition du catalogue
     *
     * @return array<string, mixed> avec `etapeIds`, et `nomme` pour chaque parcours
     */
    public static function completer(array $exposition): array
    {
        foreach ($exposition['parcours'] as &$parcours) {
            $parcours['nomme'] = self::nomme($parcours);
        }
        unset($parcours);
        $exposition['etapeIds'] = self::etapeIds($exposition);

        return $exposition;
    }

    /** Gabarit de la page : en carte (#876) ou en chemin. `$carte` : {@see Cartes::page()} */
    public static function gabarit(?array $carte): string
    {
        return null === $carte ? 'portail/exposition.html.twig' : 'portail/carte.html.twig';
    }

    /**
     * @param array<string, mixed> $exposition
     *
     * @return list<string>
     */
    public static function etapeIds(array $exposition): array
    {
        return array_merge(...array_map(static fn ($p) => array_column($p['etapes'], 'id'), $exposition['parcours']) ?: [[]]);
    }

    /**
     * Index des étapes pour les gabarits et les contrôleurs : le bouton « Reprendre » et la présentation d'un jeu en ont
     * besoin sans nouvel appel ({@see Portail::presentation()}). `parcours` est null s'il porte le nom de son seul jeu.
     *
     * @param list<array<string, mixed>> $expositions
     * @param Poste|null                 $poste       l'écran du musée réglé sur un jeu l'ouvre toujours (#818)
     *
     * @return array<string, array<string, mixed>>
     */
    public static function index(array $expositions, ?Poste $poste = null): array
    {
        $index = [];
        $duPoste = $poste?->getEtapeOuverte()?->getId()->toRfc4122();
        foreach ($expositions as $e) {
            foreach ($e['parcours'] as $p) {
                foreach ($p['etapes'] as $etape) {
                    $index[$etape['id']] = ['successif' => $p['successif']] + Portail::presentation($etape['id'] === $duPoste ? ['apres' => []] + $etape : $etape, self::nomme($p) ? $p['libelle'] : null);
                }
            }
        }

        return $index;
    }

    /**
     * Faux pour un seul jeu, du même nom que son parcours : ce nom n'est pas montré deux fois.
     *
     * @param array<string, mixed> $parcours
     */
    private static function nomme(array $parcours): bool
    {
        return 1 !== \count($parcours['etapes'])
            || mb_strtolower(trim($parcours['libelle'])) !== mb_strtolower(trim($parcours['etapes'][0]['titre']));
    }
}
