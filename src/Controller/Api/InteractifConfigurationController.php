<?php

namespace App\Controller\Api;

use App\Entity\Interactif;
use App\Partie\ConfigurationPartie;
use App\Security\PorteeDeSession;
use App\Service\MediasConfiguration;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/**
 * Configuration d'un interactif en **mode autonome** (#97), sans lien de lancement : défauts du manifeste ⊕
 * configuration de l'interactif réglée dans l'admin. Lecture publique, comme le contexte de lancement qui transmet
 * déjà cette configuration à l'interactif ; l'identifiant est celui du manifeste (`id`).
 *
 * GET /api/interactifs/{id}/configuration → `{ interactif: {id, libelle, version}, config, medias, reglages }` ; 404 `INTROUVABLE`.
 * `?reglages=<clé>` (#821) : réglages de la partie en cours où le joueur revient, comme `GET /api/launch/{token}`.
 */
final class InteractifConfigurationController extends AbstractController
{
    #[Route('/api/interactifs/{id}/configuration', name: 'api_interactif_configuration', requirements: ['id' => '[0-9a-fA-F-]{36}'], methods: ['GET'], priority: 10, defaults: PorteeDeSession::JEU)]
    public function configuration(string $id, Request $request, EntityManagerInterface $em, MediasConfiguration $medias, ConfigurationPartie $configurations): JsonResponse
    {
        $interactif = Uuid::isValid($id) ? $em->find(Interactif::class, Uuid::fromString($id)) : null;
        if (null === $interactif) {
            return $this->json(['error' => 'Interactif introuvable', 'code' => 'INTROUVABLE'], 404);
        }

        $cle = $request->query->all()['reglages'] ?? null;
        $gardes = $configurations->enCours(\is_string($cle) ? $cle : null, $interactif->getId()->toRfc4122(), null);
        $config = $medias->publique($interactif, $gardes['config'] ?? $interactif->getConfigurationEffective(), $gardes['schema'] ?? null); // sans secrets (#98), images absolues (#148)

        return $this->json([
            'interactif' => [
                'id' => $interactif->getId()->toRfc4122(),
                'libelle' => $interactif->getLibelle(),
                'version' => $interactif->getVersion(),
            ],
            'config' => (object) $config,
            'medias' => (object) $medias->adressesDesTextes($interactif, $config, $gardes['schema'] ?? null), // images des textes mis en forme (#578)
            'reglages' => null === $gardes ? null : $cle, // réglages d'une partie en cours (#821), sinon ceux du moment
        ]);
    }
}
