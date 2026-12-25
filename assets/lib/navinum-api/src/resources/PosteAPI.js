/** Réponse attendue au plus (ms) : au-delà, l'écran dit qu'il ne reconnaît pas le badge pour le moment. */
const DELAI = 5000;

/**
 * État d'un écran du musée (#5).
 * @typedef {Object} EtatPoste
 * @property {('libre'|'connecte'|'pseudo'|'occupe')} etat - `pseudo` : badge sans joueur, un pseudo est attendu
 * @property {VisiteurProfil} [visiteur] - Joueur en place (profil public)
 * @property {string} [token] - Son jeton
 * @property {string} [expiresAt]
 * @property {('compte'|'jeu')} [portee] - `jeu` : session ouverte par un badge, sans aucun droit sur le compte
 * @property {Object} [poste] - Réglages de l'écran (`session()` seulement) : `delaiPresence`, `delaiFermeture`, `lecteurBadge`, `mercure`
 */

/**
 * Appels HTTP d'un écran du musée (#5), que le serveur reconnaît à son cookie. Passer par `api.poste`.
 *
 * Un seul essai, {@link DELAI} ms au plus : rien n'est renvoyé tout seul, surtout pas un badge.
 *
 * @class
 */
export class PosteAPI {
    /** @param {ApiClient} client */
    constructor(client) {
        this.client = client;
    }

    /**
     * Qui joue sur cet écran, et ses réglages.
     * @returns {Promise<EtatPoste>}
     * @throws {NavinumAPIError} `POSTE_REQUIS` (403)
     */
    async session() {
        return this.envoyer('session');
    }

    /**
     * Passage d'un badge. Le numéro n'est jamais écrit dans la console.
     * @param {{numero: string, remplacer?: boolean}} passage - `remplacer` : prend la place du joueur
     * @returns {Promise<EtatPoste>}
     * @throws {NavinumAPIError} `BADGE_INCONNU` (404), `TROP_DE_TENTATIVES` (429), `VALIDATION` (400), `POSTE_REQUIS` (403)
     */
    async badge(passage) {
        return this.envoyer('badge', passage, { discret: true });
    }

    /**
     * Termine un premier passage : le badge reçoit son joueur.
     * @param {string} pseudo - 2 à 20 caractères
     * @returns {Promise<EtatPoste>}
     * @throws {NavinumAPIError} `BADGE_A_REPASSER` (409), `VALIDATION` (400), `POSTE_REQUIS` (403)
     */
    async pseudo(pseudo) {
        return this.envoyer('pseudo', { pseudo });
    }

    /**
     * Ferme la session et le premier passage en cours. Sans effet sur un écran libre.
     * @returns {Promise<string>} réponse vide (204)
     */
    async fin() {
        return this.envoyer('fin', {}, { keepalive: true }); // aboutit même si la page est quittée
    }

    /** @private */
    envoyer(action, donnees = {}, options = {}) {
        return this.client.post(`/api/poste/${action}`, donnees, { delai: DELAI, tentatives: 1, ...options });
    }
}

export default PosteAPI;
