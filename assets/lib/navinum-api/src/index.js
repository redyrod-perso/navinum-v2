import { Config } from './core/Config.js';
import { ApiClient } from './core/ApiClient.js';
import {
    NavinumAPIError,
    NetworkError,
    ValidationError,
    UnauthorizedError,
    NotFoundError,
    GoneError,
    ServerError
} from './core/Errors.js';

import { SessionAPI } from './resources/SessionAPI.js';
import { ExpositionAPI } from './resources/ExpositionAPI.js';
import { InteractifAPI } from './resources/InteractifAPI.js';
import { VisiteurAPI } from './resources/VisiteurAPI.js';
import { PortailAPI } from './resources/PortailAPI.js';
import { LaunchAPI, LAUNCH_TOKEN_PARAM } from './resources/LaunchAPI.js';
import { PosteAPI } from './resources/PosteAPI.js';
import { HorlogeAPI } from './resources/HorlogeAPI.js';
import { IncidentAPI } from './resources/IncidentAPI.js';
import { Incidents } from './modules/incidents/Incidents.js';
import { Erreurs, erreurs, CODES, ACTIONS } from './modules/erreurs/Erreurs.js';
import { Auth } from './modules/auth/Auth.js';
import { Gamification } from './modules/gamification/Gamification.js';
import { Multijoueur, Partie } from './modules/multijoueur/Partie.js';
import { equipe, Positions } from './modules/multijoueur/Equipe.js';
import { Entree } from './modules/multijoueur/Entree.js';
import { Invitations } from './modules/multijoueur/Invitations.js';
import { PartiesOuvertes } from './modules/multijoueur/PartiesOuvertes.js';
import { Rejouer } from './modules/multijoueur/Rejouer.js';
import { Theme } from './modules/theme/Theme.js';
import { Bandeau } from './modules/bandeau/Bandeau.js';
import { Portail } from './modules/portail/Portail.js';
import { Presence } from './modules/presence/Presence.js';
import { Configuration } from './modules/configuration/Configuration.js';
import { Difficultes } from './modules/difficultes/Difficultes.js';
import { TexteMisEnForme } from './modules/texte/TexteMisEnForme.js';
import { Lancement } from './modules/lancement/Lancement.js';
import { Collections } from './modules/collections/Collections.js';
import { Memoire } from './modules/memoire/Memoire.js';
import { DejaVu } from './modules/dejaVu/DejaVu.js';
import { Ressources } from './modules/ressources/Ressources.js';
import { PleinEcran } from './modules/pleinEcran/PleinEcran.js';
import { Apercu } from './modules/apercu/Apercu.js';
import { Editeur } from './modules/editeur/Editeur.js';
import { TempsReel, Horloge } from './modules/tempsReel/TempsReel.js';
import { Voix, MessagesVocaux } from './modules/voix/Voix.js';
import { Rfid } from './modules/rfid/Rfid.js';
import { Poste } from './modules/poste/Poste.js';
import { PosteDeJeu } from './modules/poste/PosteDeJeu.js';
import { avatar } from './modules/avatar/Avatar.js';
import { commandes, Commandes } from './modules/commandes/Commandes.js';
import { accessibilite } from './modules/accessibilite/Accessibilite.js';
import { boutons } from './modules/boutons/Boutons.js';
import { arcade, CompteurArcade } from './modules/arcade/Arcade.js';
import { creerHooks } from './react/hooks.js';
import { Relance } from './modules/lancement/Relance.js';

/**
 * Navinum API Client
 * Librairie JavaScript pour interagir avec les APIs Symfony Navinum
 *
 * @example
 * // Initialisation
 * const api = new NavinumAPI({
 *   baseURL: 'http://localhost:8002',
 *   debug: true,
 *   timeout: 10000
 * });
 *
 * // Utilisation
 * const session = await api.sessions.create({ playerName: 'Alice' });
 * const expositions = await api.expositions.getAll();
 */
