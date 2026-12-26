import { ValidationError, UnauthorizedError } from '../../core/Errors.js';
import { erreurs } from '../erreurs/Erreurs.js';
import { ModeInvite } from './ModeInvite.js';
import { Stockage, PARTIE_STORAGE_KEY } from './Stockage.js';
import { ModeCompte } from './ModeCompte.js';
import { ModeOAuth } from './ModeOAuth.js';
import { Session } from './Session.js';

/** Clé de session : changement de joueur demandé (« Ce n'est pas moi »), lue au prochain `exigerJoueur()`. */
const CHANGER_JOUEUR = 'navinum.changerJoueur';

/**
 * Clé de session : heure du dernier envoi vers la connexion du portail par `exigerJoueur()` (#173). Revenir sans
 * joueur peu après signifie que le portail n'a pas pu le remettre : on s'arrête au lieu de boucler.
 */
const CONNEXION_DEMANDEE = 'navinum.connexionDemandee';
/** Délai pendant lequel un retour sans joueur est considéré comme l'échec de la remise (ms). */
const DELAI_RETOUR_CONNEXION = 5 * 60 * 1000;

/**
 * Clé de session : la page est partie vers la connexion du portail (#677). Au retour, le joueur remis par le lancement passe avant
 * celui gardé ici : un invité devenu un compte ne doit pas revenir en invité.
 */
const RETOUR_CONNEXION = 'navinum.retourConnexion';

/** Revient-on de la connexion du portail ? Lu une seule fois. */
function retourDeConnexion() {
    try {
        const retour = globalThis.sessionStorage?.getItem(RETOUR_CONNEXION) === '1';
        if (retour) globalThis.sessionStorage.removeItem(RETOUR_CONNEXION);
        return retour;
    } catch (e) { return false; }
}

/** Un changement de joueur est-il demandé (sans consommer la demande) ? */
function changementDemande() {
    try { return globalThis.sessionStorage?.getItem(CHANGER_JOUEUR) === '1'; } catch (e) { return false; }
}

/**
 * Joueur connecté : profil public et jeton visiteur.
 * @typedef {Object} Joueur
 * @property {string} id - UUID du visiteur
 * @property {string} pseudo - Pseudo affiché
 * @property {boolean} anonyme - true pour un visiteur invité (sans compte)
 * @property {string} token - Jeton visiteur Bearer (`nvv2.…`), valable 30 min, prolongé par l'activité (12 h au plus)
 * @property {string} expiresAt - Expiration du jeton (ISO-8601)
 * @property {string} mode - Mode de connexion utilisé (`invite`, …)
 * @property {?ReglagesAvatar} [avatarReglages] - Réglages de son avatar dessiné (#404), null s'il n'a rien personnalisé :
 *           `NavinumAPI.avatar.dessiner(joueur.avatarReglages, { nom: joueur.pseudo })`
 */

/**
 * @interne
 * Mode de connexion branchable (invité, compte en ligne, OAuth, badge RFID…). Tous délivrent le même jeton
 * visiteur Bearer (`nvv2.…`) : l'interactif ne voit aucune différence.
 *
 * @typedef {Object} ModeConnexion
 * @property {function(Object, NavinumAPI): Promise<Joueur>} connecter - Reçoit les options de
 *           {@link Auth#connecter} ; rend au minimum `{ id, pseudo, token }`
 * @property {function(Joueur, {memoriser: boolean}, NavinumAPI): Promise<Joueur>} [entretenir] - Prolonge la
 *           session sur activité (facultatif : sinon, la session n'est pas prolongée)
 * @property {function(Joueur, NavinumAPI): Promise<void>} [deconnecter] - Révoque la session côté serveur
 *           (facultatif : par défaut, révocation du jeton visiteur, `POST /api/visiteur/deconnexion`)
 */

/**
 * Module d'authentification des joueurs, partagé par tous les interactifs.
 *
 * Une seule API quel que soit le mode : `await api.auth.connecter({ mode, … })` rend un joueur et
 * son **jeton visiteur** (`nvv2.…`). Si l'interactif a été lancé par Navinum (`api.launch()`), la
 * partie est rattachée automatiquement au joueur : ses événements alimentent son parcours et sa
 * gamification.
 *
 * Session : **30 minutes d'inactivité**, **12 heures au plus**. La librairie prolonge le jeton à chaque
 * activité (événements de la partie). Expirée pendant le jeu, elle est reprise en silence sur le même appareil au premier
 * appel (0.106.0, voir {@link Auth#surSessionPerdue} si elle ne peut plus l'être). Après expiration, `connecter()` avec le même pseudo sur le même appareil
 * retrouve le même profil (XP, médailles). En **mode borne** (`memoriser: false`), rien n'est conservé sur
 * l'appareil : appeler `deconnecter()` en fin de partie.
 *
 * **Pour un interactif**, l'authentification est une boîte noire : `exigerJoueur()` (joueur venu du portail) ou
 * `connecter({ pseudo })` (pseudo saisi sur une borne) rend le joueur, et c'est tout. Comment il s'est connecté au
 * portail (invité, compte e-mail, Google…, badge) ne change rien pour le jeu : tous les modes délivrent le même
 * joueur et le même jeton. Les modes de connexion et la gestion du compte sont l'affaire du portail Navinum
 * (`docs/projet/visiteurs.md`).
 *
 * @class
 * @example
 * const ctx = await api.launch();                 // facultatif
 * const joueur = await api.auth.connecter({ pseudo: 'Léa' });   // mode « invite » par défaut
 * console.log(joueur.pseudo, joueur.anonyme);
 * api.auth.onChange(j => afficherProfil(j));      // connexion / déconnexion
 * api.auth.oublier();                            // « ce n’est pas moi » (déconnecter() : révoque aussi)
 */
