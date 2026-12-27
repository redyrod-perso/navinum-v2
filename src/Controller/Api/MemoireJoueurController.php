<?php

namespace App\Controller\Api;

use App\Entity\Interactif;
use App\Entity\MemoireJoueur;
use App\Security\PorteeDeSession;
use App\Service\MemoireJoueurs;
use App\Service\VisiteurToken;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/**
 * Mémoire du joueur par interactif (#176), toujours celle du visiteur du jeton (Bearer) :
 * - GET    /api/visiteur/moi/memoire/{interactif}            → `{etat: {…}|null, modifieeLe: …|null}`
 * - PUT    /api/visiteur/moi/memoire/{interactif} {etat: {…}} → `{etat, modifieeLe}` (objet JSON, 32 Ko au plus)
 * - DELETE /api/visiteur/moi/memoire/{interactif}            → 204
 * Erreurs : NON_IDENTIFIE (401), INTROUVABLE (404, interactif inconnu), VALIDATION (400).
 */
#[Route('/api/visiteur/moi/memoire/{interactif}', name: 'api_memoire_joueur_')]
final class MemoireJoueurController extends AbstractController
{
    public function __construct(
        private readonly VisiteurToken $tokens,
        private readonly MemoireJoueurs $memoires,
        private readonly EntityManagerInterface $em,
    ) {
    }

    #[Route('', name: 'lire', methods: ['GET'], defaults: PorteeDeSession::JEU)]
    public function lire(Request $request, string $interactif): JsonResponse
    {
        [$visiteur, $jeu, $erreur] = $this->resoudre($request, $interactif);
        if (null !== $erreur) {
            return $erreur;
        }

        return new JsonResponse(self::vue($this->memoires->trouver($visiteur, $jeu)));
    }

    #[Route('', name: 'ecrire', methods: ['PUT'], defaults: PorteeDeSession::JEU)]
    public function ecrire(Request $request, string $interactif): JsonResponse
    {
        [$visiteur, $jeu, $erreur] = $this->resoudre($request, $interactif);
        if (null !== $erreur) {
            return $erreur;
        }
        $data = json_decode($request->getContent(), true);
        if (!\is_array($data) || !\array_key_exists('etat', $data)) {
            return new JsonResponse(['error' => 'Corps JSON attendu : {"etat": {…}}.', 'code' => 'VALIDATION'], 400);
        }
        try {
            return new JsonResponse(self::vue($this->memoires->ecrire($visiteur, $jeu, $data['etat'])));
        } catch (\InvalidArgumentException $e) {
            return new JsonResponse(['error' => $e->getMessage(), 'code' => 'VALIDATION'], 400);
        }
    }

    #[Route('', name: 'effacer', methods: ['DELETE'], defaults: PorteeDeSession::JEU)]
    public function effacer(Request $request, string $interactif): Response
    {
        [$visiteur, $jeu, $erreur] = $this->resoudre($request, $interactif);
        if (null !== $erreur) {
            return $erreur;
        }
        $this->memoires->effacer($visiteur, $jeu);

        return new Response(null, 204);
    }

    /** @return array{0: ?\App\Entity\Visiteur, 1: ?Interactif, 2: ?JsonResponse} */
    private function resoudre(Request $request, string $interactif): array
    {
        $visiteur = $this->tokens->fromRequest($request);
        if (null === $visiteur) {
            return [null, null, new JsonResponse(['error' => 'Connecte-toi pour retrouver ta progression.', 'code' => 'NON_IDENTIFIE'], 401)];
        }
        $jeu = Uuid::isValid($interactif) ? $this->em->getRepository(Interactif::class)->find(Uuid::fromString($interactif)) : null;
        if (null === $jeu) {
            return [$visiteur, null, new JsonResponse(['error' => 'Interactif inconnu.', 'code' => 'INTROUVABLE'], 404)];
        }

        return [$visiteur, $jeu, null];
    }

    /** @return array{etat: array<mixed>|null, modifieeLe: ?string} */
    private static function vue(?MemoireJoueur $memoire): array
    {
        return [
            'etat' => $memoire?->getEtat(),
            'modifieeLe' => $memoire?->getUpdatedAt()->format(\DATE_ATOM),
        ];
    }
}
