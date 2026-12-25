<?php

namespace App\TempsReel;

use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\RequestStack;

/**
 * Journal du temps réel (#425) : canal Monolog `temps_reel`, une ligne JSON par événement (publication, abonnement
 * délivré, présence lue…), séparé des autres logs, relu par `app:temps-reel:chronologie`.
 *
 * Chaque ligne porte, quand ils sont connus :
 * - `partie` : code de la partie (celui que les joueurs se donnent), et `cle` : la clé de son topic
 *   (`/navinum/parties/<cle>`, ce que montrent les logs du hub) ;
 * - `connexion` : identifiant de connexion (joueur et appareil) envoyé par la librairie dans l'en-tête
 *   `X-Navinum-Connexion`, le même que dans le journal du navigateur et, comme topic marqueur
 *   (`TOPIC_CONNEXION<id>`), dans les abonnements du hub ;
 * - `route` : l'action qui a déclenché l'événement.
 *
 * Aucune donnée personnelle : ni e-mail, ni adresse IP, ni jeton ; le joueur n'apparaît que par son pseudo dans la
 * partie. Le journal ne fait jamais échouer une requête.
 */
final class JournalTempsReel
{
    /** En-tête de la requête qui porte l'identifiant de connexion. */
    public const EN_TETE_CONNEXION = 'X-Navinum-Connexion';

    /** Préfixe du topic marqueur d'une connexion, ajouté par la librairie à ses abonnements (il ne reçoit rien). */
    public const TOPIC_CONNEXION = '/navinum/connexions/';

    /** Forme d'un identifiant de connexion accepté (sinon ignoré) */
    private const FORME_CONNEXION = '/^[A-Za-z0-9_-]{6,40}$/';

    /** Forme d'un topic de partie : la clé en est extraite */
    private const TOPIC_PARTIE = '#^/navinum/parties/([0-9a-f]{64})$#';

    public function __construct(
        #[Autowire(service: 'monolog.logger.temps_reel')] private readonly LoggerInterface $logger,
        private readonly RequestStack $requests,
    ) {
    }

    /**
     * Note un événement. `$champs` : ce qui le décrit (sans donnée personnelle) ; le `topic` d'une partie est remplacé
     * par sa `cle` (les autres topics sont gardés tels quels). `connexion` donnée (même null) : à la place de celle de la
     * requête, pour une ligne sur un autre joueur que l'appelant (#609).
     *
     * @param array<string, mixed> $champs
     */
    public function noter(string $evenement, array $champs = []): void
    {
        $ligne = ['evenement' => $evenement];
        if (\is_string($champs['topic'] ?? null) && null !== $cle = self::cle($champs['topic'])) {
            $champs['cle'] = $cle;
            unset($champs['topic']);
        }
        $request = $this->requests->getCurrentRequest();
        if (null !== $request) {
            $ligne['connexion'] = \array_key_exists('connexion', $champs) ? $champs['connexion'] : self::connexion($request->headers->get(self::EN_TETE_CONNEXION));
            $route = $request->attributes->get('_route');
            $ligne['route'] = \is_string($route) ? $route : null;
        }
        $ligne += array_filter($champs, static fn ($v) => null !== $v);
        try {
            $this->logger->info($evenement, array_filter($ligne, static fn ($v) => null !== $v));
        } catch (\Throwable) {
            // le journal ne fait jamais échouer une requête
        }
    }

    /** Identifiant de connexion valide, sinon null (rien d'autre n'est écrit dans le journal). */
    public static function connexion(mixed $valeur): ?string
    {
        return \is_string($valeur) && 1 === preg_match(self::FORME_CONNEXION, $valeur) ? $valeur : null;
    }

    /** Clé de la partie d'un topic `/navinum/parties/<cle>`, sinon null. */
    public static function cle(string $topic): ?string
    {
        return 1 === preg_match(self::TOPIC_PARTIE, $topic, $m) ? $m[1] : null;
    }
}
