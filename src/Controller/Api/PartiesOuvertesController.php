<?php

namespace App\Controller\Api;

use App\Partie\PartiesOuvertes;
use App\Service\CompteVisiteur;
use App\Service\VisiteurToken;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Parties ouvertes du portail (#401, #498, {@see PartiesOuvertes}).
 *
 * - GET /api/portail/parties-ouvertes?exposition=&interactif= → { total, parties: [{ id, interactif, etape, exposition,
 *   jeu, titre, rendezVous: { titre, heure }|null, hote: { pseudo, avatar, avatarReglages }|null, joueurs, max, depuis,
 *   lien }] } : `rendezVous` = partie d'un rendez-vous programmé (#501), `hote` null tant que personne n'y est ; parties en lobby ouvertes par
 *   leur hôte, les plus récentes d'abord ; `titre` = nom de l'étape où se joue la partie (#591). Jamais le code de la partie ni
 *   l'identifiant d'un visiteur ; `id` sert à la rejoindre (`POST /api/session/ouverte/{id}/join`). Bearer d'un compte
 *   qui se montre aux autres : un visiteur sans compte reçoit 401 `NON_IDENTIFIE`, un compte caché 403 `PROFIL_CACHE`
 *   avec `total` et `parEtape` (les nombres, comme pour tous dans `GET /api/portail/presence`). 30 par minute et par visiteur (429
 *   `TROP_DE_REQUETES`).
 */
final class PartiesOuvertesController extends AbstractController
{
    public function __construct(
        private readonly PartiesOuvertes $partiesOuvertes,
        private readonly VisiteurToken $jetons,
        #[Autowire(service: 'limiter.parties_ouvertes')] private readonly RateLimiterFactory $limite,
    ) {
    }

    #[Route('/api/portail/parties-ouvertes', name: 'api_portail_parties_ouvertes', methods: ['GET'])]
    public function liste(Request $request): JsonResponse
    {
        $visiteur = $this->jetons->fromRequest($request);
        if (null === $visiteur || CompteVisiteur::TYPE !== $visiteur->getType() || !$visiteur->isActive()) {
            return new JsonResponse(['error' => 'Connectez-vous pour voir les parties ouvertes.', 'code' => 'NON_IDENTIFIE'], 401);
        }
        $id = $visiteur->getId()->toRfc4122();
        if (!$this->limite->create($id)->consume()->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de demandes : réessayez dans un instant.', 'code' => 'TROP_DE_REQUETES'], 429);
        }
        $exposition = $request->query->get('exposition');
        $interactif = $request->query->get('interactif');
        if (!$visiteur->isMontrerAuxAutres()) {
            $nombres = $this->partiesOuvertes->nombres($exposition, $interactif);

            return new JsonResponse([
                'error' => 'Montrez-vous aux autres visiteurs (réglage du profil) pour voir et rejoindre les parties ouvertes.',
                'code' => 'PROFIL_CACHE',
                'total' => $nombres['total'],
                'parEtape' => (object) $nombres['parEtape'], // objet JSON même vide
            ], 403);
        }

        return new JsonResponse($this->partiesOuvertes->liste($id, $exposition, $interactif));
    }
}
