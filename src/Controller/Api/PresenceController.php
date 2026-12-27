<?php

namespace App\Controller\Api;

use App\Portail\EnCeMoment;
use App\Security\PorteeDeSession;
use App\Service\CompteVisiteur;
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
 *   compte parmi les présents ; corps facultatif `{ exposition, interactif, lancement }` (où est la page, lieux du musée
 *   seulement ; `lancement` : jeton `?nv=` d'une page de jeu, d'où le serveur tire l'étape, #703). Bearer visiteur facultatif (sans lui, la page compte pour un visiteur, 100 pages au plus par adresse).
 *   120 par minute et par visiteur connecté ; sans Bearer, 600
 *   par minute et par adresse (les visiteurs d'un musée partagent souvent la même adresse).
 * - GET  /api/portail/presence?lancements= → { disponible, musee, expositions: {id: n}, interactifs: {id: n}, etapes: {id: n}, parties,
 *   partiesParEtape: {id: n} } : nombres seulement, pour tous (public) ; `parties` = parties ouvertes (#498, liste :
 *   `/api/portail/parties-ouvertes`), `partiesParEtape` = les mêmes par étape (#500). `etapes` ne compte jamais le demandeur
 *   (#703) : celui du Bearer facultatif, et les pages de jeu ouvertes par son navigateur (`lancements` : 16 premiers
 *   caractères de leurs jetons, séparés par des virgules).
 * - GET  /api/portail/presence/visibles?exposition=&interactif=&q= → { disponible, total, joueurs: [{ cle, pseudo, avatar,
 *   avatarReglages, expositions, interactifs, etapes, enPartie, partie }] } : visiteurs qui se montrent aux autres (`cle` : pour
 *   les inviter, #426, propre au demandeur) ; Bearer d'un
 *   compte obligatoire (un invité : 401) ; 30 par minute et par visiteur.
 *
 * Refus : 400 `VALIDATION`, 401 `NON_IDENTIFIE`, 429 `TROP_DE_REQUETES`.
 */
final class PresenceController extends AbstractController
{
    public function __construct(
        private readonly EnCeMoment $enCeMoment,
        private readonly VisiteurToken $jetons,
        #[Autowire(service: 'limiter.presence_abonnement')] private readonly RateLimiterFactory $limiteAbonnement,
        #[Autowire(service: 'limiter.presence_abonnement_ip')] private readonly RateLimiterFactory $limiteAbonnementIp,
        #[Autowire(service: 'limiter.presence_visibles')] private readonly RateLimiterFactory $limiteVisibles,
    ) {
    }

    #[Route('/api/portail/presence/abonnement', name: 'api_portail_presence_abonnement', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function abonnement(Request $request): JsonResponse
    {
        // Par visiteur s'il est connecté ; sinon par adresse, plus largement (tout un musée sort par la même adresse)
        $visiteur = $this->jetons->fromRequest($request);
        $limite = null !== $visiteur
            ? $this->limiteAbonnement->create($visiteur->getId()->toRfc4122())
            : $this->limiteAbonnementIp->create((string) $request->getClientIp());
        if (!$limite->consume()->isAccepted()) {
            return self::trop();
        }
        $corps = '' === $request->getContent() ? [] : json_decode($request->getContent(), true);
        if (!\is_array($corps)) {
            return new JsonResponse(['error' => 'Corps JSON invalide.', 'code' => 'VALIDATION'], 400);
        }

        return $this->json(['mercure' => $this->enCeMoment->abonnement($visiteur, $corps['exposition'] ?? null, $corps['interactif'] ?? null, $request->getClientIp(), $corps['lancement'] ?? null)]);
    }

    #[Route('/api/portail/presence', name: 'api_portail_presence', methods: ['GET'], defaults: PorteeDeSession::JEU)]
    public function nombres(Request $request): JsonResponse
    {
        // json_encode direct : le sérialiseur de $this->json() rendrait [] pour les objets vides (identifiant → nombre)
        return new JsonResponse($this->enCeMoment->nombres($this->jetons->fromRequest($request), $request->query->all()['lancements'] ?? null));
    }

    #[Route('/api/portail/presence/visibles', name: 'api_portail_presence_visibles', methods: ['GET'])]
    public function visibles(Request $request): JsonResponse
    {
        $visiteur = $this->jetons->fromRequest($request);
        // Comptes seulement (décision du porteur) : un invité, qui ne peut pas se montrer, ne voit que les nombres
        if (null === $visiteur || CompteVisiteur::TYPE !== $visiteur->getType() || !$visiteur->isActive()) {
            return new JsonResponse(['error' => 'Connecte-toi pour voir qui joue en ce moment.', 'code' => 'NON_IDENTIFIE'], 401);
        }
        if (!$this->limiteVisibles->create($visiteur->getId()->toRfc4122())->consume()->isAccepted()) {
            return self::trop();
        }

        return $this->json($this->enCeMoment->visibles($visiteur, $request->query->get('exposition'), $request->query->get('q'), $request->query->get('interactif')));
    }

    private static function trop(): JsonResponse
    {
        return new JsonResponse(['error' => 'Trop de demandes : réessaie dans un instant.', 'code' => 'TROP_DE_REQUETES'], 429);
    }
}
