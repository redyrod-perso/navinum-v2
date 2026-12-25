<?php

namespace App\Controller\Api;

use App\Security\PorteeDeSession;
use Psr\Clock\ClockInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Horloge commune (#95) : heure du serveur, lue par la librairie (`api.horloge.synchroniser()`) pour corriger le
 * décalage de l'horloge de l'appareil. Les échéances publiées par le serveur sont absolues : chaque joueur voit le
 * même temps restant. Public, jamais mis en cache.
 */
final class HorlogeController extends AbstractController
{
    public function __construct(private readonly ClockInterface $clock)
    {
    }

    #[Route('/api/horloge', name: 'api_horloge', methods: ['GET'], defaults: PorteeDeSession::JEU)]
    public function __invoke(): JsonResponse
    {
        $maintenant = $this->clock->now();
        $reponse = new JsonResponse([
            'maintenant' => (int) $maintenant->format('Uv'),
            'date' => $maintenant->format('Y-m-d\TH:i:s.vP'),
        ]);
        $reponse->headers->set('Cache-Control', 'no-store');

        return $reponse;
    }
}
