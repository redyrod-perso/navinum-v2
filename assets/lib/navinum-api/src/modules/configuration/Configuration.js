import { defautsDuSchema } from './Schema.js';

/**
 * Configuration de l'interactif (#97), quel que soit le mode de lancement.
 *
 * - **Lancé par Navinum** (`?nv=`) : configuration du lancement (`ctx.config`) = défauts du manifeste ⊕
 *   configuration de l'interactif réglée dans l'admin ⊕ configuration du parcours.
 * - **Mode autonome** (sans `?nv=`) : configuration de l'interactif lue dans Navinum
 *   (`GET /api/interactifs/{id}/configuration`, `id` du manifeste) ; si Navinum ne répond pas, valeurs par défaut du
 *   manifeste.
 *
 * Rend aussi l'**interactif** `{ id, libelle }` : son libellé est celui saisi dans l'admin (lancement ou mode
 * autonome), à défaut celui du manifeste. Un jeu affiche ce nom, jamais un nom en dur.
 *
 * @example
 * const { config, ctx, source, interactif } = await api.configuration.charger();
 * // source : 'lancement' | 'navinum' | 'manifeste'
 * document.title = interactif.libelle;
 */
export class Configuration {
    /** @param {import('../../index.js').NavinumAPI} api */
    constructor(api) {
        this.api = api;
        /** Manifeste lu par le dernier {@link Configuration#charger} (null avant). */
        this.manifest = null;
        /** Configuration effective rendue par le dernier {@link Configuration#charger} (null avant). */
        this.config = null;
        /** Images des textes mis en forme (#578) : identifiant → adresse, voir {@link TexteMisEnForme#medias}. */
        this.medias = {};
    }

    /**
     * Valeurs par défaut d'un `configSchema` (le `default` d'un nœud l'emporte ; sinon les `properties` qui en ont un).
     *
     * @param {Object|null|undefined} schema - JSON Schema de la configuration
     * @returns {Object} Valeurs par défaut (objet vide si aucune)
     */
    static defauts(schema) {
        return defautsDuSchema(schema);
    }

    /**
     * Charge la configuration effective de l'interactif.
     *
     * @param {Object} [options]
     * @param {string} [options.manifeste] - Adresse du manifeste (défaut : `navinum.json` à côté de la page)
     * @param {string|null} [options.jeton] - Jeton de lancement (défaut : `?nv=` de la page)
     * @returns {Promise<{config: Object, ctx: Object|null, manifest: Object|null, defaults: Object,
     *          source: 'lancement'|'navinum'|'manifeste', interactif: {id: (string|null), libelle: string}}>}
     *          `defaults` : valeurs par défaut du manifeste (base de fusion de `ctx.onConfigChange()`) ;
     *          `interactif` : libellé de l'admin, à défaut celui du manifeste (#182)
     * @throws {NavinumAPIError} Si le lancement est invalide ou expiré (`LIEN_INVALIDE`, `LIEN_EXPIRE`), ou si,
     *         sans lancement, ni Navinum ni le manifeste ne répondent
     */
    async charger(options = {}) {
        const resultat = await this.lire(options);
        const { medias, ...charge } = resultat;
        this.config = charge.config;
        this.medias = medias || {};
        this.compterPresence(charge);
        return charge;
    }

    /**
     * Présence du portail (#400) : la page de l'interactif compte parmi les joueurs du moment (une seule fois par
     * page), sauf option `presence: false` de la librairie. Jamais bloquant.
     * @private
     */
    compterPresence(resultat) {
        const id = resultat && resultat.interactif && resultat.interactif.id;
        if (!id || this.arretPresence || this.api.config.presence === false || typeof window === 'undefined') return;
        const exposition = resultat.ctx && resultat.ctx.exposition ? resultat.ctx.exposition.id : null;
        this.arretPresence = this.api.presence.suivre({ interactif: id, exposition, lancement: resultat.ctx ? resultat.ctx.token : null });
    }

    /** @private */
    async lire({ manifeste, jeton } = {}) {
        const adresse = manifeste || Configuration.adresseManifeste();
        const token = jeton !== undefined ? jeton : this.api.constructor.getLaunchToken?.();
        // Lancement et manifeste sont indépendants : demandés ensemble, un aller-retour de moins avant le premier
        // écran (#450). L'échec du lancement est relevé ici puis relancé après la lecture du manifeste.
        const lancement = token
            ? this.api.launch(token).then((ctx) => ({ ctx }), (error) => ({ error }))
            : null;
        let manifest = null;
        let defaults = {};
        let erreurManifeste = null;
        try {
            manifest = await this.api.interactifs.lireManifeste(adresse);
            defaults = defautsDuSchema(manifest && manifest.configSchema);
            this.manifest = manifest;
        } catch (error) {
            erreurManifeste = error;
        }

        if (lancement) {
            const { ctx, error } = await lancement;
            if (error) throw error;
            return { config: { ...defaults, ...(ctx?.config || {}) }, medias: ctx?.medias, ctx, manifest, defaults, source: 'lancement', interactif: Configuration.interactif(ctx?.interactif, manifest) };
        }

        if (manifest?.id) {
            try {
                const { config, medias, interactif } = await this.api.interactifs.configuration(manifest.id);
                return { config: { ...defaults, ...(config || {}) }, medias, ctx: null, manifest, defaults, source: 'navinum', interactif: Configuration.interactif(interactif, manifest) };
            } catch (error) {
                this.api.config.log('Configuration de Navinum indisponible, valeurs du manifeste', error);
            }
        }
        if (erreurManifeste) throw erreurManifeste;
        return { config: defaults, ctx: null, manifest, defaults, source: 'manifeste', interactif: Configuration.interactif(null, manifest) };
    }

    /**
     * Identité de l'interactif : celle de Navinum (admin) si elle a un libellé, sinon celle du manifeste.
     * @returns {{id: (string|null), libelle: string}}
     * @private
     */
    static interactif(navinum, manifest) {
        const libelle = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');
        return {
            id: (navinum && navinum.id) || (manifest && manifest.id) || null,
            libelle: libelle(navinum && navinum.libelle) || libelle(manifest && manifest.libelle),
        };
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
