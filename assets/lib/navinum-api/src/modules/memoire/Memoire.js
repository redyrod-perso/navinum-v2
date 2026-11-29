/**
 * Mémoire du joueur pour cet interactif (#176) : un petit état JSON (dernier niveau atteint, record personnel,
 * options…) gardé par Navinum, propre au joueur connecté et à l'interactif. Il suit le joueur d'un appareil à
 * l'autre et fonctionne en mode borne, où rien n'est conservé sur l'appareil.
 *
 * - L'état est un **objet JSON de 4 Ko au plus** ; `ecrire()` le **remplace** en entier.
 * - Navinum n'en lit pas le contenu : chaque interactif y met ce qu'il veut.
 * - Il est exporté et effacé avec les données du joueur (RGPD).
 * - Sans joueur connecté (ou sans interactif connu), rien n'est lu ni écrit : `lire()` rend `null`.
 *
 * L'interactif est celui du lancement (`?nv=`) ou, en mode autonome, celui du manifeste lu par
 * `api.configuration.charger()` ; l'option `interactif` (UUID) le précise sinon.
 *
 * @example
 * await api.configuration.charger();
 * const joueur = await api.auth.exigerJoueur();
 * const memoire = (await api.memoire.lire()) ?? { niveau: 1, record: 0 };
 * // … fin de partie
 * await api.memoire.ecrire({ niveau: niveauPerdu, record: Math.max(memoire.record, score) });
 */
export class Memoire {
    /** @param {NavinumAPI} api */
    constructor(api) {
        this.api = api;
    }

    /**
     * Lit l'état du joueur connecté pour cet interactif.
     *
     * @param {Object} [options]
     * @param {string} [options.interactif] - UUID de l'interactif (défaut : lancement, puis manifeste)
     * @returns {Promise<Object|null>} l'état, ou `null` s'il n'y en a pas encore ou sans joueur
     * @throws {NavinumAPIError} code `INTROUVABLE` (interactif inconnu de Navinum), `RESEAU`…
     */
    async lire(options = {}) {
        const cible = this.cible(options);
        if (!cible) return null;
        const { etat } = await this.api.visiteurs.memoire(cible.token, cible.interactif);
        return etat ?? null;
    }

    /**
     * Remplace l'état du joueur connecté pour cet interactif.
     *
     * @param {Object} etat - Objet JSON, 4 Ko au plus
     * @param {Object} [options]
     * @param {string} [options.interactif] - UUID de l'interactif
     * @returns {Promise<Object|null>} l'état enregistré, ou `null` sans joueur (rien n'est enregistré)
     * @throws {NavinumAPIError} code `VALIDATION` (pas un objet, ou plus de 4 Ko)
     */
    async ecrire(etat, options = {}) {
        if (etat === null || typeof etat !== 'object' || Array.isArray(etat)) {
            throw this.api.erreurs.creer('VALIDATION', 'L’état doit être un objet.');
        }
        const cible = this.cible(options);
        if (!cible) return null;
        const reponse = await this.api.visiteurs.ecrireMemoire(cible.token, cible.interactif, etat);
        return reponse.etat;
    }

    /**
     * Efface l'état du joueur connecté pour cet interactif (recommencer de zéro).
     *
     * @param {Object} [options]
     * @param {string} [options.interactif] - UUID de l'interactif
     * @returns {Promise<void>}
     */
    async effacer(options = {}) {
        const cible = this.cible(options);
        if (cible) await this.api.visiteurs.effacerMemoire(cible.token, cible.interactif);
    }

    /**
     * Joueur et interactif visés, ou null si l'un manque.
     * @returns {{token: string, interactif: string}|null}
     * @private
     */
    cible(options) {
        const token = this.api.auth.joueur()?.token;
        const interactif = options.interactif ?? this.api.contexte?.interactif?.id ?? this.api.configuration.manifest?.id ?? null;
        return token && interactif ? { token, interactif } : null;
    }
}

export default Memoire;
