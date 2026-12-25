import { erreurs } from '../erreurs/Erreurs.js';
import { compte } from '../presence/Presence.js';

/**
 * Partie ouverte aux autres visiteurs, vue dans la liste.
 * @typedef {Object} PartieOuverte
 * @property {string} id - Identifiant opaque, pour y entrer ({@link Partie#rejoindreOuverte}) ; jamais le code
 * @property {string|null} interactif - Interactif de la partie
 * @property {string|null} jeu - Nom de l'interactif
 * @property {string|null} titre - Étape où se joue la partie (« Salle des machines »), ou le nom du jeu hors d'une étape
 * @property {string|null} etape - Étape où se joue la partie, à lancer pour y entrer (0.88.0) ; null hors d'une étape
 * @property {string|null} exposition - Exposition d'où la partie a été lancée (0.88.0)
 * @property {{pseudo: string, avatar: (string|null), avatarReglages: (Object|null)}} hote - Créateur de la partie ;
 *           `avatarReglages` (0.88.0) : son avatar dessiné, pour `NavinumAPI.avatar.dessinerAvatar()`. Rendez-vous où
 *           personne n'est encore arrivé (`joueurs` : 0) : « un visiteur », à ne pas afficher
 * @property {{titre: string, heure: string}|null} rendezVous - Partie ouverte par le musée à une heure annoncée (0.88.0) : son
 *           titre et l'heure (date ISO 8601) ; le premier joueur arrivé en est l'hôte. null pour une partie ordinaire
 * @property {number} joueurs - Joueurs déjà là
 * @property {number} max - Joueurs au plus
 * @property {number} places - Places libres
 * @property {string|null} depuis - Ouverture (date ISO 8601, heure du serveur)
 * @property {string|null} lien - Adresse de l'étape sur le portail, avec `?nvouverte=<id>` (0.88.0) ; null hors d'une étape
 */

/**
 * Liste des parties ouvertes, selon ce que le joueur a le droit de voir.
 * @typedef {Object} ListeOuvertes
 * @property {('ouvert'|'cache'|'invite')} acces - `ouvert` : compte qui se montre aux autres, il voit les parties et peut
 *           en ouvrir une ; `cache` : compte qui ne se montre pas, le nombre seulement
 *           ({@link PartiesOuvertes#seMontrer}) ; `invite` : sans compte, ou borne partagée, le nombre seulement
 * @property {number} total - Nombre de parties ouvertes (`invite` : dans tout le musée, sans le filtre)
 * @property {Object<string, number>} parEtape - Nombre de parties ouvertes par identifiant d'étape (0.88.0), sans celles
 *           lancées hors d'une étape (`invite` : dans tout le musée, sans le filtre)
 * @property {PartieOuverte[]} parties - Les plus récentes d'abord ; vide si `acces` n'est pas `ouvert`
 */

/**
 * Arrête le suivi quand on l'appelle ; sa méthode `relire()` lit la liste tout de suite (`Promise<void>`).
 * @typedef {function(): void} SuiviOuvertes
 */

/** Partie reçue du serveur, mise en forme ; null si elle est illisible. @private */
function normaliser(brute) {
    if (!brute || typeof brute.id !== 'string') return null;
    const joueurs = Number.isInteger(brute.joueurs) ? brute.joueurs : 0;
    const max = Number.isInteger(brute.max) ? brute.max : 0;
    const texte = (v) => (typeof v === 'string' && v ? v : null);
    const hote = brute.hote || {};
    const { titre: rendezVous, heure } = brute.rendezVous || {};
    return {
        id: brute.id, interactif: texte(brute.interactif), jeu: texte(brute.jeu), titre: texte(brute.titre),
        etape: texte(brute.etape), exposition: texte(brute.exposition),
        hote: {
            pseudo: texte(hote.pseudo) || 'un visiteur', avatar: texte(hote.avatar),
            avatarReglages: hote.avatarReglages && typeof hote.avatarReglages === 'object' ? hote.avatarReglages : null,
        },
        rendezVous: texte(rendezVous) && texte(heure) ? { titre: rendezVous, heure } : null,
        joueurs, max, places: Math.max(0, max - joueurs), depuis: texte(brute.depuis), lien: texte(brute.lien),
    };
}