export class Auth {
    /**
     * @param {NavinumAPI} api - Instance de la librairie
     * @param {Object} [options] - Voir {@link Session}
     */
    constructor(api, options = {}) {
        this.api = api;
        this.fournisseurs = new Map();
        this.ecouteurs = [];
        /** Joueur conservé sur l'appareil. */
        this.stockage = new Stockage(api.config);
        /** Mode « invité » (pseudo seul) : première implémentation du contrat {@link ModeConnexion}. */
        this.modeInvite = new ModeInvite(api.visiteurs, this.stockage);
        this.ajouterMode('invite', {
            connecter: async ({ pseudo, memoriser }) => ({ ...(await this.modeInvite.connecter({ pseudo, memoriser })) }),
            entretenir: (joueur, { memoriser }) => this.modeInvite.entretenir(joueur, { memoriser }),
        });
        /** Mode « compte » (e-mail + mot de passe). */
        this.modeCompte = new ModeCompte(api.visiteurs, this.stockage);
        this.ajouterMode('compte', {
            connecter: (options) => this.modeCompte.connecter(options),
            // Même renouvellement que l'invité ; le joueur conservé garde son mode `compte`
            entretenir: (joueur, { memoriser }) => this.modeInvite.entretenir({ ...joueur, mode: 'compte' }, { memoriser }),
        });
        /** Mode « oauth » (Google, Microsoft, Facebook…). */
        this.modeOAuth = new ModeOAuth(api.visiteurs, this.stockage);
        this.ajouterMode('oauth', {
            connecter: (options) => this.modeOAuth.connecter(options, options.invite ?? this.joueurCourant, Boolean(options.invite)),
            entretenir: (joueur, { memoriser }) => this.modeInvite.entretenir({ ...joueur, mode: 'oauth' }, { memoriser }),
        });
        /** Reprise silencieuse d'une session expirée (#671). @private */
        this.session = new Session(api, this, options);
    }

    /**
     * Garder le joueur sur cet appareil ? Jamais sur un écran du musée (#5), quoi que demande la page.
     * @type {boolean|undefined}
     */
    get memoriser() {
        return this.api.poste?.actif ? false : this.conserver;
    }

    set memoriser(valeur) {
        this.conserver = valeur;
    }

    /**
     * Modes de connexion utilisables maintenant. `rfid` (badge) : seulement sur un écran enregistré du musée ({@link Poste}).
     * @returns {string[]}
     *
     * @example
     * if (api.auth.modes().includes('rfid')) afficherBoutonBadge();
     * @interne Réservé au portail et au fonctionnement de Navinum : un interactif reçoit le joueur par `exigerJoueur()` / `connecter()`, quel que soit son mode de connexion.
     */
    modes() {
        return [...this.fournisseurs.keys()];
    }

    /**
     * Ajoute (ou remplace) un mode de connexion.
     *
     * @param {string} nom - Nom du mode
     * @param {ModeConnexion|function(Object, NavinumAPI): Promise<Joueur>} mode - Objet `{ connecter, entretenir?,
     *        deconnecter? }`, ou simplement la fonction `connecter`
     *
     * @example
     * api.auth.ajouterMode('rfid', {
     *     connecter: async ({ badge }, api) => echangerBadgeContreJeton(badge),
     *     entretenir: async (joueur) => prolonger(joueur),
     * });
     * @interne Réservé au portail et au fonctionnement de Navinum : un interactif reçoit le joueur par `exigerJoueur()` / `connecter()`, quel que soit son mode de connexion.
     */
    ajouterMode(nom, mode) {
        const contrat = typeof mode === 'function' ? { connecter: mode } : mode;
        if (!nom || !contrat || typeof contrat.connecter !== 'function') {
            throw new ValidationError('Mode de connexion invalide', { mode: 'requis' });
        }
        this.fournisseurs.set(nom, contrat);
    }

    /**
     * Connecte le joueur et, si l'interactif a été lancé par Navinum, lui rattache la partie.
     *
     * @param {Object} [options={}]
     * @param {string} [options.mode='invite'] - Mode de connexion
     * @param {string} [options.pseudo] - Pseudo (mode `invite`, 2 à 40 caractères)
     * @param {boolean} [options.memoriser=true] - false (borne partagée) : rien n'est conservé sur l'appareil
     * @param {LaunchContext|null} [options.lancement] - Contexte de lancement ; à défaut, le dernier
     *        résolu par `api.launch()`
     * @param {Joueur} [options.invite] - Mode `oauth` : invité remis par un jeu ({@link Auth#inviteDuLancement}), transmis à la place du
     *        joueur de cette page. Il devient le compte, sauf si le fournisseur mène à un compte existant
     * @returns {Promise<Joueur>}
     * @throws {ValidationError} Pseudo invalide
     * @throws {NavinumAPIError} code `MODE_INDISPONIBLE` pour un mode pas encore disponible
     * @throws {NetworkError} API injoignable (et aucun visiteur conservé pour ce pseudo)
     *
     * @example
     * try {
     *     const joueur = await api.auth.connecter({ pseudo: saisie });
     * } catch (err) {
     *     afficher(NavinumAPI.erreurs.decrire(err).message);
     * }
     */
    async connecter(options = {}) {
        const mode = options.mode || 'invite';
        const contrat = this.fournisseurs.get(mode);
        if (!contrat) {
            throw erreurs.creer('MODE_INDISPONIBLE', mode === 'rfid'
                ? 'La connexion par badge n’est disponible que sur un écran du musée.'
                : `Mode de connexion inconnu : « ${mode} ».`);
        }

        const joueur = { ...(await contrat.connecter(options, this.api)), mode };
        this.memoriser = options.memoriser !== false;
        if (!joueur.token) {
            throw new ValidationError('Le mode de connexion n’a pas fourni de jeton visiteur', { token: 'requis' });
        }
        return this.ouvrir(joueur, options);
    }

