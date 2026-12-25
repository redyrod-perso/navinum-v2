<?php

namespace App\Repository;

use App\Entity\Interactif;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Uid\Uuid;

class InteractifRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Interactif::class);
    }

    /**
     * Cet interactif existe-t-il ? Sans charger sa fiche : schéma et réglages pèsent jusqu'à plusieurs centaines de Ko, et
     * l'API des parties le vérifie à chaque appel (#609).
     */
    public function existe(Uuid $id): bool
    {
        return false !== $this->getEntityManager()->getConnection()->fetchOne('SELECT 1 FROM interactif WHERE id = ?', [$id->toRfc4122()]);
    }
}

