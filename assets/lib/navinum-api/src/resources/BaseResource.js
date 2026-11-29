/**
 * Classe de base des ressources API : **lecture seule** (liste et détail).
 *
 * Les expositions, parcours, interactifs… sont saisis dans l'admin de Navinum, jamais par un interactif : la
 * librairie n'expose donc aucune création, modification ni suppression génériques (le serveur les réserve de toute
 * façon à l'admin). Une écriture permise à un interactif (rejoindre une partie, créer un groupe, envoyer un
 * événement…) est une méthode dédiée de la ressource concernée.
 */
export class BaseResource {
    constructor(client, resourceName, options = {}) {
        this.client = client;
        this.resourceName = resourceName;
        this.basePath = options.basePath || `/api/${resourceName}`;
    }

    /**
     * Récupère toutes les ressources
     * @param {Object} params - Paramètres de requête (pagination, filtres, etc.)
     */
    async getAll(params = {}) {
        return this.client.get(this.basePath, { params });
    }

    /**
     * Récupère une ressource par ID
     * @param {string|number} id - Identifiant de la ressource
     */
    async getById(id) {
        return this.client.get(`${this.basePath}/${id}`);
    }
}

export default BaseResource;
