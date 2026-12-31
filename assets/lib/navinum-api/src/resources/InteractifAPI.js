import { BaseResource } from './BaseResource.js';
import { defautsDuSchema } from '../modules/configuration/Schema.js';

/**
 * API pour gérer les interactifs
 */
export class InteractifAPI extends BaseResource {
    constructor(client) {
        super(client, 'interactif', { basePath: '/api/interactifs' });
    }

    /**
     * Récupère les interactifs d'un parcours
     * @param {number} parcoursId - ID du parcours
     */
    async getByParcours(parcoursId) {
        return this.client.get(`${this.basePath}`, {
            params: { parcours: parcoursId }
        });
    }

    /**
     * Charge le manifeste `navinum.json` de l'interactif et en extrait la configuration par défaut
     * (valeurs `default` de son `configSchema`).
     *
     * Sert en mode autonome (lancé sans `?nv=`) et comme base de fusion des configurations
     * reçues de Navinum (`ctx.config`, `ctx.onConfigChange()`).
     *
     * @param {string} url - URL du manifeste (absolue, ou relative à `baseURL` ; pour un interactif : `new URL('navinum.json', document.baseURI).href`)
     * @returns {Promise<{manifest: Object, defaults: Object}>}
     * @throws {NotFoundError} Si le manifeste est introuvable
     *
     * @example
     * const { manifest, defaults } = await api.interactifs.chargerManifeste(new URL('navinum.json', document.baseURI).href);
     * const config = ctx ? { ...defaults, ...ctx.config } : defaults;
     */
    async chargerManifeste(url) {
        const manifest = await this.lireManifeste(url);
        return { manifest, defaults: defautsDuSchema(manifest && manifest.configSchema) }; // calcul : module configuration
    }

    /**
     * Lit le manifeste `navinum.json` de l'interactif, tel quel (appel HTTP seul ; ses valeurs par défaut :
     * {@link Configuration}, `api.configuration.charger()`).
     *
     * @param {string} url - URL du manifeste (absolue, ou relative à `baseURL`)
     * @returns {Promise<Object>} Le manifeste
     * @throws {NotFoundError} Si le manifeste est introuvable
     */
    async lireManifeste(url) {
        return this.client.get(url, { headers: { Accept: 'application/json' } });
    }

    /**
     * Configuration de l'interactif hors lancement (#97) : défauts du manifeste ⊕ configuration réglée dans l'admin.
     * Préférer `api.configuration.charger()`, qui choisit la bonne source.
     *
     * @param {string} id - Identifiant de l'interactif (`id` du manifeste)
     * @param {Object} [options]
     * @param {string|null} [options.reglages] - Clé des réglages de la partie en cours où le joueur revient (#821)
     * @returns {Promise<{interactif: {id: string, libelle: string, version: ?string}, config: Object, medias: Object, reglages: ?string}>}
     * @throws {NotFoundError} `INTROUVABLE` si l'interactif n'existe pas dans Navinum
     *
     * @example
     * const { config } = await api.interactifs.configuration('01a1ff1a-e2c7-7a84-a105-14bce90f8e06');
     */
    async configuration(id, { reglages = null } = {}) {
        return this.client.get(`/api/interactifs/${encodeURIComponent(id)}/configuration`, { params: { reglages } });
    }

    /**
     * Valeurs par défaut décrites par un JSON Schema (récursif sur les objets). Le calcul est fait par le module
     * configuration (`modules/configuration/Schema.js`, #217) ; cette méthode est gardée pour compatibilité.
     *
     * @param {Object|null|undefined} schema
     * @returns {Object} Objet des valeurs par défaut (vide si aucun schéma)
     *
     * @example
     * InteractifAPI.defaultsFromSchema({ type: 'object', properties: { duree: { default: 20 } } }); // { duree: 20 }
     */
    static defaultsFromSchema(schema) {
        return defautsDuSchema(schema);
    }
}

export default InteractifAPI;
