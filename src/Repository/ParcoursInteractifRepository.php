<?php

namespace App\Repository;

use App\Entity\Exposition;
use App\Entity\ParcoursInteractif;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Uid\Uuid;

/**
 * @extends ServiceEntityRepository<ParcoursInteractif>
 */
class ParcoursInteractifRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, ParcoursInteractif::class);
    }

    /**
     * Parmi ces étapes, celles qui ne sont que dans des expositions en préparation (#818, {@see \App\Entity\Parcours::estEnPreparation()}).
     *
     * @param list<string> $ids
     *
     * @return array<string, true> par identifiant
     */
    public function enPreparation(array $ids): array
    {
        $ids = array_values(array_unique(array_filter($ids, Uuid::isValid(...))));
        if ([] === $ids) {
            return [];
        }
        $lignes = $this->createQueryBuilder('pi')->select('pi.id')->join('pi.parcours', 'p')->join('p.expositions', 'cachee')
            ->where('pi.id IN (:ids)')->setParameter('ids', $ids)->andWhere('cachee.enPreparation = true')
            ->andWhere('NOT EXISTS (SELECT 1 FROM '.Exposition::class.' montree JOIN montree.parcours mp WHERE mp.id = p.id AND montree.enPreparation = false)')
            ->getQuery()->getArrayResult();

        return array_fill_keys(array_map(static fn (array $l): string => (string) $l['id'], $lignes), true);
    }
}
