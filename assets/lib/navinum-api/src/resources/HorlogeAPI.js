/**
 * Heure du serveur Navinum (horloge commune, #95). Appel HTTP seulement : la correction du décalage est dans
 * le module {@link Horloge} (`api.horloge`).
 */
export class HorlogeAPI {
    /** @param {ApiClient} client */
    constructor(client) {
        this.client = client;
    }

    /**
     * Lit l'heure du serveur.
     * @returns {Promise<{maintenant: number, date: string}>} `maintenant` en millisecondes depuis l'époque Unix
     */
    async lire() {
        return this.client.get('/api/horloge');
    }
}

export default HorlogeAPI;
