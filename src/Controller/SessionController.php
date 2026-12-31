<?php

namespace App\Controller;

use App\Gamification\ResultatsEnAttente;
use App\Partie\AccesPartie;
use App\Partie\CanalPartie;
use App\Partie\ConfigurationPartie;
use App\Partie\EnregistrementPartie;
use App\Partie\EntreePartie;
use App\Partie\Horloge;
use App\Partie\LecturePartie;
use App\Partie\Refus;
use App\Partie\Difficultes;
use App\Partie\Epreuve\Deroulement;
use App\Partie\AttenteRendezVous;
use App\Partie\Invitation;
use App\Partie\JournalSignaux;
use App\Partie\TentativesCode;
use App\Partie\Repartition;
use App\Partie\PartsReparties;
use App\Partie\Lobbies;
use App\Partie\Parties;
use App\Partie\PartiesOuvertes;
use App\Partie\Places;
use App\Partie\Retour;
use App\Partie\Vocaux;
use App\Security\PorteeDeSession;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Parties multijoueur, communes à tous les interactifs : créer un groupe, le rejoindre, le régler, en exclure un joueur, le
 * quitter, lire et réinitialiser la partie. Aucune règle propre à un jeu : tout se règle par la configuration de l'interactif.
 *
 * Services communs aux routes des parties (#633, `src/Partie/`) : `AccesPartie` (qui appelle, pour quelle partie),
 * `LecturePartie` (état), `EntreePartie` (entrée d'un joueur), `EnregistrementPartie`, `CanalPartie` (publications), `Refus`
 * (erreurs), `Horloge`. Autres contrôleurs : {@see Api\PartieEpreuveController} (lancement, épreuve vérifiée par le serveur,
 * fin, score), {@see Api\PartieRepartitionController} (informations réparties), {@see Api\PartieInvitationsController}
 * (invitations nominatives),
 * {@see Api\PartieTempsReelController} (abonnement, signaux, état partagé, journal du navigateur),
 * {@see Api\PartieVocalController} (messages vocaux).
 *
 * Temps réel (#95) : chaque changement de session est publié sur le hub Mercure intégré à FrankenPHP, sur un
 * canal **privé** `/navinum/parties/{hachage du nom}` (enveloppe `TempsReel`, type `partie.etat`, données
 * `{ session }`). Les réponses de `create` et `join` portent l'autorisation d'abonnement du joueur (`mercure`),
 * renouvelable par `POST /api/session/{id}/abonnement`. Aucune connexion PHP ne reste ouverte.
 *
 * Joueurs (#58) : chaque appel porte le **jeton visiteur** du joueur (`Authorization: Bearer nvv2.…`, module
 * `api.auth`) ; le joueur d'une partie est ce visiteur, `playerName` n'est que son libellé (unique dans le groupe :
 * `NOM_DEJA_PRIS`). Sans jeton : 401 `NON_IDENTIFIE`. L'état d'une partie n'est lu que par ses joueurs, et
 * l'identifiant du visiteur n'apparaît jamais dans l'état publié ({@see LecturePartie::publique()}).
 *
 * Création de groupe (#105) : chaque groupe a un **code** court (`Invitation`), à partager à l'oral ou par un lien, et
 * un nom affiché (`nom`, généré s'il n'est pas donné). Un groupe **public** est rejoint par son nom ou son code ; un
 * groupe **privé** (`prive: true` à la création) seulement par son code (`POST /api/session/code/{code}/join`) : son
 * identifiant de partie est `#<code>` et son nom, modifiable par l'hôte, n'est qu'un libellé. L'hôte (leader) règle le
 * groupe dans le lobby (`reglages` : nom d'un groupe privé, options libres publiées au groupe), en exclut un joueur
 * (`exclure` : il ne peut plus revenir) et démarre la partie. Un groupe vide est supprimé ; un lobby sans activité
 * depuis LOBBY_ABANDON est rouvert pour le joueur qui arrive.
 *
 * Retour (#276) : le départ envoyé à la fermeture de la page (`leave` avec `revenir: true`) garde le joueur d'une partie
 * en cours (`parti`, rang, libellé et score conservés) ; le même visiteur y revient par `join` (nom ou code) pendant le
 * délai de `Retour` (`x-navinum.retour.delai`), sinon `PARTIE_EN_COURS`. `reprendre: true` dans le corps de `join` :
 * revenir seulement, sans ouvrir de nouveau lobby si la partie est finie (404 `SESSION_INTROUVABLE`).
 * Niveau de difficulté (#571, `Difficultes`, `x-navinum.difficultes`) : `session.difficulte = { id, figee }`, réglé par
 * l'hôte (`reglages`) tant qu'il n'est pas figé, même partie démarrée ; figé à la première épreuve ou par `figer`.
 */
class SessionController extends AbstractController
{
    /** Taille maximale des options d'un groupe (JSON encodé). */
    public const OPTIONS_MAX = 4000;

    private const PARTIE_EN_COURS = 'Une partie est en cours dans ce groupe : attends la fin ou choisis un autre groupe.';

    /** Longueur maximale d'un identifiant de session (nom du groupe). */
    public const ID_MAX = 100;

    /** Joueurs maximum par groupe : plafond absolu, quelle que soit la configuration ({@see Places}). */
    public const MAX_PLAYERS_LIMIT = Places::LIMITE;

    public function __construct(
        private readonly AccesPartie $acces,
        private readonly EntreePartie $entree,
        private readonly EnregistrementPartie $enregistrement,
        private readonly CanalPartie $canal,
        private readonly Horloge $horloge,
        private readonly Parties $sessions,
        private readonly ConfigurationPartie $configurations,
        #[Autowire(service: 'limiter.code_groupe')] private readonly RateLimiterFactory $codeLimiter,
        private readonly TentativesCode $tentativesCode,
        private readonly JournalSignaux $journalSignaux,
        private readonly PartsReparties $parts,
        private readonly Vocaux $vocaux,
        private readonly PartiesOuvertes $partiesOuvertes,
        private readonly Lobbies $lobbies,
        private readonly ResultatsEnAttente $resultats,
    ) {
    }

    /**
     * Parties ouvertes (#498) : réservées aux comptes qui se montrent aux autres visiteurs. 409 pour l'hôte qui ouvre sa
     * partie (état de son profil), 403 pour qui veut en rejoindre une.
     */
    private static function profilCache(int $status = 409): JsonResponse
    {
        return Refus::erreur('Les parties ouvertes sont réservées aux comptes qui se montrent aux autres visiteurs (réglage du profil).', 'PROFIL_CACHE', $status);
    }

    private static function isValidId(string $sessionId): bool
    {
        return '' !== trim($sessionId) && mb_strlen($sessionId) <= self::ID_MAX && !preg_match('/[\x00-\x1f]/', $sessionId);
    }

    /** Lobby dont ce joueur est le seul présent (#480) : son départ « pour revenir » ne doit pas dissoudre le groupe. */
    private static function seulDansLeLobby(array $session, int $index): bool
    {
        return 'lobby' === ($session['status'] ?? null) && [$index] === Retour::presents($session);
    }

    #[Route('/api/session/create', name: 'api_session_create', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function createSession(Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $data = \is_array($data) ? $data : [];
        $playerName = $data['playerName'] ?? null;
        // Essai de réglages de l'admin (#824) : sa partie n'est jamais proposée aux visiteurs
        $prive = true === ($data['prive'] ?? false) || $this->configurations->estUnEssai($data['launchToken'] ?? null);

        if (!\is_string($playerName) || '' === trim($playerName)) {
            return Refus::erreur('Nom du joueur manquant', 'VALIDATION', 400);
        }
        $visiteur = $this->acces->visiteurId();
        if (null === $visiteur) {
            return Refus::nonIdentifie();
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
            return Refus::erreur(\sprintf('Nom de groupe invalide (1 à %d caractères, sans « # » au début).', self::ID_MAX), 'SESSION_INVALIDE', 400);
        }
        $this->sessions->nettoyer(); // parties abandonnées depuis plus de 2 jours
        $this->vocaux->purger(); // messages vocaux oubliés (partie abandonnée sans fin), #265
        $code = $prive ? $this->nouveauCode() : null;
        $id = $prive ? Invitation::idPrive($code) : $nom;
        $sessionId = $this->acces->cle($id, $request); // partie = interactif + identifiant du groupe (#146)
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
        $existante = $this->sessions->get($sessionId);
        if (null !== $existante && !LecturePartie::estFinie($existante)) {
            if ('lobby' !== $existante['status']) {
                // Partie réellement en cours : seul un de ses joueurs y revient (#276)
                return $this->retourEnPartie($sessionId, $existante, $visiteur, $data);
            }
            // Lobby du groupe public de ce nom : le joueur y entre
            $entree = EntreePartie::entrer($existante, $playerName, $visiteur);

            return $entree instanceof JsonResponse ? $entree : $this->entree->accueillir($sessionId, $entree, $playerName, $visiteur, $data);
        }
        if (null !== $existante && EntreePartie::exclu($existante, $visiteur)) {
            return EntreePartie::refusExclu();
        }

        $this->resultats->solderAvantCloture($sessionId, $existante, $this->horloge->maintenant());
        // Nouveau lobby (ou partie terminée ou abandonnée : le groupe repart, avec son code et ses exclus ; jamais ouvert
        // d'office, #498)
        $session = $this->lobbies->nouveau(array_filter($groupe, static fn ($v) => null !== $v) + array_intersect_key($existante ?? [], array_flip(['code', 'exclus', 'exclusions', 'options', 'maxPlayers', 'minPlayers', 'seul', 'source', 'etape', 'exposition', 'ouverteAnnoncee'])), EntreePartie::joueur($playerName, $visiteur, true), $data);
        if (true === ($data['ouverte'] ?? false) && !$this->configurations->estUnEssai($data['launchToken'] ?? null)) {
            $session = PartiesOuvertes::ouvrir($session, time()); // ouverte dès la création (#498), compte vérifié avant
        }

        return $this->entree->publierEntree($sessionId, $session, $playerName, $visiteur, $data);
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
            if (null === $this->sessions->get($this->acces->cle($nom, $request))) {
                return $nom;
            }
        }

        return Invitation::nom().' '.Invitation::code();
    }

    #[Route('/api/session/{sessionId}/join', name: 'api_session_join', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function joinSession(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        return $this->sessions->sousVerrou($sessionId, fn () => $this->rejoindre($sessionId, $request, false));
    }

    /**
     * Entrée dans un groupe par son code d'invitation (#105), public ou privé, quel que soit l'interactif qui appelle.
     * Code inconnu : 404 `SESSION_INTROUVABLE` ; trop d'essais depuis une adresse : 429 `TROP_DE_TENTATIVES`.
     */
    #[Route('/api/session/code/{code}/join', name: 'api_session_code_join', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function joinParCode(string $code, Request $request): JsonResponse
    {
        $visiteur = $this->acces->visiteurId();
        if (null === $visiteur) {
            return Refus::nonIdentifie();
        }
        $ip = $request->getClientIp();
        if (!$this->codeLimiter->create(TentativesCode::cleAdresse($ip))->consume()->isAccepted()) {
            return Refus::erreur('Trop de codes essayés : réessaie dans une minute.', 'TROP_DE_TENTATIVES', 429);
        }
        if ($this->tentativesCode->bloque($visiteur, $ip)) {
            return Refus::erreur('Trop de codes erronés : réessaie plus tard.', 'TROP_DE_TENTATIVES', 429);
        }
        $code = Invitation::normaliser($code);
        $session = null !== $code ? $this->sessions->parCode($code) : null;
        if (null === $session || !\is_string($session['id'] ?? null)) {
            if (null !== $code) {
                $this->tentativesCode->echec($visiteur, $ip);
            }

            return Refus::erreur('Aucun groupe avec ce code : vérifie-le auprès de l\'hôte.', 'SESSION_INTROUVABLE', 404);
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
            return Refus::erreur('Nom du joueur manquant', 'VALIDATION', 400);
        }
        $visiteur = $this->acces->visiteurId();
        if (null === $visiteur) {
            return Refus::nonIdentifie();
        }
        if (!$this->partiesOuvertes->seMontre($visiteur)) {
            return self::profilCache(403);
        }
        $introuvable = Refus::erreur('Cette partie n\'est plus ouverte.', 'SESSION_INTROUVABLE', 404);
        $trouvee = $this->partiesOuvertes->parId($id);
        if (null === $trouvee || !\is_string($trouvee['id'] ?? null)) {
            return $introuvable;
        }
        $sessionId = Parties::id($trouvee['id'], \is_string($trouvee['interactif'] ?? null) ? $trouvee['interactif'] : null);

        return $this->sessions->sousVerrou($sessionId, function () use ($sessionId, $id, $visiteur, $playerName, $data, $introuvable): JsonResponse {
            // Relue sous verrou : toujours la même partie ouverte, toujours en lobby
            $session = $this->sessions->get($sessionId);
            if (null === $session || ($session['ouverte']['id'] ?? null) !== $id) {
                return $introuvable;
            }
            if (!PartiesOuvertes::listable($session, time())) {
                // Remplie entre la lecture de la liste et l'appel : complet ; sinon (démarrée, hôte parti) : introuvable
                return 'lobby' === ($session['status'] ?? null) && EntreePartie::complet($session) && null === LecturePartie::indexJoueur($session, $visiteur) ? EntreePartie::groupeComplet($session) : $introuvable;
            }
            $nouveau = null === LecturePartie::indexJoueur($session, $visiteur);
            $sansHote = AttenteRendezVous::sansHote($session, time());
            $session = EntreePartie::entrer($session, trim($playerName), $visiteur);
            if ($session instanceof JsonResponse) {
                return $session;
            }
            if ($nouveau && !$sansHote) { // rendez-vous (#501) : le premier arrivé est l'hôte
                $session['players'][\count($session['players']) - 1]['ouverte'] = true; // arrivé par les parties ouvertes
            }

            return $this->entree->accueillir($sessionId, $session, trim($playerName), $visiteur, $data);
        });
    }

    private function rejoindre(string $sessionId, Request $request, bool $parCode): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $data = \is_array($data) ? $data : [];
        $playerName = $data['playerName'] ?? null;

        if (!\is_string($playerName) || '' === trim($playerName)) {
            return Refus::erreur('Nom du joueur manquant', 'VALIDATION', 400);
        }
        $playerName = trim($playerName);
        $visiteur = $this->acces->visiteurId();
        if (null === $visiteur) {
            return Refus::nonIdentifie();
        }

        $session = $this->sessions->get($sessionId);
        // Un groupe privé ne se rejoint que par son code : par son nom, il n'existe pas
        if (!$session || (!$parCode && !empty($session['prive']))) {
            return Refus::introuvable();
        }

        if (LecturePartie::estFinie($session)) {
            if (true === ($data['reprendre'] ?? false)) {
                // Retour demandé (#276) : la partie n'existe plus, on n'en ouvre pas une autre
                return Refus::erreur('Cette partie est terminée.', 'SESSION_INTROUVABLE', 404);
            }
            if (EntreePartie::exclu($session, $visiteur)) {
                return EntreePartie::refusExclu();
            }
            $this->resultats->solderAvantCloture($sessionId, $session, $this->horloge->maintenant());
            // Partie terminée ou abandonnée : nouveau lobby, le joueur qui arrive en devient l'hôte
            $session = $this->lobbies->nouveau($session, EntreePartie::joueur($playerName, $visiteur, true), $data);
            unset($session['personneDepuis']); // #532 : un joueur arrive, la partie n'est plus abandonnée

            return $this->entree->publierEntree($sessionId, $session, $playerName, $visiteur, $data);
        }
        if ('lobby' !== $session['status']) {
            return $this->retourEnPartie($sessionId, $session, $visiteur, $data);
        }
        $session = EntreePartie::entrer($session, $playerName, $visiteur);
        if ($session instanceof JsonResponse) {
            return $session;
        }

        return $this->entree->accueillir($sessionId, $session, $playerName, $visiteur, $data);
    }

    /**
     * Partie en cours (#276) : un de ses joueurs y revient (présent, ou parti depuis moins du délai de retour, plus long
     * tant qu'un coéquipier est là : `x-navinum.retour.equipe`, #842) avec son
     * libellé, son score et son rang ; tout autre visiteur reçoit 409 `PARTIE_EN_COURS`.
     */
    private function retourEnPartie(string $sessionId, array $session, string $visiteur, array $data): JsonResponse
    {
        $index = LecturePartie::indexJoueur($session, $visiteur);
        if (null === $index || !Retour::peutRevenir($session, $session['players'][$index], time())) {
            return Refus::erreur(self::PARTIE_EN_COURS, 'PARTIE_EN_COURS', 409);
        }
        $session = Retour::revenir($session, $index);

        return $this->entree->accueillir($sessionId, $session, (string) $session['players'][$index]['name'], $visiteur, $data);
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
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->parLHote($sessionId, $request, function (array $session, array $data) use ($sessionId): JsonResponse {
            if (\array_key_exists('nom', $data)) {
                $nom = \is_string($data['nom']) ? trim($data['nom']) : '';
                if (!self::isValidId($nom)) {
                    return Refus::erreur(\sprintf('Nom de groupe invalide (1 à %d caractères).', self::ID_MAX), 'SESSION_INVALIDE', 400);
                }
                if (empty($session['prive'])) {
                    return Refus::erreur('Le nom d\'un groupe public ne change pas : c\'est par lui que les joueurs le rejoignent.', 'VALIDATION', 400);
                }
                $session['nom'] = $nom;
            }
            if (\array_key_exists('options', $data)) {
                $options = $data['options'];
                if (null !== $options && (!\is_array($options) || ([] !== $options && array_is_list($options)) || \strlen((string) json_encode($options)) > self::OPTIONS_MAX)) {
                    return Refus::erreur(\sprintf('Options invalides : un objet JSON de %d caractères au plus.', self::OPTIONS_MAX), 'VALIDATION', 400);
                }
                $session['options'] = [] === $options ? null : $options;
            }
            if (\array_key_exists('ouverte', $data)) {
                if (!\is_bool($data['ouverte'])) {
                    return Refus::erreur('« ouverte » est vrai ou faux.', 'VALIDATION', 400);
                }
                if ($data['ouverte'] && !$this->partiesOuvertes->seMontre($this->acces->visiteurId())) {
                    return self::profilCache();
                }
                // Partie d'essai de l'admin (#824) : reste fermée, sans erreur dans le jeu essayé
                $session = $data['ouverte'] && !$this->configurations->partieDEssai($session) ? PartiesOuvertes::ouvrir($session, time()) : PartiesOuvertes::fermer($session);
            }
            if (self::regleLaDifficulte($data)) {
                $session = $this->reglerDifficulte($session, $data);
                if ($session instanceof JsonResponse) {
                    return $session;
                }
            }

            return $this->enregistrement->repondre($sessionId, $session, []);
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
            return Refus::erreur('« figer » est vrai ou faux.', 'VALIDATION', 400);
        }
        if (!isset($session['difficulte'])) {
            return Refus::erreur('Ce jeu ne propose pas de niveaux de difficulté.', 'DIFFICULTE_INVALIDE', 400);
        }
        if (\array_key_exists('difficulte', $data)) {
            if ($session['difficulte']['figee']) {
                return Refus::erreur('Le niveau de difficulté est déjà fixé pour cette partie.', 'DIFFICULTE_FIGEE', 409);
            }
            $proposes = $this->configurations->difficultesDe($session)['proposes'] ?? [];
            if (!\in_array($data['difficulte'], $proposes, true)) {
                return Refus::erreur('Ce niveau de difficulté n\'est pas proposé ici.', 'DIFFICULTE_INVALIDE', 400);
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
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->parLHote($sessionId, $request, function (array $session, array $data, int $hote) use ($sessionId): JsonResponse {
            $nom = \is_string($data['joueur'] ?? null) ? trim($data['joueur']) : '';
            $cible = null;
            foreach ($session['players'] as $i => $player) {
                if ('' !== $nom && 0 === strcasecmp(trim((string) $player['name']), $nom)) {
                    $cible = $i;
                }
            }
            if (null === $cible) {
                return Refus::erreur('Aucun joueur de ce nom dans le groupe.', 'VALIDATION', 400);
            }
            if ($cible === $hote) {
                return Refus::erreur('L\'hôte ne s\'exclut pas lui-même : il quitte le groupe.', 'VALIDATION', 400);
            }
            $session['exclus'][] = $session['players'][$cible]['visiteur'];
            $session['exclusions'] = \array_slice([...$session['exclusions'] ?? [], $session['players'][$cible]['name']], -self::MAX_PLAYERS_LIMIT);
            array_splice($session['players'], $cible, 1);

            return $this->enregistrement->repondre($sessionId, $session, []);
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
        $visiteur = $this->acces->visiteurId();
        if (null === $visiteur) {
            return Refus::nonIdentifie();
        }
        $session = $this->sessions->get($sessionId);
        if (!$session) {
            return Refus::introuvable();
        }
        $index = LecturePartie::indexJoueur($session, $visiteur);
        if (null === $index) {
            return Refus::nonJoueur();
        }
        if (($session['leader'] ?? null) !== $session['players'][$index]['name']) {
            return Refus::erreur('Seul l\'hôte du groupe peut faire cette action.', 'NON_LEADER', 403);
        }
        if ('lobby' !== ($session['status'] ?? null)) {
            if (null === $aussiEnPartie || !$aussiEnPartie($data)) {
                return Refus::erreur('La partie a déjà commencé.', 'PARTIE_DEMARREE', 409);
            }
            if (LecturePartie::estFinie($session)) {
                return Refus::erreur('La partie est terminée.', 'PARTIE_TERMINEE', 409);
            }
        }

        return $action($session, $data, $index);
    }

    #[Route('/api/session/{sessionId}', name: 'api_session_get', methods: ['GET'], defaults: PorteeDeSession::JEU)]
    public function getSessionInfo(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $acces = $this->acces->joueur($sessionId);

        return $acces instanceof JsonResponse ? $acces : new JsonResponse(['session' => LecturePartie::publique($acces[0])]);
    }

    #[Route('/api/session/{sessionId}/leave', name: 'api_session_leave', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function leaveSession(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $data = json_decode($request->getContent(), true);
        $revenir = \is_array($data) && true === ($data['revenir'] ?? false);

        $visiteur = $this->acces->visiteurId();
        if (null !== $visiteur) {
            return $this->sessions->sousVerrou($sessionId, fn () => $this->quitter($sessionId, $visiteur, $revenir));
        }
        // Écran du musée (#5) dont le joueur a repris sa session ailleurs : son jeton ne vaut plus ici, le lancement rend sa place,
        // seulement dans la partie où il est entré depuis cet écran
        [$joueur, $ecran] = $this->configurations->joueurDuPoste(\is_array($data) ? $data['launchToken'] ?? null : null);

        return $this->sessions->sousVerrou($sessionId, function () use ($sessionId, $joueur, $ecran, $revenir): JsonResponse {
            $session = $this->sessions->get($sessionId);
            $index = null === $session ? null : LecturePartie::indexJoueur($session, $joueur);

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
            return Refus::nonIdentifie();
        }

        $session = $this->sessions->get($sessionId);
        if (!$session) {
            return Refus::introuvable();
        }
        $index = LecturePartie::indexJoueur($session, $visiteur);
        if (null === $index) {
            return Refus::nonJoueur();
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
                $r = Repartition::redistribuer($session['repartition'], array_column($restants, 'visiteur'), null, $this->horloge->maintenant());
                $session['repartition'] = $r['repartition'];
                $changes = $r['changes'];
            }
            if (Deroulement::plusPersonneAttendu($session, time())) {
                $session = Deroulement::terminer($session, $this->horloge->maintenant(), departs: true);
            }
            $session = $this->enregistrement->enregistrer($sessionId, $session);
            $this->canal->publierEtat($sessionId, $session, $playerName);
            $this->parts->prevenir($sessionId, $session, $changes);

            return new JsonResponse(['status' => 'ok', 'session' => LecturePartie::publique($session)]);
        }

        // Retirer le joueur de la session
        array_splice($session['players'], $index, 1);

        // Plus personne : la session est supprimée, le groupe est libre pour une nouvelle partie
        if ([] === $session['players']) {
            if (AttenteRendezVous::enAttente($session, time())) {
                // Rendez-vous (#501) : la partie attend de nouveau un premier joueur
                $this->enregistrement->enregistrer($sessionId, $this->lobbies->sansHote($session));

                return new JsonResponse(['status' => 'ok', 'session' => null]);
            }
            $this->enregistrement->supprimer($sessionId);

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
            $r = Repartition::redistribuer($session['repartition'], array_column($session['players'], 'visiteur'), null, $this->horloge->maintenant());
            $session['repartition'] = $r['repartition'];
            $changes = $r['changes'];
        }

        // Les autres ont fini leur part, et ce joueur était le dernier attendu (#609) : fin et vainqueur maintenant
        if (Deroulement::plusPersonneAttendu($session, time())) {
            $session = Deroulement::terminer($session, $this->horloge->maintenant(), departs: true);
        }

        $session = $this->enregistrement->enregistrer($sessionId, $session);
        $this->canal->publierEtat($sessionId, $session, $playerName);
        $this->parts->prevenir($sessionId, $session, $changes);

        return new JsonResponse(['status' => 'ok', 'session' => LecturePartie::publique($session)]);
    }

    /** Maintenance : réservée à l'administration. */
    #[Route('/api/session/{sessionId}/reset', name: 'api_session_reset', methods: ['POST'])]
    #[IsGranted('ROLE_ADMIN')]
    public function resetSession(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $this->enregistrement->supprimer($sessionId);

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
}
