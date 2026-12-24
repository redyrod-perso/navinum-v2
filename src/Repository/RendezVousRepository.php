<?php

namespace App\Repository;

use App\Entity\RendezVous;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<RendezVous> */
class RendezVousRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, RendezVous::class);
    }

    /**
     * Réserve l'ouverture de la partie du rendez-vous à cette heure : vrai une seule fois par heure, même si deux tâches
     * passent en même temps (une seule requête, la base tranche).
     */
    public function reserver(RendezVous $rendezVous, \DateTimeImmutable $heure): bool
    {
        return 1 === $this->getEntityManager()->getConnection()->executeStatement(
            'UPDATE rendez_vous SET derniere_ouverture = :heure WHERE id = :id AND (derniere_ouverture IS NULL OR derniere_ouverture <> :heure)',
            ['heure' => $heure->setTimezone(new \DateTimeZone(date_default_timezone_get()))->format('Y-m-d H:i:s'), 'id' => $rendezVous->getId()->toRfc4122()],
        );
    }

    /** Oublie la dernière ouverture : sa partie, jamais jouée, a été retirée (rendez-vous modifié). */
    public function oublier(RendezVous $rendezVous): void
    {
        $this->getEntityManager()->getConnection()->executeStatement('UPDATE rendez_vous SET derniere_ouverture = NULL WHERE id = ?', [$rendezVous->getId()->toRfc4122()]);
    }
}
