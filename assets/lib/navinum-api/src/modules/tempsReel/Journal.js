/**
 * Journal temps réel du navigateur (#425) : ce qui se passe côté joueur (connexions au hub, reconnexions avec ou
 * sans Last-Event-ID, jeton renouvelé ou refusé, relectures de l'état, page cachée ou revenue, repères du jeu) est
 * noté puis envoyé au serveur, qui l'écrit dans le journal `temps_reel` avec les publications et les logs du hub.
 * `bin/console app:temps-reel:chronologie <code>` en tire la chronologie d'une partie.
 *
 * - **Connexion** : un identifiant tiré au hasard par page ouverte (`journal.connexion`), envoyé dans l'en-tête
 *   `X-Navinum-Connexion` de chaque appel à l'API et, comme topic marqueur `/navinum/connexions/<id>`, dans les
 *   abonnements au hub : les trois sources se relient par lui.
 * - **Partie** : seuls les événements notés pendant une partie sont envoyés (`api.multijoueur` s'en charge) ; hors
 *   partie, `noter()` ne garde rien.
 * - **Envoi groupé et borné** : tampon en mémoire de {@link TAILLE_TAMPON} événements au plus (au-delà, le nombre
 *   de perdus est envoyé ensuite), envoi au plus toutes les {@link INTERVALLE_ENVOI} ms par lots de
 *   {@link PAR_ENVOI}, et tout de suite quand la page est cachée ou quittée (requête `keepalive`).
 * - **Sans donnée personnelle** : le serveur ajoute le pseudo du joueur dans la partie ; un jeu ne met dans ses
 *   repères ni nom, ni e-mail, ni texte saisi.
 * - **Désactivable** : `new NavinumAPI({ journalTempsReel: false })` : rien n'est noté ni envoyé, ni en-tête ni
 *   topic marqueur.
 * - Ne lève jamais d'exception et ne gêne jamais le jeu : un envoi refusé est abandonné.
 *
 * @module tempsReel/Journal
 */

/** Délai minimal entre deux envois (ms). */
export const INTERVALLE_ENVOI = 10000;
/** Événements gardés au plus en attente d'envoi. */
export const TAILLE_TAMPON = 200;
/** Événements par envoi (limite du serveur). */
export const PAR_ENVOI = 50;
/** En-tête HTTP de l'identifiant de connexion. */
export const EN_TETE_CONNEXION = 'X-Navinum-Connexion';
/** Préfixe du topic marqueur d'une connexion (il ne reçoit rien). */
export const TOPIC_CONNEXION = '/navinum/connexions/';
/** Nom d'un événement : minuscules, chiffres, « . », « _ », « - », 48 caractères au plus. */
export const MOTIF_EVENEMENT = /^[a-z][a-z0-9._-]{0,47}$/;

import { idCourt } from '../../core/Realtime.js';

export { idCourt };

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/**
 * Identifiant de connexion : 16 caractères tirés au hasard (ni horodatage, ni empreinte de l'appareil).
 * @returns {string}
 * @private
 */
function identifiant() {
    const octets = new Uint8Array(15);
    if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') globalThis.crypto.getRandomValues(octets);
    else for (let i = 0; i < octets.length; i++) octets[i] = Math.floor(Math.random() * 256);
    return `c${Array.from(octets, o => ALPHABET[o % ALPHABET.length]).join('')}`;
}

/**
 * Journal temps réel du navigateur : `api.tempsReel.journal`.
 *
 * @class
 * @example
 * // Repères d'un jeu, autour de ce qui compte pour comprendre un incident
 * api.tempsReel.journal.noter('manche.annonce', { manche: 3 });
 * api.tempsReel.journal.noter('manche.depart', { manche: 3, attente: 1200 });
 */
export class Journal {
    /** @param {NavinumAPI} api */
    constructor(api) {
        this.api = api;
        /** Identifiant de cette connexion (page ouverte), envoyé au serveur et au hub. */
        this.connexion = identifiant();
        /** @private */
        this.tampon = [];
        /** @private */
        this.perdus = 0;
        /** Partie suivie : `{ groupe, interactif, visiteurToken }`. @private */
        this.partie = null;
        /** @private */
        this.minuteur = null;
        /** @private */
        this.dernierEnvoi = 0;
        /** @private */
        this.enCours = false;
    }

    /** Journal actif (option `journalTempsReel` de la librairie, vrai par défaut). */
    get actif() {
        return this.api.config.journalTempsReel !== false;
    }

    /**
     * Note un événement (repère du jeu ou de la librairie). Gardé seulement pendant une partie, journal actif.
     *
     * @param {string} evenement - Nom court ({@link MOTIF_EVENEMENT}), ex. `manche.depart`
     * @param {Object} [donnees] - Détails sans donnée personnelle, 512 octets au plus en JSON (au-delà, le serveur
     *        garde l'événement sans elles)
     * @returns {boolean} Vrai si l'événement est gardé pour l'envoi
     */
    noter(evenement, donnees) {
        if (!this.actif || !this.partie) return false;
        if (typeof evenement !== 'string' || !MOTIF_EVENEMENT.test(evenement)) {
            this.api.config.log('Journal : nom d’événement invalide, ignoré', evenement);
            return false;
        }
        if (this.tampon.length >= TAILLE_TAMPON) {
            this.perdus += 1;
            return false;
        }
        const entree = { evenement, date: this.maintenant() };
        if (donnees && typeof donnees === 'object' && Object.keys(donnees).length > 0) entree.donnees = donnees;
        this.tampon.push(entree);
        this.planifier();
        return true;
    }

