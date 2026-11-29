<?php

namespace App\Controller;

use App\Partie\ConfigurationPartie;
use App\Partie\Epreuve;
use App\Partie\Verification;
use App\Repository\LaunchTokenRepository;
use Psr\Clock\ClockInterface;
use App\Security\VisiteurUser;
use App\Partie\Parties;
use App\TempsReel\TempsReel;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Parties multijoueur, communes à tous les interactifs : groupe, lobby et leader, démarrage, scores, épreuve vérifiée
 * par le serveur (`Epreuve`). Aucune règle propre à un jeu : tout se règle par la configuration de l'interactif.
 *
 * Temps réel (#95) : chaque changement de session est publié sur le hub Mercure intégré à FrankenPHP, sur un
 * canal **privé** `/navinum/parties/{hachage du nom}` (enveloppe `TempsReel`, type `partie.etat`, données
 * `{ session }`). Les réponses de `create` et `join` portent l'autorisation d'abonnement du joueur (`mercure`),
 * renouvelable par `POST /api/session/{id}/abonnement`. Aucune connexion PHP ne reste ouverte.
 *
 * Joueurs (#58) : chaque appel porte le **jeton visiteur** du joueur (`Authorization: Bearer nvv2.…`, module
 * `api.auth`) ; le joueur d'une partie est ce visiteur, `playerName` n'est que son libellé (unique dans le groupe :
 * `NOM_DEJA_PRIS`). Sans jeton : 401 `NON_IDENTIFIE`. L'état d'une partie n'est lu que par ses joueurs, et
 * l'identifiant du visiteur n'apparaît jamais dans l'état publié (`publique()`).
 */
class SessionController extends AbstractController
{
    /** Une partie sans activité depuis ce délai est considérée comme abandonnée (le groupe est libéré). */
    public const ABANDON_DELAY = 15 * 60;

    private const PARTIE_EN_COURS = 'Une partie est en cours dans ce groupe : attendez la fin ou choisissez un autre groupe.';

    /** Longueur maximale d'un identifiant de session (nom du groupe). */
    public const ID_MAX = 100;

    /** Joueurs maximum par groupe sans `joueursMax` dans la configuration du lancement. */
    public const MAX_PLAYERS_DEFAULT = 8;
    /** Plafond absolu, quelle que soit la configuration. */
    public const MAX_PLAYERS_LIMIT = 50;

    public function __construct(
        private readonly TempsReel $tempsReel,
        private readonly LoggerInterface $logger,
        private readonly LaunchTokenRepository $launchTokens,
        private readonly Parties $sessions,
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
     * Topic Mercure (privé) d'une partie (clé `Parties::id()`, interactif + nom) : le nom du groupe n'y apparaît
     * pas (hachage), le topic ne contient que `[a-z0-9/]`.
     */
    public static function sessionTopic(string $sessionId): string
    {
        return '/navinum/parties/'.Parties::cle($sessionId);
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

    /**
     * Clé de la partie (#146) : interactif + nom du groupe, pour que deux interactifs aient chacun leur groupe « Classe
     * 4B ». L'interactif est celui du lancement (`launchToken`), sinon `interactif` (corps, ou paramètre d'URL pour les
     * appels qui suivent l'entrée dans le groupe ; la librairie le reprend de `session.interactif`).
     */
    private function cle(string $nom, Request $request): string
    {
        $data = json_decode($request->getContent(), true);
        $data = \is_array($data) ? $data : [];

        return Parties::id($nom, $this->configurations->interactif($data['launchToken'] ?? null, $data['interactif'] ?? $request->query->get('interactif')));
    }

    /** Identifiant du visiteur qui appelle (jeton Bearer), ou null. */
    private function visiteurId(): ?string
    {
        $user = $this->getUser();

        return $user instanceof VisiteurUser ? $user->getVisiteur()->getId()->toRfc4122() : null;
    }

    private static function nonIdentifie(): JsonResponse
    {
        return self::error('Identifiez-vous pour jouer en groupe.', 'NON_IDENTIFIE', 401);
    }

    /** Rang du joueur `$visiteur` dans la partie, ou null. */
    private static function indexJoueur(array $session, ?string $visiteur): ?int
    {
        if (null === $visiteur) {
            return null;
        }
        foreach ($session['players'] ?? [] as $i => $player) {
            if (($player['visiteur'] ?? null) === $visiteur) {
                return $i;
            }
        }

        return null;
    }

    /** Un autre joueur du groupe porte-t-il déjà ce nom ? */
    private static function nomPris(array $session, string $nom, string $visiteur): bool
    {
        foreach ($session['players'] ?? [] as $player) {
            if (($player['visiteur'] ?? null) !== $visiteur && 0 === strcasecmp(trim((string) ($player['name'] ?? '')), trim($nom))) {
                return true;
            }
        }

        return false;
    }

    private static function nomDejaPris(): JsonResponse
    {
        return self::error('Un autre joueur du groupe porte déjà ce nom : choisissez-en un autre.', 'NOM_DEJA_PRIS', 409);
    }

    private static function nonJoueur(): JsonResponse
    {
        return self::error('Seuls les joueurs du groupe peuvent suivre la partie.', 'NON_AUTORISE', 403);
    }

    private static function joueur(string $nom, string $visiteur, bool $leader): array
    {
        return ['name' => $nom, 'visiteur' => $visiteur, 'score' => 0, 'joinedAt' => time(), 'isLeader' => $leader];
    }

    /** État d'une partie tel que le voient les joueurs : sans l'identifiant des visiteurs. */
    public static function publique(?array $session): ?array
    {
        if (null === $session) {
            return null;
        }
        foreach ($session['players'] ?? [] as $i => $player) {
            unset($session['players'][$i]['visiteur']);
        }

        return $session;
    }

    /**
     * Entrée du visiteur dans le lobby : déjà joueur (même visiteur, nom éventuellement mis à jour), ou nouveau
     * joueur. Renvoie la partie à jour, ou une réponse d'erreur.
     */
    private static function entrer(array $session, string $nom, string $visiteur): array|JsonResponse
    {
        if (self::nomPris($session, $nom, $visiteur)) {
            return self::nomDejaPris();
        }
        $index = self::indexJoueur($session, $visiteur);
        if (null !== $index) {
            $ancien = $session['players'][$index]['name'];
            $session['players'][$index]['name'] = $nom;
            if (($session['leader'] ?? null) === $ancien) {
                $session['leader'] = $nom;
            }

            return $session;
        }
        if (self::isFull($session)) {
            return self::groupeComplet($session);
        }
        $session['players'][] = self::joueur($nom, $visiteur, false);

        return $session;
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
            return true; // épreuve terminée (tout réglé ou échéance) : le groupe peut rejouer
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
        $this->tempsReel->publier(self::sessionTopic($sessionId), 'partie.etat', ['session' => self::publique($session)]);
    }

    #[Route('/api/session/create', name: 'api_session_create', methods: ['POST'])]
    public function createSession(Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $playerName = $data['playerName'] ?? null;
        $customSessionId = $data['sessionId'] ?? null;
        $rfidGroupeName = $data['rfidGroupeName'] ?? null;

        if (!\is_string($playerName) || '' === trim($playerName)) {
            return self::error('Nom du joueur manquant', 'VALIDATION', 400);
        }
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
        }

        // Utiliser un ID personnalisé ou générer un ID de session unique
        $sessionId = $customSessionId ?: substr(md5(uniqid('partie_', true)), 0, 8);
        if (!\is_string($sessionId) || !self::isValidId($sessionId)) {
            return self::error(\sprintf('Nom de groupe invalide (1 à %d caractères).', self::ID_MAX), 'SESSION_INVALIDE', 400);
        }
        $this->sessions->nettoyer(); // parties abandonnées depuis plus de 2 jours
        $nom = $sessionId;
        $sessionId = $this->cle($nom, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->creer($sessionId, $nom, trim($playerName), $visiteur, $rfidGroupeName, \is_array($data) ? $data : []));
    }

    /** Création (ou entrée dans le lobby existant), sous le verrou de la partie. */
    private function creer(string $sessionId, string $nom, string $playerName, string $visiteur, mixed $rfidGroupeName, array $data): JsonResponse
    {
        // Vérifier si la session existe déjà (pour les sessions personnalisées)
        $existingSession = $this->getSession($sessionId);
        if ($existingSession) {
            // Si la session existe et est en lobby, ajouter le joueur
            if ($existingSession['status'] === 'lobby') {
                $existingSession = self::entrer($existingSession, $playerName, $visiteur);
                if ($existingSession instanceof JsonResponse) {
                    return $existingSession;
                }
                $this->saveSession($sessionId, $existingSession);
                $this->notifySessionUpdate($sessionId);

                return new JsonResponse([
                    'sessionId' => $nom,
                    'session' => self::publique($existingSession),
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
            'id' => $nom,
            'interactif' => $this->configurations->interactif($data['launchToken'] ?? null, $data['interactif'] ?? null),
            'rfidGroupeName' => $rfidGroupeName,
            'leader' => $playerName, // Le créateur est le leader
            'status' => 'lobby',
            'maxPlayers' => $this->maxPlayers($data['launchToken'] ?? null),
            // D'où vient la configuration (secrets compris) : lancement ou interactif, jamais le jeton lui-même
            'source' => $this->configurations->source($data['launchToken'] ?? null, $data['interactif'] ?? null),
            'variante' => null,
            'players' => [self::joueur($playerName, $visiteur, true)],
            'createdAt' => time(),
            'lastUpdate' => time()
        ];

        $this->saveSession($sessionId, $session);
        $this->notifySessionUpdate($sessionId);

        return new JsonResponse([
            'sessionId' => $nom,
            'session' => self::publique($session),
            'mercure' => $this->abonnement($sessionId, $playerName),
        ]);
    }

    #[Route('/api/session/{sessionId}/join', name: 'api_session_join', methods: ['POST'])]
    public function joinSession(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        return $this->sessions->sousVerrou($sessionId, fn () => $this->rejoindre($sessionId, $request));
    }

    private function rejoindre(string $sessionId, Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $playerName = $data['playerName'] ?? null;

        if (!\is_string($playerName) || '' === trim($playerName)) {
            return self::error('Nom du joueur manquant', 'VALIDATION', 400);
        }
        $playerName = trim($playerName);
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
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
                'id' => $session['id'] ?? $sessionId,
                'interactif' => $session['interactif'] ?? null,
                'rfidGroupeName' => $session['rfidGroupeName'] ?? null,
                'leader' => $playerName,
                'status' => 'lobby',
                'maxPlayers' => $this->maxPlayers($data['launchToken'] ?? null),
                'source' => $this->configurations->source($data['launchToken'] ?? null, $data['interactif'] ?? null),
                'variante' => null,
                'players' => [self::joueur($playerName, $visiteur, true)],
                'createdAt' => time(),
            ];
            $this->saveSession($sessionId, $session);
            $this->notifySessionUpdate($sessionId);

            return new JsonResponse(['session' => self::publique($this->getSession($sessionId)), 'mercure' => $this->abonnement($sessionId, $playerName)]);
        }

        $session = self::entrer($session, $playerName, $visiteur);
        if ($session instanceof JsonResponse) {
            return $session;
        }
        $this->saveSession($sessionId, $session);
        $this->notifySessionUpdate($sessionId);

        return new JsonResponse(['session' => self::publique($session), 'mercure' => $this->abonnement($sessionId, $playerName)]);
    }

    /**
     * Renouvelle l'autorisation d'abonnement d'un joueur du groupe (jeton expiré, page rechargée).
     */
    #[Route('/api/session/{sessionId}/abonnement', name: 'api_session_abonnement', methods: ['POST'])]
    public function abonnementSession(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
        }
        $session = $this->getSession($sessionId);
        if (!$session) {
            return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
        }
        $index = self::indexJoueur($session, $visiteur);
        if (null === $index) {
            return self::nonJoueur();
        }

        return new JsonResponse(['mercure' => $this->abonnement($sessionId, (string) $session['players'][$index]['name'])]);
    }

    #[Route('/api/session/{sessionId}', name: 'api_session_get', methods: ['GET'])]
    public function getSessionInfo(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
        }
        $session = $this->getSession($sessionId);
        if (!$session) {
            return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
        }
        if (null === self::indexJoueur($session, $visiteur)) {
            return self::nonJoueur();
        }

        return new JsonResponse(['session' => self::publique($session)]);
    }

    #[Route('/api/session/{sessionId}/leave', name: 'api_session_leave', methods: ['POST'])]
    public function leaveSession(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        return $this->sessions->sousVerrou($sessionId, fn () => $this->quitter($sessionId));
    }

    private function quitter(string $sessionId): JsonResponse
    {
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
        }

        $session = $this->getSession($sessionId);
        if (!$session) {
            return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
        }
        $index = self::indexJoueur($session, $visiteur);
        if (null === $index) {
            return self::nonJoueur();
        }
        $playerName = $session['players'][$index]['name'];

        // Retirer le joueur de la session
        array_splice($session['players'], $index, 1);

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

        return new JsonResponse(['status' => 'ok', 'session' => self::publique($session)]);
    }

    /** Maintenance : réservée à l'administration. */
    #[Route('/api/session/{sessionId}/reset', name: 'api_session_reset', methods: ['POST'])]
    #[IsGranted('ROLE_ADMIN')]
    public function resetSession(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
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
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        return $this->sessions->sousVerrou($sessionId, fn () => $this->demarrer($sessionId, $request));
    }

    private function demarrer(string $sessionId, Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $data = \is_array($data) ? $data : [];
        // Variante choisie par le leader (libre : un thème, une scène, un niveau…), facultative
        $variante = $data['variante'] ?? null;
        if (null !== $variante && (!\is_scalar($variante) || mb_strlen((string) $variante) > self::ID_MAX)) {
            return self::error('Variante invalide.', 'VALIDATION', 400);
        }
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
        }

        $session = $this->getSession($sessionId);
        if (!$session) {
            return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
        }

        if ($session['status'] !== 'lobby') {
            return self::error('La partie a déjà commencé.', 'PARTIE_DEMARREE', 409);
        }

        // Vérifier que le joueur est bien le leader
        $index = self::indexJoueur($session, $visiteur);
        if (null === $index || !isset($session['leader']) || $session['leader'] !== $session['players'][$index]['name']) {
            return self::error('Seul le leader du groupe peut démarrer la partie.', 'NON_LEADER', 403);
        }

        // Épreuve : la clé désigne des éléments secrets de la configuration, vérifiés par le serveur
        $cle = $data['epreuve'] ?? null;
        if (null !== $cle) {
            $epreuve = \is_string($cle) ? $this->epreuve($session, $cle) : null;
            if (null === $epreuve) {
                return self::error('Aucun élément à trouver pour cette partie (clé inconnue ou configuration introuvable).', 'VALIDATION', 400);
            }
            $session = Epreuve::demarrer($session, $cle, $epreuve['regles'], $this->maintenant());
        }

        // Démarrer la partie
        $session['status'] = 'playing';
        $session['variante'] = $variante;
        $session['startedAt'] = time();
        // Horloge commune : début absolu en millisecondes (les échéances d'un jeu s'en déduisent)
        $session['debut'] = $this->maintenant();
        $this->saveSession($sessionId, $session);
        $this->notifySessionUpdate($sessionId);

        // État de la partie (épreuve : total, mode, échéance fixés par le serveur)
        return new JsonResponse(['status' => 'ok', 'session' => self::publique($session)]);
    }

    /** Éléments et règles de l'épreuve `$cle` de la configuration de la partie, ou null. */
    private function epreuve(array $session, string $cle): ?array
    {
        $partie = $this->configurations->resoudre($session);

        return null !== $partie ? Epreuve::resoudre($partie['schema'], $partie['config'], $cle) : null;
    }

    /**
     * Épreuve : la réponse d'un joueur est-elle juste ? Le secret ne quitte jamais le serveur.
     *
     * Corps `{ reponse, element? }` : `element` vise un élément (rang) ; sans lui, la réponse vaut pour n'importe quel
     * élément. → `{ juste, deja, index, revele, session }` : `index` = élément trouvé ; `revele` = champs publics de
     * l'élément (`x-navinum.revele`), donnés une fois l'élément réglé pour le joueur (trouvé, ou essais épuisés). Une
     * épreuve partagée les révèle à tout le groupe (publication `partie.etat`).
     */
    #[Route('/api/session/{sessionId}/verifier', name: 'api_session_verifier', methods: ['POST'])]
    public function verifier(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->avecEpreuve($sessionId, $request, function (array $session, int $joueur, array $elements, array $data) use ($sessionId): JsonResponse {
            $cible = $data['element'] ?? null;
            if (null !== $cible && (!\is_int($cible) || !isset($elements[$cible]))) {
                return self::error('Élément inconnu pour cette partie.', 'VALIDATION', 400);
            }
            $trouve = Epreuve::chercher($elements, $data['reponse'] ?? null, $cible);
            $index = $trouve ?? $cible;
            $revele = null !== $index ? Verification::revele($elements[$index]['schema'], $elements[$index]['element']) : [];
            $r = Epreuve::jouer($session, $joueur, $cible, $trouve, $revele, $this->maintenant());

            return $this->enregistrer($sessionId, $r['session'], [
                'juste' => null !== $trouve,
                'deja' => $r['deja'],
                'index' => $trouve,
                'revele' => $r['resolu'] || $r['deja'] ? (object) $revele : null,
            ]);
        }));
    }

    /**
     * Épreuve : indice (zone élargie autour d'un élément pas encore réglé pour le joueur), compté au joueur. Seulement
     * pour un comparateur qui sait donner un indice (`zone`). → `{ indice: { x, y, r, index }, session }`.
     */
    #[Route('/api/session/{sessionId}/indice', name: 'api_session_indice', methods: ['POST'])]
    public function indice(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->avecEpreuve($sessionId, $request, function (array $session, int $joueur, array $elements) use ($sessionId): JsonResponse {
            $resolus = Epreuve::resolus($session, $joueur);
            foreach ($elements as $i => $element) {
                $indice = \in_array($i, $resolus, true) ? null : Verification::indice($element['schema'], $element['valeur']);
                if (null !== $indice) {
                    return $this->enregistrer($sessionId, Epreuve::compterIndice($session, $joueur), ['indice' => $indice + ['index' => $i]]);
                }
            }

            return self::error('Aucun indice disponible pour cette partie.', 'CONFLIT', 409);
        }));
    }

    /**
     * Épreuve : à l'échéance, n'importe quel joueur demande la fin (idempotent) ; le serveur décide du résultat. Avant
     * l'échéance, l'état courant est renvoyé sans changement.
     */
    #[Route('/api/session/{sessionId}/fin', name: 'api_session_fin', methods: ['POST'])]
    public function fin(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
        }

        return $this->sessions->sousVerrou($sessionId, function () use ($sessionId, $visiteur): JsonResponse {
            $session = $this->getSession($sessionId);
            if (!$session) {
                return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
            }
            if (null === self::indexJoueur($session, $visiteur)) {
                return self::nonJoueur();
            }
            if (Epreuve::echue($session, $this->maintenant())) {
                return $this->enregistrer($sessionId, Epreuve::terminer($session, $this->maintenant()), []);
            }

            return new JsonResponse(['session' => self::publique($session)]);
        });
    }

    /**
     * Contrôles communs des actions d'une épreuve, puis l'action. Une partie échue est terminée d'abord.
     *
     * @param callable(array, int, list<array{schema: array, valeur: mixed, element: mixed}>, array): JsonResponse $action
     */
    private function avecEpreuve(string $sessionId, Request $request, callable $action): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $data = \is_array($data) ? $data : [];
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
        }
        $session = $this->getSession($sessionId);
        if (!$session) {
            return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
        }
        $joueur = self::indexJoueur($session, $visiteur);
        if (null === $joueur) {
            return self::error('Seuls les joueurs du groupe peuvent jouer cette partie.', 'NON_AUTORISE', 403);
        }
        if (Epreuve::echue($session, $this->maintenant())) {
            $this->enregistrer($sessionId, Epreuve::terminer($session, $this->maintenant()), []);

            return self::error('Temps écoulé : la partie est terminée.', 'PARTIE_TERMINEE', 409);
        }
        if (!isset($session['epreuve'])) {
            return self::error('Cette partie n\'a rien à trouver.', 'CONFLIT', 409);
        }
        if (!Epreuve::enCours($session)) {
            return self::error('La partie est terminée.', 'PARTIE_TERMINEE', 409);
        }
        $epreuve = $this->epreuve($session, (string) $session['epreuve']['cle']);
        if (null === $epreuve) {
            return self::error('Configuration de la partie introuvable.', 'CONFLIT', 409);
        }

        return $action($session, (int) $joueur, $epreuve['elements'], $data);
    }

    /** Enregistre la partie, la publie au groupe et répond (avec l'état à jour). */
    private function enregistrer(string $sessionId, array $session, array $reponse): JsonResponse
    {
        $this->saveSession($sessionId, $session);
        $this->notifySessionUpdate($sessionId);

        return new JsonResponse($reponse + ['session' => self::publique($this->getSession($sessionId))]);
    }

    #[Route('/api/session/{sessionId}/score', name: 'api_session_score', methods: ['POST'])]
    public function updateScore(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        return $this->sessions->sousVerrou($sessionId, fn () => $this->marquer($sessionId, $request));
    }

    private function marquer(string $sessionId, Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $score = $data['score'] ?? null;
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
        }

        $session = $this->getSession($sessionId);
        if (!$session) {
            return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
        }

        // Score plausible uniquement : partie en cours, joueur du groupe, +1 au plus par appel
        // (une bonne réponse à la fois ; renvoyer le même score est sans effet)
        if (isset($session['epreuve'])) {
            return self::error('Score refusé : le serveur compte lui-même les éléments trouvés de cette partie.', 'SCORE_REFUSE', 409);
        }
        if (!\is_int($score) || 'playing' !== ($session['status'] ?? null)) {
            return self::error('Score refusé : aucune partie en cours ou score invalide.', 'SCORE_REFUSE', 409);
        }
        $index = self::indexJoueur($session, $visiteur);
        $current = null === $index ? null : (int) ($session['players'][$index]['score'] ?? 0);
        if (null === $current || $score < $current || $score > $current + 1) {
            return self::error('Score refusé : il ne peut augmenter que d\'un point par bonne réponse.', 'SCORE_REFUSE', 409);
        }
        $session['players'][$index]['score'] = $score;
        $this->saveSession($sessionId, $session);
        $this->notifySessionUpdate($sessionId);

        return new JsonResponse(['status' => 'ok', 'session' => self::publique($session)]);
    }
}
