<?php

namespace App\Controller\Api;

use App\Portail\JeuPasEncoreOuvert;
use App\Portail\Medailles;
use App\Portail\Portail;
use App\Security\PorteeDeSession;
use App\Service\PosteCourant;
use App\Service\VisiteurToken;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Attribute\Route;

/**
 * API du portail visiteur (#88), utilisée par l'application du portail via @navinum/api.
 *
 * - GET  /api/portail/catalogue             → expositions en cours ou à venir, parcours, étapes (public)
 * - POST /api/portail/etapes/{id}/lancer    → { url, expiresAt } : adresse de l'interactif avec son jeton `?nv=`
 *                                             (Bearer visiteur facultatif : la partie lui est rattachée) ;
 *                                             `{ exposition: <id> }` facultatif : celle où se trouve le visiteur (#611)
 * - POST /api/portail/interactifs/{id}/lancer → { url, expiresAt, etape } : retour vers un interactif hébergé après une
 *                                             connexion (#173, #681) ; Bearer visiteur obligatoire (le joueur lui est remis) ;
 *                                             `{ lancement: <jeton nv> }` facultatif : celui d'où l'on vient, dont l'étape et
 *                                             l'exposition sont reprises (`etape` null sans lui)
 * - GET  /api/visiteur/moi/progression      → XP, niveau, médailles, étapes jouées, partie à reprendre (Bearer) ; avec
 *   `?lancement=<jeton>`, aussi les gains de cette partie (#602)
 * - GET  /api/visiteur/moi/medailles        → { medailles } : celles du joueur, puis celles qu'il peut gagner (Bearer, #603)
 * - POST /api/portail/poste/contact       → 204 : une page ouverte sur un poste est toujours là (#128)
 *
 * Un lancement demandé depuis un poste (#128) porte ce poste, reconnu par son cookie seulement.
 *
 * Refus : 404 `INTROUVABLE` (étape inconnue, sans adresse ou en préparation, #818), 409 `VERROUILLE` (`avant: { id, titre }` : jeu du
 * parcours à finir d'abord, #818), 401 `NON_IDENTIFIE`, 429 `TROP_DE_TENTATIVES`.
 */
final class PortailController extends AbstractController
{
    public function __construct(
        private readonly Portail $portail,
        private readonly VisiteurToken $jetons,
        private readonly PosteCourant $postes,
        #[Autowire(service: 'limiter.lancement_portail')] private readonly RateLimiterFactory $limiteLancement,
    ) {
    }

    #[Route('/api/portail/catalogue', name: 'api_portail_catalogue', methods: ['GET'], defaults: PorteeDeSession::JEU)]
    public function catalogue(): JsonResponse
    {
        $reponse = $this->json($this->portail->catalogue());
        $reponse->setPublic()->setMaxAge(60);

        return $reponse;
    }

    #[Route('/api/portail/etapes/{id}/lancer', name: 'api_portail_lancer', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function lancer(Request $request, string $id): JsonResponse
    {
        if (!$this->limiteLancement->create((string) $request->getClientIp())->consume()->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de lancements : réessaie dans un instant.', 'code' => 'TROP_DE_TENTATIVES'], 429);
        }
        $corps = json_decode($request->getContent(), true);
        try {
            $lancement = $this->portail->lancer($id, $this->jetons->fromRequest($request), \is_array($corps) ? $corps['exposition'] ?? null : null, $this->postes->pour($request));
        } catch (JeuPasEncoreOuvert $e) {
            return new JsonResponse($e->reponse(), 409);
        }

        return null === $lancement
            ? new JsonResponse(['error' => 'Étape introuvable ou interactif sans adresse.', 'code' => 'INTROUVABLE'], 404)
            : $this->json($lancement, 201);
    }

    #[Route('/api/portail/interactifs/{id}/lancer', name: 'api_portail_lancer_interactif', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function lancerInteractif(Request $request, string $id): JsonResponse
    {
        if (!$this->limiteLancement->create((string) $request->getClientIp())->consume()->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de lancements : réessaie dans un instant.', 'code' => 'TROP_DE_TENTATIVES'], 429);
        }
        $joueur = $this->jetons->fromRequest($request);
        if (null === $joueur) {
            return new JsonResponse(['error' => 'Connecte-toi pour jouer.', 'code' => 'NON_IDENTIFIE'], 401);
        }
        $corps = json_decode($request->getContent(), true);
        try {
            $lancement = $this->portail->lancerInteractif($id, $joueur, $this->postes->pour($request), \is_array($corps) ? $corps['lancement'] ?? null : null);
        } catch (JeuPasEncoreOuvert $e) {
            return new JsonResponse($e->reponse(), 409);
        }

        return null === $lancement
            ? new JsonResponse(['error' => 'Interactif introuvable ou non hébergé par Navinum.', 'code' => 'INTROUVABLE'], 404)
            : $this->json($lancement, 201);
    }

    /** Le contact est noté pour toute requête du poste ({@see PosteCourant::noterContact()}) : rien d'autre à faire ici. */
    #[Route('/api/portail/poste/contact', name: 'api_portail_poste_contact', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function contactDuPoste(): Response
    {
        return new Response(status: 204);
    }

    #[Route('/api/visiteur/moi/progression', name: 'api_visiteur_progression', methods: ['GET'], defaults: PorteeDeSession::JEU)]
    public function progression(Request $request): JsonResponse
    {
        $joueur = $this->jetons->fromRequest($request);
        if (null === $joueur) {
            return new JsonResponse(['error' => 'Connecte-toi pour voir ta progression.', 'code' => 'NON_IDENTIFIE'], 401);
        }

        $progression = $this->portail->progression($joueur);
        // Retour d'une partie (#602) : ce qu'elle vient de rapporter
        $lancement = $request->query->getString('lancement');
        if (preg_match('/^[a-f0-9]{48}$/', $lancement)) {
            $progression['gains'] = $this->portail->gains($joueur, $lancement);
        }

        return $this->json($progression);
    }

    #[Route('/api/visiteur/moi/medailles', name: 'api_visiteur_medailles', methods: ['GET'], defaults: PorteeDeSession::JEU)]
    public function medailles(Request $request, Medailles $medailles): JsonResponse
    {
        $joueur = $this->jetons->fromRequest($request);
        if (null === $joueur) {
            return new JsonResponse(['error' => 'Connecte-toi pour voir tes médailles.', 'code' => 'NON_IDENTIFIE'], 401);
        }

        return $this->json(['medailles' => $medailles->pour($joueur)]);
    }
}
