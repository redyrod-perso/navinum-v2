<?php

namespace App\Repository;

use App\Entity\Exposition;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

class ExpositionRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Exposition::class);
    }

    /** Condition DQL : l'exposition de cet alias a au moins un jeu ({@see Exposition::aDesJeux()}, #775). */
    public static function avecJeu(string $alias): string
    {
        return 'EXISTS (SELECT 1 FROM '.ParcoursInteractif::class.' jeu JOIN jeu.parcours jeu_p JOIN jeu_p.expositions jeu_e WHERE jeu_e.id = '.$alias.'.id)';
    }

    /** Condition DQL : exposition montrée aux visiteurs, si elle n'est pas terminée ({@see Exposition::estDansLePortail()}). */
    public static function montree(string $alias): string
    {
        return $alias.'.enPreparation = false AND '.self::avecJeu($alias);
    }

    /**
     * Expositions du parcours qui ne peuvent pas le recevoir (#598) : elles ont déjà en base le nombre maximal de
     * parcours, sans celui-ci. Une exposition dont il fait déjà partie n'est jamais « pleine » pour lui, même si elle
     * dépasse le maximum (données antérieures à la règle).
     *
     * @return list<Exposition>
     */
    public function pleinesPour(Parcours $parcours): array
    {
        $ids = $parcours->getExpositions()->map(static fn (Exposition $e) => $e->getId()->toRfc4122())->getValues();
        if ([] === $ids) {
            return [];
        }

        return $this->createQueryBuilder('e')
            ->where('e.id IN (:ids)')->setParameter('ids', $ids)
            ->andWhere('SIZE(e.parcours) >= :max AND (e.affichage <> :carte OR SIZE(e.parcours) >= :maxCarte)')
            ->setParameter('max', Exposition::PARCOURS_MAX)->setParameter('carte', Exposition::CARTE)->setParameter('maxCarte', Exposition::PARCOURS_MAX_CARTE)
            ->andWhere(':parcours NOT MEMBER OF e.parcours')->setParameter('parcours', $parcours->getId(), 'uuid')
            ->orderBy('e.libelle', \SortDirection::Ascending)
            ->getQuery()->getResult();
    }

    /**
     * Expositions qui ont au moins `$minimum` parcours en base.
     *
     * @return array<string, int> nombre de parcours par identifiant
     */
    public function nombresDeParcours(int $minimum): array
    {
        $lignes = $this->createQueryBuilder('e')->select('e.id AS id', 'COUNT(p.id) AS n')
            ->innerJoin('e.parcours', 'p')->groupBy('e.id')->having('COUNT(p.id) >= :minimum')->setParameter('minimum', $minimum)
            ->getQuery()->getArrayResult();

        return array_column(array_map(static fn (array $l) => [(string) $l['id'], (int) $l['n']], $lignes), 1, 0);
    }
}

