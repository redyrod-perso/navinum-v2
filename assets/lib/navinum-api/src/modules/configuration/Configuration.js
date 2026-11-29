/**
 * Configuration de l'interactif (#97), quel que soit le mode de lancement.
 *
 * - **Lancé par Navinum** (`?nv=`) : configuration du lancement (`ctx.config`) = défauts du manifeste ⊕
 *   configuration de l'interactif réglée dans l'admin ⊕ configuration du parcours.
 * - **Mode autonome** (sans `?nv=`) : configuration de l'interactif lue dans Navinum
 *   (`GET /api/interactifs/{id}/configuration`, `id` du manifeste) ; si Navinum ne répond pas, valeurs par défaut du
 *   manifeste.
 *
 * @example
 * const { config, ctx, source } = await api.configuration.charger();
 * // source : 'lancement' | 'navinum' | 'manifeste'
 */
export class Configuration {
    /** @param {import('../../index.js').NavinumAPI} api */
    constructor(api) {
        this.api = api;
        /** Manifeste lu par le dernier {@link Configuration#charger} (null avant). */
        this.manifest = null;
    }

    /**
     * Charge la configuration effective de l'interactif.
     *
     * @param {Object} [options]
     * @param {string} [options.manifeste] - Adresse du manifeste (défaut : `navinum.json` à côté de la page)
     * @param {string|null} [options.jeton] - Jeton de lancement (défaut : `?nv=` de la page)
     * @returns {Promise<{config: Object, ctx: Object|null, manifest: Object|null, defaults: Object,
     *          source: 'lancement'|'navinum'|'manifeste'}>} `defaults` : valeurs par défaut du manifeste
     *          (base de fusion de `ctx.onConfigChange()`)
     * @throws {NavinumAPIError} Si le lancement est invalide ou expiré (`LIEN_INVALIDE`, `LIEN_EXPIRE`), ou si,
     *         sans lancement, ni Navinum ni le manifeste ne répondent
     */
    async charger({ manifeste, jeton } = {}) {
        const adresse = manifeste || Configuration.adresseManifeste();
        let manifest = null;
        let defaults = {};
        let erreurManifeste = null;
        try {
            ({ manifest, defaults } = await this.api.interactifs.chargerManifeste(adresse));
            this.manifest = manifest;
        } catch (error) {
            erreurManifeste = error;
        }

        const token = jeton !== undefined ? jeton : this.api.constructor.getLaunchToken?.();
        if (token) {
            const ctx = await this.api.launch(token);
            return { config: { ...defaults, ...(ctx?.config || {}) }, ctx, manifest, defaults, source: 'lancement' };
        }

        if (manifest?.id) {
            try {
                const { config } = await this.api.interactifs.configuration(manifest.id);
                return { config: { ...defaults, ...(config || {}) }, ctx: null, manifest, defaults, source: 'navinum' };
            } catch (error) {
                this.api.config.log('Configuration de Navinum indisponible, valeurs du manifeste', error);
            }
        }
        if (erreurManifeste) throw erreurManifeste;
        return { config: defaults, ctx: null, manifest, defaults, source: 'manifeste' };
    }

    /**
     * Adresse du manifeste à côté de la page (`navinum.json`).
     * @returns {string}
     * @private
     */
    static adresseManifeste() {
        return typeof document !== 'undefined' && document.baseURI
            ? new URL('navinum.json', document.baseURI).href
            : 'navinum.json';
    }
}

export default Configuration;