    /**
     * Fournisseurs OAuth activés sur ce Navinum, pour n'afficher que les boutons utiles.
     * @returns {Promise<Array<{nom: string, libelle: string}>>}
     *
     * @example
     * for (const f of await api.auth.fournisseursOAuth()) ajouterBouton(`Continuer avec ${f.libelle}`,
     *     () => api.auth.connecter({ mode: 'oauth', fournisseur: f.nom }));
     * @interne Réservé au portail et au fonctionnement de Navinum : un interactif reçoit le joueur par `exigerJoueur()` / `connecter()`, quel que soit son mode de connexion.
     */
    async fournisseursOAuth() {
        return this.api.visiteurs.fournisseursOAuth();
    }

    /**
     * À appeler au chargement de la page (après `api.launch()`) : termine une connexion OAuth au retour du
     * fournisseur et rattache la partie lancée. Rend null s'il n'y a pas de connexion en cours.
     *
     * @returns {Promise<Joueur|null>}
     * @throws {NavinumAPIError} `CONNEXION_ANNULEE` (refus chez le fournisseur), `CONNEXION_INTERROMPUE` (connexion
     *   refusée au retour : commencée dans un autre navigateur, déjà terminée ou expirée), `NON_IDENTIFIE` (code expiré)
     *
     * @example
     * await api.launch();
     * const joueur = await api.auth.retourConnexion(); // null : pas de retour de connexion
     * @interne Réservé au portail et au fonctionnement de Navinum : un interactif reçoit le joueur par `exigerJoueur()` / `connecter()`, quel que soit son mode de connexion.
     */
    async retourConnexion() {
        const resultat = await this.modeOAuth.terminer();
        if (!resultat) {
            return null;
        }
        this.memoriser = resultat.memoriser;
        return this.ouvrir(resultat.joueur, {});
    }

    /**
     * Crée un compte (e-mail + mot de passe). Si un **invité** est connecté, c'est lui qui devient un compte :
     * il garde ses XP, médailles et historique. Le joueur est ensuite connecté (mode `compte`).
     *
     * @param {Object} options
     * @param {string} options.email - Adresse e-mail (jamais visible dans le profil public)
     * @param {string} options.motDePasse - 8 caractères au moins
     * @param {string} [options.pseudo] - Pseudo affiché (par défaut : celui de l'invité)
     * @param {boolean} options.conditions - Conditions d'utilisation acceptées (obligatoire, case non cochée par défaut)
     * @param {boolean} [options.newsletter=false] - Consentement explicite à la newsletter (plutôt dans « Mon profil »)
     * @param {boolean} [options.memoriser=true]
     * @param {Joueur} [options.invite] - Invité remis par un jeu ({@link Auth#inviteDuLancement}) : il devient le compte, à la place du
     *        joueur de cette page, et ses autres sessions sont fermées
     * @returns {Promise<Joueur>}
     * @throws {NavinumAPIError} `VALIDATION`, `EMAIL_DEJA_UTILISE`, `TROP_DE_TENTATIVES`, `NON_IDENTIFIE` (invité remis trop ancien)
     *
     * @example
     * const joueur = await api.auth.creerCompte({ email, motDePasse, pseudo, conditions: caseConditions.checked });
     * @interne Réservé au portail et au fonctionnement de Navinum : un interactif reçoit le joueur par `exigerJoueur()` / `connecter()`, quel que soit son mode de connexion.
     */
    async creerCompte(options = {}) {
        const joueur = { ...(await this.modeCompte.creerCompte(options, options.invite ?? this.joueurCourant, Boolean(options.invite))), mode: 'compte' };
        this.memoriser = options.memoriser !== false;
        return this.ouvrir(joueur, options);
    }

    /**
     * « Mot de passe oublié » : Navinum envoie à l'adresse un lien (valable 1 h, une seule fois) vers sa page de
     * nouveau mot de passe. La réponse est la même que le compte existe ou non : afficher un message neutre.
     *
     * @param {string} email
     * @param {Object} [options]
     * @param {string} [options.retour] - Chemin de ce site où revenir une fois reconnecté (ex. l'interactif)
     * @returns {Promise<{message: string}>}
     * @throws {NavinumAPIError} `VALIDATION`, `TROP_DE_TENTATIVES`
     *
     * @example
     * const { message } = await api.auth.motDePasseOublie(champEmail.value, { retour: location.pathname + location.search });
     * zoneInfo.textContent = message; // « Si un compte existe avec cette adresse, un e-mail vient de lui être envoyé. »
     * @interne Réservé au portail et au fonctionnement de Navinum : un interactif reçoit le joueur par `exigerJoueur()` / `connecter()`, quel que soit son mode de connexion.
     */
    async motDePasseOublie(email, { retour } = {}) {
        return this.api.visiteurs.motDePasseOublie(String(email || '').trim(), retour);
    }

    /**
     * Nouveau mot de passe depuis un interactif qui gère lui-même la page du lien (sinon, la page de Navinum
     * s'en charge). Toutes les sessions du compte sont révoquées : le joueur se reconnecte ensuite.
     *
     * @param {string} jeton - Jeton du lien reçu par e-mail
     * @param {string} motDePasse - 8 caractères au moins
     * @returns {Promise<{message: string}>}
     * @throws {NavinumAPIError} `LIEN_COMPTE_INVALIDE`, `VALIDATION`
     * @interne Réservé au portail et au fonctionnement de Navinum : un interactif reçoit le joueur par `exigerJoueur()` / `connecter()`, quel que soit son mode de connexion.
     */
    async reinitialiserMotDePasse(jeton, motDePasse) {
        return this.api.visiteurs.reinitialiserMotDePasse(jeton, motDePasse);
    }

