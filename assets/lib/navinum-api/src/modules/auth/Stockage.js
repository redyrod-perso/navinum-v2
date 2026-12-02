/** Clé de stockage du joueur conservé sur l'appareil. */
export const VISITEUR_STORAGE_KEY = 'navinum.visiteur';

/** Clé de stockage de la dernière partie multijoueur, pour y revenir après un rechargement (#276). */
export const PARTIE_STORAGE_KEY = 'navinum.partie';

/**
 * Données conservées sur l'appareil : le joueur (profil public, jeton, secret d'appareil), et la dernière partie
 * multijoueur (#276, groupe et libellé, aucun secret).
 *
 * Seul endroit de la librairie qui touche au stockage du navigateur : les interactifs n'y accèdent jamais
 * directement. Le stockage se règle avec l'option `storage` de NavinumAPI (`localStorage` par défaut,
 * `null` pour ne rien conserver). Toutes les opérations tolèrent un stockage indisponible ou plein.
 *
 * @class
 */
export class Stockage {
    /**
     * @param {Config} config - Configuration de la librairie (`config.storage`)
     * @param {string} [cle] - Clé de stockage (le joueur par défaut)
     */
    constructor(config, cle = VISITEUR_STORAGE_KEY) {
        this.config = config;
        this.cle = cle;
    }

    /**
     * Donnée conservée (le joueur par défaut), ou null (aucun, stockage indisponible ou illisible).
     * @returns {Object|null}
     */
    lire() {
        const storage = this.config.storage;
        if (!storage) {
            return null;
        }
        try {
            return JSON.parse(storage.getItem(this.cle) || 'null');
        } catch (error) {
            return null;
        }
    }

    /**
     * @param {Object} donnee - Le joueur, ou la partie
     */
    ecrire(donnee) {
        try {
            this.config.storage?.setItem(this.cle, JSON.stringify(donnee));
        } catch (error) { /* stockage indisponible ou plein : la donnée ne sera pas retrouvée */ }
    }

    effacer() {
        try {
            this.config.storage?.removeItem(this.cle);
        } catch (error) { /* stockage indisponible */ }
    }
}

export default Stockage;
