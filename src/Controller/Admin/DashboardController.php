<?php

namespace App\Controller\Admin;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\LogVisite;
use App\Entity\Parcours;
use App\Entity\User;
use App\Entity\Visiteur;
use App\Sante\Sante;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/** Accueil de l'admin : la page « Programmation » (#776). Les chiffres et les dernières sessions sont sur la page « Activité ». */
#[IsGranted('ROLE_ORGANISATEUR')]
final class DashboardController extends AbstractController
{
    use OrganisateurScopeTrait;

    /** La page lit et change l'arbre par les actions de {@see ArbreAdminController} (assets/admin/musee.js). */
    #[Route('/admin', name: 'admin_dashboard', methods: ['GET'])]
    public function musee(EntityManagerInterface $em, Sante $sante): Response
    {
        return $this->render('admin/musee.html.twig', [
            // Tout le catalogue, comme sur la page d'un parcours
            'catalogue' => array_map(static fn (Interactif $i): array => ['id' => $i->getId()->toRfc4122(), 'libelle' => $i->getLibelle()],
                $em->getRepository(Interactif::class)->findBy([], ['libelle' => \SortDirection::Ascending])),
            // Alertes rapides (sans appel réseau) : envois en échec, worker arrêté (#86)
            'alertes' => $this->isFullAdmin() ? $sante->alertes() : [],
        ]);
    }

    #[Route('/admin/activite', name: 'admin_activite', methods: ['GET'])]
    #[IsGranted(User::ROLE_ADMIN)]
    public function activite(EntityManagerInterface $em): Response
    {
        return $this->render('admin/activite.html.twig', [
            'stats' => array_map(static fn (string $classe): int => $em->getRepository($classe)->count(), [
                'expositions' => Exposition::class,
                'parcours' => Parcours::class,
                'interactifs' => Interactif::class,
                'visiteurs' => Visiteur::class,
                'visites' => LogVisite::class,
            ]),
            'recent' => $em->getRepository(LogVisite::class)->findBy([], ['start_at' => \SortDirection::Descending], 10),
        ]);
    }
}
