<?php

namespace App\Sante;

use Psr\Cache\CacheItemPoolInterface;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\Messenger\Event\WorkerRunningEvent;

/**
 * Signal de vie du worker Messenger (#86) : à chaque tour de boucle (au plus toutes les 30 s), le worker note
 * l'heure dans le cache de l'application, partagé avec le conteneur web. La page Santé en déduit s'il tourne.
 */
final class SignalWorker
{
    public const CLE = 'sante_worker_vivant';
    private const INTERVALLE = 30;

    private int $dernier = 0;

    public function __construct(private readonly CacheItemPoolInterface $cacheApp)
    {
    }

    #[AsEventListener]
    public function __invoke(WorkerRunningEvent $evenement): void
    {
        $maintenant = time();
        if ($maintenant - $this->dernier < self::INTERVALLE) {
            return;
        }
        $this->dernier = $maintenant;
        $item = $this->cacheApp->getItem(self::CLE);
        $this->cacheApp->save($item->set($maintenant)->expiresAfter(86400));
    }
}
