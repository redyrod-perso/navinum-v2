<?php

namespace App\Repository;

use App\Entity\Rfid;
use App\Entity\RfidGroupe;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

class RfidRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Rfid::class);
    }

    /**
     * Remet à zéro en une requête les badges prêtés à des visiteurs, d'un groupe ou tous : jamais ceux du personnel ni
     * ceux marqués à garder (mêmes règles que {@see Rfid::isReinitialisable()}).
     *
     * @param \DateTimeImmutable|null $avant seulement les badges attribués avant cette date
     *
     * @return int nombre de badges remis à zéro
     */
    public function remettreAZero(?RfidGroupe $groupe = null, ?\DateTimeImmutable $avant = null): int
    {
        $qb = $this->getEntityManager()->createQueryBuilder()->update(Rfid::class, 'r')
            ->set('r.visiteur', 'NULL')->set('r.identifiantHash', 'NULL')->set('r.attribueAt', 'NULL')
            ->set('r.updatedAt', ':maintenant')->setParameter('maintenant', new \DateTimeImmutable(), 'datetime_immutable')
            ->where('r.visiteur IS NOT NULL AND r.isResettable = true AND r.type = :type')
            ->setParameter('type', Rfid::TYPE_VISITEUR);
        if (null !== $groupe) {
            $qb->andWhere('r.groupe = :groupe')->setParameter('groupe', $groupe->getId(), 'uuid');
        }
        if (null !== $avant) {
            $qb->andWhere('r.attribueAt < :avant')->setParameter('avant', $avant, 'datetime_immutable');
        }

        return (int) $qb->getQuery()->execute();
    }
}
