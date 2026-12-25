<?php

namespace App\Controller\Api;

use App\Entity\Rfid;
use App\Entity\Visiteur;
use App\Service\BadgeRefuse;
use App\Service\Badges;
use App\Service\CompteVisiteur;
use App\Service\VisiteurToken;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Badge du visiteur connecté avec un compte (#5), toujours celui du jeton (Bearer) :
 * - GET    /api/visiteur/moi/badge                        → `{badge: {depuis}|null}`
 * - POST   /api/visiteur/moi/badge {numero, remplacer?}   → `{badge: {depuis}, identifiant}` ; `remplacer: true` exigé si
 *          un autre badge est déjà actif ; `identifiant` (à écrire sur le badge par Web NFC) n'est donné que cette fois,
 *          null si ce badge était déjà le sien
 * - DELETE /api/visiteur/moi/badge                        → 204, badge remis à zéro (sans badge : 204 aussi)
 *
 * Refus : 401 `NON_IDENTIFIE`, 403 `NON_AUTORISE` (invité), 400 `VALIDATION`, 404 `BADGE_INCONNU` (pas un
 * badge du musée), 409 `BADGE_DEJA_ENREGISTRE`,
 * `BADGE_DEJA_UTILISE`, `BADGE_DESACTIVE` ou `BADGE_RESERVE`, 429 `TROP_DE_TENTATIVES`. Le numéro du badge n'est jamais rendu.
 */
#[Route('/api/visiteur/moi/badge', name: 'api_badge_')]
final class BadgeController
{
    public function __construct(
        private readonly VisiteurToken $jetons,
        private readonly Badges $badges,
        #[Autowire(service: 'limiter.badge_activation')] private readonly RateLimiterFactory $limite,
        #[Autowire(service: 'limiter.badge_activation_echecs')] private readonly RateLimiterFactory $echecs,
        private readonly LoggerInterface $logger,
    ) {
    }

    #[Route('', name: 'lire', methods: ['GET'])]
    public function lire(Request $request): JsonResponse
    {
        $visiteur = $this->compte($request);

        return $visiteur instanceof Visiteur ? new JsonResponse(['badge' => self::vue($this->badges->duVisiteur($visiteur))]) : $visiteur;
    }

    #[Route('', name: 'activer', methods: ['POST'])]
    public function activer(Request $request): JsonResponse
    {
        $visiteur = $this->compte($request);
        if (!$visiteur instanceof Visiteur) {
            return $visiteur;
        }
        $echecs = $this->echecs->create('tous');
        if (!$this->limite->create($visiteur->getId()->toRfc4122())->consume()->isAccepted() || 0 === $echecs->consume(0)->getRemainingTokens()) {
            return new JsonResponse(['error' => 'Trop de tentatives : réessaie dans quelques minutes.', 'code' => 'TROP_DE_TENTATIVES'], 429);
        }
        $data = json_decode($request->getContent(), true);
        if (!\is_array($data) || !\is_string($data['numero'] ?? null)) {
            return new JsonResponse(['error' => 'Corps JSON attendu : {"numero": "…"}.', 'code' => 'VALIDATION'], 400);
        }
        try {
            $resultat = $this->badges->attribuer($visiteur, $data['numero'], true === ($data['remplacer'] ?? false));
        } catch (BadgeRefuse $e) {
            if ('BADGE_INCONNU' === $e->codeMetier && 0 === $echecs->consume()->getRemainingTokens()) {
                $this->logger->warning('Trop de badges non reconnus dans les profils : activations refusées un moment.');
            }

            return new JsonResponse(['error' => $e->getMessage(), 'code' => $e->codeMetier], $e->statut());
        }

        return new JsonResponse(['badge' => self::vue($resultat['badge']), 'identifiant' => $resultat['identifiant']]);
    }

    #[Route('', name: 'retirer', methods: ['DELETE'])]
    public function retirer(Request $request): Response
    {
        $visiteur = $this->compte($request);
        if (!$visiteur instanceof Visiteur) {
            return $visiteur;
        }
        $this->badges->retirer($visiteur);

        return new Response(null, 204);
    }

    private function compte(Request $request): Visiteur|JsonResponse
    {
        $visiteur = $this->jetons->fromRequest($request);
        if (null === $visiteur) {
            return new JsonResponse(['error' => 'Connecte-toi pour gérer ton badge.', 'code' => 'NON_IDENTIFIE'], 401);
        }
        if (CompteVisiteur::TYPE !== $visiteur->getType()) {
            return new JsonResponse(['error' => 'Crée un compte pour activer un badge.', 'code' => 'NON_AUTORISE'], 403);
        }

        return $visiteur;
    }

    /** @return array{depuis: ?string}|null */
    private static function vue(?Rfid $badge): ?array
    {
        return null === $badge ? null : ['depuis' => $badge->getAttribueAt()?->format(\DATE_ATOM)];
    }
}