    /**
     * Suit une partie : les événements notés lui sont envoyés, la page (cachée, revenue, quittée) et le réseau sont
     * notés. Appelé par `api.multijoueur` à l'entrée dans une partie.
     *
     * @param {Object} partie
     * @param {string} partie.groupe - Identifiant du groupe
     * @param {string|null} [partie.interactif] - Interactif de la partie
     * @param {function(): (string|undefined)} partie.visiteurToken - Jeton visiteur du joueur (relu à chaque envoi)
     * @returns {function(): void} Arrêt (le reste du tampon est envoyé)
     */
    suivrePartie(partie) {
        if (!this.actif) return () => {};
        if (this.partie) this.envoyer();
        const suivie = { groupe: partie.groupe, interactif: partie.interactif || null, visiteurToken: partie.visiteurToken };
        this.partie = suivie;
        const arreterPage = this.ecouterPage();
        return () => {
            arreterPage();
            if (this.partie !== suivie) return;
            this.envoyer();
            this.partie = null;
            this.tampon = [];
            this.perdus = 0;
            if (this.minuteur) clearTimeout(this.minuteur);
            this.minuteur = null;
        };
    }

    /**
     * En-têtes à joindre aux appels à l'API (identifiant de connexion), vide si le journal est désactivé.
     * @returns {Object<string, string>}
     */
    enTetes() {
        return this.actif ? { [EN_TETE_CONNEXION]: this.connexion } : {};
    }

    /**
     * Topic marqueur de la connexion, ajouté aux abonnements du hub (null si le journal est désactivé).
     * @returns {string|null}
     */
    topicMarqueur() {
        return this.actif ? `${TOPIC_CONNEXION}${this.connexion}` : null;
    }

    /**
     * Envoie maintenant ce qui attend (un lot). `depart` : page cachée ou quittée, requête `keepalive`.
     *
     * @param {Object} [options={}]
     * @param {boolean} [options.depart=false]
     * @returns {Promise<void>} Jamais rejetée
     */
    envoyer({ depart = false } = {}) {
        const partie = this.partie;
        if (!partie || (this.tampon.length === 0 && this.perdus === 0) || (this.enCours && !depart)) return Promise.resolve();
        if (this.minuteur) clearTimeout(this.minuteur);
        this.minuteur = null;
        const lot = this.tampon.splice(0, PAR_ENVOI);
        if (this.perdus > 0 && lot.length < PAR_ENVOI) {
            lot.push({ evenement: 'journal.perdus', date: this.maintenant(), donnees: { nombre: this.perdus } });
            this.perdus = 0;
        }
        this.dernierEnvoi = Date.now();
        this.enCours = true;
        return this.api.sessions.journal(partie.groupe, { evenements: lot }, {
            visiteurToken: partie.visiteurToken, interactif: partie.interactif, keepalive: depart,
        })
            .catch(error => this.api.config.log('Journal temps réel non envoyé', error))
            .then(() => {
                this.enCours = false;
                if (this.tampon.length > 0) this.planifier();
            });
    }

    /** @private */
    planifier() {
        if (this.minuteur || !this.partie) return;
        const attente = Math.max(0, this.dernierEnvoi + INTERVALLE_ENVOI - Date.now());
        this.minuteur = setTimeout(() => { this.minuteur = null; this.envoyer(); }, Math.max(attente, 1000));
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
     * Page cachée ou revenue, quittée ou restaurée, réseau perdu ou retrouvé : notés ; envoi immédiat quand la page
     * risque de ne plus tourner.
     * @returns {function(): void}
     * @private
     */
    ecouterPage() {
        if (typeof window === 'undefined' || !window.addEventListener) return () => {};
        const doc = typeof document !== 'undefined' ? document : null;
        let cachee = null;
        const visibilite = () => {
            if (!doc) return;
            if (doc.visibilityState === 'hidden') {
                cachee = Date.now();
                this.noter('page.cachee');
                this.envoyer({ depart: true });
                // Les incidents en attente partent aussi (#546) : la page peut ne plus tourner
                if (this.api.incidents) this.api.incidents.envoyer({ depart: true });
            } else {
                this.noter('page.visible', cachee ? { absence: Date.now() - cachee } : undefined);
                cachee = null;
            }
        };
        const quittee = (ev) => {
            this.noter('page.quittee', { conservee: Boolean(ev && ev.persisted) });
            this.envoyer({ depart: true });
        };
        const restauree = (ev) => { if (ev && ev.persisted) this.noter('page.restauree'); };
        const horsLigne = () => this.noter('reseau.perdu');
        const enLigne = () => this.noter('reseau.retrouve');
        if (doc && doc.addEventListener) doc.addEventListener('visibilitychange', visibilite);
        window.addEventListener('pagehide', quittee);
        window.addEventListener('pageshow', restauree);
        window.addEventListener('offline', horsLigne);
        window.addEventListener('online', enLigne);
        return () => {
            if (doc && doc.removeEventListener) doc.removeEventListener('visibilitychange', visibilite);
            window.removeEventListener('pagehide', quittee);
            window.removeEventListener('pageshow', restauree);
            window.removeEventListener('offline', horsLigne);
            window.removeEventListener('online', enLigne);
        };
    }
}

export default Journal;
