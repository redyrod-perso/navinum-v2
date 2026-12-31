<?php

namespace App\Controller\Admin;

use App\Arbre\ActionRefusee;
use App\Arbre\ArbreDuMusee;
use App\Arbre\PageDeParcours;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Actions de l'arbre du musée (#774), en JSON (docs/projet/admin.md, « Arbre du musée »). Chaque action porte le jeton CSRF
 * `arbre` (`_token`) et l'état connu ; elle répond avec l'arbre à jour. Refus : `{ error, code }`, et l'arbre à jour en plus
 * pour un conflit (409). La page d'un parcours (#819) ajoute `page` et reçoit ce parcours au lieu de l'arbre.
 */
#[Route('/admin/arbre', name: 'admin_arbre_')]
#[IsGranted('ROLE_ORGANISATEUR')]
final class ArbreAdminController extends AbstractController
{
    use OrganisateurScopeTrait;

    private const ID = '[0-9a-f-]{36}';
    private const TYPE = ArbreDuMusee::EXPOSITION.'|'.ArbreDuMusee::PARCOURS.'|'.ArbreDuMusee::ETAPE;

    public function __construct(private readonly ArbreDuMusee $arbre, private readonly PageDeParcours $pages)
    {
    }

    #[Route('', name: 'lire', methods: ['GET'])]
    public function lire(): JsonResponse
    {
        return $this->json(['arbre' => $this->arbre->lire($this->perimetre())]);
    }

    #[Route('/exposition', name: 'creer_exposition', methods: ['POST'])]
    public function creerExposition(Request $request): JsonResponse
    {
        return $this->agir($request, ArbreDuMusee::EXPOSITION, fn (): string => $this->arbre->creerExposition(
            $this->perimetre(), self::champ($request, 'nom'), self::champ($request, 'place')), 201);
    }

    #[Route('/exposition/{id}/parcours', name: 'creer_parcours', requirements: ['id' => self::ID], methods: ['POST'])]
    public function creerParcours(Request $request, string $id): JsonResponse
    {
        return $this->agir($request, ArbreDuMusee::PARCOURS, fn (): string => $this->arbre->creerParcours(
            $this->perimetre(), $id, self::champ($request, 'nom'), self::champ($request, 'place')), 201);
    }

    #[Route('/parcours/{id}/etape', name: 'creer_etape', requirements: ['id' => self::ID], methods: ['POST'])]
    public function creerEtape(Request $request, string $id): JsonResponse
    {
        return $this->agir($request, ArbreDuMusee::ETAPE, fn (): string => $this->arbre->creerEtape(
            $this->perimetre(), $id, self::champ($request, 'interactif'), self::champ($request, 'place')), 201);
    }

    #[Route('/{type}/{id}/renommer', name: 'renommer', requirements: ['type' => self::TYPE, 'id' => self::ID], methods: ['POST'])]
    public function renommer(Request $request, string $type, string $id): JsonResponse
    {
        return $this->agir($request, $type, fn (): string => $this->arbre->renommer(
            $this->perimetre(), $type, $id, self::champ($request, 'nom'), self::champ($request, 'etat')));
    }

    /**
     * `champ`, `valeur`, `etat`. Exposition : `synopsis`, `mode`, `en_preparation`, `debut` ou `fin` ; parcours : `successif` ou `slug` ;
     * étape : `minutes` ou `image` (#819).
     */
    #[Route('/{type}/{id}/modifier', name: 'modifier', requirements: ['type' => self::TYPE, 'id' => self::ID], methods: ['POST'])]
    public function modifier(Request $request, string $type, string $id): JsonResponse
    {
        $modifier = match ($type) {
            ArbreDuMusee::EXPOSITION => $this->arbre->modifierExposition(...),
            ArbreDuMusee::PARCOURS => $this->arbre->modifierParcours(...),
            default => $this->arbre->modifierEtape(...),
        };

        return $this->agir($request, $type, fn (): string => $modifier(
            $this->perimetre(), $id, self::champ($request, 'champ'), self::champ($request, 'valeur'), self::champ($request, 'etat')));
    }

