<?php

namespace App\Controller\Admin;

use App\Entity\RfidGroupe;
use App\Entity\RfidGroupeVisiteur;
use App\Form\RfidGroupeType;
use App\Service\Badges;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/** Groupes de badges (#5) : supprimer un groupe garde ses badges, sans groupe. */
#[Route('/admin/groupes-badges', name: 'admin_rfid_groupe_')]
#[IsGranted('ROLE_ADMIN')]
final class RfidGroupeAdminController extends AbstractCrudController
{
    public function __construct(EntityManagerInterface $em, private readonly Badges $badges)
    {
        parent::__construct($em);
    }

    protected function config(): array
    {
        return [
            'entity' => RfidGroupe::class,
            'form' => RfidGroupeType::class,
            'route' => 'admin_rfid_groupe_',
            'label' => 'Groupe de badges',
            'labelPlural' => 'Groupes de badges',
            'columns' => ['nom' => 'Nom', 'nombreBadges' => 'Badges'],
            'liens' => ['nombreBadges' => ['route' => 'admin_rfid_index', 'parametre' => 'groupe']],
            'search' => ['nom'],
            'sort' => ['nom' => \SortDirection::Ascending],
            'templates' => 'rfid_groupe',
        ];
    }

    #[Route('/{id}/remettre-a-zero', name: 'remettre_a_zero', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['POST'])]
    public function remettreAZero(Request $request, string $id): Response
    {
        /** @var RfidGroupe $groupe */
        $groupe = $this->findEntity($id);
        $this->checkCsrf($request, 'remettre_a_zero'.$id);
        $nombre = $this->badges->remettreAZeroGroupe($groupe);
        $this->addFlash('success', \sprintf('Groupe « %s » : %d badge(s) remis à zéro.', $groupe->getNom(), $nombre));

        return $this->redirectToRoute('admin_rfid_groupe_index');
    }

    /** Un groupe cité par d'anciennes visites (données de la première version) ne se supprime pas. */
    protected function canDelete(object $entity): bool
    {
        return 0 === $this->em->getRepository(RfidGroupeVisiteur::class)->count(['rfidGroupe' => $entity]);
    }
}