/**
 * Parties ouvertes aux autres visiteurs (#499, `api.multijoueur.ouvertes`) : une partie en salle d'attente que son
 * créateur a ouverte (`partie.regler({ ouverte: true })`), et que d'autres rejoignent sans code
 * ({@link Partie#rejoindreOuverte}). Seuls les comptes qui ont choisi « Me montrer aux autres visiteurs » en ouvrent, les
 * voient et les rejoignent ; les autres ne connaissent que leur nombre.
 *
 * Les écrans communs s'en servent déjà ({@link Entree} : interrupteur « Partie ouverte » ; {@link Rejouer} : panneau
 * « Rejouer avec d'autres ») : un jeu n'a besoin de ce module que pour ses propres écrans.
 *
 * @example
 * const arret = api.multijoueur.ouvertes.suivre({ interactif: manifeste.id }, ({ acces, total, parties }) => afficher(parties));
 * // « Rejoindre » : await partie.rejoindreOuverte(parties[0].id, pseudo)
 */
export class PartiesOuvertes {
    /** Attente après un événement avant de relire la liste (ms) : une rafale ne fait qu'une lecture. */
    static ATTENTE = 1000;

    /** Écart minimal entre deux lectures (ms) : le serveur en accepte 30 par minute. */
    static ECART = 4000;

    /** Relecture tant que la page est visible (ms) : une partie abandonnée sort de la liste sans événement. */
    static RELECTURE = 60000;

    /** @param {NavinumAPI} api */
    constructor(api) {
        this.api = api;
    }

    /** Jeton d'un joueur qui a un compte, hors borne partagée ; null sinon. @private */
    jetonCompte() {
        const auth = this.api.auth;
        const joueur = auth ? auth.joueur() : null;
        const partage = (this.api.poste && this.api.poste.actif) || (auth && auth.memoriser === false);
        return joueur && joueur.token && joueur.anonyme === false && !partage ? joueur.token : null;
    }

    /**
     * Ce que le joueur connecté peut faire des parties ouvertes, d'après son profil (sans lire la liste).
     * @returns {Promise<('ouvert'|'cache'|'invite')>} Voir {@link ListeOuvertes}
     * @throws {NavinumAPIError} `RESEAU`…
     */
    async acces() {
        const jeton = this.jetonCompte();
        if (!jeton) return 'invite';
        return (await this.api.visiteurs.profil(jeton)).montrerAuxAutres === true ? 'ouvert' : 'cache';
    }

    /**
     * « Me montrer aux autres visiteurs » : enregistre ce choix dans le profil du joueur (pseudo et avatar visibles des
     * visiteurs connectés). À n'appeler que sur un geste du joueur, le texte affiché disant ce que cela montre.
     * @returns {Promise<void>}
     * @throws {NavinumAPIError} `NON_IDENTIFIE` (sans compte), `RESEAU`…
     */
    async seMontrer() {
        const jeton = this.jetonCompte();
        if (!jeton) throw erreurs.creer('NON_IDENTIFIE', 'Connecte-toi avec un compte pour te montrer aux autres visiteurs.');
        await this.api.visiteurs.modifierProfil(jeton, { montrerAuxAutres: true });
    }

