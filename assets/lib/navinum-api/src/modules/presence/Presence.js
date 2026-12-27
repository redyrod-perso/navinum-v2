import { subscribe, enveloppe } from '../../core/Realtime.js';
import { erreurs } from '../erreurs/Erreurs.js';

/**
 * @typedef {Object} NombresPresence
 * @property {boolean} disponible - Faux si le serveur ne sait pas (hub injoignable) : ne rien afficher
 * @property {number} musee - Visiteurs au musée (un visiteur connecté compte une fois, une page sans visiteur pour un)
 * @property {Object<string, number>} expositions - Visiteurs par identifiant d'exposition
 * @property {Object<string, number>} interactifs - Joueurs par identifiant d'interactif
 * @property {Object<string, number>} etapes - Joueurs par identifiant d'étape, **jamais soi-même** (0.113.0, #703)
 * @property {number} parties - Parties ouvertes aux autres visiteurs (#498), 0 si le serveur ne le dit pas
 * @property {Object<string, number>} partiesParEtape - Les mêmes par identifiant d'étape (0.88.0)
 */

/** Objet `identifiant → nombre` (le serveur peut rendre `[]` quand il n'y a personne). @private */
export function compte(objet) {
    const resultat = {};
    if (objet && typeof objet === 'object' && !Array.isArray(objet)) {
        for (const [cle, n] of Object.entries(objet)) {
            if (Number.isInteger(n) && n > 0) resultat[cle] = n;
        }
    }
    return resultat;
}

/**
 * Nombres de la présence remis en forme (#400).
 * @param {*} brut - Réponse de `GET /api/portail/presence` ou données de `presence.nombres`
 * @returns {NombresPresence}
 */
export function normaliserNombres(brut) {
    const b = brut && typeof brut === 'object' ? brut : {};
    return {
        disponible: b.disponible !== false,
        musee: Number.isInteger(b.musee) && b.musee > 0 ? b.musee : 0,
        expositions: compte(b.expositions),
        interactifs: compte(b.interactifs),
        etapes: compte(b.etapes),
        parties: Number.isInteger(b.parties) && b.parties > 0 ? b.parties : 0,
        partiesParEtape: compte(b.partiesParEtape),
    };
}

/**
 * Présence du portail, « En ce moment » (#400) : combien de visiteurs sont au musée, dans une exposition, dans un
 * jeu, et qui se montre aux autres.
 *
 * - Une page **compte parmi les présents tant qu'elle suit le canal** ({@link Presence#suivre}) : le serveur remet un
 *   jeton qui porte, signé, le visiteur connecté et le lieu de la page ; rien n'est gardé quand la page se ferme.
 * - Les **interactifs** sont comptés sans rien faire : `api.configuration.charger()` suit le canal avec l'identifiant
 *   de l'interactif (l'exposition et l'étape du lancement). Option `new NavinumAPI({ presence: false })` pour ne pas compter.
 * - À la **déconnexion** (ou à la connexion d'un autre joueur), l'abonnement est refermé et rouvert sans l'identité
 *   précédente.
 * - Une page **quittée** ne compte plus (`pagehide`), même gardée en mémoire par le navigateur pour le retour
 *   arrière ; elle compte de nouveau si le visiteur y revient (`pageshow`).
 * - Une page qui **affiche les nombres** (`callback` donné) les relit au serveur quand elle redevient visible
 *   (`visibilitychange`, retour arrière) puis toutes les minutes ({@link Presence.RELECTURE}) tant qu'elle est
 *   visible ; onglet caché, aucune lecture (#537). Sans `callback` (un interactif), jamais de relecture.
 * - Un interactif **caché** depuis plus de 2 minutes ({@link Presence.RETRAIT_CACHE}) ne compte plus (#703) ; il compte de
 *   nouveau dès qu'il redevient visible. Rien ne change pour sa partie en cours.
 * - `etapes` ne compte **jamais le visiteur lui-même** (#703). Les nombres publiés sont les mêmes pour tous : ceux des étapes
 *   sont donc relus au serveur, qui sait qui demande, quand ils changent.
 * - Les nombres sont publics (borne comprise) ; la liste des visiteurs qui se montrent est réservée aux comptes.
 *
 * @class
 * @example
 * const stop = api.presence.suivre({ exposition: expo.id }, (n) => afficher(n.expositions[expo.id] || 0));
 * const { joueurs } = await api.presence.visibles({ exposition: expo.id });   // compte connecté seulement
 */
