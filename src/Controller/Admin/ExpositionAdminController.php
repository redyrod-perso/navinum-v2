<?php

namespace App\Controller\Admin;

use App\Entity\Exposition;
use App\Form\ExpositionType;
use App\Portail\SaisieDeScene;
use App\Portail\Scenes;
use Doctrine\ORM\QueryBuilder;
use Symfony\Component\Form\FormInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

#[Route('/admin/expositions', name: 'admin_exposition_')]
#[IsGranted('ROLE_ORGANISATEUR')]
final class ExpositionAdminController extends AbstractCrudController
{
    use OrganisateurScopeTrait;
    use SceneAdminTrait;

    protected function config(): array
    {
        return [
            'entity' => Exposition::class,
            'form' => ExpositionType::class,
            'route' => 'admin_exposition_',
            'label' => 'Exposition',
            'labelPlural' => 'Expositions',
            'columns' => [
                'libelle' => 'Libellé',
                'organisateurEditeur' => 'Éditeur',
                'organisateurDiffuseur' => 'Diffuseur',
                'startAt' => 'Début',
                'endAt' => 'Fin',
                'parcours' => 'Parcours',
            ],
            'search' => ['libelle'],
            // Nombre de parcours : lien vers la liste des parcours de cette exposition
            'liens' => ['parcours' => ['route' => 'admin_parcours_index', 'parametre' => 'exposition']],
            'sort' => ['createdAt' => \SortDirection::Descending],
            'templates' => 'exposition',
        ];
    }

    /** Onglet « Scène » (#604) : ce que le portail montre dans l'anneau de l'exposition. */
    #[Route('/{id}/scene', name: 'scene', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['GET', 'POST'])]
    public function scene(Request $request, string $id, Scenes $scenes, SaisieDeScene $saisie): Response
    {
        /** @var Exposition $exposition */
        $exposition = $this->findEntity($id);

        return $this->pageDeScene($request, $exposition, $scenes, $saisie, 'admin/exposition/scene.html.twig', ['exposition' => $exposition]);
    }

    /** Exposition créée (#621) : retour à l'accueil, sur elle, où l'on ajoute ses parcours. */
    protected function redirectAfterSave(object $entity): Response
    {
        return 'admin_exposition_new' === $this->container->get('request_stack')->getCurrentRequest()?->attributes->get('_route')
            ? $this->redirectToRoute('admin_dashboard', ['_fragment' => 'exposition-'.$entity->getId()])
            : parent::redirectAfterSave($entity);
    }

    protected function listQueryBuilder(): QueryBuilder
    {
        return $this->scopeExpositions(parent::listQueryBuilder(), 'e');
    }

    protected function denyUnlessAllowed(object $entity): void
    {
        /** @var Exposition $entity */
        if (!$this->canManageExposition($entity)) {
            throw $this->createAccessDeniedException();
        }
    }

    /** Le diffuseur gère l'exposition mais ne la supprime pas : seuls l'éditeur et l'admin la suppriment. */
    protected function canDelete(object $entity): bool
    {
        /** @var Exposition $entity */
        if ($this->isFullAdmin()) {
            return true;
        }
        $org = $this->currentOrganisateur();

        return null !== $org && $entity->getOrganisateurEditeur() === $org;
    }

    protected function formOptions(object $entity): array
    {
        /** @var Exposition $entity */
        return [
            'organisateur' => $this->currentOrganisateur(),
            'diffuseurActuel' => $entity->getOrganisateurDiffuseur(),
            'restreint' => !$this->isFullAdmin(),
        ];
    }

    /**
     * Organisateur (non admin), #228 : l'éditeur d'une exposition qu'il crée est son organisateur ; il ne change pas
     * l'éditeur d'une exposition existante (le sien s'il n'y en avait pas). Le diffuseur se limite au sien, ou à
     * celui déjà enregistré (choix du formulaire). Il ne peut pas se retirer l'accès à l'exposition.
     */
    protected function beforeSave(object $entity, FormInterface $form, bool $isNew): bool
    {
        /** @var Exposition $entity */
        if ($this->isFullAdmin()) {
            return true;
        }
        if ($isNew || null === $entity->getOrganisateurEditeur()) {
            $entity->setOrganisateurEditeur($this->currentOrganisateur());
        }
        if (!$this->canManageExposition($entity)) {
            $entity->setOrganisateurDiffuseur($this->currentOrganisateur());
        }

        return true;
    }
}
