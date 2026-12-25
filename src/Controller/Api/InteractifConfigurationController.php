<?php

namespace App\Controller\Api;

use App\Entity\Interactif;
use App\Security\PorteeDeSession;
use App\Service\MediasConfiguration;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/**
 * Configuration d'un interactif en **mode autonome** (#97), sans lien de lancement : défauts du manifeste ⊕
 * configuration de l'interactif réglée dans l'admin. Lecture publique, comme le contexte de lancement qui transmet
 * déjà cette configuration à l'interactif ; l'identifiant est celui du manifeste (`id`).
 *
 * GET /api/interactifs/{id}/configuration → `{ interactif: {id, libelle, version}, config, medias }` ; 404 `INTROUVABLE`.
 */
final class InteractifConfigurationController extends AbstractController
{
    #[Route('/api/interactifs/{id}/configuration', name: 'api_interactif_configuration', requirements: ['id' => '[0-9a-fA-F-]{36}'], methods: ['GET'], priority: 10, defaults: PorteeDeSession::JEU)]
    public function configuration(string $id, EntityManagerInterface $em, MediasConfiguration $medias): JsonResponse
    {
        $interactif = Uuid::isValid($id) ? $em->find(Interactif::class, Uuid::fromString($id)) : null;
        if (null === $interactif) {
            return $this->json(['error' => 'Interactif introuvable', 'code' => 'INTROUVABLE'], 404);
        }

        $config = $medias->publique($interactif, $interactif->getConfigurationEffective()); // sans secrets (#98), images absolues (#148)

        return $this->json([
            'interactif' => [
                'id' => $interactif->getId()->toRfc4122(),
                'libelle' => $interactif->getLibelle(),
                'version' => $interactif->getVersion(),
            ],
            'config' => (object) $config,
            'medias' => (object) $medias->adressesDesTextes($interactif, $config), // images des textes mis en forme (#578)
        ]);
    }
}