export class Presence {
    /** Relecture des nombres tant que la page est visible (ms), pour une page qui les affiche (#537). */
    static RELECTURE = 60000;

    /** Deux causes de relecture si proches (retour arrière : pageshow et visibilitychange) n'en font qu'une (ms). @private */
    static RELECTURE_MIN = 2000;

    /** Un interactif caché plus longtemps ne compte plus parmi les présents (ms, #703). */
    static RETRAIT_CACHE = 120000;

    /** Joueurs des étapes changés : chaque page relit après une attente au hasard jusque-là, pas toutes ensemble (ms, #703). @private */
    static ETALEMENT = 1500;

    /** Début du jeton de lancement qui désigne une page de jeu sans permettre de s'en servir (`EnCeMoment::REPERE`). @private */
    static REPERE = 16;

    /** @param {string} lancement - Jeton `?nv=` @returns {string} Repère de cette page de jeu @interne Réservé au portail. */
    static repere(lancement) {
        return String(lancement || '').slice(0, Presence.REPERE);
    }

    /**
     * @param {NavinumAPI} api
     */
    constructor(api) {
        this.api = api;
        /** Écouteurs des parties ouvertes ({@link Presence#onParties}). @private */
        this.ecouteursParties = [];
        /** Nombre de suivis en cours : la page suit-elle déjà le canal ? @private */
        this.suivis = 0;
    }

    /**
     * Parties ouvertes aux autres visiteurs (#499) : prévient quand une partie entre dans la liste ou en sort
     * (`partie.ouverte`, `partie.fermee`), par le canal que la page suit déjà ({@link Presence#suivre}) ; n'ouvre rien.
     * L'événement dit où (interactif, exposition), jamais qui : relire la liste
     * (`api.multijoueur.ouvertes.lister()`), ou laisser faire `api.multijoueur.ouvertes.suivre()`.
     * @param {function({interactif: (string|null), exposition: (string|null), ouverte: boolean}): void} callback
     * @returns {function(): void} Désabonnement
     */
    onParties(callback) {
        this.ecouteursParties.push(callback);
        return () => { this.ecouteursParties = this.ecouteursParties.filter(c => c !== callback); };
    }

    /** La page suit-elle le canal de présence ? @returns {boolean} @private */
    suivie() {
        return this.suivis > 0;
    }

    /**
     * Nombres de la présence, relus au serveur (cache de 15 s côté serveur). Ne lève jamais : `disponible: false` si
     * le serveur ne répond pas. `etapes` ne compte pas le joueur connecté.
     * @param {string[]} [lancements] - Repères des jeux ouverts par ce navigateur, à ne pas compter non plus (portail)
     * @returns {Promise<NombresPresence>}
     */
    async nombres(lancements = []) {
        try {
            const joueur = this.api.auth.joueur();
            return normaliserNombres(await this.api.portails.presence(lancements, joueur && joueur.token ? joueur.token : undefined));
        } catch (e) {
            this.api.config.log('Présence indisponible', e);
            return normaliserNombres({ disponible: false });
        }
    }

    /**
     * Visiteurs présents qui ont choisi de se montrer (pseudo, avatar, lieu, en partie), vus par le compte connecté ;
     * jamais lui-même, jamais le nom, l'e-mail ni l'identifiant d'un visiteur. 50 au plus, triés par pseudo.
     * @param {Object} [filtre={}]
     * @param {string} [filtre.exposition] - Seulement les visiteurs de cette exposition
     * @param {string} [filtre.interactif] - Seulement les visiteurs de cet interactif (#426 : joueurs à inviter)
     * @param {string} [filtre.recherche] - Début d'un mot du pseudo (autocomplétion)
     * `cle` désigne le joueur pour l'inviter ({@link Partie#inviter}), propre au compte connecté.
     * @returns {Promise<{disponible: boolean, total: number, joueurs: Array<{cle: string, pseudo: string, avatar: (string|null),
     *          avatarReglages: (Object|null), expositions: string[], interactifs: string[], etapes: string[], enPartie: boolean,
     *          partie: (string|null)}>}>}
     * @throws {NavinumAPIError} `NON_IDENTIFIE` sans compte connecté (un invité non plus), `TROP_DE_REQUETES`
     */
    async visibles(filtre = {}) {
        const joueur = this.api.auth.joueur();
        if (!joueur || !joueur.token) throw erreurs.creer('NON_IDENTIFIE', 'Connecte-toi pour voir qui joue en ce moment.');
        const r = await this.api.portails.presenceVisibles({ exposition: filtre.exposition, interactif: filtre.interactif, q: filtre.recherche }, joueur.token);
        return { disponible: r.disponible !== false, total: Number(r.total) || 0, joueurs: Array.isArray(r.joueurs) ? r.joueurs : [] };
    }

