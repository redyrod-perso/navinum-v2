<?php

namespace App\Arbre;

use App\Entity\Exposition;
use App\Entity\Organisateur;
use App\Entity\Parcours;
use Doctrine\ORM\QueryBuilder;

/**
 * Ce qu'un compte de l'admin peut voir et changer : tout pour un administrateur ; pour un organisateur, les expositions
 * dont il est l'éditeur ou le diffuseur, et leurs parcours. Un organisateur inconnu (null) ne gère rien.
 */
final readonly class Perimetre
{
    public function __construct(public bool $admin, public ?Organisateur $organisateur = null)
    {
    }

    /** Ajoute la restriction sur un alias d'exposition. */
    public function restreindre(QueryBuilder $qb, string $alias): QueryBuilder
    {
        if ($this->admin) {
            return $qb;
        }
        if (null === $this->organisateur) {
            return $qb->andWhere('1 = 0');
        }

        return $qb->andWhere("$alias.organisateurEditeur = :scope_org OR $alias.organisateurDiffuseur = :scope_org")
            ->setParameter('scope_org', $this->organisateur->getId(), 'uuid');
    }

    public function gere(Exposition $exposition): bool
    {
        return $this->admin || $this->est($exposition->getOrganisateurEditeur()) || $this->est($exposition->getOrganisateurDiffuseur());
    }

    /** Le diffuseur gère l'exposition mais ne la supprime pas : seuls l'éditeur et l'admin la suppriment (#475). */
    public function supprime(Exposition $exposition): bool
    {
        return $this->admin || $this->est($exposition->getOrganisateurEditeur());
    }

    /** Un parcours est gérable s'il est dans une exposition gérable ; sans exposition, par l'admin seulement. */
    public function gereParcours(Parcours $parcours): bool
    {
        return $this->admin || $parcours->getExpositions()->exists(fn (int|string $i, Exposition $e): bool => $this->gere($e));
    }

    /** Supprimer un parcours partout : jamais s'il est aussi dans l'exposition d'un autre (#774). */
    public function supprimeParcours(Parcours $parcours): bool
    {
        return $this->gereParcours($parcours) && $parcours->getExpositions()->forAll(fn (int|string $i, Exposition $e): bool => $this->gere($e));
    }

    private function est(?Organisateur $organisateur): bool
    {
        return null !== $organisateur && null !== $this->organisateur && $organisateur->getId()->equals($this->organisateur->getId());
    }
}
