<?php

namespace App\Controller\Api;

use App\Portail\EnCeMoment;
use App\Service\VisiteurToken;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Présence du portail, « En ce moment » (#400, {@see EnCeMoment}).
 *
 * - POST /api/portail/presence/abonnement → { mercure: { hub, jeton, expire, topic } } : la page qui s'abonne au canal
 *   compte parmi les présents ; corps facultatif `{ exposition, interactif }` (où est la page). Bearer visiteur
 *   facultatif (sans lui, la page compte pour un visiteur). 30 par minute et par adresse.
 * - GET  /api/portail/presence → { disponible, musee, expositions: {id: n}, interactifs: {id: n} } : nombres seulement,
 *   pour tous (public).
 * - GET  /api/portail/presence/visibles?exposition=&q= → { disponible, total, joueurs: [{ pseudo, avatar,
 *   avatarReglages, expositions, interactifs, enPartie, partie }] } : visiteurs qui se montrent aux autres ; Bearer
 *   obligatoire ; 30 par minute et par visiteur.
 *
 * Refus : 400 `VALIDATION`, 401 `NON_IDENTIFIE`, 429 `TROP_DE_REQUETES`.
 */
final class PresenceController extends AbstractController
{
    public function __construct(
        private readonly EnCeMoment $enCeMoment,
        private readonly VisiteurToken $jetons,
        #[Autowire(service: 'limiter.presence_abonnement')] private readonly RateLimiterFactory $limiteAbonnement,
        #[Autowire(service: 'limiter.presence_visibles')] private readonly RateLimiterFactory $limiteVisibles,
    ) {
    }

    #[Route('/api/portail/presence/abonnement', name: 'api_portail_presence_abonnement', methods: ['POST'])]
    public function abonnement(Request $request): JsonResponse
    {
        if (!$this->limiteAbonnement->create((string) $request->getClientIp())->consume()->isAccepted()) {
            return self::trop();
        }
        $corps = '' === $request->getContent() ? [] : json_decode($request->getContent(), true);
        if (!\is_array($corps)) {
            return new JsonResponse(['error' => 'Corps JSON invalide.', 'code' => 'VALIDATION'], 400);
        }

        return $this->json(['mercure' => $this->enCeMoment->abonnement($this->jetons->fromRequest($request), $corps['exposition'] ?? null, $corps['interactif'] ?? null)]);
    }

    #[Route('/api/portail/presence', name: 'api_portail_presence', methods: ['GET'])]
    public function nombres(): JsonResponse
    {
        return $this->json($this->enCeMoment->nombres());
    }

    #[Route('/api/portail/presence/visibles', name: 'api_portail_presence_visibles', methods: ['GET'])]
    public function visibles(Request $request): JsonResponse
    {
        $visiteur = $this->jetons->fromRequest($request);
        if (null === $visiteur) {
            return new JsonResponse(['error' => 'Connectez-vous pour voir qui joue en ce moment.', 'code' => 'NON_IDENTIFIE'], 401);
        }
        if (!$this->limiteVisibles->create($visiteur->getId()->toRfc4122())->consume()->isAccepted()) {
            return self::trop();
        }

        return $this->json($this->enCeMoment->visibles($visiteur, $request->query->get('exposition'), $request->query->get('q')));
    }

    private static function trop(): JsonResponse
    {
        return new JsonResponse(['error' => 'Trop de demandes : réessayez dans un instant.', 'code' => 'TROP_DE_REQUETES'], 429);
    }
}
