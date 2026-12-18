import { NavinumAPIError } from '../../core/Errors.js';

/**
 * Ressources lourdes de l'interactif (#485) : modèles 3D, relief, sons longs… trop gros pour le build. Ils sont servis
 * hors Git par l'hôte des ressources de Navinum (réglage `RESSOURCES_URL` du serveur), sous un nom qui porte
 * l'empreinte du contenu. L'interactif ne connaît que leur **chemin logique**, déclaré dans son manifeste
 * (`x-navinum.ressources` à la racine du `configSchema`, écrit par `bin/publier-ressources`), et demande l'adresse ici.
 * Le chargement reste celui du moteur (chargeur glTF de Babylon.js, `Image`, `Audio`…).
 *
 * Adresses :
 * - **lancé par Navinum** (`?nv=`) : celles du contexte de lancement (`ctx.ressources`), calculées par le serveur ;
 * - **mode autonome** : déclaration du manifeste lu par `api.configuration.charger()`, sous
 *   `<base>/<id de l'interactif>/<fichier>` ; base = `window.APP_CONFIG.RESSOURCES_URL`, sinon `/ressources` de la
 *   page (Navinum sert `public/ressources/`).
 *
 * @example
 * await api.configuration.charger();
 * const adresse = api.ressources.url('modeles/vieux-port.glb');
 * await BABYLON.SceneLoader.AppendAsync('', adresse, scene);
 */
export class Ressources {
    /** @param {NavinumAPI} api */
    constructor(api) {
        this.api = api;
    }

    /**
     * Adresses de toutes les ressources déclarées, par chemin logique.
     *
     * @returns {Object<string, string>} `{}` si l'interactif n'en déclare pas (ou avant `api.configuration.charger()`
     *          en mode autonome)
     */
    liste() {
        const lancees = this.api.contexte?.ressources;
        if (lancees && typeof lancees === 'object') {
            return { ...lancees };
        }
        const manifeste = this.api.configuration?.manifest ?? null;
        return Ressources.depuisManifeste(manifeste, Ressources.baseAutonome());
    }

    /**
     * Adresse d'une ressource déclarée.
     *
     * @param {string} chemin - Chemin logique déclaré dans le manifeste (ex. `modeles/vieux-port.glb`)
     * @returns {string} Adresse complète
     * @throws {NavinumAPIError} code `INTROUVABLE` si le chemin n'est pas déclaré
     */
    url(chemin) {
        const adresse = this.liste()[chemin];
        if (!adresse) {
            const erreur = new NavinumAPIError(`Ressource non déclarée dans le manifeste : ${chemin}`);
            erreur.code = 'INTROUVABLE';
            throw erreur;
        }
        return adresse;
    }

    /**
     * Adresses tirées d'un manifeste (mode autonome) : `<base>/<id>/<fichier>` pour chaque ressource déclarée.
     *
     * @param {Object|null} manifeste - Contenu de `navinum.json`
     * @param {string} base - Adresse de base des ressources
     * @returns {Object<string, string>}
     */
    static depuisManifeste(manifeste, base) {
        const declaration = manifeste?.configSchema?.['x-navinum']?.ressources;
        if (!manifeste?.id || !declaration || typeof declaration !== 'object') {
            return {};
        }
        const urls = {};
        for (const [chemin, ressource] of Object.entries(declaration)) {
            if (typeof ressource?.fichier === 'string' && !ressource.fichier.includes('/')) {
                urls[chemin] = `${base.replace(/\/+$/, '')}/${manifeste.id}/${ressource.fichier}`;
            }
        }
        return urls;
    }

    /** Base du mode autonome : `window.APP_CONFIG.RESSOURCES_URL`, sinon `/ressources` de la page. */
    static baseAutonome() {
        const w = typeof window !== 'undefined' ? window : null;
        return w?.APP_CONFIG?.RESSOURCES_URL || `${w?.location?.origin ?? ''}/ressources`;
    }
}

export default Ressources;
