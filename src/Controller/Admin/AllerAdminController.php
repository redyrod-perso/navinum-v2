<?php

namespace App\Controller\Admin;

use App\Admin\Menu;
use App\Arbre\ArbreDuMusee;
use App\Entity\Interactif;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Recherche rapide de l'admin (#776, « Aller à… ») : pages, expositions, parcours et jeux placés que l'utilisateur gère,
 * et le catalogue pour l'administrateur. Un élément du musée s'ouvre à sa place dans l'arbre (`/admin#exposition/parcours/étape`,
 * lu par assets/admin/musee.js). Aucun visiteur : pas de donnée personnelle dans cette liste.
 */
#[IsGranted('ROLE_ORGANISATEUR')]
final class AllerAdminController extends AbstractController
{
    use OrganisateurScopeTrait;

    #[Route('/admin/aller', name: 'admin_aller', methods: ['GET'])]
    public function __invoke(Menu $menu, ArbreDuMusee $musee, EntityManagerInterface $em): JsonResponse
    {
        $lieux = [];
        $ajouter = static function (string $genre, ?string $titre, string $adresse, string $detail = '', string $mots = '') use (&$lieux): void {
            $lieux[] = ['genre' => $genre, 'titre' => (string) $titre, 'detail' => $detail, 'adresse' => $adresse, 'mots' => $mots];
        };
        $page = $this->generateUrl('admin_dashboard');
        $ranger = static function (array $parcours, string $exposition, string $ou) use ($ajouter, $page): void {
            foreach ($parcours as $p) {
                $ajouter('Parcours', $p['libelle'], "$page#$exposition/{$p['id']}", $ou);
                foreach ($p['etapes'] as $e) {
                    $ajouter('Jeu', $e['titre'], "$page#$exposition/{$p['id']}/{$e['id']}", $ou.' › '.$p['libelle'], (string) $e['interactif']['libelle']);
                }
            }
        };

        $arbre = $musee->lire($this->perimetre());
        foreach ($arbre['expositions'] as $e) {
            $ajouter('Exposition', $e['libelle'], $page.'#'.$e['id']);
            $ranger($e['parcours'], $e['id'], (string) $e['libelle']);
        }
        $ranger($arbre['sans_exposition'], '-', 'Dans aucune exposition');
        if ($this->isFullAdmin()) {
            foreach ($em->getRepository(Interactif::class)->findBy([], ['libelle' => \SortDirection::Ascending]) as $interactif) {
                $ajouter('Catalogue', $interactif->getLibelle(), $this->generateUrl('admin_interactif_config', ['id' => (string) $interactif->getId()]), 'Réglages communs à ses étapes', 'interactif configuration');
            }
        }
        foreach ($menu->groupes() as $groupe) {
            foreach ($groupe['entrees'] as $entree) {
                $ajouter('Page', $entree['libelle'], $entree['adresse'], $groupe['titre'], $entree['mots']);
            }
        }
        $ajouter('Page', 'Liste des expositions', $this->generateUrl('admin_exposition_index'));
        $ajouter('Page', 'Liste des parcours', $this->generateUrl('admin_parcours_index'));

        return new JsonResponse(['lieux' => $lieux], headers: ['Cache-Control' => 'no-store, private']);
    }
}
