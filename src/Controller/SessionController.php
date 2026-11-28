<?php

namespace App\Controller;

use App\Partie\ConfigurationPartie;
use App\Partie\Trouvailles;
use App\Partie\Verification;
use App\Repository\LaunchTokenRepository;
use App\Service\ConfigSchema;
use Psr\Clock\ClockInterface;
use App\Service\QuizSessions;
use App\TempsReel\TempsReel;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Sessions de quiz multijoueur.
 *
 * Temps réel (#95) : chaque changement de session est publié sur le hub Mercure intégré à FrankenPHP, sur un
 * canal **privé** `/navinum/parties/{hachage du nom}` (enveloppe `TempsReel`, type `partie.etat`, données
 * `{ session }`). Les réponses de `create` et `join` portent l'autorisation d'abonnement du joueur (`mercure`),
 * renouvelable par `POST /api/session/{id}/abonnement`. Aucune connexion PHP ne reste ouverte.
 */
class SessionController extends AbstractController
{
    /** Une partie sans activité depuis ce délai est considérée comme abandonnée (le groupe est libéré). */
    public const ABANDON_DELAY = 15 * 60;

    private const PARTIE_EN_COURS = 'Une partie est en cours dans ce groupe : attendez la fin ou choisissez un autre groupe.';

    /** Longueur maximale d'un identifiant de session (nom du groupe). */
    public const ID_MAX = 100;

    /** Joueurs maximum par groupe sans configuration de lancement (= défaut `joueursMax` du manifeste du quiz). */
    public const MAX_PLAYERS_DEFAULT = 8;
    /** Plafond absolu, quelle que soit la configuration. */
    public const MAX_PLAYERS_LIMIT = 50;

    public function __construct(
        private readonly TempsReel $tempsReel,
        private readonly LoggerInterface $logger,
        private readonly LaunchTokenRepository $launchTokens,
        private readonly QuizSessions $sessions,
        private readonly ConfigurationPartie $configurations,
        private readonly ClockInterface $clock,
    ) {
    }

    /** Heure du serveur en millisecondes (horloge commune, #95). */
    private function maintenant(): int
    {
        return (int) $this->clock->now()->format('Uv');
    }

    /**
     * Topic Mercure (privé) d'une session de quiz : le nom du groupe n'y apparaît pas (hachage), le topic ne contient
     * que `[a-z0-9/]`.
     */
    public static function sessionTopic(string $sessionId): string
    {
        return '/navinum/parties/'.QuizSessions::cle($sessionId);
    }

    /**
     * Autorisation d'abonnement d'un joueur au canal de sa partie (et à la présence du groupe, avec son nom).
     *
     * @return array{hub: string, jeton: string, expire: string, topics: array{partie: string}}
     */
    private function abonnement(string $sessionId, string $playerName): array
    {
        $topic = self::sessionTopic($sessionId);

        return $this->tempsReel->abonnement([$topic], ['joueur' => $playerName], presence: true) + ['topics' => ['partie' => $topic]];
    }

    private static function estJoueur(array $session, string $playerName): bool
    {
        return \in_array($playerName, array_column($session['players'] ?? [], 'name'), true);
    }

    private static function isValidId(string $sessionId): bool
    {
        return '' !== trim($sessionId) && mb_strlen($sessionId) <= self::ID_MAX && !preg_match('/[\x00-\x1f]/', $sessionId);
    }

    /** Réponse d'erreur avec un code métier stable, lu par la librairie (`NavinumAPI.erreurs`). */
    private static function error(string $message, string $code, int $status): JsonResponse
    {
        return new JsonResponse(['error' => $message, 'code' => $code], $status);
    }

    /**
     * Nombre maximum de joueurs : `joueursMax` de la configuration du lancement (jeton `?nv=` transmis par
     * l'interactif, configuration fixée côté serveur), sinon MAX_PLAYERS_DEFAULT ; borné à 1..MAX_PLAYERS_LIMIT.
     */
    private function maxPlayers(mixed $launchToken): int
    {
        $max = self::MAX_PLAYERS_DEFAULT;
        if (\is_string($launchToken) && '' !== $launchToken && \strlen($launchToken) <= 128) {
            $token = $this->launchTokens->findOneByToken($launchToken);
            if (null !== $token && !$token->isExpired() && is_numeric($token->getConfig()['joueursMax'] ?? null)) {
                $max = (int) $token->getConfig()['joueursMax'];
            }
        }

        return max(1, min(self::MAX_PLAYERS_LIMIT, $max));
    }

    private static function groupeComplet(array $session): JsonResponse
    {
        $max = $session['maxPlayers'] ?? self::MAX_PLAYERS_DEFAULT;

        return self::error(\sprintf('Ce groupe est complet (%d joueurs maximum) : choisissez-en un autre.', $max), 'GROUPE_COMPLET', 409);
    }

    private static function isFull(array $session): bool
    {
        return \count($session['players'] ?? []) >= ($session['maxPlayers'] ?? self::MAX_PLAYERS_DEFAULT);
    }

    private function getSession(string $sessionId): ?array
    {
        return $this->sessions->get($sessionId);
    }

    /**
     * Partie terminée ou abandonnée : plus en lobby, et soit plus aucun joueur, soit plus d'activité depuis
     * ABANDON_DELAY. Le groupe peut alors repartir sur un nouveau lobby.
     */
    private function isOver(array $session): bool
    {
        if ('lobby' === ($session['status'] ?? null)) {
            return false;
        }
        if ('finished' === ($session['status'] ?? null)) {
            return true; // recherche terminée (tout trouvé ou échéance) : le groupe peut rejouer
        }

        return [] === ($session['players'] ?? []) || (time() - ($session['lastUpdate'] ?? 0)) > self::ABANDON_DELAY;
    }

    private function deleteSession(string $sessionId): void
    {
        $this->sessions->delete($sessionId);
    }

    private function saveSession(string $sessionId, array $session): void
    {
        $this->sessions->save($sessionId, $session);
    }

    /** Publie l'état courant de la session aux joueurs abonnés (best effort : n'interrompt jamais le jeu). */
    private function notifySessionUpdate(string $sessionId): void
    {
        $session = $this->getSession($sessionId);
        if (null === $session) {
            return;
        }
        $this->tempsReel->publier(self::sessionTopic($sessionId), 'partie.etat', ['session' => $session]);
    }

    #[Route('/api/session/create', name: 'api_session_create', methods: ['POST'])]
    public function createSession(Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $playerName = $data['playerName'] ?? null;
        $customSessionId = $data['sessionId'] ?? null;
        $rfidGroupeName = $data['rfidGroupeName'] ?? null;

        if (!$playerName) {
            return self::error('Nom du joueur manquant', 'VALIDATION', 400);
        }

        // Utiliser un ID personnalisé ou générer un ID de session unique
        $sessionId = $customSessionId ?: substr(md5(uniqid('quiz_', true)), 0, 8);
        if (!\is_string($sessionId) || !self::isValidId($sessionId)) {
            return self::error(\sprintf('Nom de groupe invalide (1 à %d caractères).', self::ID_MAX), 'SESSION_INVALIDE', 400);
        }
        $this->sessions->nettoyer(); // parties abandonnées depuis plus de 2 jours

        return $this->sessions->sousVerrou($sessionId, fn () => $this->creer($sessionId, (string) $playerName, $rfidGroupeName, \is_array($data) ? $data : []));
    }

    /** Création (ou entrée dans le lobby existant), sous le verrou de la partie. */
    private function creer(string $sessionId, string $playerName, mixed $rfidGroupeName, array $data): JsonResponse
    {
        // Vérifier si la session existe déjà (pour les sessions personnalisées)
        $existingSession = $this->getSession($sessionId);
        if ($existingSession) {
            // Si la session existe et est en lobby, ajouter le joueur
            if ($existingSession['status'] === 'lobby') {
                // Vérifier si le joueur existe déjà
                $playerExists = false;
                foreach ($existingSession['players'] as $player) {
                    if ($player['name'] === $playerName) {
                        $playerExists = true;
                        break;
                    }
                }

                if (!$playerExists) {
                    if (self::isFull($existingSession)) {
                        return self::groupeComplet($existingSession);
                    }
                    $existingSession['players'][] = [
                        'name' => $playerName,
                        'score' => 0,
                        'joinedAt' => time(),
                        'isLeader' => false
                    ];
                    $this->saveSession($sessionId, $existingSession);
                    $this->notifySessionUpdate($sessionId);
                }

                return new JsonResponse([
                    'sessionId' => $sessionId,
                    'session' => $existingSession,
                    'mercure' => $this->abonnement($sessionId, $playerName),
                ]);
            }

            // Partie réellement en cours : ne pas l'écraser
            if (!$this->isOver($existingSession)) {
                return self::error(self::PARTIE_EN_COURS, 'PARTIE_EN_COURS', 409);
            }
            // Partie terminée ou abandonnée : on repart sur un nouveau lobby (ci-dessous)
        }

        // Créer une nouvelle session
        $session = [
            'id' => $sessionId,
            'rfidGroupeName' => $rfidGroupeName,
            'leader' => $playerName, // Le créateur est le leader
            'status' => 'lobby',
            'maxPlayers' => $this->maxPlayers($data['launchToken'] ?? null),
            // D'où vient la configuration (secrets compris) : lancement ou interactif, jamais le jeton lui-même
            'source' => $this->configurations->source($data['launchToken'] ?? null, $data['interactif'] ?? null),
            'theme' => null,
            'players' => [
                [
                    'name' => $playerName,
                    'score' => 0,
                    'joinedAt' => time(),
                    'isLeader' => true
                ]
            ],
            'createdAt' => time(),
            'lastUpdate' => time()
        ];

        $this->saveSession($sessionId, $session);
        $this->notifySessionUpdate($sessionId);

        return new JsonResponse([
            'sessionId' => $sessionId,
            'session' => $session,
            'mercure' => $this->abonnement($sessionId, $playerName),
        ]);
    }

    #[Route('/api/session/{sessionId}/join', name: 'api_session_join', methods: ['POST'])]
    public function joinSession(string $sessionId, Request $request): JsonResponse
    {
        return $this->sessions->sousVerrou($sessionId, fn () => $this->rejoindre($sessionId, $request));
    }

    private function rejoindre(string $sessionId, Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $playerName = $data['playerName'] ?? null;

        if (!$playerName) {
            return self::error('Nom du joueur manquant', 'VALIDATION', 400);
        }

        $session = $this->getSession($sessionId);
        if (!$session) {
            return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
        }

        if ($session['status'] !== 'lobby') {
            if (!$this->isOver($session)) {
                return self::error(self::PARTIE_EN_COURS, 'PARTIE_EN_COURS', 409);
            }
            // Partie terminée ou abandonnée : nouveau lobby, le joueur qui arrive en devient le leader
            $session = [
                'id' => $sessionId,
                'rfidGroupeName' => $session['rfidGroupeName'] ?? null,
                'leader' => $playerName,
                'status' => 'lobby',
                'maxPlayers' => $this->maxPlayers($data['launchToken'] ?? null),
                'source' => $this->configurations->source($data['launchToken'] ?? null, $data['interactif'] ?? null),
                'theme' => null,
                'players' => [['name' => $playerName, 'score' => 0, 'joinedAt' => time(), 'isLeader' => true]],
                'createdAt' => time(),
            ];
            $this->saveSession($sessionId, $session);
            $this->notifySessionUpdate($sessionId);

            return new JsonResponse(['session' => $this->getSession($sessionId), 'mercure' => $this->abonnement($sessionId, (string) $playerName)]);
        }

        // Vérifier si le joueur existe déjà
        $playerExists = false;
        foreach ($session['players'] as $player) {
            if ($player['name'] === $playerName) {
                $playerExists = true;
                break;
            }
        }

        if (!$playerExists) {
            if (self::isFull($session)) {
                return self::groupeComplet($session);
            }
            $session['players'][] = [
                'name' => $playerName,
                'score' => 0,
                'joinedAt' => time(),
                'isLeader' => false
            ];
            $this->saveSession($sessionId, $session);
            $this->notifySessionUpdate($sessionId);
        }

        return new JsonResponse(['session' => $session, 'mercure' => $this->abonnement($sessionId, (string) $playerName)]);
    }

    /**
     * Renouvelle l'autorisation d'abonnement d'un joueur du groupe (jeton expiré, page rechargée).
     */
    #[Route('/api/session/{sessionId}/abonnement', name: 'api_session_abonnement', methods: ['POST'])]
    public function abonnementSession(string $sessionId, Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $playerName = \is_array($data) ? ($data['playerName'] ?? null) : null;
        if (!\is_string($playerName) || '' === $playerName) {
            return self::error('Nom du joueur manquant', 'VALIDATION', 400);
        }
        $session = $this->getSession($sessionId);
        if (!$session) {
            return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
        }
        if (!self::estJoueur($session, $playerName)) {
            return self::error('Seuls les joueurs du groupe peuvent suivre la partie.', 'NON_AUTORISE', 403);
        }

        return new JsonResponse(['mercure' => $this->abonnement($sessionId, $playerName)]);
    }

    #[Route('/api/session/{sessionId}', name: 'api_session_get', methods: ['GET'])]
    public function getSessionInfo(string $sessionId): JsonResponse
    {
        $session = $this->getSession($sessionId);
        if (!$session) {
            return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
        }

        return new JsonResponse(['session' => $session]);
    }

    #[Route('/api/session/{sessionId}/leave', name: 'api_session_leave', methods: ['POST'])]
    public function leaveSession(string $sessionId, Request $request): JsonResponse
    {
        return $this->sessions->sousVerrou($sessionId, fn () => $this->quitter($sessionId, $request));
    }

    private function quitter(string $sessionId, Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $playerName = $data['playerName'] ?? null;

        if (!$playerName) {
            return self::error('Nom du joueur manquant', 'VALIDATION', 400);
        }

        $session = $this->getSession($sessionId);
        if (!$session) {
            return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
        }

        // Retirer le joueur de la session
        $session['players'] = array_values(array_filter($session['players'], function($player) use ($playerName) {
            return $player['name'] !== $playerName;
        }));

        // Plus personne : la session est supprimée, le groupe est libre pour une nouvelle partie
        if ([] === $session['players']) {
            $this->deleteSession($sessionId);

            return new JsonResponse(['status' => 'ok', 'session' => null]);
        }

        // Le leader est parti : le joueur arrivé le plus tôt prend le relais
        if (($session['leader'] ?? null) === $playerName) {
            $session['leader'] = $session['players'][0]['name'];
            foreach ($session['players'] as $i => $player) {
                $session['players'][$i]['isLeader'] = 0 === $i;
            }
        }

        $this->saveSession($sessionId, $session);
        $this->notifySessionUpdate($sessionId);

        return new JsonResponse(['status' => 'ok', 'session' => $session]);
    }

    /** Maintenance : réservée à l'administration. */
    #[Route('/api/session/{sessionId}/reset', name: 'api_session_reset', methods: ['POST'])]
    #[IsGranted('ROLE_ADMIN')]
    public function resetSession(string $sessionId): JsonResponse
    {
        $this->deleteSession($sessionId);

        return new JsonResponse(['status' => 'ok', 'message' => 'Session réinitialisée']);
    }

    /** Maintenance : réservée à l'administration (en local : `make sessions-reset`). */
    #[Route('/api/sessions/clear', name: 'api_sessions_clear', methods: ['POST'])]
    #[IsGranted('ROLE_ADMIN')]
    public function clearAllSessions(): JsonResponse
    {
        $count = $this->sessions->clear();

        return new JsonResponse([
            'status' => 'ok',
            'message' => "Toutes les sessions ont été supprimées",
            'count' => $count
        ]);
    }

    #[Route('/api/session/{sessionId}/start', name: 'api_session_start', methods: ['POST'])]
    public function startSession(string $sessionId, Request $request): JsonResponse
    {
        return $this->sessions->sousVerrou($sessionId, fn () => $this->demarrer($sessionId, $request));
    }

    private function demarrer(string $sessionId, Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $theme = $data['theme'] ?? null;
        $playerName = $data['playerName'] ?? null;

        if (!$theme) {
            return self::error('Thème manquant', 'VALIDATION', 400);
        }

        if (!$playerName) {
            return self::error('Nom du joueur manquant', 'VALIDATION', 400);
        }

        $session = $this->getSession($sessionId);
        if (!$session) {
            return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
        }

        if ($session['status'] !== 'lobby') {
            return self::error('Le quiz a déjà commencé', 'PARTIE_DEMARREE', 409);
        }

        // Vérifier que le joueur est bien le leader
        if (!isset($session['leader']) || $session['leader'] !== $playerName) {
            return self::error('Seul le leader du groupe peut démarrer le quiz', 'NON_LEADER', 403);
        }

        // Jeu « à trouvailles » (#100) : la clé désigne un secret vérifiable de la configuration
        $cle = $data['cle'] ?? null;
        if (null !== $cle) {
            $partie = \is_string($cle) ? $this->configurations->resoudre($session) : null;
            $secret = null !== $partie ? ConfigSchema::secret($partie['schema'], $partie['config'], $cle) : null;
            if (null === $secret || null === Verification::comparateur($secret['schema'])) {
                return self::error('Aucun élément à trouver pour cette partie (clé inconnue ou configuration introuvable).', 'VALIDATION', 400);
            }
            $config = $partie['config'];
            $session = Trouvailles::demarrer(
                $session, $cle, \count(Verification::elements($secret['valeur'])),
                \is_string($config['mode'] ?? null) ? $config['mode'] : 'course',
                is_numeric($config['duree'] ?? null) ? max(0, (int) $config['duree']) : 0,
                $this->maintenant(),
            );
        }

        // Démarrer la partie
        $session['status'] = 'playing';
        $session['theme'] = $theme;
        $session['startedAt'] = time();
        // Horloge commune : début absolu en millisecondes (les échéances d'un jeu s'en déduisent)
        $session['debut'] = $this->maintenant();
        $this->saveSession($sessionId, $session);
        $this->notifySessionUpdate($sessionId);

        // État de la partie (jeu à trouvailles : total, mode, échéance fixés par le serveur)
        return new JsonResponse(['status' => 'ok', 'session' => $session]);
    }

    /**
     * Jeu à trouvailles (#100) : la réponse d'un joueur est-elle juste ? Le secret ne quitte jamais le serveur ; un
     * élément trouvé révèle ses champs publics (`revele`) à tout le groupe (publication `partie.etat`).
     *
     * Corps `{ playerName, reponse }` → `{ juste, deja, index, revele, session }`.
     */
    #[Route('/api/session/{sessionId}/verifier', name: 'api_session_verifier', methods: ['POST'])]
    public function verifier(string $sessionId, Request $request): JsonResponse
    {
        return $this->sessions->sousVerrou($sessionId, fn () => $this->avecJeu($sessionId, $request, function (array $session, int $joueur, array $partie, array $secret, array $data) use ($sessionId): JsonResponse {
            $index = Verification::comparer($secret['schema'], $secret['valeur'], $data['reponse'] ?? null);
            $deja = false;
            $revele = null;
            if (null === $index) {
                $session = Trouvailles::rater($session, $joueur);
            } else {
                $revele = Verification::revele($secret['schema'], Verification::elements($secret['valeur'])[$index]);
                [$session, $deja] = Trouvailles::trouver($session, $joueur, $index, $revele, $this->maintenant());
            }

            return $this->enregistrer($sessionId, $session, ['juste' => null !== $index, 'deja' => $deja, 'index' => $index, 'revele' => null === $revele ? null : (object) $revele]);
        }));
    }

    /**
     * Jeu à trouvailles : indice (zone élargie autour d'un élément pas encore trouvé), compté au joueur.
     * Corps `{ playerName }` → `{ indice: { x, y, r, index }, session }`.
     */
    #[Route('/api/session/{sessionId}/indice', name: 'api_session_indice', methods: ['POST'])]
    public function indice(string $sessionId, Request $request): JsonResponse
    {
        return $this->sessions->sousVerrou($sessionId, fn () => $this->avecJeu($sessionId, $request, function (array $session, int $joueur, array $partie, array $secret) use ($sessionId): JsonResponse {
            $indice = Verification::indice($secret['schema'], $secret['valeur'], Trouvailles::trouves($session));
            if (null === $indice) {
                return self::error('Aucun indice disponible pour cette partie.', 'CONFLIT', 409);
            }

            return $this->enregistrer($sessionId, Trouvailles::compterIndice($session, $joueur), ['indice' => $indice]);
        }));
    }

    /**
     * Jeu à trouvailles : à l'échéance, n'importe quel joueur demande la fin (idempotent) ; le serveur décide du
     * résultat. Avant l'échéance, l'état courant est renvoyé sans changement.
     */
    #[Route('/api/session/{sessionId}/fin', name: 'api_session_fin', methods: ['POST'])]
    public function fin(string $sessionId): JsonResponse
    {
        return $this->sessions->sousVerrou($sessionId, function () use ($sessionId): JsonResponse {
            $session = $this->getSession($sessionId);
            if (!$session) {
                return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
            }
            if (Trouvailles::echue($session, $this->maintenant())) {
                return $this->enregistrer($sessionId, Trouvailles::terminer($session, $this->maintenant()), []);
            }

            return new JsonResponse(['session' => $session]);
        });
    }

    /**
     * Contrôles communs des actions d'un jeu à trouvailles, puis l'action. Une partie échue est terminée d'abord.
     *
     * @param callable(array, int, array, array, array): JsonResponse $action
     */
    private function avecJeu(string $sessionId, Request $request, callable $action): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $data = \is_array($data) ? $data : [];
        $playerName = $data['playerName'] ?? null;
        if (!\is_string($playerName) || '' === $playerName) {
            return self::error('Nom du joueur manquant', 'VALIDATION', 400);
        }
        $session = $this->getSession($sessionId);
        if (!$session) {
            return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
        }
        $joueur = array_search($playerName, array_column($session['players'] ?? [], 'name'), true);
        if (false === $joueur) {
            return self::error('Seuls les joueurs du groupe peuvent jouer cette partie.', 'NON_AUTORISE', 403);
        }
        if (Trouvailles::echue($session, $this->maintenant())) {
            $this->enregistrer($sessionId, Trouvailles::terminer($session, $this->maintenant()), []);

            return self::error('Temps écoulé : la partie est terminée.', 'PARTIE_TERMINEE', 409);
        }
        if (!isset($session['jeu'])) {
            return self::error('Cette partie n\'a rien à trouver.', 'CONFLIT', 409);
        }
        if (!Trouvailles::enCours($session)) {
            return self::error('La partie est terminée.', 'PARTIE_TERMINEE', 409);
        }
        $partie = $this->configurations->resoudre($session);
        $secret = null !== $partie ? ConfigSchema::secret($partie['schema'], $partie['config'], $session['jeu']['cle']) : null;
        if (null === $secret) {
            return self::error('Configuration de la partie introuvable.', 'CONFLIT', 409);
        }

        return $action($session, (int) $joueur, $partie, $secret, $data);
    }

    /** Enregistre la partie, la publie au groupe et répond (avec l'état à jour). */
    private function enregistrer(string $sessionId, array $session, array $reponse): JsonResponse
    {
        $this->saveSession($sessionId, $session);
        $this->notifySessionUpdate($sessionId);

        return new JsonResponse($reponse + ['session' => $this->getSession($sessionId)]);
    }

    #[Route('/api/session/{sessionId}/score', name: 'api_session_score', methods: ['POST'])]
    public function updateScore(string $sessionId, Request $request): JsonResponse
    {
        return $this->sessions->sousVerrou($sessionId, fn () => $this->marquer($sessionId, $request));
    }

    private function marquer(string $sessionId, Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $playerName = $data['playerName'] ?? null;
        $score = $data['score'] ?? null;

        if (!$playerName) {
            return self::error('Nom du joueur manquant', 'VALIDATION', 400);
        }

        $session = $this->getSession($sessionId);
        if (!$session) {
            return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
        }

        // Score plausible uniquement : partie en cours, joueur du groupe, +1 au plus par appel
        // (une bonne réponse à la fois ; renvoyer le même score est sans effet)
        if (!\is_int($score) || 'playing' !== ($session['status'] ?? null)) {
            return self::error('Score refusé : aucune partie en cours ou score invalide.', 'SCORE_REFUSE', 409);
        }
        $index = null;
        foreach ($session['players'] as $i => $player) {
            if ($player['name'] === $playerName) {
                $index = $i;
                break;
            }
        }
        $current = null === $index ? null : (int) ($session['players'][$index]['score'] ?? 0);
        if (null === $current || $score < $current || $score > $current + 1) {
            return self::error('Score refusé : il ne peut augmenter que d\'un point par bonne réponse.', 'SCORE_REFUSE', 409);
        }
        $session['players'][$index]['score'] = $score;
        $this->saveSession($sessionId, $session);
        $this->notifySessionUpdate($sessionId);

        return new JsonResponse(['status' => 'ok', 'session' => $session]);
    }
}