    /**
     * Compte la page parmi les présents et suit les nombres : appelle `callback` avec les nombres à l'ouverture,
     * puis à chaque changement publié par le serveur (lu toutes les 15 s). Avec `callback`, les nombres sont aussi relus
     * quand la page redevient visible et toutes les minutes tant qu'elle l'est (#537). Jamais bloquant : sans hub, rien.
     * @param {Object} [lieu={}]
     * @param {string} [lieu.exposition] - Identifiant de l'exposition de la page
     * @param {string} [lieu.interactif] - Identifiant de l'interactif de la page
     * @param {string} [lieu.lancement] - Jeton de lancement de l'interactif : le serveur en tire l'étape (#703)
     * @param {function(): string[]} [lieu.lancements] - Repères des jeux ouverts par ce navigateur (portail)
     * @param {function(NombresPresence): void} [callback]
     * @returns {function(): void} Arrête de suivre (la page ne compte plus)
     */
    suivre(lieu = {}, callback = null) {
        const corps = { exposition: lieu.exposition || null, interactif: lieu.interactif || null, ...(lieu.lancement ? { lancement: lieu.lancement } : {}) };
        const lireNombres = () => this.nombres(typeof lieu.lancements === 'function' ? lieu.lancements() : []);
        const log = (...a) => this.api.config.log(...a);
        let fini = false;
        let arret = null;
        let generation = 0;
        let identite = null;
        const affiche = typeof callback === 'function';
        const signaler = (n) => { if (!fini && affiche) callback(n); };
        const doc = typeof document !== 'undefined' && document && typeof document.addEventListener === 'function' ? document : null;
        const visible = () => !doc || doc.visibilityState !== 'hidden';
        // Relecture des nombres (#537) : au retour sur la page, puis toutes les minutes tant qu'elle est visible
        let minuterie = null;
        let lu = 0;
        const planifier = () => {
            clearTimeout(minuterie);
            minuterie = null;
            if (affiche && !fini && visible()) minuterie = setTimeout(() => relire(true), Presence.RELECTURE);
        };
        // Joueurs par étape sans soi-même (#703) : `lues`, dernière lecture au serveur ; `publiees`, derniers nombres publiés
        let lues = {};
        let publiees = null;
        let etalement = null;
        const recevoir = (n) => { lues = n.etapes; signaler(n); };
        const surNombres = (n) => {
            const etapes = JSON.stringify(n.etapes);
            const change = etapes !== publiees;
            publiees = etapes;
            if (etapes === '{}') lues = {};
            signaler({ ...n, etapes: lues });
            if (!affiche || !change || etapes === '{}' || !visible()) return; // cachée : relue au retour
            clearTimeout(etalement);
            const moi = generation;
            etalement = setTimeout(() => lireNombres().then((r) => { if (moi === generation && r.disponible) recevoir(r); }), Math.random() * Presence.ETALEMENT);
        };
        const relire = (forcer = false) => {
            minuterie = null;
            if (fini || !visible() || (!forcer && Date.now() - lu < Presence.RELECTURE_MIN)) return planifier();
            lu = Date.now();
            const moi = generation;
            lireNombres().then((n) => { if (moi === generation) recevoir(n); });
            planifier();
        };
        const jeton = async () => {
            const joueur = this.api.auth.joueur();
            const r = await this.api.portails.presenceAbonnement(corps, joueur && joueur.token ? joueur.token : undefined);
            return r && r.mercure ? r.mercure : null;
        };
        // Interactif caché (#703) : il ne compte plus au bout de RETRAIT_CACHE, ou tout de suite si le navigateur gèle la page
        const jeu = Boolean(lieu.interactif);
        let attente = null;
        let retire = false;
        const retirer = () => {
            if (fini || visible()) return;
            fermer();
            retire = true;
        };
        const surveiller = () => {
            clearTimeout(attente);
            attente = jeu && !fini && !visible() ? setTimeout(retirer, Presence.RETRAIT_CACHE) : null;
        };
        const ouvrir = async () => {
            retire = false;
            surveiller();
            const moi = ++generation;
            const joueur = this.api.auth.joueur();
            identite = joueur ? joueur.id || joueur.pseudo || null : null;
            // Les nombres tout de suite, sans attendre le jeton (refusé quand le visiteur ouvre trop de pages à la minute)
            lu = Date.now();
            lireNombres().then((n) => { if (moi === generation) recevoir(n); });
            planifier();
            let mercure = null;
            try {
                mercure = await jeton();
            } catch (e) {
                log('Présence : abonnement impossible', e);
            }
            if (fini || moi !== generation) return;
            if (!mercure || !mercure.hub) return;
            let ouvertures = 0;
            arret = subscribe(mercure.hub, mercure.topic || (mercure.topics && mercure.topics[0]), (message) => {
                const e = enveloppe(message);
                if (e && e.type === 'presence.nombres') surNombres(normaliserNombres(e.donnees));
                if (e && (e.type === 'partie.ouverte' || e.type === 'partie.fermee')) {
                    const ou = { interactif: e.donnees.interactif ?? null, exposition: e.donnees.exposition ?? null, ouverte: e.type === 'partie.ouverte' };
                    this.ecouteursParties.forEach(c => c(ou));
                }
            }, {
                jeton: mercure.jeton,
                renouveler: async () => ((await jeton()) || {}).jeton || null, // erreurs laissées passer : un échec passager se retente (#628)
                // Reconnexion : des changements ont pu être publiés pendant la coupure
                onOpen: () => { if (ouvertures++ > 0) lireNombres().then(recevoir); },
                log,
            });
        };
        const fermer = () => {
            generation++;
            clearTimeout(minuterie);
            minuterie = null;
            clearTimeout(etalement);
            clearTimeout(attente);
            attente = null;
            if (arret) arret();
            arret = null;
        };
        // Déconnexion ou autre joueur : l'abonnement qui portait l'identité est refermé, un nouveau est ouvert
        const arretAuth = this.api.auth.onChange((joueur) => {
            const cle = joueur ? joueur.id || joueur.pseudo || null : null;
            if (fini || retire || cle === identite) return; // retiré : l'identité sera relue au retour
            fermer();
            ouvrir();
        });
        // Page quittée : le navigateur peut la garder en mémoire, connexion ouverte (retour arrière) ; elle ne compte plus
        const fenetre = typeof window !== 'undefined' && typeof window.addEventListener === 'function' ? window : null;
        const quitter = () => { if (!fini) fermer(); };
        const revenir = (event) => { if (!fini && event && event.persisted) ouvrir(); };
        // Onglet caché : plus de relecture ; de nouveau visible : relu tout de suite (une fois si pageshow vient de le faire)
        const visibilite = () => {
            if (fini) return;
            if (retire) {
                if (visible()) ouvrir();
                return;
            }
            surveiller();
            if (affiche) relire();
        };
        const ecoute = doc && (affiche || jeu);
        if (fenetre) {
            fenetre.addEventListener('pagehide', quitter);
            fenetre.addEventListener('pageshow', revenir);
        }
        if (ecoute) doc.addEventListener('visibilitychange', visibilite);
        if (ecoute && jeu) doc.addEventListener('freeze', retirer);
        this.suivis++;
        ouvrir();
        return () => {
            if (fini) return;
            fini = true;
            this.suivis--;
            fermer();
            arretAuth();
            if (fenetre) {
                fenetre.removeEventListener('pagehide', quitter);
                fenetre.removeEventListener('pageshow', revenir);
            }
            if (ecoute) doc.removeEventListener('visibilitychange', visibilite);
            if (ecoute && jeu) doc.removeEventListener('freeze', retirer);
        };
    }
}

export default Presence;
