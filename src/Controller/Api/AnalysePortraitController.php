<?php

namespace App\Controller\Api;

use App\Avatar\AnalyseImpossible;
use App\Avatar\AnalysePortrait;
use App\Service\VisiteurToken;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Avatar composé à partir d'une photo (#405), API du portail :
 *
 * - GET  /api/portail/avatar/analyse → `{ disponible, autorise }` : le service est-il configuré, et le joueur connecté
 *   (Bearer facultatif) peut-il envoyer une photo (`null` sans joueur) ; sinon le portail ne propose pas la photo.
 * - POST /api/portail/avatar/analyse `{ image, consentement: true }` (Bearer obligatoire) → `{ proposition }` :
 *   réglages proposés (`coupe`, `cheveux`, `peau`, `accessoire`, seulement ceux reconnus, valeurs du créateur).
 *   `image` : JPEG ou WebP en base64 (préfixe `data:` accepté), 700 Ko et 1024 px de côté au plus (le corps
 *   entier tient sous la limite de 1 MB du Caddyfile).
 *
 * L'image n'est ni stockée, ni écrite sur le disque, ni journalisée. Refus : 401 `NON_IDENTIFIE`, 400 `VALIDATION`
 * (consentement absent, image refusée), 403 `NON_AUTORISE` (moins de 15 ans, accord des parents non recueilli),
 * 429 `TROP_DE_TENTATIVES` (5 analyses par jour et par visiteur), 503 `SERVEUR` (service désactivé ou en échec).
 */
final class AnalysePortraitController extends AbstractController
{
    /** Corps de la requête au-delà duquel rien n'est décodé (la limite des corps `/api/*` du Caddyfile) */
    private const CORPS_MAX = 1_000_000;

    public function __construct(
        private readonly AnalysePortrait $analyse,
        private readonly VisiteurToken $jetons,
        #[Autowire(service: 'limiter.analyse_portrait')] private readonly RateLimiterFactory $limiteVisiteur,
        #[Autowire(service: 'limiter.analyse_portrait_ip')] private readonly RateLimiterFactory $limiteIp,
    ) {
    }

    #[Route('/api/portail/avatar/analyse', name: 'api_portail_avatar_analyse_etat', methods: ['GET'])]
    public function etat(Request $request): JsonResponse
    {
        $joueur = $this->jetons->fromRequest($request);

        return $this->json([
            'disponible' => $this->analyse->disponible(),
            'autorise' => null === $joueur ? null : $this->analyse->autorise($joueur),
        ]);
    }

    #[Route('/api/portail/avatar/analyse', name: 'api_portail_avatar_analyse', methods: ['POST'])]
    public function analyser(Request $request): JsonResponse
    {
        $joueur = $this->jetons->fromRequest($request);
        if (null === $joueur) {
            return self::refus('Connectez-vous pour composer votre avatar.', 'NON_IDENTIFIE', 401);
        }
        if (!$this->analyse->disponible()) {
            return self::refus('La composition à partir d\'une photo n\'est pas disponible.', 'SERVEUR', 503);
        }
        if (!$this->analyse->autorise($joueur)) {
            return self::refus('La composition à partir d\'une photo demande l\'accord de tes parents : compose ton avatar à la main.', 'NON_AUTORISE', 403);
        }
        if (\strlen($request->getContent()) > self::CORPS_MAX) {
            return self::refus('Image trop lourde (700 Ko au plus).', 'VALIDATION', 400);
        }
        $donnees = json_decode($request->getContent(), true);
        if (!\is_array($donnees) || true !== ($donnees['consentement'] ?? null)) {
            return self::refus('Accepte l\'utilisation de ta photo pour composer ton avatar.', 'VALIDATION', 400);
        }
        try {
            [$image, $type] = AnalysePortrait::image($donnees['image'] ?? null);
        } catch (\InvalidArgumentException $e) {
            return self::refus($e->getMessage(), 'VALIDATION', 400);
        } finally {
            unset($donnees);
        }
        if (!$this->limiteIp->create((string) $request->getClientIp())->consume()->isAccepted()
            || !$this->limiteVisiteur->create((string) $joueur->getId())->consume()->isAccepted()) {
            return self::refus('Trop d\'analyses aujourd\'hui : retouche ton avatar à la main, ou réessaie demain.', 'TROP_DE_TENTATIVES', 429);
        }
        try {
            return $this->json(['proposition' => $this->analyse->analyser($image, $type)]);
        } catch (AnalyseImpossible) {
            return self::refus('L\'analyse de la photo n\'a pas abouti : compose ton avatar à la main, ou réessaie.', 'SERVEUR', 503);
        } finally {
            unset($image);
        }
    }

    private static function refus(string $message, string $code, int $statut): JsonResponse
    {
        return new JsonResponse(['error' => $message, 'code' => $code], $statut);
    }
}
