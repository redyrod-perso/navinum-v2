<?php

namespace App\Controller\Admin;

use App\Entity\ParcoursInteractif;
use App\Entity\RendezVous;
use App\Form\RendezVousType;
use Doctrine\ORM\QueryBuilder;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/** Rendez-vous programmés (#501) : un organisateur gère ceux des jeux de ses expositions. */
#[Route('/admin/rendez-vous', name: 'admin_rendez_vous_')]
#[IsGranted('ROLE_ORGANISATEUR')]
final class RendezVousAdminController extends AbstractCrudController
{
    use OrganisateurScopeTrait;

    protected function config(): array
    {
        return [
            'entity' => RendezVous::class,
            'form' => RendezVousType::class,
            'route' => 'admin_rendez_vous_',
            'label' => 'Rendez-vous',
            'labelPlural' => 'Rendez-vous',
            'columns' => ['titre' => 'Titre', 'jeu' => 'Jeu', 'quand' => 'Quand', 'prochainTexte' => 'Prochain', 'places' => 'Places', 'actif' => 'Actif'],
            'search' => ['titre'],
            'sort' => ['heure' => \SortDirection::Ascending, 'titre' => \SortDirection::Ascending],
        ];
    }

    protected function listQueryBuilder(): QueryBuilder
    {
        $qb = parent::listQueryBuilder();
        if ($this->isFullAdmin()) {
            return $qb;
        }
        $sous = $this->scopeExpositions($this->em->createQueryBuilder()->select('pi2.id')->from(ParcoursInteractif::class, 'pi2')
            ->innerJoin('pi2.parcours', 'p2')->innerJoin('p2.expositions', 'x'), 'x');
        foreach ($sous->getParameters() as $parametre) {
            $qb->setParameter($parametre->getName(), $parametre->getValue(), $parametre->getType());
        }

        return $qb->andWhere($qb->expr()->in('e.etape', $sous->getDQL()));
    }

    protected function denyUnlessAllowed(object $entity): void
    {
        /** @var RendezVous $entity */
        if (!$this->canManageParcours($entity->getEtape()->getParcours())) {
            throw $this->createAccessDeniedException();
        }
    }

    protected function formOptions(object $entity): array
    {
        return ['organisateur' => $this->currentOrganisateur(), 'restreint' => !$this->isFullAdmin()];
    }
}