    /**
     * Renvoie l'e-mail de vérification de l'adresse du compte connecté (un lien part déjà à l'inscription et à la
     * connexion d'un compte non vérifié ; 3 e-mails par 24 h au plus).
     *
     * @returns {Promise<{emailVerifie: boolean, envoye: boolean}>}
     * @throws {NavinumAPIError} `NON_IDENTIFIE` sans compte connecté
     * @interne Réservé au portail et au fonctionnement de Navinum : un interactif reçoit le joueur par `exigerJoueur()` / `connecter()`, quel que soit son mode de connexion.
     */
    async renvoyerVerification() {
        const joueur = this.joueurCourant;
        if (!joueur || joueur.mode !== 'compte' || !joueur.token) {
            throw erreurs.creer('NON_IDENTIFIE', 'Connecte-toi à ton compte.');
        }
        return this.api.visiteurs.renvoyerVerification(joueur.token);
    }

    /**
     * Reprend le joueur conservé sur cet appareil, quel que soit son mode (invité, compte, OAuth) : session encore
     * valide, sinon reprise par le secret d'appareil (même profil) ; à défaut, le joueur remis par le lancement (interactif
     * servi sur son sous-domaine, #118). Rattache aussi la partie lancée (`?nv=`).
     * Sur un écran enregistré du musée, rien n'est conservé : le serveur dit qui joue.
     * De retour de la connexion du portail, le joueur qui s'y est connecté l'emporte sur celui de l'appareil (#677) ; s'il y a
     * renoncé, le joueur de l'appareil est revérifié auprès du serveur.
     *
     * @param {Object} [options]
     * @param {Object} [options.lancement] - Contexte de lancement (par défaut celui de `api.launch()`)
     * @returns {Promise<Joueur|null>} le joueur, ou null s'il n'y en a pas (ou plus : appareil révoqué)
     *
     * @example
     * const joueur = await api.auth.reprendre();   // null : proposer la connexion
     */
    async reprendre(options = {}) {
        // Après « Ce n'est pas moi », le joueur du lancement n'est jamais repris : c'est un autre joueur qui arrive
        const surPoste = this.api.poste?.actif;
        const garde = surPoste ? await this.api.poste.joueur() : this.stockage.lire();
        const lancement = options.lancement !== undefined ? options.lancement : this.api.contexte;
        const retour = Boolean(!surPoste && garde && lancement && retourDeConnexion());
        const remis = retour ? await this.joueurDuLancement(options) : null;
        const conserve = remis ?? garde ?? (!surPoste && changementDemande() ? null : await this.joueurDuLancement(options));
        if (!conserve || !conserve.pseudo) return null;
        let joueur = conserve;
        const valable = Boolean(conserve.token) && !ModeInvite.expire(conserve);
        if (!valable || (retour && !remis && conserve.appareil)) {
            if (!conserve.appareil) return null;
            try {
                const res = await this.api.visiteurs.reprendre({ pseudo: conserve.pseudo, appareil: conserve.appareil });
                joueur = { ...conserve, ...res.visiteur, token: res.token, expiresAt: res.expiresAt };
                this.stockage.ecrire(joueur);
            } catch (error) {
                if (error instanceof UnauthorizedError) {
                    this.stockage.effacer();
                    return null;
                }
                if (!valable) throw error; // simple vérification au retour de la connexion : le joueur reste utilisable
            }
        }
        this.memoriser = true;
        return this.ouvrir({ mode: 'invite', ...joueur }, options);
    }

    /**
     * Joueur en place sur l'écran du musée d'où le jeu est ouvert (#5) : venu par badge, compte ou pseudo, déjà choisi sur le
     * portail. À appeler au démarrage d'un jeu en mode borne, avant de demander un nom.
     *
     * Ce joueur n'est **pas à déconnecter** en fin de partie : lui proposer « Rejouer » et « Terminer » (`api.poste.terminer()`).
     *
     * @returns {Promise<Joueur|null>} null : pas d'écran du musée, ou personne ; demander le nom (`connecter({ pseudo, memoriser: false })`)
     *
     * @example
     * const joueur = await api.auth.joueurDeBorne();
     * if (config.modeBorne && !joueur) return demanderLeNom();
     */
    async joueurDeBorne() {
        if (!this.api.poste?.actif) return null;
        try {
            return await this.reprendre();
        } catch (error) {
            this.api.config.log('Joueur de l’écran du musée non repris', error);
            return null;
        }
    }

    /**
     * Joueur remis par le lancement (#118) : un interactif servi sur le sous-domaine des interactifs ne voit pas le
     * joueur conservé sur le site Navinum ; le serveur le lui remet une fois après un lancement depuis le portail
     * (ou après la connexion). Il est alors conservé sur cet appareil. Jamais bloquant.
     * @param {Object} [options]
     * @returns {Promise<Joueur|null>}
     * @private
     */
    async joueurDuLancement(options = {}) {
        const lancement = options.lancement !== undefined ? options.lancement : this.api.contexte;
        if (!lancement?.visiteur || typeof lancement.recupererJoueur !== 'function') return null;
        try {
            const joueur = await this.recuperer(lancement);
            this.stockage.ecrire(joueur);
            return joueur;
        } catch (error) {
            this.api.config?.log?.('Joueur du lancement non remis', error);
            return null;
        }
    }

    /** @private */
    async recuperer(lancement) {
        const res = await lancement.recupererJoueur();
        return {
            ...res.visiteur,
            token: res.token,
            expiresAt: res.expiresAt,
            appareil: res.appareil,
            mode: res.visiteur?.anonyme === false ? 'compte' : 'invite',
        };
    }

