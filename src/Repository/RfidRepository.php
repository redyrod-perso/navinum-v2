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
     * Remet à zéro en lot les badges prêtés à des visiteurs, d'un groupe ou tous : jamais ceux du personnel ni
     * ceux marqués à garder (mêmes règles que {@see Rfid::isReinitialisable()}).
     *
     * @param \DateTimeImmutable|null $avant seulement les badges attribués avant cette date
     *
     * @return list<string> identifiants des joueurs dont le badge est remis à zéro (un par badge)
     */
    public function remettreAZero(?RfidGroupe $groupe = null, ?\DateTimeImmutable $avant = null): array
    {
        $qb = $this->getEntityManager()->createQueryBuilder()->select('IDENTITY(r.visiteur) AS joueur')->from(Rfid::class, 'r')
            ->where('r.visiteur IS NOT NULL AND r.isResettable = true AND r.type = :type')
            ->setParameter('type', Rfid::TYPE_VISITEUR);
        if (null !== $groupe) {
            $qb->andWhere('r.groupe = :groupe')->setParameter('groupe', $groupe->getId(), 'uuid');
        }
        if (null !== $avant) {
            $qb->andWhere('r.attribueAt < :avant')->setParameter('avant', $avant, 'datetime_immutable');
        }
        $joueurs = array_map(strval(...), $qb->getQuery()->getSingleColumnResult());
        if ([] !== $joueurs) {
            $this->getEntityManager()->createQueryBuilder()->update(Rfid::class, 'r')
                ->set('r.visiteur', 'NULL')->set('r.identifiantHash', 'NULL')->set('r.attribueAt', 'NULL')
                ->set('r.updatedAt', ':maintenant')->setParameter('maintenant', new \DateTimeImmutable(), 'datetime_immutable')
                ->where('r.visiteur IN (:joueurs)')->setParameter('joueurs', $joueurs)->getQuery()->execute();
        }

        return $joueurs;
    }

    /** Numéro du prochain repère « Badge N ». */
    public function prochainRepere(): int
    {
        return 1 + (int) $this->getEntityManager()->getConnection()->fetchOne("SELECT MAX(CAST(SUBSTRING(libelle FROM '^Badge ([0-9]{1,6})$') AS INTEGER)) FROM rfid");
    }
}