export class NavinumAPI {
    /**
     * @param {Object} options - Configuration options
     * @param {string} options.baseURL - Base URL de l'API (défaut: window.location.origin)
     * @param {number} options.timeout - Timeout en ms (défaut: 5000)
     * @param {Object} options.headers - Headers HTTP personnalisés
     * @param {boolean} options.debug - Mode debug (défaut: false)
     * @param {number} options.retryAttempts - Nombre de tentatives (défaut: 2)
     * @param {number} options.retryDelay - Délai entre tentatives en ms (défaut: 1000)
     * @param {string} options.mercureHub - Hub Mercure, relatif à baseURL ou absolu (défaut: /.well-known/mercure)
     * @param {Storage|null} options.storage - Stockage du visiteur identifié (défaut: localStorage ; null : rien conserver)
     * @param {boolean} options.journalTempsReel - Journal temps réel du navigateur envoyé au serveur pendant une partie
     *        (défaut : true ; false : rien n'est noté ni envoyé, voir {@link module:tempsReel/Journal})
     * @param {boolean} options.presence - Un interactif chargé (`api.configuration.charger()`) compte parmi les joueurs
     *        du moment, présence du portail (défaut : true ; false : ne compte pas, voir {@link Presence})
     * @param {boolean} options.incidents - Erreurs de la librairie (API, temps réel) et incidents signalés par le jeu
     *        remontés au serveur (défaut : true ; false : rien n'est gardé ni envoyé, voir {@link Incidents})
     * @param {boolean} options.lecteurBadge - Cet appareil a (ou n'a pas) un lecteur de badges USB (défaut : supposé d'après
     *        l'appareil, voir {@link Rfid#disponible})
     * @param {boolean} options.poste - Pages de Navinum seulement : cette page est (ou n'est pas) sur un écran enregistré du
     *        musée, dit par le serveur (voir {@link Poste}). Un interactif ne le règle pas
     */
    constructor(options = {}) {
        this.config = new Config(options);
        this.client = new ApiClient(this.config);

        // Initialisation de toutes les ressources
        this.sessions = new SessionAPI(this.client);
        this.expositions = new ExpositionAPI(this.client);
        this.interactifs = new InteractifAPI(this.client);
        this.visiteurs = new VisiteurAPI(this.client);
        this.launches = new LaunchAPI(this.client);
        this.portails = new PortailAPI(this.client);
        this.postes = new PosteAPI(this.client);
        this.horlogeServeur = new HorlogeAPI(this.client);
        this.incidentsServeur = new IncidentAPI(this.client);

        // Modules
        /** Gestion des erreurs (voir {@link Erreurs}) ; aussi accessible par `NavinumAPI.erreurs`. */
        this.erreurs = erreurs;
        /** Remontée des incidents au serveur (#546), d'elle-même ; `api.incidents.signaler(e)` pour un jeu (voir {@link Incidents}). */
        this.incidents = new Incidents(this);
        /** Authentification des joueurs (voir {@link Auth}). */
        this.auth = new Auth(this, { fenetre: options.fenetre, jeu: options.poste === undefined });
        this.client.session = this.auth.session;
        /** Gamification : événements, XP et médailles gagnés (voir {@link Gamification}). */
        this.gamification = new Gamification(this);
        /** Temps réel : canaux privés, reprise, présence (voir {@link TempsReel}). */
        this.tempsReel = new TempsReel(this);
        // Identifiant de connexion du journal temps réel joint à chaque appel à l'API (#425)
        this.config.enTetesCommuns = () => this.tempsReel.journal.enTetes();
        /** Horloge commune : heure du serveur, temps restant avant une échéance (voir {@link Horloge}). */
        this.horloge = new Horloge(this);
        /** Parties multijoueur : groupe, lobby, scores, gagnant (voir {@link Partie}). */
        this.multijoueur = new Multijoueur(this);
        /** Messages vocaux d'une partie : bouton « parler », lecture à la suite (voir {@link MessagesVocaux}, #265). */
        this.voix = new Voix(this);
        /** Badges : lecteur USB, Web NFC (voir {@link Rfid}, #5, #619) : `api.rfid.surBadge(({ badge }) => …)`. */
        this.rfid = new Rfid(this, options);
        /** Écran enregistré du musée (#5) : `api.poste.actif`, `terminer()`, `surFermeture()` (voir {@link PosteDeJeu} ; portail : {@link Poste}). */
        this.poste = options.poste === undefined ? new PosteDeJeu(this, options) : new Poste(this, options);

        /** Thème graphique Navinum (voir {@link Theme}) : `await api.theme.appliquer()`. */
        this.theme = new Theme(this);

        /** Portail visiteur (voir {@link Portail}) : catalogue, lancement, progression. */
        this.portail = new Portail(this);
        /** Présence du portail, « En ce moment » (voir {@link Presence}) : nombres, visiteurs qui se montrent. */
        this.presence = new Presence(this);
        /** Configuration de l'interactif, lancé ou autonome (voir {@link Configuration}) : `await api.configuration.charger()`. */
        this.configuration = new Configuration(this);
        /** Niveaux de difficulté au choix du joueur (#572, voir {@link Difficultes}) : `api.difficultes.proposes()`. */
        this.difficultes = new Difficultes(this);
        /** Textes mis en forme de la configuration (#578, voir {@link TexteMisEnForme}) : `api.texte.afficher(element, texte)`. */
        this.texte = new TexteMisEnForme(this);
        /** Mémoire du joueur pour cet interactif : petit état gardé par Navinum (voir {@link Memoire}). */
        this.memoire = new Memoire(this);
        /** Écrans et conseils à montrer une seule fois au joueur (#579, voir {@link DejaVu}) : `await api.dejaVu.vu('aide')`. */
        this.dejaVu = new DejaVu(this);
        /** Ressources lourdes de l'interactif, hors build (#485) : `api.ressources.url('modeles/x.glb')` (voir {@link Ressources}). */
        this.ressources = new Ressources(this);
        /** Plein écran de la page (voir {@link PleinEcran}) : bouton du bandeau et du portail. */
        this.pleinEcran = new PleinEcran(options.document);
        /** Éditeur dédié d'un interactif, ouvert dans l'admin (#411) : lire, proposer, choisir une image (voir {@link Editeur}). */
        this.editeur = new Editeur();
        /** Aperçu de la configuration dans l'admin (#580) : suivre la saisie, reporter un réglage (voir {@link Apercu}). */
        this.apercu = new Apercu();
        /** Coins Navinum (#427) : portail et plein écran à gauche, avatar et panneau du profil à droite (voir {@link Bandeau}). */
        this.bandeau = new Bandeau(this);
        /** Commandes de déplacement communes (#427) : clavier et joystick, voir {@link Commandes}. */
        this.commandes = commandes;
        /** Accessibilité commune (#454) : annonces aux lecteurs d'écran, focus gardé, voir {@link accessibilite}. */
        this.accessibilite = accessibilite;
        /** Boutons « en cours » (#689) : `api.boutons.occuper(bouton, action, { texte })`, voir {@link boutons}. */
        this.boutons = boutons;
        /** Score façon arcade dans le jeu (#427), voir {@link CompteurArcade}. */
        this.arcade = arcade;
        /** Avatar dessiné du joueur (#404) : réglages et dessin SVG, voir {@link module:avatar/Avatar}. */
        this.avatar = avatar;
        /** Lancement qui ne vaut plus : retour au portail proposé par la librairie. @private */
        this.relance = new Relance(this, options.fenetre);
        /** Dernier contexte de lancement résolu par {@link NavinumAPI#launch} (null en mode autonome). */
        this.contexte = null;
    }

