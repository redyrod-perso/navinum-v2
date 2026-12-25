/**
 * Remontée des incidents (#546) : les erreurs de la librairie chez un joueur (appel à l'API refusé ou impossible,
 * écriture de l'état partagé, signal, connexion au hub temps réel) partent au serveur, qui les écrit dans le journal
 * `incidents` (fichier à part). Sur un téléphone, en partie réelle, la console du navigateur ne se lit jamais : ce
 * journal la remplace pour le diagnostic.
 *
 * - **Rien à faire dans un interactif** : la librairie remonte d'elle-même les erreurs de l'API (après les nouvelles
 *   tentatives, comme `api.onError`) et celles du temps réel. Un jeu peut signaler une erreur à lui :
 *   `api.incidents.signaler(erreur, { module: 'carte' })`.
 * - **Groupé** : un même incident (module, code, statut, requête, message) n'est envoyé qu'une fois par lot, avec son
 *   nombre d'occurrences, la première et la dernière date.
 * - **Borné** : {@link MAX_GROUPES} incidents différents en attente au plus (au-delà, seul leur nombre part,
 *   `perdus`), {@link PAR_ENVOI} par lot, un envoi toutes les {@link INTERVALLE_ENVOI} ms au plus (le premier
 *   {@link DELAI_PREMIER_ENVOI} ms après l'incident, pour grouper une rafale), tout de suite quand la page est cachée
 *   ou quittée (`keepalive` ; page cachée : pendant une partie) ; {@link MAX_ENVOIS} envois par page au plus ; pause de {@link PAUSE_APRES_REFUS} ms
 *   si le serveur limite le débit.
 * - **Situations normales jamais remontées** (#628) : requête ou connexion coupée parce que la page est quittée, débit
 *   autorisé dépassé (`TROP_DE_REQUETES`), et refus que l'appelant attend (option `attendus` d'un appel de `api.client`,
 *   ex. `SESSION_INTROUVABLE` quand on relance une partie finie). Les mêmes codes remontent partout ailleurs.
 * - **Pas de boucle** : l'envoi ne passe ni par les nouvelles tentatives ni par `api.onError` ; un envoi qui échoue ne
 *   crée jamais d'incident.
 * - **Joueurs identifiés seulement** : l'envoi porte le jeton visiteur du joueur (`api.auth.joueur()`) ; sans joueur
 *   identifié, les incidents attendent (bornés) qu'il le soit.
 * - **Sans donnée personnelle** : message court ({@link TAILLE_MESSAGE} caractères), adresses e-mail et jetons
 *   masqués ; appareil approximatif (type, système, navigateur), jamais l'agent utilisateur complet. Le serveur ne
 *   journalise pas le chemin de la requête, seulement le nom de sa route, et le visiteur sous une empreinte.
 * - **Désactivable** : `new NavinumAPI({ incidents: false })` : rien n'est gardé ni envoyé. Actif par défaut.
 * - Ne lève jamais d'exception et ne gêne jamais le jeu.
 *
 * Pendant une partie, chaque incident de l'API ou du jeu est aussi noté dans le journal temps réel (`incident`, voir
 * {@link module:tempsReel/Journal}) : la chronologie de la partie le montre à sa place (les erreurs du hub y sont
 * déjà, `connexion.erreur`, `jeton.refuse`).
 *
 * @module incidents/Incidents
 */

import { erreurs } from '../erreurs/Erreurs.js';

/** Délai minimal entre deux envois (ms). */
export const INTERVALLE_ENVOI = 30000;
/** Attente avant le premier envoi après un incident (ms) : une rafale part en un seul lot. */
export const DELAI_PREMIER_ENVOI = 5000;
/** Incidents différents gardés au plus en attente d'envoi. */
export const MAX_GROUPES = 30;
/** Incidents par envoi (limite du serveur). */
export const PAR_ENVOI = 20;
/** Envois au plus par page ouverte. */
export const MAX_ENVOIS = 40;
/** Pause des envois après un refus de débit du serveur (ms). */
export const PAUSE_APRES_REFUS = 300000;
/** Longueur maximale du message d'un incident (caractères). */
export const TAILLE_MESSAGE = 200;
/** Code d'un incident : majuscules, chiffres, « _ » (ex. `RESEAU`, `CARTE_INDISPONIBLE`). */
export const MOTIF_CODE = /^[A-Z][A-Z0-9_]{1,47}$/;
/** Module d'un incident signalé par un jeu : minuscules, chiffres, « . », « _ », « - », 32 caractères au plus. */
export const MOTIF_MODULE = /^[a-z][a-z0-9._-]{0,31}$/;
/**
 * Attente avant de retenir une coupure du réseau (ms, #628). Firefox coupe les requêtes en cours dès le clic sur un lien,
 * bien avant `pagehide` : si la page est quittée d'ici là, ce n'était pas une panne.
 */
