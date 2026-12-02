<?php

namespace App\Partie;

use Psr\Cache\CacheItemPoolInterface;
use Psr\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Signaux éphémères entre les joueurs d'une partie (#255) : messages courts (positions, signaux prédéfinis, réactions)
 * publiés au groupe par Mercure, jamais gardés en base.
 *
 * ## Fréquence
 * Intervalle minimal entre deux signaux d'un même joueur, réglé par l'interactif à la racine de son `configSchema` :
 * `"x-navinum": { "signaux": { "intervalle": 250 } }` (millisecondes, défaut INTERVALLE_DEFAUT), jamais en dessous de
 * la limite du serveur (`PARTIE_SIGNAL_INTERVALLE_MIN`) ni au-dessus d'INTERVALLE_MAX.
 *
 * Le débit se compte dans un pool de cache (`cache.signaux`), jamais en mémoire du service (FrankenPHP en mode worker :
 * service sans état). Algorithme GCRA, équivalent d'un seau de RAFALE jetons rempli d'un jeton par intervalle, à la
 * milliseconde : la moyenne est tenue, une petite rafale (gigue du réseau) est tolérée. Deux requêtes simultanées du
 * même joueur peuvent passer toutes deux (pas de verrou) : la limite protège le serveur, elle n'a pas à être exacte.
 */
final class Signaux
{
    /** Intervalle par défaut entre deux signaux d'un joueur (ms) : 4 par seconde. */
    public const INTERVALLE_DEFAUT = 250;

    /** Intervalle maximal accepté dans la configuration (ms). */
    public const INTERVALLE_MAX = 60_000;

    /** Signaux qu'un joueur peut envoyer d'affilée avant d'être tenu à l'intervalle (gigue du réseau). */
    public const RAFALE = 3;
    /** Durée minimale de conservation de l'état d'un joueur dans le cache (secondes de temps réel). */
    public const GARDE_ETAT = 60;

    /** Taille maximale des données d'un signal (JSON encodé, octets). */
    public const TAILLE_MAX = 512;

    /** Type d'un signal : libre côté jeu, court (ex. `position`, `ping`, `reaction.bravo`). */
    public const MOTIF_TYPE = '/^[a-z][a-z0-9._-]{0,31}$/';

    public function __construct(
        #[Autowire(service: 'cache.signaux')] private readonly CacheItemPoolInterface $cache,
        private readonly ClockInterface $clock,
        #[Autowire('%env(int:PARTIE_SIGNAL_INTERVALLE_MIN)%')] private readonly int $intervalleMin,
    ) {
    }

    /** Intervalle déclaré par le `configSchema` d'un interactif (`x-navinum.signaux.intervalle`), ou null. */
    public static function intervalleDeclare(?array $schema): ?int
    {
        $valeur = $schema['x-navinum']['signaux']['intervalle'] ?? null;

        return \is_int($valeur) && $valeur > 0 ? $valeur : null;
    }

    /** Intervalle appliqué (ms) : celui de la configuration (ou le défaut), borné par la limite du serveur. */
    public function intervalle(mixed $configure): int
    {
        $intervalle = \is_int($configure) && $configure > 0 ? $configure : self::INTERVALLE_DEFAUT;

        return min(self::INTERVALLE_MAX, max($this->intervalleMin, 1, $intervalle));
    }

    /**
     * Compte un signal de l'émetteur `$cle` : true s'il respecte l'intervalle, false s'il arrive trop tôt (il n'est
     * alors pas compté).
     */
    public function accepter(string $cle, int $intervalle): bool
    {
        $maintenant = (float) $this->clock->now()->format('U.u') * 1000;
        $item = $this->cache->getItem('signal_'.hash('xxh128', $cle));
        $prevu = $item->isHit() ? (float) $item->get() : $maintenant; // heure théorique du prochain signal (GCRA)
        $prevu = max($prevu, $maintenant);
        if ($prevu - $maintenant > (self::RAFALE - 1) * $intervalle) {
            return false;
        }
        $suivant = $prevu + $intervalle;
        $item->set($suivant);
        // L'expiration du cache se compte en temps réel, pas avec l'horloge du serveur : on garde l'état au moins une
        // minute pour qu'il ne dépende pas de la vitesse de la machine (un état plus ancien ne change rien au calcul,
        // l'heure prévue étant bornée par l'heure actuelle).
        $item->expiresAfter(max(self::GARDE_ETAT, (int) ceil(($suivant - $maintenant) / 1000)));
        $this->cache->save($item);

        return true;
    }
}