    /**
     * Invité du jeu d'où l'on vient (#677, {@link Auth#allerCreerCompte}), remis une seule fois par le lancement : pour
     * `creerCompte({ invite })` ou `connecter({ mode: 'oauth', invite })`. Il ne devient pas le joueur de cette page et n'est pas gardé sur l'appareil.
     * @param {LaunchContext} [lancement] - Lancement du jeu (`api.launches.resolve(nv)`) ; par défaut celui de `api.launch()`
     * @returns {Promise<Joueur>}
     * @throws {NavinumAPIError} `NON_IDENTIFIE` : plus d'invité à remettre (délai passé, déjà remis)
     * @interne Réservé à l'écran de connexion du portail.
     */
    async inviteDuLancement(lancement = this.api.contexte) {
        const joueur = lancement ? await this.recuperer(lancement).catch((error) => {
            if (error instanceof UnauthorizedError) return null;
            throw error;
        }) : null;
        if (joueur?.anonyme !== true) throw erreurs.creer('NON_IDENTIFIE', 'Reviens au jeu, puis choisis de nouveau « Créer un compte ».');
        return joueur;
    }

    /**
     * Adresse de l'écran de connexion du portail Navinum, avec retour à `retour` une fois connecté.
     * @param {string} [retour] - Par défaut, la page courante
     * @param {Object} [options]
     * @param {boolean} [options.changer=false] - Changement de joueur : le portail déconnecte d'abord son propre joueur
     *        (il a sa propre session sur son site), pour que le joueur suivant ne le retrouve pas
     * @param {boolean|'compte'} [options.invite=false] - Invité du jeu, que le portail reçoit par le lancement (`?nv=` de `retour`) : `true`, il
     *        crée son compte (#677) ; `'compte'`, il en a déjà un (#688)
     * @returns {string}
     */
    urlConnexion(retour, { changer = false, invite = false } = {}) {
        const ici = typeof window !== 'undefined' ? window.location.href : '/';
        return `${String(this.api.config.baseURL).replace(/\/+$/, '')}/connexion?retour=${encodeURIComponent(retour || ici)}${changer ? '&changer=1' : ''}${invite ? `&invite=${invite === 'compte' ? 'compte' : 1}` : ''}`;
    }

    /**
     * Quitte le jeu pour l'écran de connexion du portail, qui ramène ensuite ici (« J'ai déjà un compte »). Pour un jeu qui
     * s'ouvre sans joueur ; un jeu qui en exige un appelle {@link Auth#exigerJoueur}. Au retour, `reprendre()` rend le joueur,
     * ou null si la personne a renoncé : rien n'est perdu, et on peut le redemander aussitôt.
     *
     * Garder d'abord ce qui a déjà été fait sans joueur : `api.memoire.mettreEnAttente(etat)`.
     *
     * **Invité** (#688) : sa mémoire du jeu est gardée le temps de l'aller-retour et proposée au compte ({@link Memoire#attente}) ; ses
     * points et ses médailles restent à l'invité, ce que dit l'écran du portail. S'il renonce, il revient en invité.
     *
     * @param {Object} [options]
     * @param {string} [options.retour] - Page où revenir (par défaut la page courante)
     * @param {'compte'|'creer'} [options.rubrique] - Partie de l'écran déjà dépliée : se connecter, ou créer un compte
     * @returns {Promise<void>|undefined} pour un invité, une promesse (rejetée sans réseau, la page n'est alors pas quittée)
     *
     * @example
     * boutonCompte.onclick = () => api.auth.allerSeConnecter({ rubrique: 'compte' });
     */
    allerSeConnecter({ retour, rubrique } = {}) {
        if (this.joueur()?.anonyme === true && !this.api.memoire?.partage()) return this.partirEnInvite(retour, 'compte');
        this.quitterSansJoueur(retour, rubrique);
        return undefined;
    }

    /** @private */
    quitterSansJoueur(retour, rubrique) {
        let changer = false;
        try {
            changer = globalThis.sessionStorage?.getItem(CHANGER_JOUEUR) === '1';
            if (changer) globalThis.sessionStorage.removeItem(CHANGER_JOUEUR);
        } catch (e) { /* stockage indisponible */ }
        this.partirVersConnexion(this.urlConnexion(retour, { changer }), rubrique);
    }

    /** @private */
    partirVersConnexion(adresse, rubrique) {
        if (typeof window === 'undefined' || !window.location) return;
        // Un joueur est gardé ici : au retour, il faudra savoir s'il a changé
        try { if (this.joueur()) globalThis.sessionStorage?.setItem(RETOUR_CONNEXION, '1'); } catch (e) { /* stockage indisponible */ }
        const ancre = rubrique === 'compte' || rubrique === 'creer' ? `#connexion-${rubrique}` : '';
        window.location.assign(adresse + ancre);
    }

    /**
     * Quitte le jeu pour créer un compte sur le portail, puis revient ici. Un **invité** garde tout : c'est lui qui devient le
     * compte (XP, médailles, mémoire du jeu). Au retour, `reprendre()` rend le compte, ou le même invité s'il a renoncé. S'il avait
     * déjà un compte, il le retrouve, et sa mémoire du jeu lui est proposée ({@link Memoire#attente}, #688). Sans joueur : comme
     * `allerSeConnecter({ rubrique: 'creer' })`.
     *
     * Déjà proposé par le panneau du profil ({@link Bandeau}).
     *
     * @param {Object} [options]
     * @param {string} [options.retour] - Page où revenir (par défaut la page courante)
     * @returns {Promise<void>}
     * @throws {NavinumAPIError} `RESEAU`, ou `NON_IDENTIFIE` si l'invité ne peut pas être transmis au portail : la page n'est pas quittée
     *
     * @example
     * await api.memoire.ecrire(etat);
     * await api.auth.allerCreerCompte();
     */
    async allerCreerCompte({ retour } = {}) {
        await this.partirEnInvite(retour, 'creer');
    }

