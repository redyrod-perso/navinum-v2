<?php

namespace App\Controller\Admin;

use App\Admin\ArbreMusee;
use App\Admin\Menu;
use App\Entity\Interactif;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Recherche rapide de l'admin (#621, « Aller à… ») : pages, expositions, parcours, étapes et interactifs que l'utilisateur
 * gère. Aucun visiteur : pas de donnée personnelle dans cette liste.
 */
#[IsGranted('ROLE_ORGANISATEUR')]
final class AllerAdminController extends AbstractController
{
    use OrganisateurScopeTrait;

    #[Route('/admin/aller', name: 'admin_aller', methods: ['GET'])]
    public function __invoke(Menu $menu, ArbreMusee $arbre, EntityManagerInterface $em): JsonResponse
    {
        $lieux = [];
        $ajouter = static function (string $genre, string $titre, string $adresse, string $detail = '', string $mots = '') use (&$lieux): void {
            $lieux[] = ['genre' => $genre, 'titre' => $titre, 'detail' => $detail, 'adresse' => $adresse, 'mots' => $mots];
        };

        $parcours = $sous = [];
        foreach ($arbre->expositions() as $exposition) {
            $id = ['id' => (string) $exposition->getId()];
            $ajouter('Exposition', (string) $exposition->getLibelle(), $this->generateUrl('admin_exposition_edit', $id));
            $ajouter('Scène', (string) $exposition->getLibelle(), $this->generateUrl('admin_exposition_scene', $id), 'Exposition', 'portail image décor');
            foreach ($arbre->parcours($exposition) as $p) {
                $parcours[(string) $p->getId()] ??= $p;
                $sous[(string) $p->getId()] ??= (string) $exposition->getLibelle();
            }
        }
        foreach ($arbre->sansExposition() as $p) {
            $parcours[(string) $p->getId()] = $p;
        }
        $etapes = $arbre->etapes(array_values($parcours));
        foreach ($parcours as $id => $p) {
            $ajouter('Parcours', (string) $p->getLibelle(), $this->generateUrl('admin_parcours_show', ['id' => $id]), $sous[$id] ?? 'Dans aucune exposition');
            foreach ($etapes[$id] ?? [] as $etape) {
                $ajouter('Étape', $etape['titre'], $this->generateUrl('admin_parcours_config', ['id' => $id, 'placement' => $etape['id']]), implode(' › ', array_filter([$sous[$id] ?? null, $p->getLibelle()])), $etape['interactif']);
            }
        }
        if ($this->isFullAdmin()) {
            foreach ($em->getRepository(Interactif::class)->findBy([], ['libelle' => \SortDirection::Ascending]) as $interactif) {
                $ajouter('Interactif', (string) $interactif->getLibelle(), $this->generateUrl('admin_interactif_config', ['id' => (string) $interactif->getId()]), 'Réglages communs à ses étapes', 'jeu configuration');
            }
        }
        foreach ($menu->groupes() as $groupe) {
            foreach ($groupe['entrees'] as $entree) {
                $ajouter('Page', $entree['libelle'], $entree['adresse'], $groupe['titre'], $entree['mots']);
            }
        }

        return new JsonResponse(['lieux' => $lieux], headers: ['Cache-Control' => 'no-store, private']);
    }
}