    /**
     * Parties ouvertes du moment, sans celles où le joueur joue déjà. Un compte caché ou un invité reçoit leur nombre,
     * sans erreur.
     * @param {Object} [filtre={}]
     * @param {string} [filtre.interactif] - Seulement celles de cet interactif
     * @param {string} [filtre.exposition] - Seulement celles de cette exposition
     * @returns {Promise<ListeOuvertes>}
     * @throws {NavinumAPIError} `TROP_DE_REQUETES`, `RESEAU`…
     */
    async lister(filtre = {}) {
        const jeton = this.jetonCompte();
        if (jeton) {
            try {
                const r = await this.api.portails.partiesOuvertes({ interactif: filtre.interactif, exposition: filtre.exposition }, jeton);
                const parties = (r && Array.isArray(r.parties) ? r.parties : []).map(normaliser).filter(Boolean);
                const parEtape = {};
                for (const { etape } of parties) if (etape) parEtape[etape] = (parEtape[etape] || 0) + 1;
                return { acces: 'ouvert', total: Number(r && r.total) || parties.length, parEtape, parties };
            } catch (error) {
                if (erreurs.est(error, 'PROFIL_CACHE')) {
                    const { total, parEtape } = error.body || {};
                    return { acces: 'cache', total: Number(total) || 0, parEtape: compte(parEtape), parties: [] };
                }
                if (!erreurs.est(error, 'NON_IDENTIFIE')) throw error;
            }
        }
        const { parties: total, partiesParEtape: parEtape } = await this.api.presence.nombres();
        return { acces: 'invite', total, parEtape, parties: [] };
    }

    /**
     * Suit la liste : `callback` la reçoit à l'ouverture, quand une partie s'ouvre ou se referme (temps réel), au retour
     * sur la page, chaque minute tant qu'elle est visible, et quand le joueur connecté change. Jamais bloquant : une
     * lecture qui échoue laisse la dernière liste.
     * @param {Object} [filtre={}] - Voir {@link PartiesOuvertes#lister}
     * @param {function(ListeOuvertes): void} [callback]
     * @returns {SuiviOuvertes} À appeler pour arrêter de suivre
     */
    suivre(filtre = {}, callback = () => {}) {
        const doc = typeof document !== 'undefined' && document && typeof document.addEventListener === 'function' ? document : null;
        const visible = () => !doc || doc.visibilityState !== 'hidden';
        let fini = false;
        let minuterie = null;
        let prevue = Infinity;
        let lu = 0;
        let generation = 0;
        const lire = async () => {
            clearTimeout(minuterie);
            prevue = Infinity;
            const moi = ++generation;
            lu = Date.now();
            planifier(PartiesOuvertes.RELECTURE);
            try {
                const liste = await this.lister(filtre);
                if (!fini && moi === generation) callback(liste);
            } catch (e) {
                this.api.config.log('Parties ouvertes : lecture impossible', e);
            }
        };
        // Une seule lecture prévue : la plus proche
        const planifier = (delai) => {
            const quand = Date.now() + delai;
            if (fini || quand >= prevue) return;
            clearTimeout(minuterie);
            prevue = quand;
            minuterie = setTimeout(() => {
                prevue = Infinity;
                if (visible()) lire(); // page cachée : relue à son retour
            }, delai);
            if (minuterie && typeof minuterie.unref === 'function') minuterie.unref(); // Node (tests)
        };
        const bientot = () => planifier(Math.max(PartiesOuvertes.ATTENTE, lu + PartiesOuvertes.ECART - Date.now()));
        const concerne = (e) => (!filtre.interactif || !e.interactif || e.interactif === filtre.interactif)
            && (!filtre.exposition || !e.exposition || e.exposition === filtre.exposition);

        const presence = this.api.presence;
        const arrets = [presence.onParties((e) => { if (concerne(e)) bientot(); })];
        // Le canal est celui de la présence, que la page suit d'ordinaire déjà (une seule connexion) ; `presence: false` :
        // la page ne doit pas compter, la relecture de chaque minute suffit
        if (this.api.config.presence !== false && !presence.suivie()) arrets.push(presence.suivre({ interactif: filtre.interactif, exposition: filtre.exposition }));
        if (this.api.auth && this.api.auth.onChange) arrets.push(this.api.auth.onChange(() => bientot()));
        const auRetour = () => { if (visible()) bientot(); };
        if (doc) {
            doc.addEventListener('visibilitychange', auRetour);
            arrets.push(() => doc.removeEventListener('visibilitychange', auRetour));
        }
        lire();
        const arreter = () => {
            if (fini) return;
            fini = true;
            clearTimeout(minuterie);
            arrets.forEach(a => a());
        };
        arreter.relire = lire;
        return arreter;
    }
}

export default PartiesOuvertes;