    /** Vers la connexion du portail avec l'invité du jeu, s'il y en a un. @private */
    async partirEnInvite(retour, rubrique) {
        const joueur = await this.reprendre();
        if (joueur?.anonyme !== true) {
            this.quitterSansJoueur(retour, rubrique);
            return;
        }
        const depuis = retour || (typeof window !== 'undefined' && window.location ? window.location.href : '');
        const { contexte } = this.api;
        // Un lancement neuf (#681), à la même étape : c'est par lui que le portail reçoit l'invité
        const id = contexte?.interactif?.id ?? this.api.configuration?.manifest?.id;
        const ici = id ? await this.api.portail.lancerInteractif(id, { depuis, lancement: contexte?.token }) : null;
        if (!ici && rubrique === 'creer') throw erreurs.creer('NON_IDENTIFIE', 'Ouvre le jeu depuis le portail Navinum pour créer ton compte.');
        await this.api.memoire.garderPourLeCompte();
        // Sans lancement neuf, on peut toujours se connecter : il n'y a pas d'invité à transmettre
        this.partirVersConnexion(this.urlConnexion(ici ?? depuis, { invite: ici ? (rubrique === 'creer' || 'compte') : false }), rubrique);
    }

    /**
     * Annonce un changement de joueur pour le prochain passage par la connexion du portail ({@link Auth#exigerJoueur}),
     * même après un rechargement de la page (« Ce n'est pas moi » du bandeau). Sans stockage de session : sans effet.
     */
    changerJoueur() {
        try { globalThis.sessionStorage?.setItem(CHANGER_JOUEUR, '1'); } catch (e) { /* stockage indisponible */ }
    }

    /**
     * Joueur obligatoire : reprend le joueur de l'appareil, sinon envoie vers l'écran de connexion du portail, qui
     * ramène ensuite ici. À utiliser au chargement d'un interactif, **sauf sur une borne partagée** (le joueur y
     * saisit son pseudo sur place).
     *
     * @param {Object} [options]
     * @param {string} [options.retour] - Page où revenir après la connexion (par défaut la page courante)
     * @returns {Promise<Joueur>} le joueur ; sans joueur, la page est quittée (la promesse ne se résout pas)
     * @throws {NavinumAPIError} `NON_IDENTIFIE` si, de retour de la connexion, le joueur n'a toujours pas pu être remis :
     *         un seul aller-retour, jamais de boucle (#173). Afficher le message et proposer de passer par le portail.
     *
     * @example
     * const joueur = await api.auth.exigerJoueur();
     * afficher(`Tu joues en tant que ${joueur.pseudo}`);
     */
    async exigerJoueur({ retour } = {}) {
        const joueur = await this.reprendre();
        let demandee = null;
        try {
            demandee = Number(globalThis.sessionStorage?.getItem(CONNEXION_DEMANDEE)) || null;
            globalThis.sessionStorage?.removeItem(CONNEXION_DEMANDEE);
        } catch (e) { /* stockage indisponible */ }
        if (joueur) return joueur;
        if (demandee && Date.now() - demandee < DELAI_RETOUR_CONNEXION) {
            throw erreurs.creer('NON_IDENTIFIE',
                'Le joueur connecté au portail n’a pas pu être transmis au jeu. Ouvre-le depuis le portail Navinum.');
        }
        try { globalThis.sessionStorage?.setItem(CONNEXION_DEMANDEE, String(Date.now())); } catch (e) { /* stockage indisponible */ }
        this.quitterSansJoueur(retour);
        return new Promise(() => {});
    }

    /**
     * Profil du joueur connecté (« Mon profil », #91), ou null sans joueur.
     * @returns {Promise<ProfilVisiteur|null>}
     * @interne Réservé au portail et au fonctionnement de Navinum : un interactif reçoit le joueur par `exigerJoueur()` / `connecter()`, quel que soit son mode de connexion.
     */
    async profil() {
        const joueur = await this.reprendre();
        return joueur ? this.api.visiteurs.profil(joueur.token) : null;
    }

    /**
     * Genre indiqué par le joueur connecté dans son profil (#669), ou null : facultatif, il n'est souvent pas renseigné.
     * Prévoir toujours un rendu pour null, et ne jamais le demander pour jouer. Toujours null sans joueur, pour un
     * invité et pour un joueur venu par un badge (session sans accès au profil).
     *
     * Donnée privée : ne pas l'envoyer aux autres joueurs (état partagé, signaux) ni l'afficher. Relue à chaque appel,
     * jamais gardée sur l'appareil. Ne rejette pas : profil illisible (réseau) → null.
     *
     * @returns {Promise<'femme'|'homme'|null>}
     *
     * @example
     * const genre = await api.auth.genre();   // null : rendu par défaut
     */
    async genre() {
        try {
            const joueur = await this.reprendre();
            if (!joueur || joueur.portee === 'jeu') return null;
            const { genre } = await this.api.visiteurs.profil(joueur.token);
            return genre === 'femme' || genre === 'homme' ? genre : null;
        } catch (e) {
            this.api.config.log('Profil illisible : genre non renseigné', e);
            return null;
        }
    }

