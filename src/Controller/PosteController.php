<?php

namespace App\Controller;

use App\Entity\Poste;
use App\Portail\Portail;
use App\Service\PosteCourant;
use App\Service\Postes;
use App\Service\SessionsDePoste;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** Un écran du musée devient un poste (#128) en ouvrant le lien donné par l'admin, puis ouvre sa destination. */
final class PosteController extends AbstractController
{
    /**
     * Lien d'enregistrement. L'ouvrir (GET) ne l'utilise pas : un aperçu de lien ou un antivirus le consommerait. La page
     * envoie d'elle-même le formulaire (portail--envoi) ; sans script, un bouton. Le code du lien suffit : pas de session.
     */
    #[Route('/poste/enregistrer/{code}', name: 'portail_poste_enregistrer', methods: ['GET', 'POST'])]
    public function enregistrer(Request $request, string $code, Postes $postes, PosteCourant $courant): Response
    {
        if ($request->isMethod('POST') && null !== $secret = $postes->enregistrer($code)) {
            $reponse = $this->redirectToRoute('portail_poste', status: Response::HTTP_SEE_OTHER);
            $reponse->headers->setCookie($courant->cookie($secret));
        } else {
            $poste = $request->isMethod('POST') ? null : $postes->posteDuLien($code);
            $reponse = $this->render('portail/poste.html.twig', ['index' => [], 'futur' => $poste], new Response(status: null === $poste ? Response::HTTP_GONE : Response::HTTP_OK));
        }
        $reponse->headers->set('Cache-Control', 'no-store, private');
        $reponse->headers->set('Referrer-Policy', 'no-referrer');

        return $reponse;
    }

    /**
     * Page d'accueil d'un poste : ouvre sa destination du moment ; sur un autre écran, le portail. Un joueur est en place et la
     * destination est une étape : le jeu, sans repasser par sa présentation (#5). Exposition sans jeu : un message (#775).
     */
    #[Route('/poste', name: 'portail_poste', methods: ['GET'])]
    public function ouvrir(Request $request, PosteCourant $courant, Portail $portail, SessionsDePoste $sessions): Response
    {
        $poste = $courant->pour($request);
        if (null !== $poste && self::attendUnJeu($poste)) {
            // En préparation (#818) : son nom n'est pas montré
            $reponse = $this->render('portail/poste_attente.html.twig', ['index' => [], 'exposition' => $poste->getExposition()->isEnPreparation() ? null : $poste->getExposition()]);
        } else {
            $reponse = $this->redirect(null === $poste ? $this->generateUrl('portail_accueil') : $this->destination($poste, $portail, $sessions));
        }
        if (null !== $cookie = $courant->cookieRenouvele($request)) {
            $reponse->headers->setCookie($cookie);
        }
        $reponse->headers->set('Cache-Control', 'no-store, private');

        return $reponse;
    }

    /** L'exposition que cet écran doit ouvrir n'a pas encore de jeu (#775), ou est en préparation (#818) : elle n'est pas dans le portail. */
    private static function attendUnJeu(Poste $poste): bool
    {
        $exposition = $poste->getExposition();

        return Poste::PORTAIL !== $poste->getDestination() && null !== $exposition && !$exposition->estTerminee() && !$exposition->estDansLePortail();
    }

    /**
     * Étape retirée : la page de l'exposition. Exposition terminée, absente du catalogue : le portail.
     */
    private function destination(Poste $poste, Portail $portail, SessionsDePoste $sessions): string
    {
        $expo = array_find($portail->catalogue()['expositions'], static fn (array $e): bool => $e['id'] === $poste->getExposition()?->getId()->toRfc4122());
        if (null === $expo || Poste::PORTAIL === $poste->getDestination()) {
            return $this->generateUrl('portail_accueil');
        }
        $etape = $poste->getEtapeOuverte();
        if (null === $etape) {
            return $this->generateUrl('portail_exposition', ['exposition' => $expo['slug']]);
        }
        $joueur = $sessions->enCours($poste)?->getVisiteur();
        if (null !== $joueur && null !== $jeu = $portail->lancer($etape->getId()->toRfc4122(), $joueur, $expo['id'], $poste)) {
            return $jeu['url'];
        }

        return $this->generateUrl('portail_etape', ['exposition' => $expo['slug'], 'parcours' => $etape->getParcours()->getSlug(), 'etape' => $etape->getSlug()]);
    }
}