export const DELAI_DEPART = 3000;
/** Page revenue du cache du navigateur : temps pendant lequel une coupure vient encore du départ (ms, #628). */
export const DELAI_RETOUR_PAGE = 2000;
/**
 * Codes de l'API jamais remontés : refus attendus d'une saisie du joueur ou débit dépassé, pas des pannes.
 * `api.incidents.ignorer(code…)` en ajoute.
 */
export const CODES_IGNORES = Object.freeze(['IDENTIFIANTS_INVALIDES', 'EMAIL_DEJA_UTILISE', 'NOM_DEJA_PRIS', 'LIEN_COMPTE_INVALIDE', 'AUTRE_ETAPE', 'ETAPE_INACCESSIBLE', 'PROFIL_CACHE',
    'BADGE_DEJA_ENREGISTRE', 'BADGE_DEJA_UTILISE', 'BADGE_DESACTIVE', 'BADGE_RESERVE', 'BADGE_INCONNU', 'BADGE_A_REPASSER', 'TROP_DE_REQUETES']);

/** Version de la librairie, posée au build (webpack, `package.json`). */
const VERSION_LIBRAIRIE = typeof __NAVINUM_API_VERSION__ !== 'undefined' ? __NAVINUM_API_VERSION__ : null; // eslint-disable-line no-undef

/**
 * Message court et sans donnée personnelle : adresses e-mail, jetons et longues suites de chiffres masqués.
 * @param {*} texte
 * @returns {string}
 */
export function messageCourt(texte) {
    if (typeof texte !== 'string') return '';
    const propre = texte
        .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[e-mail]')
        .replace(/\b(?:nvv\d|nva\d)\.[\w.-]+/g, '[jeton]')
        .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, '[jeton]')
        .replace(/\d{6,}/g, '[nombre]')
        .replace(/\s+/g, ' ')
        .trim();
    return propre.length > TAILLE_MESSAGE ? `${propre.slice(0, TAILLE_MESSAGE - 1)}…` : propre;
}

/**
 * Appareil approximatif, sans empreinte : type, système et famille de navigateur.
 * @param {Object} [nav] - `navigator` (défaut : celui de la page)
 * @returns {{type: string, systeme: string, navigateur: string}}
 */
export function appareil(nav = typeof navigator !== 'undefined' ? navigator : null) {
    const ua = nav && typeof nav.userAgent === 'string' ? nav.userAgent : '';
    const systeme = /Android/i.test(ua) ? 'android'
        : /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && nav && nav.maxTouchPoints > 1) ? 'ios'
            : /Windows/i.test(ua) ? 'windows'
                : /Mac OS X|Macintosh/i.test(ua) ? 'macos'
                    : /CrOS/i.test(ua) ? 'chromeos'
                        : /Linux/i.test(ua) ? 'linux' : 'autre';
    const navigateur = /SamsungBrowser/i.test(ua) ? 'samsung'
        : /Edg\//i.test(ua) ? 'edge'
            : /Firefox|FxiOS/i.test(ua) ? 'firefox'
                : /OPR\//i.test(ua) ? 'opera'
                    : /Chrome|CriOS/i.test(ua) ? 'chrome'
                        : /Safari/i.test(ua) ? 'safari' : 'autre';
    const mobile = nav && nav.userAgentData && typeof nav.userAgentData.mobile === 'boolean' ? nav.userAgentData.mobile : /Mobi|iPhone|iPod/i.test(ua);
    const tablette = /iPad|Tablet/i.test(ua) || (systeme === 'android' && !/Mobi/i.test(ua)) || (systeme === 'ios' && /Macintosh/i.test(ua));
    const type = tablette ? 'tablette' : mobile || systeme === 'ios' ? 'telephone' : (systeme === 'autre' && !ua ? 'inconnu' : 'ordinateur');
    return { type, systeme, navigateur };
}

/**
 * Requête d'une erreur d'API : méthode et chemin, sans paramètres de requête.
 * @returns {{methode: string, chemin: string}|null}
 * @private
 */