    /**
     * Modifie le profil du joueur connecté (seuls les champs fournis) ; le pseudo affiché est mis à jour.
     *
     * @param {{pseudo?: string, avatar?: ?string, avatarReglages?: ?ReglagesAvatar, prenom?: string, nom?: string,
     *          dateNaissance?: string, genre?: 'femme'|'homme'|'', codePostal?: string, ville?: string, newsletter?: boolean}} donnees - `avatarReglages` :
     *          réglages de l'avatar dessiné (#404, valeurs du catalogue seulement, `VALIDATION` sinon), null pour le retirer ; `genre` : '' pour l'effacer (#669)
     * @returns {Promise<ProfilVisiteur>}
     * @throws {NavinumAPIError} `VALIDATION`, `NON_IDENTIFIE`
     *
     * @example
     * await api.auth.modifierProfil({ avatar: 'etoile', newsletter: caseNewsletter.checked });
     * @interne Réservé au portail et au fonctionnement de Navinum : un interactif reçoit le joueur par `exigerJoueur()` / `connecter()`, quel que soit son mode de connexion.
     */
    async modifierProfil(donnees) {
        const joueur = await this.reprendre();
        if (!joueur) throw erreurs.creer('NON_IDENTIFIE', 'Connecte-toi pour modifier ton profil.');
        const profil = await this.api.visiteurs.modifierProfil(joueur.token, donnees);
        const reglages = profil.avatarReglages ?? null;
        if (profil.pseudo !== joueur.pseudo || profil.avatar !== joueur.avatar
            || JSON.stringify(reglages) !== JSON.stringify(joueur.avatarReglages ?? null)) {
            const misAJour = { ...joueur, pseudo: profil.pseudo, avatar: profil.avatar, avatarReglages: reglages };
            if (this.memoriser !== false) this.stockage.ecrire(misAJour);
            this.joueurCourant = misAJour;
            this.notifier(misAJour);
        }
        return profil;
    }

    /**
     * Reporte sur le joueur de cette page un profil déjà enregistré ailleurs (popin du profil ouverte depuis un jeu,
     * #542) : pseudo, avatar et réglages de l'avatar, sans appel réseau. Les écouteurs `onChange` sont prévenus (les
     * coins redessinent l'avatar). Ignoré sans joueur ou si les valeurs sont mal formées.
     *
     * @param {{pseudo: string, avatar?: ?string, avatarReglages?: ?ReglagesAvatar}} profil
     * @returns {Joueur|null} Le joueur mis à jour, ou null si rien n'a changé
     * @interne Réservé au fonctionnement de Navinum (coins) : un interactif n'a pas à l'appeler.
     */
    appliquerProfil(profil) {
        const joueur = this.joueur();
        if (!joueur || !profil || typeof profil.pseudo !== 'string' || !profil.pseudo.trim()) return null;
        const avatar = profil.avatar === undefined ? joueur.avatar ?? null : profil.avatar;
        const reglages = profil.avatarReglages === undefined ? joueur.avatarReglages ?? null : profil.avatarReglages;
        if ((avatar !== null && typeof avatar !== 'string')
            || (reglages !== null && (typeof reglages !== 'object' || Array.isArray(reglages)))) return null;
        if (profil.pseudo === joueur.pseudo && avatar === (joueur.avatar ?? null)
            && JSON.stringify(reglages) === JSON.stringify(joueur.avatarReglages ?? null)) return null;
        const misAJour = { ...joueur, pseudo: profil.pseudo, avatar, avatarReglages: reglages };
        if (this.memoriser !== false) this.stockage.ecrire(misAJour);
        this.joueurCourant = misAJour;
        this.notifier(misAJour);
        return misAJour;
    }

    /**
     * Données du joueur connecté (RGPD, #92), pour les télécharger.
     * @returns {Promise<Object>}
     * @throws {NavinumAPIError} `NON_IDENTIFIE`
     *
     * @example
     * const donnees = await api.auth.exporterDonnees();
     * const lien = URL.createObjectURL(new Blob([JSON.stringify(donnees, null, 2)], { type: 'application/json' }));
     * @interne Réservé au portail et au fonctionnement de Navinum : un interactif reçoit le joueur par `exigerJoueur()` / `connecter()`, quel que soit son mode de connexion.
     */
    async exporterDonnees() {
        const joueur = await this.reprendre();
        if (!joueur) throw erreurs.creer('NON_IDENTIFIE', 'Connecte-toi pour télécharger tes données.');
        return this.api.visiteurs.exporter(joueur.token);
    }

    /**
     * Supprime définitivement le compte du joueur connecté (données personnelles effacées), puis l'oublie sur
     * l'appareil. À n'appeler qu'après une confirmation explicite du visiteur.
     * @returns {Promise<void>}
     * @throws {NavinumAPIError} `NON_IDENTIFIE`
     * @interne Réservé au portail et au fonctionnement de Navinum : un interactif reçoit le joueur par `exigerJoueur()` / `connecter()`, quel que soit son mode de connexion.
     */
    async supprimerCompte() {
        const joueur = await this.reprendre();
        if (!joueur) throw erreurs.creer('NON_IDENTIFIE', 'Connecte-toi pour supprimer ton compte.');
        await this.api.visiteurs.supprimer(joueur.token);
        this.stockage.effacer();
        this.joueurCourant = null;
        this.notifier(null);
    }

    /**
     * Rattache la partie lancée au joueur (jamais bloquant) puis le déclare connecté.
     * @private
     * @interne Réservé au portail et au fonctionnement de Navinum : un interactif reçoit le joueur par `exigerJoueur()` / `connecter()`, quel que soit son mode de connexion.
     */
    async ouvrir(joueur, options) {
        const lancement = options.lancement !== undefined ? options.lancement : this.api.contexte;
        if (lancement && typeof lancement.identify === 'function') {
            try {
                const connu = await lancement.identify(joueur.token);
                joueur.rattache = true;
                // Devenu un compte ailleurs (portail, autre appareil) : ce jeu n'a plus à lui en proposer un
                if (connu?.anonyme === false && connu.id === joueur.id && joueur.anonyme === true) {
                    Object.assign(joueur, { anonyme: false, mode: 'compte' });
                    if (this.memoriser !== false) this.stockage.ecrire(joueur);
                }
            } catch (error) {
                // Jamais bloquant : le joueur reste connecté, la partie n'est simplement pas rattachée.
                // `motif` : code du module d'erreurs (ex. DEJA_RATTACHE : lien utilisé par un autre joueur
                // encore actif ; ses gains ne seront alors pas comptés).
                joueur.rattache = false;
                joueur.motif = erreurs.decrire(error).code;
                this.api.config.log('Rattachement de la partie impossible', error);
            }
        }

        this.session.remplacer(this.joueurCourant, joueur);
        this.joueurCourant = joueur;
        this.notifier(joueur);
        return joueur;
    }

