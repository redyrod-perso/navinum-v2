<?php

namespace App\Controller\Admin;

use App\Arbre\ActionRefusee;
use App\Arbre\PageDuPortail;
use App\Form\ReglagesPortailType;
use App\Portail\PageExposition;
use App\Portail\Portail;
use App\Portail\Reglages;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Admin › Réglages › Portail (#820) : les expositions et leurs réglages, les pages communes, l'aperçu, « Mettre en ligne »
 * ({@see PageDuPortail}, assets/admin/portail.js). Sans JavaScript : le formulaire du mode et des textes de présence (#504).
 */
#[IsGranted('ROLE_ADMIN')]
final class ReglagesPortailAdminController extends AbstractController
{
    #[Route('/admin/portail', name: 'admin_reglages_portail', methods: ['GET', 'POST'])]
    public function modifier(Request $request, Reglages $reglages, EntityManagerInterface $em, PageDuPortail $page): Response
    {
        $valeurs = $reglages->lire();
        $form = $this->createForm(ReglagesPortailType::class, $valeurs)->handleRequest($request);
        if ($form->isSubmitted() && $form->isValid()) {
            $em->persist($valeurs);
            $em->flush();
            $this->addFlash('success', 'Réglages du portail enregistrés.');

            return $this->redirectToRoute('admin_reglages_portail');
        }

        // Une saisie refusée du formulaire reste dans $valeurs : la page, elle, repart de ce qui est enregistré
        return $this->render('admin/reglages_portail.html.twig', ['form' => $form, 'page' => $form->isSubmitted() ? null : $page->lire()]);
    }

    /** `changements` (JSON), `etat`. Réponse : la page à jour ; refus : `{ error, code, erreurs? }`, et la page à jour pour un conflit (409). */
    #[Route('/admin/portail/mettre-en-ligne', name: 'admin_portail_mettre_en_ligne', methods: ['POST'])]
    public function mettreEnLigne(Request $request, PageDuPortail $page): JsonResponse
    {
        try {
            $page->mettreEnLigne($this->changements($request), $request->request->getString('etat'));
        } catch (ActionRefusee $e) {
            return $this->json(['error' => $e->getMessage(), 'code' => $e->codeErreur] + $e->details + (409 === $e->statut ? ['page' => $page->lire()] : []), $e->statut);
        }

        return $this->json(['page' => $page->lire()]);
    }

    /**
     * Ce que verrait le visiteur avec ces changements, dessiné par les pages du portail ; rien n'est enregistré. `vue` : `accueil` ou une
     * exposition ; `devant` : l'exposition devant laquelle se placer à l'accueil, `surprise` : devant sa surprise, ouverte ; `joueurs` : des nombres
     * d'exemple.
     */
    #[Route('/admin/portail/apercu', name: 'admin_portail_apercu', methods: ['POST'])]
    public function apercu(Request $request, PageDuPortail $page, Portail $portail, Reglages $reglages): Response
    {
        try {
            [$montrees, $essayes] = $page->essayer($this->changements($request));
        } catch (ActionRefusee $e) {
            return new Response(htmlspecialchars($e->getMessage()), $e->statut);
        }
        $expositions = array_map(PageExposition::completer(...), $portail->apercus($montrees));
        $vue = $request->request->getString('vue');
        // Une seule exposition : le portail y mène directement (#600)
        $expo = 1 === \count($expositions) ? $expositions[0] : array_find($expositions, static fn (array $e): bool => $e['id'] === $vue);

        return $this->render(null === $expo ? 'portail/accueil.html.twig' : 'portail/exposition.html.twig', [
            'apercu' => ['devant' => $request->request->getString('devant'), 'surprise' => $request->request->getBoolean('surprise'), 'joueurs' => $request->request->getBoolean('joueurs')],
            'reglages' => $reglages->pourLesPages($expo['mode'] ?? null, $essayes),
            'expositions' => $expositions,
            'index' => PageExposition::index($expositions),
            'rendezVous' => [],
        ] + (null === $expo ? [] : ['expo' => $expo, 'ouverte' => null, 'retour' => \count($expositions) > 1 ? $this->generateUrl('portail_accueil') : null]));
    }

    /** @return array<mixed> */
    private function changements(Request $request): array
    {
        if (!$this->isCsrfTokenValid('portail', $request->request->getString('_token'))) {
            throw ActionRefusee::droit('Jeton de sécurité invalide : recharge la page.');
        }
        $changements = json_decode($request->request->getString('changements', '{}'), true, 8);

        return \is_array($changements) ? $changements : throw ActionRefusee::regle('Ces changements ne se lisent pas : recharge la page.');
    }
}