    /**
     * Appelle `callback` pour chaque erreur d'API (après les nouvelles tentatives), décrite par le
     * module d'erreurs : journalisation, télémétrie… Aucun affichage.
     *
     * @param {function(ErreurDecrite): void} callback
     * @returns {function(): void} Fonction de retrait
     *
     * @example
     * api.onError(info => console.warn(`[${info.code}]`, info.message));
     */
    onError(callback) {
        return this.client.addErrorListener(error => callback(erreurs.decrire(error)));
    }

    /**
     * Récupère le contexte de lancement de l'interactif (jeton `?nv=`).
     *
     * Navinum ouvre un interactif via `<url>?nv=<token>`. Cette méthode lit le jeton
     * (ou utilise celui fourni), appelle `GET /api/launch/{token}` et retourne
     * la configuration fusionnée du parcours, une fonction `track()` pour envoyer
     * des événements (`POST /api/launch/{token}/events`) et `onConfigChange()` pour
     * suivre les modifications de configuration publiées sur Mercure.
     *
     * Jeton inconnu ou expiré : la librairie affiche « Ce jeu doit être relancé » et un retour au portail (0.100.0), puis
     * lève l'erreur.
     *
     * @param {string|null} [token] - Jeton explicite ; à défaut, lu dans `window.location.search` (`nv`)
     * @returns {Promise<LaunchContext|null>} `{ token, interactif, parcours, exposition, config, visiteur, expiresAt, mercure, track(type, payload), onConfigChange(callback) }`,
     *          ou null si aucun jeton n'est présent (mode autonome / développement)
     * @throws {NotFoundError} Si le jeton est inconnu (404)
     * @throws {GoneError} Si le jeton a expiré (410)
     * @throws {NetworkError} En cas d'erreur réseau
     *
     * @example
     * const ctx = await api.launch();
     * if (ctx) {
     *     console.log('Parcours :', ctx.parcours?.libelle, 'config :', ctx.config);
     *     await ctx.track('jeu.termine', { score: 8, total: 10 });
     *     // Mises à jour de configuration en direct (Mercure) ; no-op si ctx.mercure est null
     *     const unsubscribe = ctx.onConfigChange(config => console.log('Nouvelle config', config));
     * } else {
     *     // Pas de ?nv= : utiliser la configuration par défaut
     * }
     */
    async launch(token) {
        // Les événements portent le jeton du joueur connecté dans cette page (gains jamais crédités à un autre)
        try {
            this.contexte = await this.launches.resolve(token, {
                jetonJoueur: () => this.auth.joueurCourant?.token ?? null,
                reglages: this.configuration.reglagesGardes(), // partie où le joueur revient peut-être (#821)
                suivre: (remettre) => this.configuration.suivre(remettre),
            });
            this.configuration.noterLancement(this.contexte);
        } catch (erreur) {
            this.relance.surErreur(erreur);
            throw erreur;
        }
        this.relance.retenir();
        this.poste.surLancement(); // écran du musée : badges, inactivité, rien du joueur dans le navigateur
        this.rfid.actualiserSimulateur(); // « Aperçu » de l'admin : badges simulés
        if (this.contexte) {
            // Chaque événement de la partie compte comme activité du joueur : sa session est prolongée
            const track = this.contexte.track;
            this.contexte.track = async (type, payload) => {
                const result = await track(type, payload);
                this.auth.entretenir();
                return result;
            };
        }
        return this.contexte;
    }

