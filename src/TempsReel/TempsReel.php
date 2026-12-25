<?php

namespace App\TempsReel;

use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Target;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\Mercure\HubInterface;
use Symfony\Component\Mercure\Jwt\Grant;
use Symfony\Component\Mercure\Jwt\TokenFactoryInterface;
use Symfony\Component\Mercure\Update;
use Symfony\Component\Uid\Uuid;

/**
 * Temps réel de Navinum (#95) : toutes les publications passent par ce service.
 *
 * - **Enveloppe unique** : `{ id, type, version, date, donnees }` ; `id` est aussi l'identifiant de l'événement
 *   Mercure (SSE `id:`), ce qui permet la reprise après coupure (`Last-Event-ID`, historique du hub).
 * - **Canaux privés** : les publications sont privées par défaut ; seul un abonné muni d'un jeton d'abonnement
 *   (`abonnement()`, JWT limité aux topics donnés) les reçoit.
 * - **Présence** : le jeton autorise aussi la lecture des abonnements Mercure du topic (qui est connecté), avec
 *   le `payload` donné (ex. le nom du joueur).
 * - **Horloge commune** : `date` est l'heure du serveur ; les échéances sont publiées en absolu.
 * - Une indisponibilité du hub ne fait **jamais** échouer une requête : la publication est « best effort ».
 * - **Journal** (#425) : chaque publication et chaque abonnement délivré sont notés dans le canal `temps_reel`
 *   ({@see JournalTempsReel}) : type, partie, émetteur, taille, durée, identifiant rendu par le hub.
 */
final class TempsReel
{
    /** Version de l'enveloppe (changera si sa forme change). */
    public const VERSION = 1;

    /** Durée de validité par défaut d'un jeton d'abonnement. */
    public const DUREE_JETON = 4 * 3600;

    public function __construct(
        private readonly HubInterface $hub,
        #[Target('default')] // fabrique de jetons du hub par défaut (autowiring par nom déprécié en Symfony 8.1)
        private readonly TokenFactoryInterface $jetons,
        private readonly LoggerInterface $logger,
        private readonly RequestStack $requests,
        private readonly ClockInterface $clock,
        private readonly JournalTempsReel $journal,
    ) {
    }

    /**
     * Enveloppe d'un événement.
     *
     * @return array{id: string, type: string, version: int, date: string, donnees: array|object}
     */
    public function enveloppe(string $type, array|object $donnees, int $version = self::VERSION): array
    {
        return [
            'id' => 'urn:uuid:'.Uuid::v7()->toRfc4122(),
            'type' => $type,
            'version' => $version,
            'date' => $this->clock->now()->format('Y-m-d\TH:i:s.vP'),
            'donnees' => [] === $donnees ? new \stdClass() : $donnees, // toujours un objet JSON
        ];
    }

    /**
     * Publie un événement (privé par défaut). Ne lève jamais d'exception.
     *
     * @param array{partie?: ?string, emetteur?: ?string, aNoter?: ?callable(array<string, mixed>): bool} $journal
     *        Pour le journal temps réel : code de la partie, émetteur (pseudo du joueur dans la partie), et `aNoter` pour des
     *        publications très nombreuses (#609) : reçoit la ligne prête (`ok`, `duree_ms`…), dit s'il faut l'écrire
     *
     * @return string|null Identifiant de l'événement, ou null si le hub n'a pas pu être joint
     */
    public function publier(string $topic, string $type, array|object $donnees, bool $prive = true, array $journal = []): ?string
    {
        $enveloppe = $this->enveloppe($type, $donnees);
        $debut = hrtime(true);
        $ligne = ['type' => $type, 'topic' => $topic, 'partie' => $journal['partie'] ?? null, 'emetteur' => $journal['emetteur'] ?? null];
        try {
            $corps = json_encode($enveloppe, \JSON_UNESCAPED_UNICODE | \JSON_THROW_ON_ERROR);
            $ligne['taille'] = \strlen($corps);
            $id = $this->hub->publish(new Update($topic, $corps, $prive, $enveloppe['id']));
            $this->noter($ligne + ['id' => $id, 'duree_ms' => self::depuis($debut), 'ok' => true], $journal['aNoter'] ?? null);

            return $enveloppe['id'];
        } catch (\Throwable $e) {
            $this->logger->warning('Publication Mercure impossible', ['topic' => $topic, 'type' => $type, 'error' => $e->getMessage()]);
            $this->noter($ligne + ['duree_ms' => self::depuis($debut), 'ok' => false, 'erreur' => $e::class], $journal['aNoter'] ?? null);

            return null;
        }
    }

