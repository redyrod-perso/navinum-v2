/**
 * Appels HTTP du portail visiteur (#88) : catalogue, lancement d'une étape, progression du joueur.
 * Aucune logique ici : voir le module {@link Portail} (`api.portail`).
 *
 * @class
 */
export class PortailAPI {
    /**
     * @param {ApiClient} client
     */
    constructor(client) {
        this.client = client;
    }

    /**
     * Expositions en cours ou à venir, leurs parcours et leurs étapes (public).
     * @returns {Promise<{expositions: Array<Object>}>}
     */
    async catalogue() {
        return this.client.get('/api/portail/catalogue');
    }

    /**
     * Crée un lancement pour une étape et rend l'adresse de l'interactif (`?nv=`).
     * @param {string} etapeId - Identifiant de l'étape (placement de l'interactif dans un parcours)
     * @param {string} [token] - Jeton visiteur : la partie lui est rattachée
     * @returns {Promise<{url: string, expiresAt: string}>}
     * @throws {NotFoundError} code `INTROUVABLE` ; {NavinumAPIError} `TROP_DE_TENTATIVES` (429)
     */
    async lancer(etapeId, token) {
        return this.client.post(`/api/portail/etapes/${encodeURIComponent(etapeId)}/lancer`, {},
            token ? { headers: { Authorization: `Bearer ${token}` } } : {});
    }

    /**
     * Progression du joueur connecté.
     * @param {string} token - Jeton visiteur
     * @returns {Promise<Progression>}
     * @throws {UnauthorizedError} code `NON_IDENTIFIE`
     */
    async progression(token) {
        return this.client.get('/api/visiteur/moi/progression', { headers: { Authorization: `Bearer ${token}` } });
    }
}

export default PortailAPI;