    /**
     * Joueur connecté dans cette page, à défaut celui conservé sur l'appareil (sans appel réseau).
     * @returns {Joueur|null}
     *
     * @example
     * champPseudo.value = api.auth.joueur()?.pseudo ?? '';
     */
    joueur() {
        if (this.joueurCourant) return this.joueurCourant;
        const conserve = this.stockage.lire();
        return conserve ? { mode: 'invite', ...conserve } : null;
    }

    /**
     * Joueur donné par le serveur sur un écran du musée, ou null. Les écouteurs ne sont prévenus que si ce qu'ils montrent change.
     * @param {Joueur|null} joueur
     * @interne Réservé à {@link Poste}.
     */
    placer(joueur) {
        const montre = (j) => JSON.stringify(j && [j.id, j.pseudo, j.avatar ?? null, j.avatarReglages ?? null, j.portee]);
        const avant = montre(this.joueurCourant);
        this.joueurCourant = joueur;
        if (montre(joueur) !== avant) this.notifier(joueur);
    }

    /**
     * Déconnecte le joueur : sa session est révoquée côté serveur (jetons invalides immédiatement) et il est
     * oublié sur cet appareil. À appeler en fin de partie sur une borne partagée. Jamais bloquant.
     *
     * @returns {Promise<void>}
     */
    async deconnecter() {
        if (this.api.poste?.surPortail) {
            await this.api.poste.terminer();
            return;
        }
        const joueur = this.joueur();
        this.oublier();
        if (joueur && joueur.token) {
            const contrat = this.fournisseurs.get(joueur.mode);
            try {
                if (contrat && typeof contrat.deconnecter === 'function') {
                    await contrat.deconnecter(joueur, this.api);
                } else {
                    await this.api.visiteurs.deconnexion(joueur.token);
                }
            } catch (error) {
                this.api.config.log('Déconnexion côté serveur impossible', error);
            }
        }
    }

    /**
     * Oublie le joueur sur cet appareil sans le déconnecter côté serveur (« Ce n'est pas moi »). La partie multijoueur
     * gardée pour y revenir est oubliée avec lui (#532) : le joueur suivant arrive au menu du jeu. Ce qui attendait un joueur
     * ({@link Memoire#mettreEnAttente}) aussi.
     */
    oublier() {
        this.joueurCourant = null;
        this.stockage.effacer();
        this.api.memoire?.oublierAttente();
        new Stockage(this.api.config, PARTIE_STORAGE_KEY).effacer();
        this.notifier(null);
    }

    /**
     * Activité du joueur : prolonge sa session si elle expire bientôt. Appelé automatiquement à chaque
     * événement de la partie (`ctx.track()`). Jamais bloquant.
     *
     * @returns {Promise<Joueur|null>}
     * @interne Réservé au portail et au fonctionnement de Navinum : un interactif reçoit le joueur par `exigerJoueur()` / `connecter()`, quel que soit son mode de connexion.
     */
    async entretenir() {
        const joueur = this.joueurCourant;
        const contrat = joueur ? this.fournisseurs.get(joueur.mode) : null;
        if (!joueur || !joueur.token || !contrat || typeof contrat.entretenir !== 'function') {
            return joueur || null;
        }
        try {
            this.joueurCourant = { ...(await contrat.entretenir(joueur, { memoriser: this.memoriser !== false }, this.api)), mode: joueur.mode };
            this.session.remplacer(joueur, this.joueurCourant);
        } catch (error) {
            this.api.config.log('Prolongation de la session impossible', error);
        }
        return this.joueurCourant;
    }

    /**
     * Suit les connexions / déconnexions.
     * @param {function(Joueur|null): void} callback
     * @returns {function(): void} Fonction de désabonnement
     */
    onChange(callback) {
        this.ecouteurs.push(callback);
        return () => { this.ecouteurs = this.ecouteurs.filter(c => c !== callback); };
    }

    /**
     * Prévient le jeu quand la session du joueur a expiré et **ne peut plus être reprise** sur cet appareil (révoqué, compte
     * déconnecté partout…). Une session simplement expirée est reprise en silence : rien à faire. Jamais appelé sur un écran du
     * musée ni en mode borne, ni après une déconnexion ou « Ce n'est pas moi » dans cette page.
     *
     * La librairie affiche elle-même « Ta session a expiré », avec « Me reconnecter » (connexion du portail, puis retour au jeu ;
     * `avantConnexion` des coins est appelé avant de partir) et « Continuer la visite ». Il n'y a déjà plus de joueur
     * (`joueur()` : null, `onChange(null)`).
     *
     * @param {Object} rappels
     * @param {function(): void} [rappels.perdue] - Tout de suite, sous le panneau : garder ce qui peut l'être (`api.memoire.mettreEnAttente(etat)`)
     * @param {function(): void} [rappels.continuer] - « Continuer la visite » : quitter la partie en cours, qui n'a plus de joueur
     * @returns {function(): void} Fonction de désabonnement
     *
     * @example
     * api.auth.surSessionPerdue({
     *     perdue: () => api.memoire.mettreEnAttente(etat),
     *     continuer: () => partie.quitter(),
     * });
     */
    surSessionPerdue(rappels) {
        this.session.ecouteurs.push(rappels);
        return () => { this.session.ecouteurs = this.session.ecouteurs.filter((r) => r !== rappels); };
    }

    /** @private */
    notifier(joueur) {
        for (const ecouteur of this.ecouteurs) {
            try { ecouteur(joueur); } catch (e) { /* un écouteur ne casse pas la connexion */ }
        }
    }
}

export default Auth;