    /** `position` : rang voulu à l'arrivée, à partir de 0. `vers` et `depuis` : vides pour « dans aucune exposition ». */
    #[Route('/{type}/{id}/deplacer', name: 'deplacer', requirements: ['type' => self::TYPE, 'id' => self::ID], methods: ['POST'])]
    public function deplacer(Request $request, string $type, string $id): JsonResponse
    {
        return $this->agir($request, $type, function () use ($request, $type, $id): string {
            $position = filter_var(self::champ($request, 'position'), \FILTER_VALIDATE_INT);
            if (false === $position) {
                throw ActionRefusee::regle('Indique la place voulue.');
            }
            $etat = self::champ($request, 'etat');

            return match ($type) {
                ArbreDuMusee::EXPOSITION => $this->arbre->deplacerExposition($this->perimetre(), $id, $position, $etat, self::champ($request, 'place')),
                ArbreDuMusee::PARCOURS => $this->arbre->deplacerParcours($this->perimetre(), $id, self::champ($request, 'depuis') ?: null, self::champ($request, 'vers') ?: null,
                    $position, $etat, self::champ($request, 'place_depart'), self::champ($request, 'place_arrivee')),
                default => $this->arbre->deplacerEtape($this->perimetre(), $id, self::champ($request, 'vers'),
                    $position, $etat, self::champ($request, 'place_depart'), self::champ($request, 'place_arrivee')),
            };
        });
    }

    /** Ce que ferait la suppression ; son `etat` est à renvoyer pour supprimer. Parcours : `?exposition=` d'où on le supprime. */
    #[Route('/{type}/{id}/bilan', name: 'bilan', requirements: ['type' => self::TYPE, 'id' => self::ID], methods: ['GET'])]
    public function bilan(Request $request, string $type, string $id): JsonResponse
    {
        try {
            return $this->json(['bilan' => $this->arbre->bilan($this->perimetre(), $type, $id, (string) $request->query->get('exposition', '') ?: null)]);
        } catch (ActionRefusee $e) {
            return $this->refus($e);
        }
    }

    /** `etat` : celui du bilan. Parcours utilisé ailleurs : `portee` (`exposition` ou `partout`), et `confirme=1` pour `partout`. */
    #[Route('/{type}/{id}/supprimer', name: 'supprimer', requirements: ['type' => self::TYPE, 'id' => self::ID], methods: ['POST'])]
    public function supprimer(Request $request, string $type, string $id): JsonResponse
    {
        return $this->agir($request, $type, function () use ($request, $type, $id): string {
            $etat = self::champ($request, 'etat');
            match ($type) {
                ArbreDuMusee::EXPOSITION => $this->arbre->supprimerExposition($this->perimetre(), $id, $etat),
                ArbreDuMusee::PARCOURS => $this->arbre->supprimerParcours($this->perimetre(), $id, self::champ($request, 'exposition') ?: null,
                    self::champ($request, 'portee') ?: null, '1' === self::champ($request, 'confirme'), $etat),
                default => $this->arbre->supprimerEtape($this->perimetre(), $id, $etat),
            };

            return $id;
        });
    }

    /** @param callable(): string $action renvoie l'identifiant de l'élément */
    private function agir(Request $request, string $type, callable $action, int $statut = 200): JsonResponse
    {
        try {
            if (!$this->isCsrfTokenValid('arbre', self::champ($request, '_token'))) {
                throw ActionRefusee::droit('Jeton de sécurité invalide : recharge la page.');
            }
            $id = $action();
        } catch (ActionRefusee $e) {
            return $this->refus($e, self::champ($request, 'page'));
        }

        return $this->json(['element' => ['type' => $type, 'id' => $id]] + $this->aJour(self::champ($request, 'page')), $statut);
    }

    private function refus(ActionRefusee $e, string $page = ''): JsonResponse
    {
        return $this->json(['error' => $e->getMessage(), 'code' => $e->codeErreur] + $e->details
            + (409 === $e->statut ? $this->aJour($page) : []), $e->statut);
    }

    /**
     * L'arbre à jour ; à la place, pour la page d'un parcours (#819, `page` : son identifiant), ce parcours en détail (null : il n'est
     * plus là, ou plus à ce compte).
     *
     * @return array<string, mixed>
     */
    private function aJour(string $page): array
    {
        return '' === $page ? ['arbre' => $this->arbre->lire($this->perimetre())] : ['page' => $this->pages->lire($this->perimetre(), $page)];
    }

    private static function champ(Request $request, string $nom): string
    {
        return (string) $request->request->get($nom, '');
    }
}