    /**
     * Indique si la page courante a été lancée avec un jeton `?nv=`.
     *
     * @param {string} [search=window.location.search] - Query string à analyser
     * @returns {string|null} Le jeton, ou null
     *
     * @example
     * if (NavinumAPI.getLaunchToken()) { ... }
     */
    static getLaunchToken(search) {
        return LaunchAPI.getTokenFromUrl(search);
    }

    /**
     * Ajoute un intercepteur de requête
     * @param {Function} callback - Fonction appelée avant chaque requête
     */
    addRequestInterceptor(callback) {
        this.client.addRequestInterceptor(callback);
    }

    /**
     * Ajoute un intercepteur de réponse
     * @param {Function} callback - Fonction appelée après chaque réponse
     */
    addResponseInterceptor(callback) {
        this.client.addResponseInterceptor(callback);
    }

    /**
     * Active/désactive le mode debug
     * @param {boolean} enabled
     */
    setDebug(enabled) {
        this.config.debug = enabled;
    }

    /**
     * Modifie le baseURL
     * @param {string} url
     */
    setBaseURL(url) {
        this.config.baseURL = url;
    }
}

// Attacher les erreurs à la classe NavinumAPI pour accès facile
NavinumAPI.NavinumAPIError = NavinumAPIError;
NavinumAPI.NetworkError = NetworkError;
NavinumAPI.ValidationError = ValidationError;
NavinumAPI.UnauthorizedError = UnauthorizedError;
NavinumAPI.NotFoundError = NotFoundError;
NavinumAPI.GoneError = GoneError;
NavinumAPI.LAUNCH_TOKEN_PARAM = LAUNCH_TOKEN_PARAM;
NavinumAPI.ServerError = ServerError;
NavinumAPI.erreurs = erreurs;
NavinumAPI.Erreurs = Erreurs;
NavinumAPI.Auth = Auth;
NavinumAPI.Ressources = Ressources;
NavinumAPI.Gamification = Gamification;
NavinumAPI.Multijoueur = Multijoueur;
NavinumAPI.Partie = Partie;
/** Briques d'équipe (#369) : écran selon l'étape, arbitre, vote d'équipe (fonctions pures, aussi hors ligne). */
NavinumAPI.equipe = equipe;
/** Avatar dessiné (#404) : `NavinumAPI.avatar.dessiner(reglages, { nom, taille })`, sans instance. */
NavinumAPI.avatar = avatar;
/** Commandes (#427) : `NavinumAPI.commandes.directionCardinale(d)`, sans instance ; la classe sert aux tests. */
NavinumAPI.commandes = commandes;
NavinumAPI.Commandes = Commandes;
/** Accessibilité (#454) : `NavinumAPI.accessibilite.annoncer(texte)`, `pieger(panneau)`, sans instance. */
NavinumAPI.accessibilite = accessibilite;
/** Boutons « en cours » (#689) : `NavinumAPI.boutons.occuper(bouton, action, { texte })`, sans instance. */
NavinumAPI.boutons = boutons;
/** Score arcade (#427) : `NavinumAPI.arcade.formaterScore(480)`, sans instance. */
NavinumAPI.arcade = arcade;
NavinumAPI.CompteurArcade = CompteurArcade;
NavinumAPI.Positions = Positions;
/** Entrée en partie (#426) : `api.multijoueur.entree(partie)` ; la classe sert aux tests et aux rendus personnalisés. */
NavinumAPI.Entree = Entree;
/** Invitations nominatives reçues (#426) : `api.multijoueur.invitations`. */
NavinumAPI.Invitations = Invitations;
/** Parties ouvertes aux autres visiteurs (#499) : `api.multijoueur.ouvertes` ; la classe sert aux tests. */
NavinumAPI.PartiesOuvertes = PartiesOuvertes;
/** Panneau « Rejouer avec d'autres » (#499) : `api.multijoueur.rejouerAvecDautres(options)`. */
NavinumAPI.Rejouer = Rejouer;
/** Coins Navinum (#427, autrefois bandeau #150) : `api.bandeau` ; la classe sert aux tests et aux rendus personnalisés. */
NavinumAPI.Bandeau = Bandeau;
NavinumAPI.PleinEcran = PleinEcran;
NavinumAPI.Editeur = Editeur;
NavinumAPI.Apercu = Apercu;
/** Logique des ressources (#217) : contexte de lancement, collections paginées, configuration (servent aux tests). */
NavinumAPI.Lancement = Lancement;
NavinumAPI.Collections = Collections;
NavinumAPI.Configuration = Configuration;
/** Niveaux de difficulté (#572) : `api.difficultes` ; la classe sert aux tests. */
NavinumAPI.Difficultes = Difficultes;
/** Textes mis en forme (#578) : `api.texte` ; la classe sert aux tests. */
NavinumAPI.TexteMisEnForme = TexteMisEnForme;
/** Écrans déjà vus (#579) : `api.dejaVu` ; la classe sert aux tests. */
NavinumAPI.DejaVu = DejaVu;
NavinumAPI.Voix = Voix;
/** Badges (#5, #619) : `api.rfid` ; la classe sert aux tests. */
NavinumAPI.Rfid = Rfid;
/** Écran du musée (#5) : `api.poste` ; la classe sert aux tests. */
NavinumAPI.Poste = Poste;
NavinumAPI.PosteDeJeu = PosteDeJeu;
/** Remontée des incidents (#546) : `api.incidents` ; la classe sert aux tests. */
NavinumAPI.Incidents = Incidents;
/** Version de la librairie (posée au build depuis `package.json`). */
NavinumAPI.VERSION = typeof __NAVINUM_API_VERSION__ !== 'undefined' ? __NAVINUM_API_VERSION__ : null; // eslint-disable-line no-undef
/** Couche React facultative : `const { usePartie } = NavinumAPI.creerHooksReact(React)`. */
NavinumAPI.creerHooksReact = creerHooks;

// Export des erreurs pour utilisation externe
export {
    NavinumAPIError,
    NetworkError,
    ValidationError,
    UnauthorizedError,
    NotFoundError,
    GoneError,
    ServerError,
    LaunchAPI,
    Erreurs,
    erreurs,
    CODES,
    ACTIONS,
    Auth,
    Gamification,
    Multijoueur,
    Partie,
    equipe,
    avatar,
    commandes,
    Commandes,
    accessibilite,
    boutons,
    arcade,
    CompteurArcade,
    Positions,
    Entree,
    Invitations,
    Theme,
    Bandeau,
    Configuration,
    Difficultes,
    TexteMisEnForme,
    Lancement,
    Collections,
    Memoire,
    DejaVu,
    Ressources,
    PleinEcran,
    Editeur,
    Apercu,
    Voix,
    MessagesVocaux,
    Rfid,
    Poste,
    PosteDeJeu,
    Incidents,
    Portail,
    Presence,
    creerHooks
};

// Export par défaut
export default NavinumAPI;
