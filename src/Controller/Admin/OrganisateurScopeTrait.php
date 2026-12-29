<?php

namespace App\Controller\Admin;

use App\Arbre\Perimetre;
use App\Entity\Exposition;
use App\Entity\Organisateur;
use App\Entity\Parcours;
use App\Entity\User;
use Doctrine\ORM\QueryBuilder;

/**
 * Restreint ce que voit un ROLE_ORGANISATEUR aux expositions de son organisateur
 * (éditeur ou diffuseur). Un ROLE_ADMIN voit tout. Les règles sont dans {@see Perimetre}.
 */
trait OrganisateurScopeTrait
{
    protected function isFullAdmin(): bool
    {
        return $this->isGranted(User::ROLE_ADMIN);
    }

    protected function currentOrganisateur(): ?Organisateur
    {
        $user = $this->getUser();

        return $user instanceof User ? $user->getOrganisateur() : null;
    }

    protected function perimetre(): Perimetre
    {
        return new Perimetre($this->isFullAdmin(), $this->currentOrganisateur());
    }

    /** Ajoute la restriction sur un alias d'exposition. */
    protected function scopeExpositions(QueryBuilder $qb, string $alias): QueryBuilder
    {
        return $this->perimetre()->restreindre($qb, $alias);
    }

    protected function canManageExposition(Exposition $exposition): bool
    {
        return $this->perimetre()->gere($exposition);
    }

    /** Un parcours est gérable s'il n'est rattaché à aucune exposition (admin seulement) ou à une exposition gérable. */
    protected function canManageParcours(Parcours $parcours): bool
    {
        return $this->perimetre()->gereParcours($parcours);
    }
}