    private function noter(array $ligne, ?callable $aNoter): void
    {
        if (null === $aNoter || $aNoter($ligne)) {
            $this->journal->noter('publication', $ligne);
        }
    }

    /** Millisecondes écoulées depuis `$debut` (hrtime), arrondies au dixième. */
    public static function depuis(int $debut): float
    {
        return round((hrtime(true) - $debut) / 1e6, 1);
    }

    /**
     * Autorisation d'abonnement à des topics privés, à remettre à l'interactif (la librairie l'envoie au hub dans
     * l'en-tête `Authorization`).
     *
     * @param list<string>         $topics   Topics autorisés (jamais de gabarit large)
     * @param array<string, mixed> $payload  Visible des autres abonnés dans la présence (ex. `['joueur' => 'Léa']`)
     * @param bool                 $presence Autoriser aussi la présence (abonnements Mercure) de ces topics
     * @param bool                 $journal  Noter l'abonnement dans le journal temps réel (non pour les jetons que le
     *                                       serveur se fait à lui-même, ex. lecture de la présence)
     *
     * @return array{hub: string, jeton: string, expire: string}
     */
    public function abonnement(array $topics, array $payload = [], bool $presence = false, ?\DateTimeImmutable $expire = null, bool $journal = true): array
    {
        $expire ??= $this->clock->now()->modify('+'.self::DUREE_JETON.' seconds');
        $expire = (new \DateTimeImmutable())->setTimestamp($expire->getTimestamp()); // exp à la seconde
        $autorises = array_values($topics);
        if ($presence) {
            foreach ($topics as $topic) {
                $autorises[] = self::topicPresence($topic);
            }
        }
        $claims = ['exp' => $expire];
        if ([] !== $payload) {
            $claims['mercure'] = ['payload' => $payload];
        }
        // Journal : topics et nom du joueur seulement (jamais le jeton)
        foreach ($journal ? $topics : [] as $topic) {
            $this->journal->noter('abonnement', [
                'topic' => $topic,
                'emetteur' => \is_string($payload['joueur'] ?? null) ? $payload['joueur'] : null,
                'presence' => $presence,
                'expire' => $expire->format(\DATE_ATOM),
            ]);
        }

        return [
            'hub' => $this->hubPublic(),
            // Droit d'abonnement seulement, jamais de publication (protocole 0.x : claim `mercure.subscribe`)
            'jeton' => $this->jetons->create([new Grant([Grant::ACTION_SUBSCRIBE], $autorises)], $claims),
            'expire' => $expire->format(\DATE_ATOM),
        ];
    }

    /**
     * Sélecteur des abonnements Mercure d'un topic (présence). L'encodage est celui du hub : nos topics ne contiennent
     * que `[a-z0-9/-]`, seul `/` est encodé (`%2F`).
     */
    public static function topicPresence(string $topic): string
    {
        return '/.well-known/mercure/subscriptions/'.rawurlencode($topic).'{/subscriber}';
    }

    /**
     * URL publique du hub. Il est intégré à FrankenPHP, sur le site principal : une URL relative est rendue absolue
     * pour les interactifs servis sur leur sous-domaine.
     */
    public function hubPublic(): string
    {
        $url = $this->hub->getPublicUrl();
        $request = $this->requests->getCurrentRequest();
        if (str_starts_with($url, '/') && null !== $request) {
            return $request->getSchemeAndHttpHost().$url;
        }

        return $url;
    }
}