function requeteDe(requete) {
    if (!requete || typeof requete.endpoint !== 'string') return null;
    let chemin = requete.endpoint;
    try { chemin = new URL(chemin, 'http://x').pathname; } catch (e) { chemin = chemin.split(/[?#]/)[0]; }
    return { methode: String(requete.method || 'GET').toUpperCase(), chemin: chemin.slice(0, 300) };
}

/**
 * Remontée des incidents : `api.incidents`.
 *
 * @class
 * @example
 * // Rien à faire pour les erreurs de la librairie. Une erreur propre au jeu :
 * try { await chargerCarte(); } catch (e) { api.incidents.signaler(e, { module: 'carte', code: 'CARTE_INDISPONIBLE' }); }
 */
export class Incidents {
    /** @param {NavinumAPI} api */
    constructor(api) {
        this.api = api;
        /** @private */
        this.groupes = new Map();
        /** @private */
        this.perdus = 0;
        /** @private */
        this.ignores = new Set(CODES_IGNORES);
        /** @private */
        this.minuteur = null;
        /** @private */
        this.dernierEnvoi = 0;
        /** @private */
        this.envois = 0;
        /** @private */
        this.pauseJusque = 0;
        /** @private */
        this.enCours = false;
        /** @private */
        this.pageEcoutee = false;
        /** Attente avant de retenir une coupure, un attribut pour les tests. @private */
        this.delaiDepart = DELAI_DEPART;
        /** Minuteries des coupures pas encore retenues. @private */
        this.coupures = new Set();
        /** Page quittée (`pagehide`), pas revenue. @private */
        this.pageQuittee = false;
        /** Heure du dernier retour de la page (cache du navigateur). @private */
        this.pageRevenue = -Infinity;
        this.ecouterPage(); // dès maintenant : une requête peut être coupée par le départ de la page sans incident avant
        // Erreurs de l'API, après les nouvelles tentatives (comme api.onError)
        api.client.addErrorListener((erreur, requete) => this.depuisApi(erreur, requete));
    }

    /** Remontée active (option `incidents` de la librairie, vraie par défaut). */
    get actif() {
        return this.api.config.incidents !== false;
    }

    /** Nombre d'incidents différents en attente d'envoi. */
    get enAttente() {
        return this.groupes.size;
    }

    /**
     * Signale une erreur propre au jeu (les erreurs de la librairie sont remontées d'elles-mêmes).
     *
     * @param {Error|string|{code?: string, message?: string}} erreur - Erreur levée, message, ou `{ code, message }`
     * @param {Object} [options]
     * @param {string} [options.module='interactif'] - Partie du jeu concernée ({@link MOTIF_MODULE}), ex. `carte`
     * @param {string} [options.code] - Code de l'incident ({@link MOTIF_CODE}) ; défaut : celui du catalogue
     *        d'erreurs pour une erreur de la librairie, sinon `INCONNU`
     * @returns {boolean} Vrai si l'incident est gardé pour l'envoi
     */
    signaler(erreur, options = {}) {
        try {
            const module = typeof options.module === 'string' && MOTIF_MODULE.test(options.module) ? options.module : 'interactif';
            const brut = erreur && typeof erreur === 'object' && !(erreur instanceof Error) ? erreur : null;
            const demande = options.code || (brut && brut.code);
            const code = typeof demande === 'string' && MOTIF_CODE.test(demande) ? demande
                : (erreur instanceof Error ? erreurs.decrire(erreur).code : 'INCONNU');
            const message = typeof erreur === 'string' ? erreur : (erreur && erreur.message) || '';
            return this.noter({ module, code, message, statut: erreur && Number.isInteger(erreur.status) ? erreur.status : null });
        } catch (e) {
            return false;
        }
    }

    /**
     * Ajoute des codes d'erreur de l'API à ne jamais remonter (refus attendus propres au jeu).
     * @param {...string} codes
     */
    ignorer(...codes) {
        for (const code of codes) if (typeof code === 'string') this.ignores.add(code);
    }

    /**
     * Erreur d'une connexion au hub temps réel (appelé par `api.tempsReel`).
     * @param {Error} erreur
     * @returns {boolean}
     * @interne
     */
    depuisTempsReel(erreur) {
        try {
            const statut = erreur && Number.isInteger(erreur.status) ? erreur.status : null;
            const code = statut === 401 || statut === 403 ? 'NON_AUTORISE' : statut && statut >= 500 ? 'SERVEUR'
                : statut ? 'INCONNU' : 'RESEAU';
            const incident = { module: 'temps-reel', code, message: (erreur && erreur.message) || '', statut };
            return code === 'RESEAU' ? this.noterCoupure(incident) : this.noter(incident);
        } catch (e) {
            return false;
        }
    }

    /** @private */
    depuisApi(erreur, requete) {
        const decrite = erreurs.decrire(erreur);
        if (this.ignores.has(decrite.code)) return false;
        if (requete && Array.isArray(requete.attendus) && requete.attendus.includes(decrite.code)) return false;
        const incident = { module: 'api', code: decrite.code, message: erreur && erreur.message, statut: decrite.status ?? (erreur && erreur.status) ?? null, requete: requeteDe(requete) };
        return decrite.code === 'RESEAU' ? this.noterCoupure(incident) : this.noter(incident);
    }

    /**
     * Coupure du réseau (#628) : le navigateur coupe aussi les requêtes en cours quand la page est quittée. Elle n'est
     * retenue que si la page est encore là {@link DELAI_DEPART} ms plus tard, ou tout de suite si l'appareil se sait hors
     * ligne. Page déjà quittée, ou tout juste revenue du cache du navigateur : ignorée.
     * @returns {boolean} Faux si la coupure est ignorée
     * @private
     */
    noterCoupure(incident) {
        if (!this.actif) return false;
        const horsLigne = typeof navigator !== 'undefined' && navigator && navigator.onLine === false;
        if (horsLigne || !this.pageEcoutee) return this.noter(incident); // sans page (Node) : personne ne la quitte
        if (this.pageQuittee || Date.now() - this.pageRevenue < DELAI_RETOUR_PAGE) return false;
        this.noterJournal(incident); // à sa place dans la chronologie de la partie
        const date = this.maintenant();
        const minuterie = setTimeout(() => {
            this.coupures.delete(minuterie);
            this.noter(incident, date);
        }, this.delaiDepart);
        if (typeof minuterie.unref === 'function') minuterie.unref();
        this.coupures.add(minuterie);
        return true;
    }

    /**
     * Repère `incident` du journal temps réel, qui note déjà lui-même les erreurs du hub (connexion.erreur, jeton.refuse).
     * @private
     */
    noterJournal({ module, code, statut = null }) {
        const journal = module !== 'temps-reel' && this.api.tempsReel && this.api.tempsReel.journal;
        if (journal) journal.noter('incident', { module, code, ...(Number.isInteger(statut) ? { statut } : {}) });
    }

    /**
     * Garde un incident (regroupé avec ses semblables) et planifie l'envoi. `date` : heure d'une coupure retenue après coup,
     * déjà notée dans le journal temps réel.
     * @returns {boolean}
     * @private
     */
    noter({ module, code, message, statut = null, requete = null }, date = null) {
        if (!this.actif) return false;
        const texte = messageCourt(message);
        const cle = [module, code, statut, requete ? `${requete.methode} ${requete.chemin}` : '', texte].join('|');
        const maintenant = date ?? this.maintenant();
        const groupe = this.groupes.get(cle);
        if (groupe) {
            groupe.nombre += 1;
            groupe.derniere = maintenant;
        } else if (this.groupes.size >= MAX_GROUPES) {
            this.perdus += 1;
        } else {
            const nouveau = { module, code, nombre: 1, premiere: maintenant, derniere: maintenant };
            if (texte) nouveau.message = texte;
            if (Number.isInteger(statut)) nouveau.statut = statut;
            if (requete) nouveau.requete = requete;
            this.groupes.set(cle, nouveau);
        }
        if (date === null) this.noterJournal({ module, code, statut });
        this.ecouterPage();
        this.planifier(DELAI_PREMIER_ENVOI);
        return true;
    }

    /**
     * Envoie maintenant ce qui attend (un lot). `depart` : page cachée ou quittée, requête `keepalive`.
     *
     * @param {Object} [options={}]
     * @param {boolean} [options.depart=false]
     * @returns {Promise<void>} Jamais rejetée
     */
    envoyer({ depart = false } = {}) {
        if (this.minuteur) clearTimeout(this.minuteur);
        this.minuteur = null;
        if (!this.actif || (this.groupes.size === 0 && this.perdus === 0) || (this.enCours && !depart)) return Promise.resolve();
        if (this.envois >= MAX_ENVOIS || Date.now() < this.pauseJusque) return Promise.resolve();
        const joueur = this.joueur();
        if (!joueur) return Promise.resolve(); // attend un joueur identifié (prochain incident ou départ de la page)
        const cles = [...this.groupes.keys()].slice(0, PAR_ENVOI);
        const lot = cles.map(cle => this.groupes.get(cle));
        cles.forEach(cle => this.groupes.delete(cle));
        const perdus = this.perdus;
        this.perdus = 0;
        const corps = { incidents: lot, contexte: this.contexte() };
        if (perdus > 0) corps.perdus = perdus;
        this.envois += 1;
        this.dernierEnvoi = Date.now();
        this.enCours = true;
        return this.api.incidentsServeur.envoyer(corps, { visiteurToken: joueur.token, keepalive: depart })
            .catch((erreur) => {
                const statut = erreur && erreur.status;
                if (statut === 429) this.pauseJusque = Date.now() + PAUSE_APRES_REFUS;
                // Refus de débit, panne du serveur ou réseau : le lot est gardé pour le prochain envoi (borné) ;
                // lot refusé (forme, joueur) : abandonné. Jamais d'incident pour un envoi raté.
                if (statut === 429 || !statut || statut >= 500) this.reprendre(lot, perdus);
                this.api.config.log('Incidents non envoyés', erreur);
            })
            .then(() => {
                this.enCours = false;
                if (this.groupes.size > 0 || this.perdus > 0) this.planifier(0);
            });
    }

    /**
     * Remet un lot non envoyé avec ce qui attend, sans dépasser les bornes.
     * @private
     */
    reprendre(lot, perdus) {
        this.perdus += perdus;
        for (const incident of lot) {
            const cle = [incident.module, incident.code, incident.statut ?? null, incident.requete ? `${incident.requete.methode} ${incident.requete.chemin}` : '', incident.message || ''].join('|');
            const present = this.groupes.get(cle);
            if (present) {
                present.nombre += incident.nombre;
                present.premiere = Math.min(present.premiere, incident.premiere);
            } else if (this.groupes.size < MAX_GROUPES) {
                this.groupes.set(cle, incident);
            } else {
                this.perdus += incident.nombre;
            }
        }
    }

    /**
     * Contexte commun du lot : interactif et sa version, version de la librairie, appareil approximatif.
     * @private
     */
    contexte() {
        const manifeste = this.api.configuration && this.api.configuration.manifest;
        const lance = this.api.contexte && this.api.contexte.interactif;
        const id = (lance && lance.id) || (manifeste && manifeste.id) || null;
        return {
            interactif: typeof id === 'string' ? id : null,
            versionInteractif: manifeste && typeof manifeste.version === 'string' ? manifeste.version : null,
            versionLibrairie: VERSION_LIBRAIRIE,
            appareil: appareil(),
        };
    }

    /** @private */
    joueur() {
        try {
            const joueur = this.api.auth && this.api.auth.joueur();
            return joueur && joueur.token ? joueur : null;
        } catch (e) {
            return null;
        }
    }

    /** @private */
    planifier(delai) {
        if (this.minuteur || this.envois >= MAX_ENVOIS) return;
        const attente = Math.max(delai, this.dernierEnvoi + INTERVALLE_ENVOI - Date.now(), this.pauseJusque - Date.now(), 0);
        this.minuteur = setTimeout(() => { this.minuteur = null; this.envoyer(); }, attente);
        if (this.minuteur && typeof this.minuteur.unref === 'function') this.minuteur.unref();
    }

    /**
     * Heure commune (horloge du serveur) en millisecondes.
     * @private
     */
    maintenant() {
        const horloge = this.api.horloge;
        return Math.round(horloge && typeof horloge.maintenant === 'function' ? horloge.maintenant() : Date.now());
    }

    /**
     * Page quittée : envoi immédiat en `keepalive`, et coupures ignorées jusqu'à son retour éventuel. Écoutée une fois par
     * page, dès la création (ou au premier incident si `window` n'existait pas encore). Page cachée
     * pendant une partie : le journal temps réel déclenche aussi l'envoi ({@link module:tempsReel/Journal}) ; hors
     * partie, une page mise en veille envoie à son retour.
     * @private
     */
    ecouterPage() {
        if (this.pageEcoutee || typeof window === 'undefined' || !window.addEventListener) return;
        this.pageEcoutee = true;
        window.addEventListener('pagehide', () => {
            this.pageQuittee = true;
            this.coupures.forEach(clearTimeout); // coupées par ce départ, pas par une panne
            this.coupures.clear();
            this.envoyer({ depart: true });
        });
        window.addEventListener('pageshow', () => {
            if (this.pageQuittee) this.pageRevenue = Date.now();
            this.pageQuittee = false;
        });
    }
}

/** Fonctions pures du module (tests) : `messageCourt`, `appareil`. */
Incidents.outils = { messageCourt, appareil };

export default Incidents;
