<?php

namespace App\TempsReel;

use Psr\Log\LoggerInterface;
use Symfony\Component\Mercure\HubInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;
use Symfony\Contracts\HttpClient\ResponseInterface;

/**
 * Présence vue par le serveur (#257) : qui est abonné en ce moment au canal privé d'un topic, d'après l'API des
 * abonnements du hub Mercure intégré (`/.well-known/mercure/subscriptions/{topic}`), avec un jeton d'abonnement limité à
 * ce topic. Rend les `payload` des abonnés actifs (ex. `['joueur' => 'Léa']`), ou null si le hub ne répond pas : le
 * serveur ne décide alors rien sur la présence (jamais d'erreur pour le joueur).
 */
final class Presence
{
    /** Délai maximal d'une lecture (secondes) : la présence ne doit jamais ralentir une partie. */
    private const DELAI = 1.0;

    public function __construct(
        private readonly HubInterface $hub,
        private readonly TempsReel $tempsReel,
        private readonly HttpClientInterface $http,
        private readonly LoggerInterface $logger,
        private readonly JournalTempsReel $journal,
    ) {
    }

    /**
     * Le hub répond-il d'ici à une lecture de présence (adresse, clé et API des abonnements) ? Contrôle de la page Santé
     * depuis le worker (#609) : rien au journal temps réel.
     */
    public function lisible(string $topic): bool
    {
        try {
            return 200 === $this->demander($topic)->getStatusCode();
        } catch (\Throwable) {
            return false;
        }
    }

    private function demander(string $topic): ResponseInterface
    {
        $jeton = $this->tempsReel->abonnement([$topic], [], true, journal: false)['jeton'];

        return $this->http->request('GET', rtrim($this->hub->getUrl(), '/').'/subscriptions/'.rawurlencode($topic), [
            'headers' => ['Authorization' => 'Bearer '.$jeton, 'Accept' => 'application/ld+json'],
            'timeout' => self::DELAI,
            'max_duration' => self::DELAI,
        ]);
    }

    /** @return list<array<string, mixed>>|null payloads des abonnés actifs, null si inconnu */
    public function abonnes(string $topic): ?array
    {
        $debut = hrtime(true);
        try {
            $reponse = $this->demander($topic);
            if (200 !== $statut = $reponse->getStatusCode()) {
                $this->journal->noter('presence', ['topic' => $topic, 'ok' => false, 'statut' => $statut, 'duree_ms' => TempsReel::depuis($debut)]);

                return null;
            }
            $donnees = $reponse->toArray(false);
        } catch (\Throwable $e) {
            $this->logger->info('Présence Mercure illisible', ['topic' => $topic, 'error' => $e->getMessage()]);
            $this->journal->noter('presence', ['topic' => $topic, 'ok' => false, 'erreur' => $e::class, 'duree_ms' => TempsReel::depuis($debut)]);

            return null;
        }
        $abonnes = [];
        foreach (\is_array($donnees['subscriptions'] ?? null) ? $donnees['subscriptions'] : [] as $abonnement) {
            if (\is_array($abonnement) && false !== ($abonnement['active'] ?? true) && \is_array($abonnement['payload'] ?? null)) {
                $abonnes[] = $abonnement['payload'];
            }
        }
        $this->journal->noter('presence', [
            'topic' => $topic,
            'ok' => true,
            'abonnes' => array_values(array_filter(array_map(static fn (array $p) => \is_string($p['joueur'] ?? null) ? $p['joueur'] : null, $abonnes))),
            'duree_ms' => TempsReel::depuis($debut),
        ]);

        return $abonnes;
    }
}
