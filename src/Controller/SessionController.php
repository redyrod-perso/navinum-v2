<?php

namespace App\Controller;

use App\Gamification\ResultatsEnAttente;
use App\Partie\ConfigurationPartie;
use App\Partie\EtapePartie;
use App\Partie\Bots;
use App\Partie\Difficultes;
use App\Partie\Epreuve\Conjoint;
use App\Partie\Epreuve\Cooperation;
use App\Partie\Epreuve\Dependances;
use App\Partie\Epreuve\Deroulement;
use App\Partie\Epreuve\Enchainement;
use App\Partie\Epreuve\Indices;
use App\Partie\Epreuve\Limite;
use App\Partie\Epreuve\Regles;
use App\Partie\Epreuve\Tirage;
use App\Partie\Epreuve\Verdict;
use App\Partie\AttenteRendezVous;
use App\Partie\Invitation;
use App\Partie\InvitationsNominatives;
use App\Partie\JournalSignaux;
use App\Partie\TentativesCode;
use App\Portail\EnCeMoment;
use App\Partie\Repartition;
use App\Service\ConfigSchema;
use App\TempsReel\Presence;
use App\Partie\Verification;
use Psr\Clock\ClockInterface;
use App\Security\VisiteurUser;
use App\Partie\Lobbies;
use App\Partie\Parties;
use App\Partie\PartiesOuvertes;
use App\Partie\Places;
use App\Partie\Retour;
use App\Partie\Signaux;
use App\Partie\Vocaux;
use App\Security\PorteeDeSession;
use App\TempsReel\JournalNavigateur;
use App\TempsReel\JournalTempsReel;
use App\TempsReel\TempsReel;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Parties multijoueur, communes à tous les interactifs : groupe, lobby et leader, démarrage, scores, épreuve vérifiée
 * par le serveur (`src/Partie/Epreuve/`, une classe par règle). Aucune règle propre à un jeu : tout se règle par la
 * configuration de l'interactif.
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
 *
 * Création de groupe (#105) : chaque groupe a un **code** court (`Invitation`), à partager à l'oral ou par un lien, et
 * un nom affiché (`nom`, généré s'il n'est pas donné). Un groupe **public** est rejoint par son nom ou son code ; un
 * groupe **privé** (`prive: true` à la création) seulement par son code (`POST /api/session/code/{code}/join`) : son
 * identifiant de partie est `#<code>` et son nom, modifiable par l'hôte, n'est qu'un libellé. L'hôte (leader) règle le
 * groupe dans le lobby (`reglages` : nom d'un groupe privé, options libres publiées au groupe), en exclut un joueur
 * (`exclure` : il ne peut plus revenir) et démarre la partie. Un groupe vide est supprimé ; un lobby sans activité
 * depuis LOBBY_ABANDON est rouvert pour le joueur qui arrive.
 *
 * Signaux éphémères (#255) : `POST /api/session/{id}/signal` publie au groupe un message court d'un joueur (`partie.signal`
 * → `{ joueur, type, donnees }`), sans rien écrire en base ; débit borné par `Signaux`.
 *
 * Dépendances (#256) : les éléments d'une épreuve peuvent en requérir d'autres (`x-navinum.epreuve.requiert`) ;
 * l'état publié donne à chaque joueur ses `verrouilles`, `verifier` refuse un élément verrouillé (409 `VERROUILLE`).
 * Éléments conjoints (#258) : `x-navinum.epreuve.conjoint` exige plusieurs joueurs distincts dans une fenêtre ;
 * `verifier` garde les activations dans l'état de la partie et publie `epreuve.attente` au groupe.
 * État partagé (#256) : `GET`/`PUT /api/session/{id}/etat` → `{ etat, version }`, petit JSON libre commun au groupe
 * (ETAT_PARTAGE_MAX octets), écrit avec la version lue (409 `CONFLIT` si elle a changé), publié au groupe
 * (`partie.etat-partage`), gardé dans la partie (effacé avec elle, vide dans un nouveau lobby), hors de `partie.etat`.
 *
 * Retour (#276) : le départ envoyé à la fermeture de la page (`leave` avec `revenir: true`) garde le joueur d'une partie
 * en cours (`parti`, rang, libellé et score conservés) ; le même visiteur y revient par `join` (nom ou code) pendant le
 * délai de `Retour` (`x-navinum.retour.delai`), sinon `PARTIE_EN_COURS`. `reprendre: true` dans le corps de `join` :
 * revenir seulement, sans ouvrir de nouveau lobby si la partie est finie (404 `SESSION_INTROUVABLE`).
 * Informations réparties (#257, `Repartition`) : les listes secrètes déclarées `x-navinum.repartition` sont réparties
 * entre les joueurs au démarrage ; `GET /api/session/{id}/part` rend sa part au seul joueur qui la demande (jamais
 * publiée), `POST /api/session/{id}/partager` rend un élément public (`session.repartition.partages`). Quand une part
 * change (départ, absence constatée par le serveur), `partie.part` → `{ joueurs }` prévient les joueurs concernés,
 * sans aucun contenu.
 * Épreuves enchaînées (#467, `Enchainement`, `x-navinum.partie.enchainement`) : la fin d'une épreuve ne termine pas la
 * partie ; le leader lance la suivante (`POST /api/session/{id}/epreuve`) ou termine la partie (`POST …/terminer`).
 * Niveau de difficulté (#571, `Difficultes`, `x-navinum.difficultes`) : `session.difficulte = { id, figee }`, réglé par
 * l'hôte (`reglages`) tant qu'il n'est pas figé, même partie démarrée ; figé à la première épreuve ou par `figer`.
 */
class SessionController extends AbstractController
{
    /** Une partie sans activité depuis ce délai est considérée comme abandonnée (le groupe est libéré). */
    public const ABANDON_DELAY = 15 * 60;

    /** Un lobby sans activité depuis ce délai est abandonné : le joueur qui arrive en ouvre un nouveau (#105). */
    public const LOBBY_ABANDON = 60 * 60;

    /** Taille maximale des options d'un groupe (JSON encodé). */
    public const OPTIONS_MAX = 4000;

    private const PARTIE_EN_COURS = 'Une partie est en cours dans ce groupe : attends la fin ou choisis un autre groupe.';

    /** Longueur maximale d'un identifiant de session (nom du groupe). */
    public const ID_MAX = 100;

    /** Taille maximale de l'état partagé d'une partie (#256), en octets de JSON. */
    public const ETAT_PARTAGE_MAX = 16384;

    /** Joueurs maximum par groupe quand ni l'interactif ni la configuration ne le disent ({@see Places}). */
    public const MAX_PLAYERS_DEFAULT = Places::DEFAUT;
    /** Plafond absolu, quelle que soit la configuration. */
    public const MAX_PLAYERS_LIMIT = Places::LIMITE;

    public function __construct(
        private readonly TempsReel $tempsReel,
        private readonly LoggerInterface $logger,
        private readonly Parties $sessions,
        private readonly ConfigurationPartie $configurations,
        private readonly ClockInterface $clock,
        #[Autowire(service: 'limiter.code_groupe')] private readonly RateLimiterFactory $codeLimiter,
        private readonly TentativesCode $tentativesCode,
        private readonly Signaux $signaux,
        private readonly JournalSignaux $journalSignaux,
        private readonly Presence $presence,
        private readonly Vocaux $vocaux,
        #[Autowire(service: 'monolog.logger.moderation')] private readonly LoggerInterface $moderation,
        private readonly JournalTempsReel $journal,
        #[Autowire(service: 'limiter.journal_navigateur')] private readonly RateLimiterFactory $journalLimiter,
        private readonly EnCeMoment $enCeMoment,
        #[Autowire(service: 'limiter.invitation_envoi')] private readonly RateLimiterFactory $invitationLimiter,
        #[Autowire(service: 'limiter.invitation_reponse')] private readonly RateLimiterFactory $reponseLimiter,
        private readonly PartiesOuvertes $partiesOuvertes,
        private readonly EtapePartie $etapes,
        private readonly Lobbies $lobbies,
        private readonly ResultatsEnAttente $resultats,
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
        // Envoi de fichier (multipart, messages vocaux #265) : mêmes champs dans le formulaire
        $data = 'form' === $request->getContentTypeFormat() ? $request->request->all() : json_decode($request->getContent(), true);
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
        return self::error('Identifie-toi pour jouer en groupe.', 'NON_IDENTIFIE', 401);
    }

    /** Pseudo du joueur d'index `$index` dans la partie (journal temps réel). */
    private static function nomDuJoueur(array $session, int $index): ?string
    {
        $nom = $session['players'][$index]['name'] ?? null;

        return \is_string($nom) ? $nom : null;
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
        return self::error('Un autre joueur du groupe porte déjà ce nom : choisis-en un autre.', 'NOM_DEJA_PRIS', 409);
    }

    private static function nonJoueur(): JsonResponse
    {
        return self::error('Seuls les joueurs du groupe peuvent suivre la partie.', 'NON_AUTORISE', 403);
    }

    /** Action au nom d'un bot (#332) inconnu de la partie, ou d'un bot que l'appareil ne pilote pas. */
    private static function refusBot(): JsonResponse
    {
        return self::error('Seul l\'appareil du joueur qui anime ce bot peut agir en son nom.', 'NON_AUTORISE', 403);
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
        $dependances = isset($session['epreuve']['requiert']);
        // Suivi de l'abandon (#532), épreuves figées (#481), réponses aux résultats reçus (#563, #587) : internes au serveur
        unset($session['personneDepuis'], $session['epreuvesRecentes'], $session['epreuve']['recus'], $session['recus']);
        unset($session['epreuve']['aCrediter']); // résultats gardés jusqu'à la fin (#609)
        unset($session['epreuve']['tolerance']); // #586 : le jeu ne connaît que la durée (`epreuve.limite`)
        if (isset($session['epreuve']['attentes'])) {
            $session['epreuve']['attentes'] = Conjoint::attentesPubliques($session); // #628 : rang, jamais le visiteur
        }
        if (isset($session['bots'])) {
            $session['bots'] = Bots::publics($session); // #332 : jamais le visiteur qui pilote le bot
        }
        foreach ($session['players'] ?? [] as $i => $player) {
            unset($session['players'][$i]['visiteur'], $session['players'][$i]['ecran'], $session['players'][$i]['sorti'], $session['players'][$i]['debuts'], $session['players'][$i]['horsDelai']); // débuts (#566) : rendus au seul joueur
            if (Retour::parti($player)) {
                $session['players'][$i]['parti'] = true; // parti en gardant sa place (#276) : il peut revenir
            }
            if ($dependances) {
                $session['players'][$i]['verrouilles'] = Dependances::verrouilles($session, $i);
            }
            if (isset($session['epreuve'])) {
                $session['players'][$i]['cooperation'] = Cooperation::cooperation($session, $i); // #283
            }
        }
        // Invitations nominatives (#426) : pseudo et temps restant, jamais le visiteur invité ni l'identifiant
        if (isset($session['invitations'])) {
            $session['invitations'] = InvitationsNominatives::publiques($session, time());
        }
        // L'état partagé a son propre appel et sa propre publication (#256) : hors de l'état de la partie
        unset($session['exclus'], $session['etatPartage'], $session['ouverteAnnoncee']);
        if (isset($session['rendezVous'])) {
            $session['rendezVous'] = AttenteRendezVous::publique($session); // #501 : titre et heure
        }
        // Informations réparties (#257) : jamais l'attribution (qui détient quoi), seulement les éléments partagés
        if (isset($session['repartition']) && \is_array($session['repartition'])) {
            $session['repartition'] = Repartition::publique($session['repartition']);
        }

        return $session;
    }

    /**
     * Entrée du visiteur dans le lobby, quel que soit le chemin (nom, création du même groupe, code, invitation, partie
     * ouverte) : déjà joueur (même visiteur, nom éventuellement mis à jour), ou nouveau joueur. Dans tous les cas c'est un
     * vrai retour (#480, #609, {@see Retour::revenir()}) : plus marqué parti, partie plus abandonnée, et hôte si l'hôte
     * est parti ou s'il n'y en a pas (rendez-vous, #501). Renvoie la partie à jour, ou une réponse d'erreur.
     */
    private static function entrer(array $session, string $nom, string $visiteur): array|JsonResponse
    {
        if (self::exclu($session, $visiteur)) {
            return self::refusExclu();
        }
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

            return Retour::revenir($session, $index);
        }
        // Invité (#426) qui entre, par son invitation ou par le code : sa place réservée devient la sienne
        $invitation = InvitationsNominatives::de($session, $visiteur, time());
        if (null !== $invitation) {
            $session = InvitationsNominatives::retirer($session, $invitation['id']);
        }
        if (self::isFull($session)) {
            return self::groupeComplet($session);
        }
        $session['players'][] = self::joueur($nom, $visiteur, false);

        return Retour::revenir($session, array_key_last($session['players']));
    }

    /** Ce visiteur a-t-il été exclu du groupe par l'hôte ? */
    private static function exclu(array $session, string $visiteur): bool
    {
        return \in_array($visiteur, $session['exclus'] ?? [], true);
    }

    /**
     * Parties ouvertes (#498) : réservées aux comptes qui se montrent aux autres visiteurs. 409 pour l'hôte qui ouvre sa
     * partie (état de son profil), 403 pour qui veut en rejoindre une.
     */
    private static function profilCache(int $status = 409): JsonResponse
    {
        return self::error('Les parties ouvertes sont réservées aux comptes qui se montrent aux autres visiteurs (réglage du profil).', 'PROFIL_CACHE', $status);
    }

    private static function refusExclu(): JsonResponse
    {
        return self::error('L\'hôte t\'a retiré de ce groupe : tu ne peux pas le rejoindre.', 'EXCLU', 403);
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

    private static function groupeComplet(array $session): JsonResponse
    {
        $max = $session['maxPlayers'] ?? self::MAX_PLAYERS_DEFAULT;

        return self::error(\sprintf('Ce groupe est complet (%d joueurs maximum) : choisis-en un autre.', $max), 'GROUPE_COMPLET', 409);
    }

    /** Plus de place : joueurs et invitations nominatives en attente, qui réservent la leur (#426). */
    private static function isFull(array $session): bool
    {
        return InvitationsNominatives::placesPrises($session, time()) >= ($session['maxPlayers'] ?? self::MAX_PLAYERS_DEFAULT);
    }

    private function getSession(string $sessionId): ?array
    {
        return $this->sessions->get($sessionId);
    }

    /**
     * Partie terminée ou abandonnée : plus en lobby, et soit plus aucun joueur, soit plus d'activité depuis
     * ABANDON_DELAY ; ou lobby sans activité depuis LOBBY_ABANDON (joueurs partis sans prévenir). Le groupe peut alors
     * repartir sur un nouveau lobby.
     */
    private function isOver(array $session): bool
    {
        if (AttenteRendezVous::sansHote($session, time())) {
            return false; // rendez-vous qui attend son premier joueur (#501)
        }
        if ('lobby' === ($session['status'] ?? null)) {
            // Lobby dont tous les joueurs sont partis depuis plus que le délai de retour (#480) : abandonné aussi
            return !Retour::occupee($session, time()) || (time() - ($session['lastUpdate'] ?? time())) > self::LOBBY_ABANDON;
        }
        if ('finished' === ($session['status'] ?? null)) {
            return true; // épreuve terminée (tout réglé ou échéance) : le groupe peut rejouer
        }

        // Plus personne, ni présent ni parti depuis moins du délai de retour (#276)
        return !Retour::occupee($session, time()) || (time() - ($session['lastUpdate'] ?? 0)) > self::ABANDON_DELAY;
    }

    /** Lobby dont ce joueur est le seul présent (#480) : son départ « pour revenir » ne doit pas dissoudre le groupe. */
    private static function seulDansLeLobby(array $session, int $index): bool
    {
        return 'lobby' === ($session['status'] ?? null) && [$index] === Retour::presents($session);
    }

    private function deleteSession(string $sessionId): void
    {
        $session = $this->getSession($sessionId);
        $this->resultats->solderAvantCloture($sessionId, $session, $this->maintenant());
        $this->sessions->delete($sessionId);
        $this->vocaux->effacer($sessionId); // messages vocaux : conservation courte (#265)
        if (true === ($session['ouverteAnnoncee'] ?? false)) {
            $this->enCeMoment->annoncerPartie('partie.fermee', $session); // groupe dispersé : plus dans la liste (#498)
        }
    }

    /**
     * Enregistre la partie ; rend la partie telle qu'enregistrée (avec `lastUpdate` et le numéro de l'état, `revision`), à
     * publier et à rendre au joueur sans la relire (#452, #624).
     * Parties ouvertes (#498) : annonce l'entrée de la partie dans la liste ou sa sortie ({@see PartiesOuvertes::suivre()}).
     */
    private function saveSession(string $sessionId, array $session): array
    {
        $session['lastUpdate'] = time(); // enregistrée maintenant : active pour la liste
        [$session, $evenement] = PartiesOuvertes::suivre($session, time());
        $enregistree = $this->sessions->save($sessionId, $session);
        if ('playing' !== ($session['status'] ?? null)) {
            $this->vocaux->effacer($sessionId); // messages vocaux effacés dès que la partie n'est plus en cours (#265)
        }
        if ('finished' === ($session['status'] ?? null)) {
            $this->journalSignaux->solder(Parties::cle($sessionId), $session); // derniers bilans des signaux (#609)
        }
        if (null !== $evenement) {
            $this->enCeMoment->annoncerPartie($evenement, $enregistree);
        }

        return $this->resultats->solder($sessionId, $enregistree); // joueurs qui avaient fini avant les autres (#609)
    }

    /**
     * Publie l'état courant de la session aux joueurs abonnés (best effort : n'interrompt jamais le jeu).
     *
     * @param array<string, mixed> $session  Partie telle qu'enregistrée ({@see saveSession()}) : publiée sans être relue en base (#452)
     * @param string|null          $emetteur Joueur dont l'action a changé l'état (journal temps réel, #425)
     */
    private function notifySessionUpdate(string $sessionId, array $session, ?string $emetteur = null): void
    {
        $this->publierPartie($sessionId, $session, 'partie.etat', ['session' => self::publique($session)], $emetteur);
    }

    /**
     * Publie sur le canal de la partie ; le journal temps réel note le code de la partie et l'émetteur (#425).
     *
     * @param (callable(array<string, mixed>): bool)|null $aNoter Publications trop nombreuses pour une ligne chacune (#609)
     */
    private function publierPartie(string $sessionId, array $session, string $type, array $donnees, ?string $emetteur = null, ?callable $aNoter = null): void
    {
        $this->tempsReel->publier(self::sessionTopic($sessionId), $type, $donnees, journal: [
            'partie' => \is_string($session['code'] ?? null) ? $session['code'] : null,
            'emetteur' => $emetteur,
            'aNoter' => $aNoter,
        ]);
    }

    #[Route('/api/session/create', name: 'api_session_create', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function createSession(Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $data = \is_array($data) ? $data : [];
        $playerName = $data['playerName'] ?? null;
        $prive = true === ($data['prive'] ?? false);

        if (!\is_string($playerName) || '' === trim($playerName)) {
            return self::error('Nom du joueur manquant', 'VALIDATION', 400);
        }
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
        }
        if (true === ($data['ouverte'] ?? false) && !$this->partiesOuvertes->seMontre($visiteur)) {
            return self::profilCache();
        }

        // Nom du groupe : donné (`sessionId` ou `nom`), sinon généré. Public : c'est aussi son identifiant ; privé : un
        // simple libellé, l'identifiant étant le code.
        $nom = $prive ? ($data['nom'] ?? null ?: $data['sessionId'] ?? null) : ($data['sessionId'] ?? null ?: $data['nom'] ?? null);
        $nom = \is_string($nom) ? trim($nom) : $nom;
        $nom = null === $nom || '' === $nom ? ($prive ? Invitation::nom() : $this->nomLibre($request)) : $nom;
        if (!\is_string($nom) || !self::isValidId($nom) || (!$prive && str_starts_with($nom, Invitation::PREFIXE_PRIVE))) {
            return self::error(\sprintf('Nom de groupe invalide (1 à %d caractères, sans « # » au début).', self::ID_MAX), 'SESSION_INVALIDE', 400);
        }
        $this->sessions->nettoyer(); // parties abandonnées depuis plus de 2 jours
        $this->vocaux->purger(); // messages vocaux oubliés (partie abandonnée sans fin), #265
        $code = $prive ? $this->nouveauCode() : null;
        $id = $prive ? Invitation::idPrive($code) : $nom;
        $sessionId = $this->cle($id, $request); // partie = interactif + identifiant du groupe (#146)
        $groupe = [
            'id' => $id,
            'nom' => $nom,
            'prive' => $prive,
            'code' => $code,
            'interactif' => $this->configurations->interactif($data['launchToken'] ?? null, $data['interactif'] ?? null),
            'rfidGroupeName' => $prive ? null : ($data['rfidGroupeName'] ?? null),
        ];

        return $this->sessions->sousVerrou($sessionId, fn () => $this->creer($sessionId, $groupe, trim($playerName), $visiteur, $data));
    }

    /** Création (ou entrée dans le lobby existant d'un groupe public), sous le verrou de la partie. */
    private function creer(string $sessionId, array $groupe, string $playerName, string $visiteur, array $data): JsonResponse
    {
        $existante = $this->getSession($sessionId);
        if (null !== $existante && !$this->isOver($existante)) {
            if ('lobby' !== $existante['status']) {
                // Partie réellement en cours : seul un de ses joueurs y revient (#276)
                return $this->retourEnPartie($sessionId, $existante, $visiteur, $data);
            }
            // Lobby du groupe public de ce nom : le joueur y entre
            $entree = self::entrer($existante, $playerName, $visiteur);

            return $entree instanceof JsonResponse ? $entree : $this->accueillir($sessionId, $entree, $playerName, $visiteur, $data);
        }
        if (null !== $existante && self::exclu($existante, $visiteur)) {
            return self::refusExclu();
        }

        $this->resultats->solderAvantCloture($sessionId, $existante, $this->maintenant());
        // Nouveau lobby (ou partie terminée ou abandonnée : le groupe repart, avec son code et ses exclus ; jamais ouvert
        // d'office, #498)
        $session = $this->lobbies->nouveau(array_filter($groupe, static fn ($v) => null !== $v) + array_intersect_key($existante ?? [], array_flip(['code', 'exclus', 'exclusions', 'options', 'maxPlayers', 'minPlayers', 'seul', 'source', 'etape', 'exposition', 'ouverteAnnoncee'])), self::joueur($playerName, $visiteur, true), $data);
        if (true === ($data['ouverte'] ?? false)) {
            $session = PartiesOuvertes::ouvrir($session, time()); // ouverte dès la création (#498), compte vérifié avant
        }

        return $this->publierEntree($sessionId, $session, $playerName, $visiteur, $data);
    }

    /**
     * Fin commune de toute entrée dans une partie existante (nom, code, invitation, partie ouverte, retour) : `$session`
     * porte déjà le joueur, rien n'est encore enregistré. Un joueur dont la page n'est pas dans l'étape de la partie (#591,
     * {@see EtapePartie}) n'entre pas : 409 `AUTRE_ETAPE` avec un lancement à son nom pour cette étape (`lancement.url`), ou
     * `ETAPE_INACCESSIBLE`. Un joueur de la partie reçoit aussi son `sessionId`, pour pouvoir la quitter.
     *
     * @param array<string, mixed> $data Corps de l'appel (`launchToken`, `interactif` : d'où vient le joueur)
     */
    private function accueillir(string $sessionId, array $session, string $playerName, string $visiteur, array $data): JsonResponse
    {
        $refus = $this->etapes->refus($session, $data['launchToken'] ?? null, $data['interactif'] ?? null, $visiteur);
        if (null !== $refus) {
            $dejaJoueur = null !== self::indexJoueur($this->getSession($sessionId) ?? [], $visiteur);

            return new JsonResponse($refus + ($dejaJoueur ? ['sessionId' => $session['id'] ?? null] : []), 'TROP_DE_TENTATIVES' === $refus['code'] ? 429 : 409);
        }

        return $this->publierEntree($sessionId, $session, $playerName, $visiteur, $data);
    }

    /**
     * Enregistre la partie où le joueur vient d'entrer, l'annonce au groupe et lui répond. Entré ou revenu depuis un écran du
     * musée (#5) : la partie retient lequel, seul autorisé à rendre sa place sans jeton ({@see leaveSession()}).
     *
     * @param array<string, mixed> $data Corps de l'appel (`launchToken`)
     */
    private function publierEntree(string $sessionId, array $session, string $playerName, string $visiteur, array $data): JsonResponse
    {
        $index = self::indexJoueur($session, $visiteur);
        if (null !== $index) {
            unset($session['players'][$index]['ecran']);
            if (null !== $ecran = $this->configurations->ecranDuJoueur($data['launchToken'] ?? null, $visiteur)) {
                $session['players'][$index]['ecran'] = $ecran;
            }
        }
        $session = $this->saveSession($sessionId, $session);
        $this->notifySessionUpdate($sessionId, $session, $playerName);

        return $this->entree($sessionId, $session, $playerName);
    }

    /** Réponse d'entrée dans un groupe : identifiant de partie, état, autorisation temps réel. */
    private function entree(string $sessionId, array $session, string $playerName): JsonResponse
    {
        return new JsonResponse([
            'sessionId' => $session['id'] ?? null,
            'session' => self::publique($session),
            'mercure' => $this->abonnement($sessionId, $playerName),
        ]);
    }

    /** Code d'invitation libre. */
    private function nouveauCode(): string
    {
        return Invitation::codeLibre($this->sessions->codePris(...));
    }

    /** Nom généré pour un groupe public, pas déjà pris par un groupe de cet interactif. */
    private function nomLibre(Request $request): string
    {
        for ($i = 0; $i < 5; ++$i) {
            $nom = Invitation::nom();
            if (null === $this->getSession($this->cle($nom, $request))) {
                return $nom;
            }
        }

        return Invitation::nom().' '.Invitation::code();
    }

    /**
     * Invitations nominatives (#426, {@see InvitationsNominatives}) : le créateur, dans le lobby, invite des joueurs
     * présents qui se montrent aux autres. Corps `{ cles: [..] }` : clés rendues par la présence
     * (`/api/portail/presence/visibles`, propres à celui qui invite). Chaque invitation réserve une place pendant
     * InvitationsNominatives::DUREE secondes ; l'invité la reçoit sur son canal (`invitation.recue`).
     * → `{ session, invites, indisponibles }`. Refus : 400 `VALIDATION`, 401 `NON_IDENTIFIE`, 403 `NON_LEADER`,
     * 404 `SESSION_INTROUVABLE`, 409 `PARTIE_DEMARREE`, `GROUPE_COMPLET` (pas assez de places), `JOUEUR_INDISPONIBLE`
     * (aucun des joueurs n'est encore là ni libre), 429 `TROP_DE_REQUETES`.
     */
    #[Route('/api/session/{sessionId}/inviter', name: 'api_session_inviter', methods: ['POST'])]
    public function inviter(string $sessionId, Request $request): JsonResponse
    {
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
        }
        $data = json_decode($request->getContent(), true);
        $cles = \is_array($data) ? ($data['cles'] ?? null) : null;
        if (!\is_array($cles) || [] === $cles || \count($cles) > InvitationsNominatives::MAX || !array_is_list($cles)
            || [] !== array_filter($cles, static fn ($c) => !\is_string($c))) {
            return self::error(\sprintf('Liste des joueurs à inviter invalide (1 à %d).', InvitationsNominatives::MAX), 'VALIDATION', 400);
        }
        if (!$this->invitationLimiter->create($visiteur)->consume(\count($cles))->isAccepted()) {
            return self::error('Trop d\'invitations envoyées : réessaie dans une minute.', 'TROP_DE_REQUETES', 429);
        }
        $sessionId = $this->cle($sessionId, $request);

        return $this->sessions->sousVerrou($sessionId, fn () => $this->envoyerInvitations($sessionId, array_values(array_unique($cles)), $visiteur));
    }

    /** @param list<string> $cles */
    private function envoyerInvitations(string $sessionId, array $cles, string $visiteur): JsonResponse
    {
        $session = $this->getSession($sessionId);
        if (null === $session || $this->isOver($session)) {
            return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
        }
        if ('lobby' !== $session['status']) {
            return self::error('La partie a déjà commencé.', 'PARTIE_DEMARREE', 409);
        }
        $index = self::indexJoueur($session, $visiteur);
        if (null === $index || ($session['leader'] ?? null) !== $session['players'][$index]['name']) {
            return self::error('Seul le créateur de la partie peut inviter des joueurs.', 'NON_LEADER', 403);
        }
        $maintenant = time();
        $session = InvitationsNominatives::purger($session, $maintenant);
        $invites = [];
        foreach ($cles as $cle) {
            $joueur = $this->enCeMoment->invitable($visiteur, $cle);
            if (null === $joueur || isset($invites[$joueur['visiteur']]) || null !== self::indexJoueur($session, $joueur['visiteur'])
                || self::exclu($session, $joueur['visiteur']) || null !== InvitationsNominatives::de($session, $joueur['visiteur'], $maintenant)) {
                continue; // parti, caché, déjà dans la partie, exclu ou déjà invité
            }
            $invites[$joueur['visiteur']] = $joueur['pseudo'];
        }
        if ([] === $invites) {
            return self::error('Ces joueurs ne sont plus disponibles.', 'JOUEUR_INDISPONIBLE', 409);
        }
        $max = $session['maxPlayers'] ?? self::MAX_PLAYERS_DEFAULT;
        if (InvitationsNominatives::placesPrises($session, $maintenant) + \count($invites) > $max) {
            return self::error(\sprintf('Pas assez de places libres : %d joueurs au plus, invitations en attente comprises.', $max), 'GROUPE_COMPLET', 409);
        }
        $envoyees = [];
        foreach ($invites as $invite => $pseudo) {
            [$session, $envoyees[]] = InvitationsNominatives::ajouter($session, (string) $invite, $pseudo, $maintenant);
        }
        $session = $this->saveSession($sessionId, $session);
        $this->notifySessionUpdate($sessionId, $session, self::nomDuJoueur($session, $index));
        foreach ($envoyees as $invitation) {
            $this->tempsReel->publier(InvitationsNominatives::topic($invitation['visiteur']), 'invitation.recue', ['invitation' => $this->invitationRecue($session, $invitation, $maintenant)], journal: ['partie' => $session['code'] ?? null, 'emetteur' => self::nomDuJoueur($session, $index)]);
        }

        return new JsonResponse(['session' => self::publique($session), 'invites' => \count($envoyees), 'indisponibles' => \count($cles) - \count($envoyees)]);
    }

    /**
     * Invitation telle que la voit l'invité : qui invite, à quel interactif, joueurs déjà là, temps restant. Jamais le
     * code de la partie : l'invité y entre en acceptant.
     */
    private function invitationRecue(array $session, array $invitation, int $maintenant): array
    {
        return [
            'id' => $invitation['id'],
            'de' => $session['leader'] ?? null,
            'interactif' => $session['interactif'] ?? null,
            'etape' => $this->etapes->titre($session), // #591 : « Bordeaux vers 1880 »
            'joueurs' => array_values(array_map(static fn (array $p) => (string) ($p['name'] ?? ''), $session['players'] ?? [])),
            'joueursMax' => $session['maxPlayers'] ?? self::MAX_PLAYERS_DEFAULT,
            'expireDans' => $invitation['expire'] - $maintenant,
        ];
    }

    /**
     * Invitations nominatives reçues par le visiteur qui appelle (#426), encore valables, avec l'autorisation de suivre
     * son canal (`invitation.recue` → `{ invitation }`, `invitation.annulee` → `{ id }`). Filtre facultatif
     * `?interactif=` (celui qui affiche les invitations). → `{ invitations: [{ id, de, interactif, etape, joueurs,
     * joueursMax, expireDans }], mercure: { hub, jeton, expire, topic } }`. Refus : 401 `NON_IDENTIFIE`, 429 `TROP_DE_REQUETES`.
     */
    #[Route('/api/invitations', name: 'api_invitations', methods: ['GET'])]
    public function invitationsRecues(Request $request): JsonResponse
    {
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
        }
        if (!$this->reponseLimiter->create($visiteur)->consume()->isAccepted()) {
            return self::error('Trop de demandes : réessaie dans un instant.', 'TROP_DE_REQUETES', 429);
        }
        $filtre = $request->query->get('interactif');
        $maintenant = time();
        $invitations = [];
        foreach ($this->sessions->avecInvitation($visiteur, $maintenant) as $session) {
            if ($this->isOver($session) || (\is_string($filtre) && '' !== $filtre && ($session['interactif'] ?? null) !== $filtre)) {
                continue;
            }
            $invitations[] = $this->invitationRecue($session, InvitationsNominatives::de($session, $visiteur, $maintenant), $maintenant);
        }
        usort($invitations, static fn (array $a, array $b) => $b['expireDans'] <=> $a['expireDans']); // la plus récente d'abord
        $topic = InvitationsNominatives::topic($visiteur);

        return new JsonResponse([
            'invitations' => $invitations,
            'mercure' => $this->tempsReel->abonnement([$topic], [], journal: false) + ['topic' => $topic],
        ]);
    }

    /**
     * Accepter une invitation nominative (#426) : l'invité entre dans la partie, à la place réservée. Corps
     * `{ playerName, launchToken?, interactif? }`. → comme `join` : `{ sessionId, session, mercure }`. Refus : 400 `VALIDATION`, 401
     * `NON_IDENTIFIE`, 404 `INVITATION_INTROUVABLE` (expirée, annulée au lancement, partie fermée), 409 `NOM_DEJA_PRIS`,
     * 403 `EXCLU`, 429 `TROP_DE_REQUETES`.
     */
    #[Route('/api/invitations/{id}/accepter', name: 'api_invitation_accepter', methods: ['POST'])]
    public function accepterInvitation(string $id, Request $request): JsonResponse
    {
        return $this->repondreInvitation($id, $request, true);
    }

    /**
     * Refuser une invitation nominative (#426) : la place est libérée, le créateur le voit (`partie.etat`).
     * → `{ status: 'ok' }`. Refus : 401 `NON_IDENTIFIE`, 404 `INVITATION_INTROUVABLE`, 429 `TROP_DE_REQUETES`.
     */
    #[Route('/api/invitations/{id}/refuser', name: 'api_invitation_refuser', methods: ['POST'])]
    public function refuserInvitation(string $id, Request $request): JsonResponse
    {
        return $this->repondreInvitation($id, $request, false);
    }

    private function repondreInvitation(string $id, Request $request, bool $accepter): JsonResponse
    {
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
        }
        $playerName = null;
        $data = [];
        if ($accepter) {
            $data = json_decode($request->getContent(), true);
            $data = \is_array($data) ? $data : [];
            $playerName = \is_string($data['playerName'] ?? null) ? trim($data['playerName']) : '';
            if ('' === $playerName) {
                return self::error('Nom du joueur manquant', 'VALIDATION', 400);
            }
        }
        if (!$this->reponseLimiter->create($visiteur)->consume()->isAccepted()) {
            return self::error('Trop de demandes : réessaie dans un instant.', 'TROP_DE_REQUETES', 429);
        }
        $introuvable = self::error('Cette invitation n\'est plus valable : elle a expiré, ou la partie a commencé.', 'INVITATION_INTROUVABLE', 404);
        foreach ($this->sessions->avecInvitation($visiteur, time()) as $sessionId => $trouvee) {
            if (null === InvitationsNominatives::parId($trouvee, $id, time())) {
                continue;
            }

            return $this->sessions->sousVerrou((string) $sessionId, function () use ($sessionId, $id, $visiteur, $playerName, $data, $introuvable): JsonResponse {
                $sessionId = (string) $sessionId;
                $session = $this->getSession($sessionId);
                $invitation = null !== $session ? InvitationsNominatives::parId($session, $id, time()) : null;
                if (null === $session || null === $invitation || $invitation['visiteur'] !== $visiteur || 'lobby' !== $session['status'] || $this->isOver($session)) {
                    return $introuvable;
                }
                $session = InvitationsNominatives::retirer($session, $id);
                if (null === $playerName) {
                    $this->notifySessionUpdate($sessionId, $this->saveSession($sessionId, $session));

                    return new JsonResponse(['status' => 'ok']);
                }
                $session = self::entrer($session, $playerName, $visiteur); // la place réservée est libérée juste avant
                if ($session instanceof JsonResponse) {
                    return $session; // rien d'enregistré : l'invitation reste valable
                }

                return $this->accueillir($sessionId, $session, $playerName, $visiteur, $data); // autre étape (#591) : l'invitation reste valable
            });
        }

        return $introuvable;
    }

    #[Route('/api/session/{sessionId}/join', name: 'api_session_join', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function joinSession(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        return $this->sessions->sousVerrou($sessionId, fn () => $this->rejoindre($sessionId, $request, false));
    }

    /**
     * Entrée dans un groupe par son code d'invitation (#105), public ou privé, quel que soit l'interactif qui appelle.
     * Code inconnu : 404 `SESSION_INTROUVABLE` ; trop d'essais depuis une adresse : 429 `TROP_DE_TENTATIVES`.
     */
    #[Route('/api/session/code/{code}/join', name: 'api_session_code_join', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function joinParCode(string $code, Request $request): JsonResponse
    {
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
        }
        $ip = $request->getClientIp();
        if (!$this->codeLimiter->create(TentativesCode::cleAdresse($ip))->consume()->isAccepted()) {
            return self::error('Trop de codes essayés : réessaie dans une minute.', 'TROP_DE_TENTATIVES', 429);
        }
        if ($this->tentativesCode->bloque($visiteur, $ip)) {
            return self::error('Trop de codes erronés : réessaie plus tard.', 'TROP_DE_TENTATIVES', 429);
        }
        $code = Invitation::normaliser($code);
        $session = null !== $code ? $this->sessions->parCode($code) : null;
        if (null === $session || !\is_string($session['id'] ?? null)) {
            if (null !== $code) {
                $this->tentativesCode->echec($visiteur, $ip);
            }

            return self::error('Aucun groupe avec ce code : vérifie-le auprès de l\'hôte.', 'SESSION_INTROUVABLE', 404);
        }
        $sessionId = Parties::id($session['id'], $session['interactif'] ?? null);

        return $this->sessions->sousVerrou($sessionId, fn () => $this->rejoindre($sessionId, $request, true));
    }

    /**
     * Entrée dans une partie ouverte (#498) par son identifiant opaque (liste du portail, `?nvouverte=`), sans code, quel
     * que soit l'interactif qui appelle. Compte qui se montre aux autres, sinon 403 `PROFIL_CACHE` ; partie inconnue ou
     * plus listée : 404 `SESSION_INTROUVABLE` ; pleine : 409 `GROUPE_COMPLET`. Le joueur est marqué `ouverte: true`.
     */
    #[Route('/api/session/ouverte/{id}/join', name: 'api_session_ouverte_join', methods: ['POST'])]
    public function joinOuverte(string $id, Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $playerName = \is_array($data) ? ($data['playerName'] ?? null) : null;
        if (!\is_string($playerName) || '' === trim($playerName)) {
            return self::error('Nom du joueur manquant', 'VALIDATION', 400);
        }
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
        }
        if (!$this->partiesOuvertes->seMontre($visiteur)) {
            return self::profilCache(403);
        }
        $introuvable = self::error('Cette partie n\'est plus ouverte.', 'SESSION_INTROUVABLE', 404);
        $trouvee = $this->partiesOuvertes->parId($id);
        if (null === $trouvee || !\is_string($trouvee['id'] ?? null)) {
            return $introuvable;
        }
        $sessionId = Parties::id($trouvee['id'], \is_string($trouvee['interactif'] ?? null) ? $trouvee['interactif'] : null);

        return $this->sessions->sousVerrou($sessionId, function () use ($sessionId, $id, $visiteur, $playerName, $data, $introuvable): JsonResponse {
            // Relue sous verrou : toujours la même partie ouverte, toujours en lobby
            $session = $this->getSession($sessionId);
            if (null === $session || ($session['ouverte']['id'] ?? null) !== $id) {
                return $introuvable;
            }
            if (!PartiesOuvertes::listable($session, time())) {
                // Remplie entre la lecture de la liste et l'appel : complet ; sinon (démarrée, hôte parti) : introuvable
                return 'lobby' === ($session['status'] ?? null) && self::isFull($session) && null === self::indexJoueur($session, $visiteur) ? self::groupeComplet($session) : $introuvable;
            }
            $nouveau = null === self::indexJoueur($session, $visiteur);
            $sansHote = AttenteRendezVous::sansHote($session, time());
            $session = self::entrer($session, trim($playerName), $visiteur);
            if ($session instanceof JsonResponse) {
                return $session;
            }
            if ($nouveau && !$sansHote) { // rendez-vous (#501) : le premier arrivé est l'hôte
                $session['players'][\count($session['players']) - 1]['ouverte'] = true; // arrivé par les parties ouvertes
            }

            return $this->accueillir($sessionId, $session, trim($playerName), $visiteur, $data);
        });
    }

    private function rejoindre(string $sessionId, Request $request, bool $parCode): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $data = \is_array($data) ? $data : [];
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
        // Un groupe privé ne se rejoint que par son code : par son nom, il n'existe pas
        if (!$session || (!$parCode && !empty($session['prive']))) {
            return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
        }

        if ($this->isOver($session)) {
            if (true === ($data['reprendre'] ?? false)) {
                // Retour demandé (#276) : la partie n'existe plus, on n'en ouvre pas une autre
                return self::error('Cette partie est terminée.', 'SESSION_INTROUVABLE', 404);
            }
            if (self::exclu($session, $visiteur)) {
                return self::refusExclu();
            }
            $this->resultats->solderAvantCloture($sessionId, $session, $this->maintenant());
            // Partie terminée ou abandonnée : nouveau lobby, le joueur qui arrive en devient l'hôte
            $session = $this->lobbies->nouveau($session, self::joueur($playerName, $visiteur, true), $data);
            unset($session['personneDepuis']); // #532 : un joueur arrive, la partie n'est plus abandonnée

            return $this->publierEntree($sessionId, $session, $playerName, $visiteur, $data);
        }
        if ('lobby' !== $session['status']) {
            return $this->retourEnPartie($sessionId, $session, $visiteur, $data);
        }
        $session = self::entrer($session, $playerName, $visiteur);
        if ($session instanceof JsonResponse) {
            return $session;
        }

        return $this->accueillir($sessionId, $session, $playerName, $visiteur, $data);
    }

    /**
     * Partie en cours (#276) : un de ses joueurs y revient (présent, ou parti depuis moins du délai de retour) avec son
     * libellé, son score et son rang ; tout autre visiteur reçoit 409 `PARTIE_EN_COURS`.
     */
    private function retourEnPartie(string $sessionId, array $session, string $visiteur, array $data): JsonResponse
    {
        $index = self::indexJoueur($session, $visiteur);
        if (null === $index || !Retour::peutRevenir($session, $session['players'][$index], time())) {
            return self::error(self::PARTIE_EN_COURS, 'PARTIE_EN_COURS', 409);
        }
        $session = Retour::revenir($session, $index);

        return $this->accueillir($sessionId, $session, (string) $session['players'][$index]['name'], $visiteur, $data);
    }

    /**
     * Réglages du groupe par l'hôte, dans le lobby (#105). Corps `{ nom?, options?, ouverte? }` : `nom` = nouveau nom d'un
     * groupe **privé** (celui d'un groupe public est son identifiant) ; `options` = objet libre (≤ OPTIONS_MAX en JSON),
     * publié au groupe (`session.options`), ou null pour l'effacer ; `ouverte` (#498) = partie ouverte aux autres
     * visiteurs (listée sur le portail, rejointe sans code), 409 `PROFIL_CACHE` si l'hôte ne se montre pas. → `{ session }`.
     *
     * Niveau de difficulté (#571) : `{ difficulte?, figer? }`, permis aussi une fois la partie démarrée tant que le
     * niveau n'est pas figé (envoyé seul : les autres réglages restent ceux du lobby). `difficulte` = `id` d'un niveau
     * proposé par le placement, sinon 400 `DIFFICULTE_INVALIDE` ; déjà figé : 409 `DIFFICULTE_FIGEE`. `figer: true` fige
     * le niveau (sans effet s'il l'est déjà). Partie finie : 409 `PARTIE_TERMINEE`.
     */
    #[Route('/api/session/{sessionId}/reglages', name: 'api_session_reglages', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function reglages(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->parLHote($sessionId, $request, function (array $session, array $data) use ($sessionId): JsonResponse {
            if (\array_key_exists('nom', $data)) {
                $nom = \is_string($data['nom']) ? trim($data['nom']) : '';
                if (!self::isValidId($nom)) {
                    return self::error(\sprintf('Nom de groupe invalide (1 à %d caractères).', self::ID_MAX), 'SESSION_INVALIDE', 400);
                }
                if (empty($session['prive'])) {
                    return self::error('Le nom d\'un groupe public ne change pas : c\'est par lui que les joueurs le rejoignent.', 'VALIDATION', 400);
                }
                $session['nom'] = $nom;
            }
            if (\array_key_exists('options', $data)) {
                $options = $data['options'];
                if (null !== $options && (!\is_array($options) || ([] !== $options && array_is_list($options)) || \strlen((string) json_encode($options)) > self::OPTIONS_MAX)) {
                    return self::error(\sprintf('Options invalides : un objet JSON de %d caractères au plus.', self::OPTIONS_MAX), 'VALIDATION', 400);
                }
                $session['options'] = [] === $options ? null : $options;
            }
            if (\array_key_exists('ouverte', $data)) {
                if (!\is_bool($data['ouverte'])) {
                    return self::error('« ouverte » est vrai ou faux.', 'VALIDATION', 400);
                }
                if ($data['ouverte'] && !$this->partiesOuvertes->seMontre($this->visiteurId())) {
                    return self::profilCache();
                }
                $session = $data['ouverte'] ? PartiesOuvertes::ouvrir($session, time()) : PartiesOuvertes::fermer($session);
            }
            if (self::regleLaDifficulte($data)) {
                $session = $this->reglerDifficulte($session, $data);
                if ($session instanceof JsonResponse) {
                    return $session;
                }
            }

            return $this->enregistrer($sessionId, $session, []);
        }, static fn (array $data): bool => self::regleLaDifficulte($data) && [] === array_intersect_key($data, array_flip(['nom', 'options', 'ouverte']))));
    }

    /** Le corps de `reglages` porte-t-il sur le niveau de difficulté (#571) ? */
    private static function regleLaDifficulte(array $data): bool
    {
        return \array_key_exists('difficulte', $data) || \array_key_exists('figer', $data);
    }

    /** Niveau de difficulté choisi et/ou figé par l'hôte (#571) : la partie à jour, ou une réponse d'erreur. */
    private function reglerDifficulte(array $session, array $data): array|JsonResponse
    {
        $figer = $data['figer'] ?? false;
        if (!\is_bool($figer)) {
            return self::error('« figer » est vrai ou faux.', 'VALIDATION', 400);
        }
        if (!isset($session['difficulte'])) {
            return self::error('Ce jeu ne propose pas de niveaux de difficulté.', 'DIFFICULTE_INVALIDE', 400);
        }
        if (\array_key_exists('difficulte', $data)) {
            if ($session['difficulte']['figee']) {
                return self::error('Le niveau de difficulté est déjà fixé pour cette partie.', 'DIFFICULTE_FIGEE', 409);
            }
            $proposes = $this->configurations->difficultes($session['source'] ?? null)['proposes'] ?? [];
            if (!\in_array($data['difficulte'], $proposes, true)) {
                return self::error('Ce niveau de difficulté n\'est pas proposé ici.', 'DIFFICULTE_INVALIDE', 400);
            }
            $session['difficulte']['id'] = $data['difficulte'];
        }

        return $figer ? Difficultes::figer($session) : $session;
    }

    /**
     * L'hôte exclut un joueur du lobby (#105) : corps `{ joueur }` (son nom). Le joueur exclu ne peut plus revenir dans
     * le groupe (403 `EXCLU`), ni renouveler son abonnement ; son nom est publié dans `session.exclusions`. → `{ session }`.
     */
    #[Route('/api/session/{sessionId}/exclure', name: 'api_session_exclure', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function exclure(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->parLHote($sessionId, $request, function (array $session, array $data, int $hote) use ($sessionId): JsonResponse {
            $nom = \is_string($data['joueur'] ?? null) ? trim($data['joueur']) : '';
            $cible = null;
            foreach ($session['players'] as $i => $player) {
                if ('' !== $nom && 0 === strcasecmp(trim((string) $player['name']), $nom)) {
                    $cible = $i;
                }
            }
            if (null === $cible) {
                return self::error('Aucun joueur de ce nom dans le groupe.', 'VALIDATION', 400);
            }
            if ($cible === $hote) {
                return self::error('L\'hôte ne s\'exclut pas lui-même : il quitte le groupe.', 'VALIDATION', 400);
            }
            $session['exclus'][] = $session['players'][$cible]['visiteur'];
            $session['exclusions'] = \array_slice([...$session['exclusions'] ?? [], $session['players'][$cible]['name']], -self::MAX_PLAYERS_LIMIT);
            array_splice($session['players'], $cible, 1);

            return $this->enregistrer($sessionId, $session, []);
        }));
    }

    /**
     * Action réservée à l'hôte (leader) du groupe, dans le lobby.
     *
     * @param callable(array, array, int): JsonResponse $action         Reçoit la partie, le corps et le rang de l'hôte
     * @param (callable(array): bool)|null              $aussiEnPartie Ce corps est-il permis aussi dans une partie en cours ?
     */
    private function parLHote(string $sessionId, Request $request, callable $action, ?callable $aussiEnPartie = null): JsonResponse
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
        $index = self::indexJoueur($session, $visiteur);
        if (null === $index) {
            return self::nonJoueur();
        }
        if (($session['leader'] ?? null) !== $session['players'][$index]['name']) {
            return self::error('Seul l\'hôte du groupe peut faire cette action.', 'NON_LEADER', 403);
        }
        if ('lobby' !== ($session['status'] ?? null)) {
            if (null === $aussiEnPartie || !$aussiEnPartie($data)) {
                return self::error('La partie a déjà commencé.', 'PARTIE_DEMARREE', 409);
            }
            if ($this->isOver($session)) {
                return self::error('La partie est terminée.', 'PARTIE_TERMINEE', 409);
            }
        }

        return $action($session, $data, $index);
    }

    #[Route('/api/session/{sessionId}/abonnement', name: 'api_session_abonnement', methods: ['POST'], defaults: PorteeDeSession::JEU)]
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

    /**
     * Journal du navigateur (#425) : lot d'événements temps réel notés par la librairie (connexions au hub, relectures,
     * page cachée ou revenue, repères du jeu), écrits dans le canal `temps_reel` avec le code de la partie, le pseudo
     * du joueur (déduit de son jeton visiteur, jamais du corps) et l'identifiant de connexion (`X-Navinum-Connexion`).
     * Joueurs de la partie seulement ; forme et limites : {@see JournalNavigateur}. Débit : `journal_navigateur` par
     * visiteur (429 `TROP_DE_REQUETES`). Rien n'est gardé en base. → 202 `{ recus }`.
     */
    #[Route('/api/session/{sessionId}/journal', name: 'api_session_journal', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function journalNavigateur(string $sessionId, Request $request): JsonResponse
    {
        $contenu = $request->getContent();
        if (\strlen($contenu) > JournalNavigateur::TAILLE_CORPS) {
            return self::error(\sprintf('Journal trop volumineux (%d octets au plus).', JournalNavigateur::TAILLE_CORPS), 'VALIDATION', 400);
        }
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
        }
        if (!$this->journalLimiter->create($visiteur)->consume()->isAccepted()) {
            return self::error('Journal envoyé trop souvent : réessaie dans une minute.', 'TROP_DE_REQUETES', 429);
        }
        $evenements = JournalNavigateur::evenements(json_decode($contenu, true), $this->maintenant());
        if (\is_string($evenements)) {
            return self::error($evenements, 'VALIDATION', 400);
        }
        $session = $this->getSession($sessionId);
        if (!$session) {
            return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
        }
        $index = self::indexJoueur($session, $visiteur);
        if (null === $index) {
            return self::nonJoueur();
        }
        $commun = [
            'cle' => Parties::cle($sessionId),
            'partie' => \is_string($session['code'] ?? null) ? $session['code'] : null,
            'emetteur' => self::nomDuJoueur($session, $index),
        ];
        foreach ($evenements as $evenement) {
            $this->journal->noter('navigateur.'.$evenement['evenement'], $commun + $evenement);
        }

        return new JsonResponse(['recus' => \count($evenements)], 202);
    }

    /**
     * Signal éphémère (#255) : `{ type, donnees }` publié tel quel aux joueurs du groupe (`partie.signal` →
     * `{ joueur, type, donnees }`, joueur = son libellé), jamais gardé (ni en base, ni dans l'état de la partie). Pour
     * les positions des joueurs d'un jeu en temps réel, des signaux prédéfinis, des réactions. Joueurs de la partie
     * seulement ; `type` court (Signaux::MOTIF_TYPE), `donnees` ≤ Signaux::TAILLE_MAX octets en JSON. Au-delà du débit
     * permis (`session.signaux.intervalle`) : 429 `TROP_DE_REQUETES`, le signal est ignoré. Journal : un bilan par
     * minute ({@see JournalSignaux}, #609). → 202.
     */
    #[Route('/api/session/{sessionId}/signal', name: 'api_session_signal', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function signal(string $sessionId, Request $request): JsonResponse
    {
        $contenu = $request->getContent();
        if (\strlen($contenu) > 4 * Signaux::TAILLE_MAX) {
            return self::error(\sprintf('Signal trop volumineux (%d octets au plus).', Signaux::TAILLE_MAX), 'VALIDATION', 400);
        }
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
        }
        $corps = json_decode($contenu, false); // objets JSON gardés tels quels (`{}` reste un objet)
        $type = $corps instanceof \stdClass ? ($corps->type ?? null) : null;
        if (!\is_string($type) || !preg_match(Signaux::MOTIF_TYPE, $type)) {
            return self::error('Type de signal invalide (lettres minuscules, chiffres, « . », « _ », « - », 32 caractères au plus).', 'VALIDATION', 400);
        }
        $donnees = $corps->donnees ?? null;
        $encodees = json_encode($donnees, \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES);
        if (false === $encodees || \strlen($encodees) > Signaux::TAILLE_MAX) {
            return self::error(\sprintf('Signal trop volumineux (%d octets au plus).', Signaux::TAILLE_MAX), 'VALIDATION', 400);
        }
        $session = $this->getSession($sessionId);
        if (!$session) {
            return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
        }
        $index = self::indexJoueur($session, $visiteur);
        if (null === $index) {
            return self::error('Seuls les joueurs du groupe peuvent envoyer des signaux.', 'NON_AUTORISE', 403);
        }
        // Au nom d'un bot (#332) : seul l'appareil qui le pilote ; son débit se compte à part de celui du joueur
        $bot = null;
        if (property_exists($corps, 'bot')) {
            $bot = Bots::index($session, $corps->bot);
            if (null === $bot || !Bots::pilote($session, $bot, $visiteur)) {
                return self::refusBot();
            }
        }
        $emetteur = null === $bot ? $visiteur : JournalSignaux::bot((string) $session['bots'][$bot]['id']);
        $joueurSignal = (string) (null === $bot ? $session['players'][$index]['name'] : $session['bots'][$bot]['name']);
        $partie = Parties::cle($sessionId);
        $intervalle = $this->signaux->intervalle($session['signaux']['intervalle'] ?? null);
        if (!$this->journalSignaux->accepter($partie, $session, $emetteur, $joueurSignal, $intervalle, $type)) {
            return self::error(\sprintf('Signaux trop rapprochés : un toutes les %d ms au plus.', $intervalle), 'TROP_DE_REQUETES', 429);
        }
        $this->publierPartie($sessionId, $session, 'partie.signal', [
            'joueur' => $joueurSignal,
            'type' => $type,
            'donnees' => $donnees,
        ] + (null === $bot ? [] : ['bot' => (string) $session['bots'][$bot]['id']]), $joueurSignal, fn (array $ligne): bool => $this->journalSignaux->aNoter($partie, $emetteur, $ligne));

        return new JsonResponse(['status' => 'ok'], 202);
    }

    /**
     * Message vocal (#265) : multipart `fichier` (WebM, Ogg ou MP4, reconnu à son contenu) et `duree` (ms), plus
     * `launchToken` ou `interactif` comme les autres appels. Joueurs d'une partie en cours seulement ; messages
     * désactivables par le jeu et par le musée (voir Vocaux). Publié au groupe : `partie.vocal` → `{ joueur, url,
     * duree }` ; `url` se lit avec le jeton du joueur (GET). → 201 `{ url, duree }`. Erreurs : 401 `NON_IDENTIFIE`,
     * 403 `NON_AUTORISE` (pas joueur, messages désactivés, moins de deux joueurs), 404 `SESSION_INTROUVABLE`, 409
     * `PARTIE_TERMINEE` (partie pas en cours), 400 `VALIDATION` (fichier, type, durée, taille), 429 `TROP_DE_REQUETES`
     * (débit du joueur dans la partie ou du visiteur toutes parties confondues, ou place du serveur épuisée).
     */
    #[Route('/api/session/{sessionId}/vocal', name: 'api_session_vocal', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function vocal(string $sessionId, Request $request): JsonResponse
    {
        $nom = $sessionId;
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
            return self::error('Seuls les joueurs du groupe peuvent envoyer un message vocal.', 'NON_AUTORISE', 403);
        }
        $configuration = $this->configurations->resoudre($session);
        $reglages = Vocaux::reglages($configuration['schema'] ?? null, $configuration['config'] ?? []);
        if (!$reglages['actif']) {
            return self::error('Les messages vocaux sont désactivés pour ce jeu.', 'NON_AUTORISE', 403);
        }
        if ('playing' !== ($session['status'] ?? null)) {
            return self::error('La partie n\'est pas en cours.', 'PARTIE_TERMINEE', 409); // avant de lire le fichier
        }
        if (\count($session['players'] ?? []) < 2) {
            return self::error('Les messages vocaux demandent au moins deux joueurs.', 'NON_AUTORISE', 403);
        }
        $fichier = $request->files->get('fichier');
        if (!$fichier instanceof UploadedFile || !$fichier->isValid()) {
            return self::error(\sprintf('Message vocal manquant ou trop volumineux (%d octets au plus).', Vocaux::TAILLE_MAX), 'VALIDATION', 400);
        }
        $taille = (int) $fichier->getSize();
        $duree = filter_var($request->request->get('duree'), \FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        $erreur = Vocaux::controler($taille, false === $duree ? null : $duree, $reglages['duree']);
        if (null !== $erreur) {
            return self::error($erreur, 'VALIDATION', 400);
        }
        $contenu = (string) file_get_contents($fichier->getPathname());
        $extension = Vocaux::typeDe(substr($contenu, 0, 12));
        if (null === $extension) {
            return self::error('Format audio non accepté (WebM, Ogg ou MP4).', 'VALIDATION', 400);
        }
        $this->vocaux->purger(); // filet de sécurité : messages oubliés d'autres parties

        // Sous le verrou de la partie : aucun message écrit après sa fin (qui efface les messages)
        return $this->sessions->sousVerrou($sessionId, function () use ($sessionId, $nom, $visiteur, $contenu, $extension, $duree): JsonResponse {
            $session = $this->getSession($sessionId);
            $index = null === $session ? null : self::indexJoueur($session, $visiteur);
            if (null === $session || null === $index) {
                return self::error('Seuls les joueurs du groupe peuvent envoyer un message vocal.', 'NON_AUTORISE', 403);
            }
            if (Deroulement::echue($session, $this->maintenant())) {
                $this->enregistrer($sessionId, Deroulement::terminer($session, $this->maintenant()), []);

                return self::error('Temps écoulé : la partie est terminée.', 'PARTIE_TERMINEE', 409);
            }
            if ('playing' !== ($session['status'] ?? null)) {
                return self::error('La partie n\'est pas en cours.', 'PARTIE_TERMINEE', 409);
            }
            if (\count($session['players'] ?? []) < 2) {
                return self::error('Les messages vocaux demandent au moins deux joueurs.', 'NON_AUTORISE', 403);
            }
            // Débit par joueur dans la partie, et par visiteur toutes parties confondues (plusieurs parties ouvertes)
            if (!$this->signaux->accepter('vocal|'.$visiteur, Vocaux::INTERVALLE)
                || !$this->signaux->accepter('vocal|'.Parties::cle($sessionId).'|'.$visiteur, Vocaux::INTERVALLE)) {
                return self::error(\sprintf('Messages vocaux trop rapprochés : un toutes les %d secondes au plus.', intdiv(Vocaux::INTERVALLE, 1000)), 'TROP_DE_REQUETES', 429);
            }
            if (!$this->vocaux->placePour(\strlen($contenu))) {
                return self::error('Trop de messages vocaux en ce moment : réessaie dans un instant.', 'TROP_DE_REQUETES', 429);
            }
            $joueur = (string) $session['players'][$index]['name'];
            $nomFichier = $this->vocaux->enregistrer($sessionId, $contenu, $extension, ['joueur' => $joueur, 'visiteur' => $visiteur, 'duree' => $duree]);
            $url = '/api/session/'.rawurlencode($nom).'/vocal/'.$nomFichier
                .(\is_string($session['interactif'] ?? null) ? '?interactif='.rawurlencode($session['interactif']) : '');
            $this->publierPartie($sessionId, $session, 'partie.vocal', ['joueur' => $joueur, 'url' => $url, 'duree' => $duree], $joueur);

            return new JsonResponse(['url' => $url, 'duree' => $duree], 201);
        });
    }

    /** Lecture d'un message vocal (#265) : joueurs de la partie seulement, jamais mis en cache. */
    #[Route('/api/session/{sessionId}/vocal/{fichier}', name: 'api_session_vocal_lire', methods: ['GET'], defaults: PorteeDeSession::JEU)]
    public function lireVocal(string $sessionId, string $fichier, Request $request): JsonResponse|BinaryFileResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $refus = $this->accesVocal($sessionId);
        if (null !== $refus) {
            return $refus;
        }
        $chemin = $this->vocaux->chemin($sessionId, $fichier);
        if (null === $chemin) {
            return self::error('Message vocal introuvable (effacé à la fin de la partie).', 'INTROUVABLE', 404);
        }
        $reponse = new BinaryFileResponse($chemin, 200, ['Content-Type' => Vocaux::TYPES[pathinfo($chemin, \PATHINFO_EXTENSION)]]);
        $reponse->setPrivate();
        $reponse->headers->addCacheControlDirective('no-store');
        $reponse->headers->set('X-Content-Type-Options', 'nosniff');

        return $reponse;
    }

    /**
     * Signaler un message vocal reçu (#265) : journalisé pour l'organisateur (interactif, groupe, émetteur, joueur qui
     * signale) ; le message reste lisible jusqu'à la fin de la partie. Joueurs de la partie seulement. → 202.
     */
    #[Route('/api/session/{sessionId}/vocal/{fichier}/signaler', name: 'api_session_vocal_signaler', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function signalerVocal(string $sessionId, string $fichier, Request $request): JsonResponse
    {
        $nom = $sessionId;
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $refus = $this->accesVocal($sessionId);
        if (null !== $refus) {
            return $refus;
        }
        $meta = $this->vocaux->meta($sessionId, $fichier);
        if (null === $meta) {
            return self::error('Message vocal introuvable (effacé à la fin de la partie).', 'INTROUVABLE', 404);
        }
        $session = (array) $this->getSession($sessionId);
        $this->moderation->warning('Message vocal signalé par un joueur', [
            'interactif' => $session['interactif'] ?? null,
            'groupe' => $nom,
            'fichier' => $fichier,
            'emetteur' => $meta['joueur'] ?? null,
            'emetteurVisiteur' => $meta['visiteur'] ?? null,
            'signalePar' => $this->visiteurId(),
        ]);

        return new JsonResponse(['status' => 'ok'], 202);
    }

    /** Refus d'accès à un message vocal de la partie (non identifié, partie inconnue, pas joueur), ou null. */
    private function accesVocal(string $sessionId): ?JsonResponse
    {
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
        }
        $session = $this->getSession($sessionId);
        if (!$session) {
            return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
        }

        return null === self::indexJoueur($session, $visiteur)
            ? self::error('Seuls les joueurs du groupe peuvent écouter ses messages vocaux.', 'NON_AUTORISE', 403)
            : null;
    }

    /**
     * État partagé de la partie (#256) : `{ etat, version }` (`etat` null et `version` 0 tant que personne n'a écrit).
     * Joueurs de la partie seulement. À relire à chaque (re)connexion.
     */
    #[Route('/api/session/{sessionId}/etat', name: 'api_session_etat_lire', methods: ['GET'], defaults: PorteeDeSession::JEU)]
    public function lireEtat(string $sessionId, Request $request): JsonResponse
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

        return new JsonResponse(self::etatPartage($session));
    }

    /**
     * Écrit l'état partagé (#256) : corps `{ etat, version }`, `version` = celle lue (obligatoire). Si l'état a changé
     * entre-temps : 409 `CONFLIT` (le client relit, puis réécrit). `etat` : JSON quelconque, ETAT_PARTAGE_MAX octets au
     * plus. Lobby ou partie en cours ; refusé une fois la partie terminée (`PARTIE_TERMINEE`). → `{ etat, version }`
     * (version + 1), publié au groupe (`partie.etat-partage` → `{ etat, version, joueur }`). Ne compte ni pour le score
     * ni pour la victoire.
     */
    #[Route('/api/session/{sessionId}/etat', name: 'api_session_etat_ecrire', methods: ['PUT'], defaults: PorteeDeSession::JEU)]
    public function ecrireEtat(string $sessionId, Request $request): JsonResponse
    {
        $contenu = $request->getContent();
        if (\strlen($contenu) > 2 * self::ETAT_PARTAGE_MAX) {
            return self::error(\sprintf('État partagé trop volumineux (%d octets au plus).', self::ETAT_PARTAGE_MAX), 'VALIDATION', 400);
        }
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return self::nonIdentifie();
        }
        $corps = json_decode($contenu, false); // objets JSON gardés tels quels (`{}` reste un objet)
        if (!$corps instanceof \stdClass || !property_exists($corps, 'etat')) {
            return self::error('Corps attendu : { etat, version }.', 'VALIDATION', 400);
        }
        $version = $corps->version ?? null;
        if (!\is_int($version) || $version < 0) {
            return self::error('La version lue de l\'état est obligatoire (entier, 0 pour un état encore vide).', 'VALIDATION', 400);
        }
        $etat = $corps->etat;
        $encode = json_encode($etat, \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES);
        if (false === $encode || \strlen($encode) > self::ETAT_PARTAGE_MAX) {
            return self::error(\sprintf('État partagé trop volumineux (%d octets au plus).', self::ETAT_PARTAGE_MAX), 'VALIDATION', 400);
        }

        return $this->sessions->sousVerrou($sessionId, function () use ($sessionId, $visiteur, $version, $encode): JsonResponse {
            $session = $this->getSession($sessionId);
            if (!$session) {
                return self::error('Session non trouvée', 'SESSION_INTROUVABLE', 404);
            }
            $index = self::indexJoueur($session, $visiteur);
            if (null === $index) {
                return self::nonJoueur();
            }
            if (!\in_array($session['status'] ?? null, ['lobby', 'playing'], true)) {
                return self::error('La partie est terminée.', 'PARTIE_TERMINEE', 409);
            }
            if ($version !== self::etatPartage($session)['version']) {
                return self::error('L\'état partagé a changé depuis ta lecture : relis-le, puis réessaie.', 'CONFLIT', 409);
            }
            // Gardé encodé : un objet vide reste un objet, une liste reste une liste
            $session['etatPartage'] = ['json' => $encode, 'version' => $version + 1];
            $this->saveSession($sessionId, $session);
            $etat = self::etatPartage($session);
            $this->publierPartie($sessionId, $session, 'partie.etat-partage', $etat + ['joueur' => (string) $session['players'][$index]['name']], (string) $session['players'][$index]['name']);

            return new JsonResponse($etat);
        });
    }

    /** @return array{etat: mixed, version: int} */
    private static function etatPartage(array $session): array
    {
        $partage = $session['etatPartage'] ?? null;
        if (!\is_array($partage) || !\is_string($partage['json'] ?? null)) {
            return ['etat' => null, 'version' => 0];
        }

        return ['etat' => json_decode($partage['json'], false), 'version' => (int) ($partage['version'] ?? 0)];
    }

    #[Route('/api/session/{sessionId}', name: 'api_session_get', methods: ['GET'], defaults: PorteeDeSession::JEU)]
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

    #[Route('/api/session/{sessionId}/leave', name: 'api_session_leave', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function leaveSession(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $data = json_decode($request->getContent(), true);
        $revenir = \is_array($data) && true === ($data['revenir'] ?? false);

        $visiteur = $this->visiteurId();
        if (null !== $visiteur) {
            return $this->sessions->sousVerrou($sessionId, fn () => $this->quitter($sessionId, $visiteur, $revenir));
        }
        // Écran du musée (#5) dont le joueur a repris sa session ailleurs : son jeton ne vaut plus ici, le lancement rend sa place,
        // seulement dans la partie où il est entré depuis cet écran
        [$joueur, $ecran] = $this->configurations->joueurDuPoste(\is_array($data) ? $data['launchToken'] ?? null : null);

        return $this->sessions->sousVerrou($sessionId, function () use ($sessionId, $joueur, $ecran, $revenir): JsonResponse {
            $session = $this->getSession($sessionId);
            $index = null === $session ? null : self::indexJoueur($session, $joueur);

            return $this->quitter($sessionId, null !== $index && $ecran === ($session['players'][$index]['ecran'] ?? null) ? $joueur : null, $revenir);
        });
    }

    /**
     * Départ du joueur. `$revenir` (page fermée ou rechargée, #276) : dans une partie en cours, le joueur garde sa place
     * pendant le délai de retour ; de même dans un lobby dont il est le dernier joueur présent (#480 : le créateur seul
     * qui recharge retrouve sa salle d'attente et son code) ; sinon (départ volontaire, lobby où d'autres restent,
     * partie finie) il est retiré du groupe. Un joueur qui a fini sa part d'une épreuve encore en cours (#609), ou dont
     * l'épreuve finie garde un résultat à enregistrer de nouveau (#629), reste au classement, sans pouvoir revenir.
     */
    private function quitter(string $sessionId, ?string $visiteur, bool $revenir = false): JsonResponse
    {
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
        $this->journalSignaux->solder(Parties::cle($sessionId), $session, $index); // son dernier bilan de signaux (#609)

        $reviendra = $revenir && Retour::delaiPartie($session) > 0 && ('playing' === ($session['status'] ?? null) || self::seulDansLeLobby($session, $index));
        // Il a fini sa part et d'autres jouent encore (#609) : il reste au classement, et son résultat sera jugé à la fin
        $aFini = \count($session['players']) > 1 && Deroulement::enCours($session) && Deroulement::aFiniSaPart($session, $session['players'][$index]);
        // Un résultat de cette épreuve, le sien ou celui d'un autre, n'a pas pu être enregistré (#629) : il sera jugé de
        // nouveau sur les mêmes joueurs, donc celui qui part reste au classement
        $aJuger = \is_int($session['epreuve']['fin'] ?? null) && [] !== ($session['epreuve']['aCrediter'] ?? []);
        if ($reviendra || $aFini || $aJuger) {
            $session = Retour::partir($session, $index, time(), !$reviendra);
            $changes = [];
            if (!$reviendra && isset($session['repartition'])) {
                $restants = array_filter($session['players'], static fn (array $j): bool => true !== ($j['sorti'] ?? null));
                $r = Repartition::redistribuer($session['repartition'], array_column($restants, 'visiteur'), null, $this->maintenant());
                $session['repartition'] = $r['repartition'];
                $changes = $r['changes'];
            }
            if (Deroulement::plusPersonneAttendu($session, time())) {
                $session = Deroulement::terminer($session, $this->maintenant(), departs: true);
            }
            $session = $this->saveSession($sessionId, $session);
            $this->notifySessionUpdate($sessionId, $session, $playerName);
            $this->prevenirParts($sessionId, $session, $changes);

            return new JsonResponse(['status' => 'ok', 'session' => self::publique($session)]);
        }

        // Retirer le joueur de la session
        array_splice($session['players'], $index, 1);

        // Plus personne : la session est supprimée, le groupe est libre pour une nouvelle partie
        if ([] === $session['players']) {
            if (AttenteRendezVous::enAttente($session, time())) {
                // Rendez-vous (#501) : la partie attend de nouveau un premier joueur
                $this->saveSession($sessionId, $this->lobbies->sansHote($session));

                return new JsonResponse(['status' => 'ok', 'session' => null]);
            }
            $this->deleteSession($sessionId);

            return new JsonResponse(['status' => 'ok', 'session' => null]);
        }

        // Le leader est parti : le joueur présent arrivé le plus tôt prend le relais
        if (($session['leader'] ?? null) === $playerName) {
            $relais = Retour::presents($session)[0] ?? 0;
            $session['leader'] = $session['players'][$relais]['name'];
            foreach ($session['players'] as $i => $player) {
                $session['players'][$i]['isLeader'] = $relais === $i;
            }
        }

        // Informations réparties (#257) : la part du joueur parti revient aux autres
        $changes = [];
        if (isset($session['repartition'])) {
            $r = Repartition::redistribuer($session['repartition'], array_column($session['players'], 'visiteur'), null, $this->maintenant());
            $session['repartition'] = $r['repartition'];
            $changes = $r['changes'];
        }

        // Les autres ont fini leur part, et ce joueur était le dernier attendu (#609) : fin et vainqueur maintenant
        if (Deroulement::plusPersonneAttendu($session, time())) {
            $session = Deroulement::terminer($session, $this->maintenant(), departs: true);
        }

        $session = $this->saveSession($sessionId, $session);
        $this->notifySessionUpdate($sessionId, $session, $playerName);
        $this->prevenirParts($sessionId, $session, $changes);

        return new JsonResponse(['status' => 'ok', 'session' => self::publique($session)]);
    }

    /** Prévient les joueurs dont la part a changé (#257) : leurs noms seulement, jamais le contenu. */
    private function prevenirParts(string $sessionId, array $session, array $visiteurs): void
    {
        $noms = [];
        foreach ($visiteurs as $visiteur) {
            $index = self::indexJoueur($session, $visiteur);
            if (null !== $index) {
                $noms[] = (string) $session['players'][$index]['name'];
            }
        }
        if ([] !== $noms) {
            $this->publierPartie($sessionId, $session, 'partie.part', ['joueurs' => $noms]);
        }
    }

    /**
     * Part du joueur (#257) : `{ part: [{ element, valeur }], partages: [{ element, joueur, valeur, a }] }`, seulement
     * pour lui (jamais publiée). Avant de répondre, le serveur constate la présence du groupe (hub Mercure) : la part
     * d'un joueur absent depuis `x-navinum.repartition.absence` secondes est redistribuée aux présents. Partie sans
     * informations réparties : part vide.
     */
    #[Route('/api/session/{sessionId}/part', name: 'api_session_part', methods: ['GET'], defaults: PorteeDeSession::JEU)]
    public function part(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->avecRepartition($sessionId, function (array $session, string $visiteur, ?array $partie) use ($sessionId): JsonResponse {
            if (isset($session['repartition']) && 'playing' === ($session['status'] ?? null)) {
                $session = $this->constaterPresence($sessionId, $session);
            }
            $part = [];
            foreach (Repartition::pointeurs($session['repartition'] ?? [], $visiteur) as $pointeur) {
                $part[] = ['element' => $pointeur, 'valeur' => null !== $partie ? (ConfigSchema::noeud($partie['schema'], $partie['config'], $pointeur) ?? ['valeur' => null])['valeur'] : null];
            }

            return new JsonResponse(['part' => $part, 'partages' => Repartition::publique($session['repartition'] ?? [])['partages']]);
        }));
    }

    /**
     * Partage un élément de sa part (#257) : corps `{ element }` (pointeur reçu dans la part). Il devient public dans la
     * partie (`session.repartition.partages`, publié `partie.etat`). Élément hors de sa part : 403 `NON_AUTORISE`.
     * Partie en cours seulement. → `{ partage, session }`.
     */
    #[Route('/api/session/{sessionId}/partager', name: 'api_session_partager', methods: ['POST'])]
    public function partager(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $data = json_decode($request->getContent(), true);
        $element = \is_array($data) ? ($data['element'] ?? null) : null;
        if (!\is_string($element) || '' === $element || \strlen($element) > 500) {
            return self::error('Élément à partager attendu (celui reçu dans ta part).', 'VALIDATION', 400);
        }

        return $this->sessions->sousVerrou($sessionId, fn () => $this->avecRepartition($sessionId, function (array $session, string $visiteur, ?array $partie) use ($sessionId, $element): JsonResponse {
            if ('playing' !== ($session['status'] ?? null)) {
                return self::error('La partie n\'est pas en cours.', 'PARTIE_TERMINEE', 409);
            }
            if (!\in_array($element, Repartition::pointeurs($session['repartition'] ?? [], $visiteur), true) || null === $partie) {
                return self::error('Cet élément ne fait pas partie de ta part.', 'NON_AUTORISE', 403);
            }
            $index = (int) self::indexJoueur($session, $visiteur);
            $valeur = (ConfigSchema::noeud($partie['schema'], $partie['config'], $element) ?? ['valeur' => null])['valeur'];
            $session['repartition'] = Repartition::partager($session['repartition'], $element, (string) $session['players'][$index]['name'], $valeur, $this->maintenant());
            $partage = ['element' => $element] + (array) ((array) $session['repartition']['partages'])[$element];

            return $this->enregistrer($sessionId, $session, ['partage' => $partage]);
        }));
    }

    /**
     * Contrôles communs de la part et du partage : joueur identifié, partie existante, joueur du groupe.
     *
     * @param callable(array, string, ?array): JsonResponse $action reçoit la partie, le visiteur et la configuration
     */
    private function avecRepartition(string $sessionId, callable $action): JsonResponse
    {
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

        return $action($session, $visiteur, isset($session['repartition']) ? $this->configurations->resoudre($session) : null);
    }

    /**
     * Présence constatée par le serveur (hub) : absences tenues à jour, part des absents redistribuée. Enregistre et
     * prévient si quelque chose change. Hub muet : rien ne change.
     */
    private function constaterPresence(string $sessionId, array $session): array
    {
        $abonnes = $this->presence->abonnes(self::sessionTopic($sessionId));
        if (null === $abonnes) {
            return $session;
        }
        $noms = array_filter(array_map(static fn (array $p): mixed => $p['joueur'] ?? null, $abonnes), 'is_string');
        $presents = [];
        foreach ($session['players'] as $joueur) {
            if (\in_array($joueur['name'], $noms, true)) {
                $presents[] = $joueur['visiteur'];
            }
        }
        $avant = $session['repartition'];
        $r = Repartition::redistribuer($avant, array_column($session['players'], 'visiteur'), $presents, $this->maintenant());
        if ($r['repartition'] != $avant) {
            $session['repartition'] = $r['repartition'];
            $session = $this->saveSession($sessionId, $session);
            $this->prevenirParts($sessionId, $session, $r['changes']);
        }

        return $session;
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
        $this->vocaux->toutEffacer();

        return new JsonResponse([
            'status' => 'ok',
            'message' => "Toutes les sessions ont été supprimées",
            'count' => $count
        ]);
    }

    #[Route('/api/session/{sessionId}/start', name: 'api_session_start', methods: ['POST'], defaults: PorteeDeSession::JEU)]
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
        // Places (#426) : assez de joueurs, ou seul si le jeu le permet
        if (!Places::lancable($session, \count($session['players']))) {
            return self::error(\sprintf('Il faut au moins %d joueurs pour lancer cette partie.', $session['minPlayers']), 'JOUEURS_INSUFFISANTS', 409);
        }

        // Épreuve : la clé désigne des éléments secrets de la configuration, vérifiés par le serveur
        $cle = $data['epreuve'] ?? null;
        if (null !== $cle) {
            $session = $this->lancerEpreuve($session, $cle, $variante);
            if ($session instanceof JsonResponse) {
                return $session;
            }
        }

        $partie = $this->configurations->resoudre($session);
        $session = self::repartir($session, $partie);
        // Bot (#332, `x-navinum.bot`) : un seul joueur présent au départ → un bot joue avec lui, piloté par son appareil
        $session = Bots::demarrer($session, Bots::declaration($partie['schema'] ?? null), $partie['config'] ?? []);

        // Invitations sans réponse annulées au lancement (#426), leurs invités prévenus après l'enregistrement
        [$session, $annulees] = InvitationsNominatives::annuler($session, time());

        // Démarrer la partie
        $session['status'] = 'playing';
        $session['variante'] = $variante;
        $session['startedAt'] = time();
        // Horloge commune : début absolu en millisecondes (les échéances d'un jeu s'en déduisent)
        $session['debut'] = $this->maintenant();
        $session = $this->saveSession($sessionId, $session);
        $this->notifySessionUpdate($sessionId, $session, self::nomDuJoueur($session, $index));
        foreach ($annulees as $invitation) {
            $this->tempsReel->publier(InvitationsNominatives::topic($invitation['visiteur']), 'invitation.annulee', ['id' => $invitation['id']], journal: ['partie' => $session['code'] ?? null]);
        }

        // État de la partie (épreuve : total, mode, échéance fixés par le serveur)
        return new JsonResponse(['status' => 'ok', 'session' => self::publique($session)]);
    }

    /**
     * Démarre l'épreuve `$cle` (au lancement de la partie, ou épreuve suivante #467), tirage compris (#345). Rend la
     * partie à jour, ou une erreur 400 `VALIDATION` (clé inconnue, configuration introuvable, tirage impossible). La
     * première épreuve fige le niveau de difficulté (#571).
     */
    private function lancerEpreuve(array $session, mixed $cle, mixed $variante): array|JsonResponse
    {
        $epreuve = \is_string($cle) && '' !== $cle && \strlen($cle) <= 500 ? $this->epreuve($session, $cle) : null;
        if (null === $epreuve) {
            return self::error('Aucun élément à trouver pour cette partie (clé inconnue ou configuration introuvable).', 'VALIDATION', 400);
        }
        // Tirage (#345) : les éléments joués sont tirés au hasard, par lots, au démarrage de l'épreuve
        $lots = null;
        if (null !== $epreuve['regles']['tirage']) {
            $lots = Tirage::tirer($epreuve['elements'], $epreuve['regles']['tirage']);
            if (null === $lots) {
                return self::error('Tirage impossible : lots invalides ou pas assez d\'éléments dans la configuration.', 'VALIDATION', 400);
            }
        }

        $session = Difficultes::figer($session);

        return Enchainement::actif($session)
            ? Enchainement::suivante($session, $cle, $epreuve['regles'], $this->maintenant(), $lots, $variante)
            : Deroulement::demarrer($session, $cle, $epreuve['regles'], $this->maintenant(), $lots);
    }

    /** Informations réparties (#257) : chaque élément d'une liste `x-navinum.repartition` va à un joueur (au départ de chaque épreuve). */
    private static function repartir(array $session, ?array $partie): array
    {
        $reparties = null !== $partie ? Repartition::elements($partie['schema'], $partie['config']) : null;
        if (null !== $reparties) {
            $session['repartition'] = Repartition::demarrer(array_keys($reparties['elements']), array_column($session['players'], 'visiteur'), $reparties['absence']);
        }

        return $session;
    }

    /**
     * Épreuve suivante dans la même partie (#467, `x-navinum.partie.enchainement`), lancée par le leader. Corps
     * `{ epreuve, variante? }` (pointeur des éléments, comme au démarrage). L'épreuve précédente doit être terminée
     * (sinon 409 `EPREUVE_EN_COURS` ; échue, elle est terminée d'abord). Joueurs, présence, positions et état partagé
     * restent ; trouvés, essais, indices, tirage et répartition repartent de zéro ; `epreuve.rang` monte de 1 et
     * l'épreuve terminée rejoint `session.epreuves`. → `{ status, session }`, publié au groupe (`partie.etat`).
     * Erreurs : 409 `ENCHAINEMENT_NON_DECLARE`, 403 `NON_LEADER`, 409 `PARTIE_TERMINEE` (lobby ou partie finie),
     * 400 `VALIDATION`.
     */
    #[Route('/api/session/{sessionId}/epreuve', name: 'api_session_epreuve', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function epreuveSuivante(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $data = json_decode($request->getContent(), true);
        $data = \is_array($data) ? $data : [];
        $variante = $data['variante'] ?? null;
        if (null !== $variante && (!\is_scalar($variante) || mb_strlen((string) $variante) > self::ID_MAX)) {
            return self::error('Variante invalide.', 'VALIDATION', 400);
        }

        return $this->sessions->sousVerrou($sessionId, fn () => $this->parLeLeader($sessionId, function (array $session, int $index) use ($sessionId, $data, $variante): JsonResponse {
            if (Deroulement::echue($session, $this->maintenant())) {
                $session = $this->saveSession($sessionId, Deroulement::terminer($session, $this->maintenant()));
            }
            if (Deroulement::enCours($session)) {
                return self::error('L\'épreuve en cours n\'est pas terminée.', 'EPREUVE_EN_COURS', 409);
            }
            $emetteur = self::nomDuJoueur($session, $index); // avant : les rangs changent si un joueur sorti est retiré (#609)
            $suite = $this->lancerEpreuve($session, $data['epreuve'] ?? null, $variante);
            if ($suite instanceof JsonResponse) {
                return $suite;
            }
            $suite = self::repartir($suite, $this->configurations->resoudre($suite));
            $suite = $this->saveSession($sessionId, $suite);
            $this->notifySessionUpdate($sessionId, $suite, $emetteur);

            return new JsonResponse(['status' => 'ok', 'session' => self::publique($suite)]);
        }));
    }

    /**
     * Fin de la partie demandée par le leader (#467, épreuves enchaînées) : l'épreuve en cours est terminée d'abord (le
     * serveur décide du résultat), puis la partie passe à `finished`. → `{ status, session }`. Erreurs : 409
     * `ENCHAINEMENT_NON_DECLARE` (sans enchaînement, la fin de l'épreuve termine la partie), 403 `NON_LEADER`, 409
     * `PARTIE_TERMINEE`.
     */
    #[Route('/api/session/{sessionId}/terminer', name: 'api_session_terminer', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function terminerPartie(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->parLeLeader($sessionId, function (array $session, int $index) use ($sessionId): JsonResponse {
            $session = Enchainement::terminerPartie($session, $this->maintenant());
            $session = $this->saveSession($sessionId, $session);
            $this->notifySessionUpdate($sessionId, $session, self::nomDuJoueur($session, $index));

            return new JsonResponse(['status' => 'ok', 'session' => self::publique($session)]);
        }));
    }

    /**
     * Contrôles communs des actions du leader sur une partie qui enchaîne ses épreuves (#467) : joueur identifié, partie
     * existante et en cours, enchaînement déclaré, appelant joueur et leader. L'action reçoit la partie et le rang du leader.
     *
     * @param callable(array, int): JsonResponse $action
     */
    private function parLeLeader(string $sessionId, callable $action): JsonResponse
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
        if (!Enchainement::actif($session)) {
            return self::error('Ce jeu n\'enchaîne pas ses épreuves : la fin de l\'épreuve termine la partie.', 'ENCHAINEMENT_NON_DECLARE', 409);
        }
        if ('playing' !== ($session['status'] ?? null) || $this->isOver($session)) {
            return self::error('La partie n\'est pas en cours.', 'PARTIE_TERMINEE', 409);
        }
        if (($session['leader'] ?? null) !== $session['players'][$index]['name']) {
            return self::error('Seul le leader du groupe peut faire cette action.', 'NON_LEADER', 403);
        }

        return $action($session, $index);
    }

    /** Éléments et règles de l'épreuve `$cle` de la configuration de la partie, ou null. */
    private function epreuve(array $session, string $cle): ?array
    {
        $partie = $this->configurations->resoudre($session);

        return null !== $partie ? Regles::resoudre($partie['schema'], $partie['config'], $cle) : null;
    }

    /**
     * Épreuve : la réponse d'un joueur est-elle juste ? Le secret ne quitte jamais le serveur.
     *
     * Corps `{ reponse, element? }` : `element` vise un élément (rang) ; sans lui, la réponse vaut pour n'importe quel
     * élément, sauf quand chaque joueur a ses propres essais ou son propre temps par élément (#590,
     * `Verdict::elementRequis()`) : 400 `VALIDATION`, rien n'est compté. → `{ juste, deja, index, revele, session }` :
     * `index` = élément trouvé ; `revele` = champs publics de l'élément (`x-navinum.revele`), donnés une fois l'élément
     * réglé pour le joueur (trouvé, ou essais épuisés). Une épreuve partagée les révèle à tout le groupe (publication
     * `partie.etat`).
     *
     * Élément conjoint (#258, `x-navinum.epreuve.conjoint`) : une bonne réponse n'est qu'une **activation** tant que
     * le nombre de joueurs requis n'est pas atteint dans la fenêtre : `juste: true`, `revele: null`, `attente: { index,
     * joueur, prets, requis, joueurs, compte, expire }`, publiée au groupe (`epreuve.attente`) ; la dernière activation trouve
     * l'élément (réponse habituelle, avec `attente`).
     *
     * Temps limité par élément (#586, `x-navinum.epreuve.limite`, voir `Limite`) : réponse arrivée
     * après le temps et la tolérance : 409 `TEMPS_ECOULE` `{ error, code, index, revele, session }`, l'élément
     * est réglé sans point, comme avec `reponse: null` (temps écoulé dit par le jeu, jamais refusé). Élément que le
     * joueur n'a pas commencé (`/commencer`) : 409 `ELEMENT_NON_COMMENCE`, rien ne change.
     */
    #[Route('/api/session/{sessionId}/verifier', name: 'api_session_verifier', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function verifier(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->avecEpreuve($sessionId, $request, function (array $session, int $joueur, array $elements, array $data) use ($sessionId): JsonResponse {
            $cible = $data['element'] ?? null;
            if (null !== $cible && (!\is_int($cible) || !isset($elements[$cible]) || !Tirage::joue($session, $cible))) {
                return self::error('Élément inconnu pour cette partie.', 'VALIDATION', 400);
            }
            if (null === $cible && Verdict::elementRequis($session)) {
                return self::error('Dans cette épreuve, chaque réponse doit indiquer son élément.', 'VALIDATION', 400);
            }
            $verrouilles = Dependances::verrouilles($session, $joueur);
            if (null !== $cible && \in_array($cible, $verrouilles, true)) {
                return self::error('Cet élément est encore verrouillé : règle d\'abord ceux qu\'il requiert.', 'VERROUILLE', 409);
            }
            if (null !== $cible && Limite::active($session)) {
                $refus = $this->dansLeTemps($sessionId, $session, $joueur, $cible, $elements, $data['reponse'] ?? null);
                if (null !== $refus) {
                    return $refus;
                }
            }
            $trouve = Verdict::chercher($elements, $data['reponse'] ?? null, $cible, [...$verrouilles, ...self::nonTires($session, $elements)]);
            $attente = null;
            if (null !== $trouve && null !== Conjoint::requisConjoint($session, $trouve) && !Verdict::resolu($session, $joueur, $trouve)) {
                // Élément conjoint (#258) : trouvé seulement quand assez de joueurs l'ont activé dans la fenêtre
                $a = Conjoint::activer($session, $joueur, $trouve, $this->maintenant());
                $session = $a['session'];
                $attente = $a['attente'];
                if (!$a['complet']) {
                    $reponse = $this->enregistrer($sessionId, $session, [
                        'juste' => true, 'deja' => false, 'index' => $trouve, 'revele' => null, 'debloques' => [], 'attente' => $attente,
                    ]);
                    $this->publierPartie($sessionId, $session, 'epreuve.attente', $attente, self::nomDuJoueur($session, $joueur));

                    return $reponse;
                }
            }
            $index = $trouve ?? $cible;
            $revele = null !== $index ? Verification::revele($elements[$index]['schema'], $elements[$index]['element']) : [];
            $r = Verdict::jouer($session, $joueur, $cible, $trouve, $revele, $this->maintenant());
            if (null !== $attente) {
                // Qui a actionné l'élément conjoint (#283, indice de coopération), avant que l'attente ne s'efface
                $r['session'] = Conjoint::noterParticipants($r['session'], $trouve, $attente['joueurs']);
                $this->publierPartie($sessionId, $session, 'epreuve.attente', $attente, self::nomDuJoueur($session, $joueur));
            }

            return $this->enregistrer($sessionId, $r['session'], [
                'juste' => null !== $trouve,
                'deja' => $r['deja'],
                'index' => $trouve,
                'revele' => $r['resolu'] || $r['deja'] ? (object) $revele : null,
                // Éléments que cette réponse ouvre pour le joueur (#256)
                'debloques' => array_values(array_diff($verrouilles, Dependances::verrouilles($r['session'], $joueur))),
            ] + (null !== $attente ? ['attente' => $attente] : []));
        }));
    }

    /**
     * Épreuve au temps limité par élément (#586) : null si la réponse peut être vérifiée ; sinon la réponse à rendre
     * (élément réglé sans réponse, ou erreur). Un élément déjà réglé suit le chemin habituel (`deja`).
     */
    private function dansLeTemps(string $sessionId, array $session, int $joueur, int $cible, array $elements, mixed $reponse): ?JsonResponse
    {
        $regle = Verdict::resolu($session, $joueur, $cible);
        $revele = (object) Verification::revele($elements[$cible]['schema'], $elements[$cible]['element']);
        $refus = ['error' => 'Temps écoulé : cette réponse n\'est pas prise en compte.', 'code' => 'TEMPS_ECOULE', 'index' => $cible, 'revele' => $revele];
        if ($regle) {
            // Même réponse envoyée deux fois (réseau) : même erreur, sans rien recompter
            return null !== $reponse && Limite::horsDelai($session, $joueur, $cible)
                ? new JsonResponse($refus + ['session' => self::publique($session)], 409)
                : null;
        }
        $maintenant = $this->maintenant();
        if (null === $reponse) {
            $verrouilles = Dependances::verrouilles($session, $joueur);
            $session = Limite::regler($session, $joueur, $cible, false, $maintenant);

            return $this->enregistrer($sessionId, $session, [
                'juste' => false, 'deja' => false, 'index' => null, 'revele' => $revele,
                'debloques' => array_values(array_diff($verrouilles, Dependances::verrouilles($session, $joueur))),
            ]);
        }
        if (!Limite::commence($session, $joueur, $cible)) {
            return self::error('Cet élément n\'a pas encore commencé pour ce joueur.', 'ELEMENT_NON_COMMENCE', 409);
        }
        if (!Limite::depassee($session, $joueur, $cible, $maintenant)) {
            return null;
        }

        return $this->enregistrer($sessionId, Limite::regler($session, $joueur, $cible, true, $maintenant), $refus)->setStatusCode(409);
    }

    /**
     * Épreuve : indice, compté au joueur (`indices`). Deux formes :
     * - **texte** (#259) : corps `{ element }`, élément qui porte des indices texte secrets (`Indices::indicesTexte()`)
     *   → `{ indice: { texte, rang, reste, index }, session }` (`rang` : 1 pour le premier) ; 409 `CONFLIT` quand il
     *   n'en reste plus. Indices d'équipe : publiés au groupe (`epreuve.indices`, publication `partie.etat`) ;
     * - **zone** (comparateur `zone`) : zone élargie autour d'un élément pas encore réglé (le visé, sinon le premier)
     *   → `{ indice: { x, y, r, index }, session }`.
     * Sans `element` : zone élargie si possible, sinon le texte suivant du premier élément non réglé qui en a encore.
     * Élément verrouillé : 409 `VERROUILLE` ; élément déjà réglé ou sans indice : 409 `CONFLIT`.
     */
    #[Route('/api/session/{sessionId}/indice', name: 'api_session_indice', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function indice(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->avecEpreuve($sessionId, $request, function (array $session, int $joueur, array $elements, array $data, array $regles) use ($sessionId): JsonResponse {
            $cible = $data['element'] ?? null;
            if (null !== $cible && (!\is_int($cible) || !isset($elements[$cible]) || !Tirage::joue($session, $cible))) {
                return self::error('Élément inconnu pour cette partie.', 'VALIDATION', 400);
            }
            $verrouilles = Dependances::verrouilles($session, $joueur);
            if (null !== $cible && \in_array($cible, $verrouilles, true)) {
                return self::error('Cet élément est encore verrouillé : règle d\'abord ceux qu\'il requiert.', 'VERROUILLE', 409);
            }
            $exclus = [...Verdict::resolus($session, $joueur), ...$verrouilles, ...self::nonTires($session, $elements)];
            $textes = $regles['indices']['textes'] ?? [];
            $candidats = null !== $cible ? [$cible] : array_keys($elements);
            // Zone élargie d'abord (comportement d'origine), puis indices texte
            foreach ($candidats as $i) {
                $zone = \in_array($i, $exclus, true) ? null : Verification::indice($elements[$i]['schema'], $elements[$i]['valeur']);
                if (null !== $zone && (null === $cible || !isset($textes[$i]))) {
                    return $this->enregistrer($sessionId, Indices::compterIndice($session, $joueur), ['indice' => $zone + ['index' => $i]]);
                }
            }
            foreach ($candidats as $i) {
                if (\in_array($i, $exclus, true) || !isset($textes[$i])) {
                    continue;
                }
                $r = Indices::indiceTexte($session, $joueur, $i, $textes[$i], (bool) ($regles['indices']['equipe'] ?? false), $this->maintenant());
                if (null !== $r) {
                    return $this->enregistrer($sessionId, $r['session'], ['indice' => $r['indice']]);
                }
                if (null !== $cible) {
                    return self::error('Plus d\'indice pour cet élément.', 'CONFLIT', 409);
                }
            }

            return self::error('Aucun indice disponible pour cette partie.', 'CONFLIT', 409);
        }));
    }

    /**
     * Épreuve : le joueur **passe** des éléments (#345, règle `x-navinum.epreuve.passer`) : ils sont réglés sans point,
     * pour tout le groupe dans une épreuve partagée (`epreuve.passes`), sinon pour lui seul. Corps `{ elements: [rangs] }`
     * → `{ passes, revele, session }` : `passes` = éléments réglés par cet appel (ceux déjà réglés sont ignorés),
     * `revele` = rang → champs publics de chaque élément passé (`x-navinum.revele`). L'épreuve se termine quand tous
     * les éléments joués sont trouvés ou passés. Option absente : 409 `CONFLIT` ; rang hors de la partie (non tiré,
     * inconnu) : 400 `VALIDATION` ; élément verrouillé : 409 `VERROUILLE`.
     */
    #[Route('/api/session/{sessionId}/passer', name: 'api_session_passer', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function passer(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->avecEpreuve($sessionId, $request, function (array $session, int $joueur, array $elements, array $data) use ($sessionId): JsonResponse {
            if (true !== ($session['epreuve']['passer'] ?? false)) {
                return self::error('Cette partie ne permet pas de passer un élément.', 'CONFLIT', 409);
            }
            $rangs = $data['elements'] ?? null;
            if (!\is_array($rangs) || [] === $rangs || !array_is_list($rangs) || \count($rangs) > \count($elements)) {
                return self::error('Éléments à passer invalides : une liste de rangs est attendue.', 'VALIDATION', 400);
            }
            foreach ($rangs as $rang) {
                if (!\is_int($rang) || !isset($elements[$rang]) || !Tirage::joue($session, $rang)) {
                    return self::error('Élément inconnu pour cette partie.', 'VALIDATION', 400);
                }
            }
            if ([] !== array_intersect($rangs, Dependances::verrouilles($session, $joueur))) {
                return self::error('Cet élément est encore verrouillé : règle d\'abord ceux qu\'il requiert.', 'VERROUILLE', 409);
            }
            $reveles = [];
            foreach ($rangs as $rang) {
                $reveles[$rang] = Verification::revele($elements[$rang]['schema'], $elements[$rang]['element']);
            }
            $r = Verdict::passer($session, $joueur, $rangs, $reveles, $this->maintenant());

            return $this->enregistrer($sessionId, $r['session'], [
                'passes' => $r['passes'],
                'revele' => (object) array_map(static fn (array $revele): object => (object) $revele, array_intersect_key($reveles, array_flip($r['passes']))),
            ]);
        }));
    }

    /**
     * Épreuve : le joueur **commence** un élément (#566), au moment où le jeu le lui montre. Le serveur garde l'heure du
     * premier appel, par joueur et par élément ; les suivants (page rechargée) la rendent inchangée. Corps `{ element }`
     * → `{ element, debut, ecoule }` : `debut` en heure du serveur (ms), `ecoule` depuis ce début (ms, sans dépendre de
     * l'horloge de l'appareil). Rien n'est publié au groupe. Élément hors de la partie : 400 `VALIDATION` ; verrouillé :
     * 409 `VERROUILLE`.
     */
    #[Route('/api/session/{sessionId}/commencer', name: 'api_session_commencer', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function commencer(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->avecEpreuve($sessionId, $request, function (array $session, int $joueur, array $elements, array $data) use ($sessionId): JsonResponse {
            $element = $data['element'] ?? null;
            if (!\is_int($element) || !isset($elements[$element]) || !Tirage::joue($session, $element)) {
                return self::error('Élément inconnu pour cette partie.', 'VALIDATION', 400);
            }
            if (\in_array($element, Dependances::verrouilles($session, $joueur), true)) {
                return self::error('Cet élément est encore verrouillé : règle d\'abord ceux qu\'il requiert.', 'VERROUILLE', 409);
            }
            $maintenant = $this->maintenant();
            $r = Deroulement::commencer($session, $joueur, $element, $maintenant);
            if ($r['nouveau']) {
                $this->saveSession($sessionId, $r['session']);
            }

            return new JsonResponse(['element' => $element, 'debut' => $r['debut'], 'ecoule' => max(0, $maintenant - $r['debut'])]);
        }));
    }

    /**
     * Rangs des éléments que le tirage (#345) a laissés hors de la partie : jamais désignés par une réponse ni un indice.
     *
     * @return list<int>
     */
    private static function nonTires(array $session, array $elements): array
    {
        $joues = Tirage::joues($session);

        return null === $joues ? [] : array_values(array_diff(array_keys($elements), $joues));
    }

    /**
     * Épreuve : à l'échéance, n'importe quel joueur demande la fin (idempotent) ; le serveur décide du résultat. Avant
     * l'échéance, l'état courant est renvoyé sans changement.
     */
    #[Route('/api/session/{sessionId}/fin', name: 'api_session_fin', methods: ['POST'], defaults: PorteeDeSession::JEU)]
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
            if (Deroulement::echue($session, $this->maintenant())) {
                return $this->enregistrer($sessionId, Deroulement::terminer($session, $this->maintenant()), []);
            }

            return new JsonResponse(['session' => self::publique($session)]);
        });
    }

    /**
     * Contrôles communs des actions d'une épreuve, puis l'action. Une partie échue est terminée d'abord.
     *
     * @param callable(array, int, list<array{schema: array, valeur: mixed, element: mixed}>, array, array): JsonResponse $action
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
        if (Deroulement::echue($session, $this->maintenant())) {
            $this->enregistrer($sessionId, Deroulement::terminer($session, $this->maintenant()), []);

            return self::error('Temps écoulé : la partie est terminée.', 'PARTIE_TERMINEE', 409);
        }
        if (!isset($session['epreuve'])) {
            return self::error('Cette partie n\'a rien à trouver.', 'CONFLIT', 409);
        }
        if (!Deroulement::enCours($session)) {
            return self::error('La partie est terminée.', 'PARTIE_TERMINEE', 409);
        }
        $epreuve = $this->epreuve($session, (string) $session['epreuve']['cle']);
        if (null === $epreuve) {
            return self::error('Configuration de la partie introuvable.', 'CONFLIT', 409);
        }

        return $action($session, (int) $joueur, $epreuve['elements'], $data, $epreuve['regles']);
    }

    /** Enregistre la partie, la publie au groupe et répond (avec l'état à jour). */
    private function enregistrer(string $sessionId, array $session, array $reponse): JsonResponse
    {
        $enregistree = $this->saveSession($sessionId, $session);
        $this->notifySessionUpdate($sessionId, $enregistree);

        return new JsonResponse($reponse + ['session' => self::publique($enregistree)]);
    }

    #[Route('/api/session/{sessionId}/score', name: 'api_session_score', methods: ['POST'], defaults: PorteeDeSession::JEU)]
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
        // Au nom d'un bot (#332) : joueur du groupe qui pilote ce bot seulement
        $liste = 'players';
        if (\is_array($data) && \array_key_exists('bot', $data)) {
            if (null === $index) {
                return self::nonJoueur();
            }
            $liste = 'bots';
            $index = Bots::index($session, $data['bot']);
            if (null === $index || !Bots::pilote($session, $index, $visiteur)) {
                return self::refusBot();
            }
        }
        $current = null === $index ? null : (int) ($session[$liste][$index]['score'] ?? 0);
        if (null === $current || $score < $current || $score > $current + 1) {
            return self::error('Score refusé : il ne peut augmenter que d\'un point par bonne réponse.', 'SCORE_REFUSE', 409);
        }
        $session[$liste][$index]['score'] = $score;
        $session = $this->saveSession($sessionId, $session);
        $this->notifySessionUpdate($sessionId, $session, \is_string($session[$liste][$index]['name'] ?? null) ? $session[$liste][$index]['name'] : null);

        return new JsonResponse(['status' => 'ok', 'session' => self::publique($session)]);
    }
}
