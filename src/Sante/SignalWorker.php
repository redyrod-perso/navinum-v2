<?php

namespace App\Sante;

use App\Portail\EnCeMoment;
use App\TempsReel\Presence;
use Psr\Cache\CacheItemPoolInterface;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\Messenger\Event\WorkerRunningEvent;

/**
 * Signal de vie du worker Messenger (#86) : à chaque tour de boucle (au plus toutes les 30 s), le worker note
 * l'heure dans le cache de l'application, partagé avec le conteneur web. La page Santé en déduit s'il tourne.
 *
 * Il note aussi s'il joint le hub temps réel (#609) : l'application peut le joindre et le worker non (autre conteneur),
 * et lui seul suit la présence, ferme les parties abandonnées et ouvre celles des rendez-vous.
 */
final class SignalWorker
{
    public const CLE = 'sante_worker_vivant';
    /** Dernier contrôle du hub par le worker : `['a' => heure, 'ok' => bool]`. */
    public const CLE_HUB = 'sante_worker_hub';
    private const INTERVALLE = 30;

    private int $dernier = 0;

    public function __construct(private readonly CacheItemPoolInterface $cacheApp, private readonly Presence $presence)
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
        $hub = $this->cacheApp->getItem(self::CLE_HUB);
        $this->cacheApp->save($hub->set(['a' => $maintenant, 'ok' => $this->presence->lisible(EnCeMoment::TOPIC)])->expiresAfter(86400));
    }
}
