<?php

namespace App\Controller\Admin;

use App\Entity\Poste;
use App\Form\PosteType;
use App\Service\Postes;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\QueryBuilder;
use Symfony\Component\Form\FormInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/** Postes (#128) : les écrans du musée. Un organisateur gère ceux de ses expositions. */
#[Route('/admin/postes', name: 'admin_poste_')]
#[IsGranted('ROLE_ORGANISATEUR')]
final class PosteAdminController extends AbstractCrudController
{
    use OrganisateurScopeTrait;

    public function __construct(EntityManagerInterface $em, private readonly Postes $postes)
    {
        parent::__construct($em);
    }

    protected function config(): array
    {
        return [
            'entity' => Poste::class,
            'form' => PosteType::class,
            'route' => 'admin_poste_',
            'label' => 'Poste',
            'labelPlural' => 'Postes',
            'columns' => ['nom' => 'Nom', 'exposition' => 'Exposition', 'destinationTexte' => 'Ouvre', 'vuTexte' => 'Vu', 'etat' => 'État'],
            'search' => ['nom'],
            'sort' => ['nom' => \SortDirection::Ascending],
            'templates' => 'poste',
        ];
    }

    #[Route('/{id}/revoquer', name: 'revoquer', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['POST'])]
    public function revoquer(Request $request, string $id): Response
    {
        /** @var Poste $poste */
        $poste = $this->findEntity($id);
        $this->checkCsrf($request, 'revoquer'.$id);
        $this->postes->revoquer($poste);
        $this->addFlash('success', \sprintf('Poste « %s » révoqué : son secret ne vaut plus.', $poste->getNom()));

        return $this->redirectToRoute('admin_poste_index');
    }

    protected function listQueryBuilder(): QueryBuilder
    {
        return $this->scopeExpositions(parent::listQueryBuilder()
            ->innerJoin('e.exposition', 'x')->addSelect('x')
            ->leftJoin('e.etape', 'pi')->addSelect('pi')
            ->leftJoin('pi.interactif', 'i')->addSelect('i'), 'x');
    }

    protected function denyUnlessAllowed(object $entity): void
    {
        /** @var Poste $entity */
        if (!$this->canManageExposition($entity->getExposition())) {
            throw $this->createAccessDeniedException();
        }
    }

    protected function formOptions(object $entity): array
    {
        return ['organisateur' => $this->currentOrganisateur(), 'restreint' => !$this->isFullAdmin()];
    }

    /** Une étape choisie pour une autre destination n'est pas gardée. */
    protected function beforeSave(object $entity, FormInterface $form, bool $isNew): bool
    {
        /** @var Poste $entity */
        if (Poste::ETAPE !== $entity->getDestination()) {
            $entity->setEtape(null);
        }

        return true;
    }

    /** Nouveau poste : son secret, montré dans cette seule réponse (ni redirection, ni session, ni cache). */
    protected function redirectAfterSave(object $entity): Response
    {
        /** @var Poste $entity */
        if (null !== $entity->getSecretHash()) {
            return parent::redirectAfterSave($entity);
        }
        $reponse = $this->render('admin/poste/secret.html.twig', ['poste' => $entity, 'secret' => $this->postes->donnerSecret($entity)]);
        $reponse->headers->set('Cache-Control', 'no-store, private');

        return $reponse;
    }
}
