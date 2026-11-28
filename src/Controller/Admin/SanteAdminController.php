<?php

namespace App\Controller\Admin;

use App\Sante\Sante;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Admin › Réglages › Santé (#86) : état de la plateforme et envois en échec (réessayer, supprimer).
 */
#[Route('/admin/sante', name: 'admin_sante_')]
#[IsGranted('ROLE_ADMIN')]
final class SanteAdminController extends AbstractController
{
    public function __construct(private readonly Sante $sante)
    {
    }

    #[Route('', name: 'index', methods: ['GET'])]
    public function index(): Response
    {
        $controles = $this->sante->controles();

        return $this->render('admin/sante/index.html.twig', [
            'controles' => $controles,
            'etat' => $this->sante->etatGlobal($controles),
            'echecs' => $this->sante->echecs(),
        ]);
    }

    #[Route('/echecs/{id}/reessayer', name: 'reessayer', requirements: ['id' => '[\w-]{1,64}'], methods: ['POST'])]
    public function reessayer(Request $request, string $id): Response
    {
        if ($this->jetonValide($request, $id)) {
            $ok = $this->sante->reessayer($id);
            $this->addFlash($ok ? 'success' : 'warning', $ok ? 'Message remis dans la file d\'envoi : le worker le renvoie.' : 'Message introuvable (déjà traité ?).');
        }

        return $this->redirectToRoute('admin_sante_index');
    }

    #[Route('/echecs/{id}/supprimer', name: 'supprimer', requirements: ['id' => '[\w-]{1,64}'], methods: ['POST'])]
    public function supprimer(Request $request, string $id): Response
    {
        if ($this->jetonValide($request, $id)) {
            $ok = $this->sante->supprimer($id);
            $this->addFlash($ok ? 'success' : 'warning', $ok ? 'Message supprimé.' : 'Message introuvable (déjà traité ?).');
        }

        return $this->redirectToRoute('admin_sante_index');
    }

    private function jetonValide(Request $request, string $id): bool
    {
        if ($this->isCsrfTokenValid('echec_'.$id, (string) $request->request->get('_token'))) {
            return true;
        }
        $this->addFlash('danger', 'Jeton de sécurité invalide : rechargez la page.');

        return false;
    }
}
