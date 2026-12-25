<?php

namespace App\Security;

use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\KernelEvents;

/**
 * Ce qu'une session de jeu (badge, joueur remis à un jeu sur un écran du musée, #5) peut appeler : seulement les routes
 * `/api` marquées `defaults: PorteeDeSession::JEU`. Fermé par défaut : une route ajoutée sans marque répond 403
 * `NON_AUTORISE`, avant son contrôleur.
 *
 * À marquer : jouer, gagner des XP et des médailles, voir sa progression. Jamais ce qui lit ou change le compte, ni ce qui
 * montre d'autres visiteurs sur un écran public (tests/Functional/PorteeDeSessionTest.php tient la liste).
 */
final class PorteeDeSession
{
    private const MARQUE = '_session_de_jeu';
    /** À donner à `defaults` dans `#[Route]`. */
    public const JEU = [self::MARQUE => true];

    public function __construct(private readonly Security $security)
    {
    }

    /** Après le pare-feu (8), qui reconnaît le jeton. */
    #[AsEventListener(event: KernelEvents::REQUEST, priority: 7)]
    public function verifier(RequestEvent $event): void
    {
        $requete = $event->getRequest();
        if (!$event->isMainRequest() || !str_starts_with($requete->getPathInfo(), '/api')) {
            return;
        }
        $utilisateur = $this->security->getUser();
        if ($utilisateur instanceof VisiteurUser && $utilisateur->sessionDeJeu && true !== $requete->attributes->get(self::MARQUE)) {
            $event->setResponse(new JsonResponse(['error' => 'Avec un badge, tu peux jouer mais pas gérer ton compte.', 'code' => 'NON_AUTORISE'], 403));
        }
    }
}
