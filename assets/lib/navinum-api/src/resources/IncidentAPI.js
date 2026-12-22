/**
 * Incidents des interactifs (#546). Appel HTTP seulement : le regroupement, les bornes et le contexte sont dans le
 * module {@link Incidents} (`api.incidents`).
 *
 * @interne
 */
export class IncidentAPI {
    /** @param {ApiClient} client */
    constructor(client) {
        this.client = client;
    }

    /**
     * Envoie un lot d'incidents. Requête directe, sans nouvelle tentative et sans `api.onError` : un envoi refusé
     * ne crée jamais d'incident (pas de boucle).
     *
     * @param {Object} lot - `{ incidents: [ … ], perdus?, contexte }` (forme : {@link Incidents})
     * @param {Object} options
     * @param {string} options.visiteurToken - Jeton visiteur du joueur
     * @param {boolean} [options.keepalive=false] - Page cachée ou quittée : la requête part même si la page disparaît
     * @returns {Promise<{recus: number}>} 202
     */
    async envoyer(lot, { visiteurToken, keepalive = false } = {}) {
        return this.client.executeRequest('POST', '/api/incidents', lot, {
            headers: { Authorization: `Bearer ${visiteurToken}` },
            ...(keepalive ? { keepalive: true } : {}),
        });
    }
}

export default IncidentAPI;
