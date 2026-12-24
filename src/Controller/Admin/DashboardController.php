<?php

namespace App\Controller\Admin;

use App\Admin\ArbreMusee;
use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\LogVisite;
use App\Entity\Parcours;
use App\Entity\Visiteur;
use App\Sante\Sante;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

#[IsGranted('ROLE_ORGANISATEUR')]
final class DashboardController extends AbstractController
{
    use OrganisateurScopeTrait;

    #[Route('/admin', name: 'admin_dashboard', methods: ['GET'])]
    public function __invoke(EntityManagerInterface $em, Sante $sante, ArbreMusee $arbre): Response
    {
        $count = fn (string $class, ?callable $scope = null) => (int) ($scope ? $scope($em->getRepository($class)->createQueryBuilder('e')) : $em->getRepository($class)->createQueryBuilder('e'))
            ->select('COUNT(DISTINCT e.id)')->getQuery()->getSingleScalarResult();

        $stats = [
            'expositions' => $count(Exposition::class, fn ($qb) => $this->scopeExpositions($qb, 'e')),
            'parcours' => $count(Parcours::class, fn ($qb) => $this->isFullAdmin() ? $qb : $this->scopeExpositions($qb->innerJoin('e.expositions', 'x'), 'x')),
        ];
        if ($this->isFullAdmin()) {
            $stats['interactifs'] = $count(Interactif::class);
            $stats['visiteurs'] = $count(Visiteur::class);
            $stats['visites'] = $count(LogVisite::class);
        }

        $recent = $this->isFullAdmin()
            ? $em->getRepository(LogVisite::class)->findBy([], ['start_at' => \SortDirection::Descending], 10)
            : [];

        // Alertes rapides (sans appel réseau) : envois en échec, worker arrêté (#86)
        $alertes = $this->isFullAdmin() ? $sante->alertes() : [];

        // Le musée en arbre (#621) : chaque étape est à un clic
        $expositions = $arbre->expositions();
        $libres = $arbre->sansExposition();
        $parcours = [];
        foreach ([$libres, ...array_map($arbre->parcours(...), $expositions)] as $liste) {
            foreach ($liste as $p) {
                $parcours[(string) $p->getId()] = $p; // un parcours peut être dans plusieurs expositions
            }
        }

        return $this->render('admin/dashboard.html.twig', [
            'stats' => $stats,
            'recent' => $recent,
            'alertes' => $alertes,
            'expositions' => $expositions,
            'parcours_libres' => $libres,
            'etapes' => $arbre->etapes(array_values($parcours)),
        ]);
    }
}
