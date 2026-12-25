<?php

namespace App\Portail;

use App\Entity\Exposition;
use Doctrine\Bundle\DoctrineBundle\Attribute\AsDoctrineListener;
use Doctrine\ORM\Event\PrePersistEventArgs;
use Doctrine\ORM\Event\PreUpdateEventArgs;
use Doctrine\ORM\Events;

/**
 * Exposition enregistrée sans mode (API, jeu de données) : elle prend celui du portail (#313). Le changer ensuite dans les
 * réglages ne change pas les expositions existantes.
 */
#[AsDoctrineListener(event: Events::prePersist)]
#[AsDoctrineListener(event: Events::preUpdate)]
final class ModeDesExpositions
{
    public function __construct(private readonly Reglages $reglages)
    {
    }

    public function prePersist(PrePersistEventArgs $args): void
    {
        $exposition = $args->getObject();
        if ($exposition instanceof Exposition && null === $exposition->getMode()) {
            $exposition->setMode($this->reglages->lire()->getMode());
        }
    }

    /** Mode vidé par l'API. */
    public function preUpdate(PreUpdateEventArgs $args): void
    {
        $exposition = $args->getObject();
        if ($exposition instanceof Exposition && $args->hasChangedField('mode') && null === $args->getNewValue('mode')) {
            $exposition->setMode($this->reglages->lire()->getMode());
            $args->setNewValue('mode', $exposition->getMode());
        }
    }
}
