<?php

namespace App\Partie;

use Psr\Cache\CacheItemInterface;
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
    /** Idem quand l'état porte un bilan pas encore écrit (#609). */
    public const GARDE_BILAN = 900;

    /** Durée couverte par un bilan (ms, #609). */
    public const PERIODE = 60_000;
    /** Types de signal comptés à part dans un bilan. */
    public const TYPES_MAX = 8;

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
        [$item, $etat] = $this->lire($cle);
        $suivant = $this->prochain($etat, $intervalle);
        if (null === $suivant) {
            return false;
        }
        $this->garder($item, ['prevu' => $suivant] + $etat);

        return true;
    }

    /**
     * Comme `accepter()`, et tient le bilan de l'émetteur pour le journal (#609, {@see JournalSignaux}) dans le même état :
     * ni lecture ni écriture de plus par signal accepté. `bilan` : celui de la période qui vient de finir (PERIODE), à
     * écrire maintenant ; `premierRefus` : ce refus est le premier de la période.
     *
     * @return array{accepte: bool, premierRefus: bool, bilan: array<string, mixed>|null}
     */
    public function compter(string $cle, int $intervalle, string $type): array
    {
        [$item, $etat] = $this->lire($cle);
        $maintenant = $this->maintenant();
        $bilan = $etat['bilan'] ?? null;
        $fini = null !== $bilan && $maintenant - $bilan['de'] >= self::PERIODE ? $bilan : null;
        if (null === $bilan || null !== $fini) {
            $bilan = ['de' => $maintenant, 'a' => $maintenant, 'acceptes' => 0, 'types' => [], 'refus' => 0, 'echecs' => 0, 'lentes' => 0];
        }
        $suivant = $this->prochain($etat, $intervalle);
        if (null === $suivant) {
            ++$bilan['refus'];
        } else {
            $etat['prevu'] = $suivant;
            ++$bilan['acceptes'];
            // Le type vient du jeu : nombre borné, les suivants ensemble
            $type = isset($bilan['types'][$type]) || \count($bilan['types']) < self::TYPES_MAX ? $type : 'autres';
            $bilan['types'][$type] = ($bilan['types'][$type] ?? 0) + 1;
        }
        $bilan['a'] = $maintenant;
        $this->garder($item, ['bilan' => $bilan] + $etat);

        return ['accepte' => null !== $suivant, 'premierRefus' => null === $suivant && 1 === $bilan['refus'], 'bilan' => $fini];
    }

    /** Ajoute au bilan un signal accepté mais mal publié (`echecs` ou `lentes`) ; true si c'est le premier de la période. */
    public function incident(string $cle, string $genre): bool
    {
        [$item, $etat] = $this->lire($cle);
        $maintenant = $this->maintenant();
        $etat['bilan'] ??= ['de' => $maintenant, 'a' => $maintenant, 'acceptes' => 0, 'types' => [], 'refus' => 0, 'echecs' => 0, 'lentes' => 0];
        $nombre = ++$etat['bilan'][$genre];
        $this->garder($item, $etat);

        return 1 === $nombre;
    }

    /**
     * Bilan en cours de cet émetteur, remis à zéro (joueur parti, partie finie) ; null s'il n'a rien envoyé.
     *
     * @return array<string, mixed>|null
     */
    public function solder(string $cle): ?array
    {
        [$item, $etat] = $this->lire($cle);
        $bilan = $etat['bilan'] ?? null;
        if (null !== $bilan) {
            unset($etat['bilan']);
            $this->garder($item, $etat);
        }

        return $bilan;
    }

    /** Heure du serveur, en millisecondes. */
    private function maintenant(): float
    {
        return (float) $this->clock->now()->format('U.u') * 1000;
    }

    /** Heure théorique du signal d'après (GCRA) si celui-ci respecte l'intervalle, sinon null. */
    private function prochain(array $etat, int $intervalle): ?float
    {
        $maintenant = $this->maintenant();
        $prevu = max($etat['prevu'] ?? $maintenant, $maintenant);

        return $prevu - $maintenant > (self::RAFALE - 1) * $intervalle ? null : $prevu + $intervalle;
    }

    /** @return array{CacheItemInterface, array{prevu?: float, bilan?: array<string, mixed>}} */
    private function lire(string $cle): array
    {
        $item = $this->cache->getItem('signal_'.hash('xxh128', $cle));
        $etat = $item->isHit() ? $item->get() : null;

        return [$item, \is_array($etat) ? $etat : []]; // autre forme (avant #609) : comme un premier signal
    }

    private function garder(CacheItemInterface $item, array $etat): void
    {
        $item->set($etat);
        // L'expiration du cache se compte en temps réel, pas avec l'horloge du serveur : on garde l'état au moins une
        // minute pour qu'il ne dépende pas de la vitesse de la machine (un état plus ancien ne change rien au calcul,
        // l'heure prévue étant bornée par l'heure actuelle). Avec un bilan : le temps qu'un joueur arrêté reparte.
        $reste = (int) ceil((($etat['prevu'] ?? 0) - $this->maintenant()) / 1000);
        $item->expiresAfter(max(isset($etat['bilan']) ? self::GARDE_BILAN : self::GARDE_ETAT, $reste));
        $this->cache->save($item);
    }
}
