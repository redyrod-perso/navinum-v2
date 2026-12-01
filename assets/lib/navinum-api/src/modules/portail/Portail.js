import { erreurs } from '../erreurs/Erreurs.js';
import { ModeInvite } from '../auth/ModeInvite.js';

/**
 * @typedef {Object} Progression
 * @property {number} totalXp
 * @property {Array<{typologie: string, points: number}>} xpParTypologie - XP par typologie, du plus grand au plus petit (#150)
 * @property {{numero: number, xpNiveau: number, xpSuivant: ?number, pourcentage: number}} niveau
 * @property {number} medailles - Nombre de médailles obtenues
 * @property {number} etapesJouees - Nombre d'étapes jouées (terminées ou en cours)
 * @property {Object<string, {etat: 'termine'|'en_cours', meilleurScore: ?number, parties: number, derniereFois: string}>} etapes
 *   État par identifiant d'étape
 * @property {?{etape: string, depuis: string, score: ?number}} reprendre - Partie en cours la plus récente (7 jours)
 */

/**
 * Module portail (#88) : ce dont a besoin une page d'accueil de musée — catalogue, lancement des étapes avec le
 * joueur connecté, progression. Sans HTML ni design.
 *
 * @class
 */
export class Portail {
    /**
     * @param {NavinumAPI} api
     */
    constructor(api) {
        this.api = api;
    }

    /**
     * Expositions, parcours et étapes à afficher.
     * @returns {Promise<Array<Object>>} les expositions
     *
     * @example
     * const expositions = await api.portail.catalogue();
     */
    async catalogue() {
        return (await this.api.portails.catalogue()).expositions || [];
    }

    /**
     * Lance une étape : la partie est rattachée au joueur connecté (s'il y en a un), puis renvoie l'adresse de
     * l'interactif à ouvrir.
     *
     * @param {string} etapeId
     * @returns {Promise<string>} adresse de l'interactif (avec `?nv=`)
     *
     * @example
     * location.href = await api.portail.lancer(etape.id);
     */
    async lancer(etapeId) {
        const joueur = this.api.auth.joueur();
        const token = joueur && joueur.token ? joueur.token : undefined;
        try {
            return (await this.api.portails.lancer(etapeId, token)).url;
        } catch (error) {
            // Jeton expiré : lancer sans joueur plutôt que bloquer (l'interactif proposera la connexion)
            if (token && erreurs.est(error, 'NON_IDENTIFIE')) {
                return (await this.api.portails.lancer(etapeId)).url;
            }
            throw error;
        }
    }

    /**
     * Adresse de lancement d'un interactif hébergé ouvert directement (sans `?nv=`, #173) : le joueur connecté lui
     * est remis par un lancement sans étape. Rend null sans joueur, ou si l'interactif n'est pas hébergé par Navinum.
     * @param {string} interactifId - Identifiant de l'interactif
     * @returns {Promise<string|null>} l'adresse avec `?nv=`, ou null
     * @interne Réservé au portail (retour de la connexion vers un interactif).
     */
    async lancerInteractif(interactifId) {
        const joueur = this.api.auth.joueur();
        if (!joueur || !joueur.token) return null;
        try {
            return (await this.api.portails.lancerInteractif(interactifId, joueur.token)).url;
        } catch (error) {
            if (erreurs.est(error, 'NON_IDENTIFIE') || erreurs.est(error, 'INTROUVABLE')) return null;
            throw error;
        }
    }

    /**
     * Progression du joueur connecté, ou null sans joueur (ou si son jeton a expiré : la session doit d'abord être
     * reprise, voir `api.auth`).
     * @returns {Promise<Progression|null>}
     *
     * @example
     * const p = await api.portail.progression();
     * jauge.style.width = p ? p.niveau.pourcentage + '%' : '0';
     */
    async progression() {
        const joueur = this.api.auth.joueur();
        // Jeton expiré (joueur conservé sur l'appareil, session pas encore reprise) : pas de requête vouée au 401 ;
        // la reprise de la session notifie `api.auth.onChange`, et l'appelant relit alors la progression
        if (!joueur || !joueur.token || ModeInvite.expire(joueur)) return null;
        try {
            return await this.api.portails.progression(joueur.token);
        } catch (error) {
            if (erreurs.est(error, 'NON_IDENTIFIE')) return null;
            throw error;
        }
    }
}

export default Portail;
