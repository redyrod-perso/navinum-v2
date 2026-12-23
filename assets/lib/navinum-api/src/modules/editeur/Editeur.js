import { erreurs } from '../erreurs/Erreurs.js';
import { DialogueAdmin } from './DialogueAdmin.js';

/** Marque des messages échangés entre l'éditeur et l'admin (les autres messages sont ignorés). */
export const PROTOCOLE = 'navinum-editeur';

/**
 * Éditeur dédié d'un interactif (#411) : page livrée par le jeu (`x-navinum.editeur.page` du manifeste), ouverte par
 * l'admin dans un onglet « Éditeur du jeu », quand le formulaire générique ne suffit pas (placer des zones sur une image,
 * poser des personnages sur un plan…).
 *
 * La page est chargée dans un `iframe` sur le sous-domaine des interactifs (autre origine que l'admin, aucun cookie de
 * session) et ne parle à l'admin que par `postMessage` : l'origine de l'admin est passée dans l'adresse (`?admin=`), et
 * chaque message reçu est vérifié (origine et fenêtre parente). L'éditeur ne parle jamais au serveur : l'admin applique
 * la configuration proposée à ses onglets, et le serveur la valide avec le schéma à l'enregistrement, comme le
 * formulaire. Les secrets (`x-navinum.secret`) arrivent masqués `•••` : un masque laissé tel quel garde la valeur.
 *
 * Fourni par `api.editeur` ; une page d'éditeur n'a pas besoin de lancement (`?nv=`) ni de joueur.
 *
 * @example
 * const { config, schema, medias, erreurs } = await api.editeur.lire();
 * api.editeur.valide((liste) => afficherErreurs(liste));          // erreurs du serveur et des propositions
 * const { erreurs: aCorriger } = await api.editeur.proposer({ ...config, zones });
 * const image = await api.editeur.choisirMedia({ actuel: config.image }); // { valeur, adresse } ou null
 */
export class Editeur extends DialogueAdmin {
    /**
     * @param {Object} [options]
     * @param {Window} [options.fenetre] - Fenêtre de la page (tests) ; par défaut `window`
     * @param {number} [options.delai] - Délai d'attente d'une réponse de l'admin, en ms (défaut 10 000)
     */
    constructor(options = {}) {
        super({ ...options, protocole: PROTOCOLE });
    }

    /**
     * Configuration à éditer, telle qu'elle est dans les onglets de l'admin (modifications non enregistrées comprises).
     * @returns {Promise<{config: Object, schema: Object, medias: Object<string, string>, erreurs: string[]}>}
     *   `schema` : le schéma complet (réglages communs compris) ; `medias` : adresse absolue de chaque image citée par la
     *   configuration (valeur → adresse, pour l'afficher) ; `erreurs` : celles du serveur au dernier enregistrement.
     * @throws {NavinumAPIError} `EDITEUR_HORS_ADMIN` si la page n'est pas ouverte par l'admin, ou si l'admin ne répond pas
     */
    lire() {
        return this.demander('lire');
    }

    /**
     * Propose une nouvelle configuration (complète) : l'admin la reporte dans ses onglets, la vérifie avec le schéma et
     * rend les erreurs (aussi transmises à `valide()`). Rien n'est enregistré : l'utilisateur enregistre dans l'admin, et
     * le serveur valide encore.
     * @param {Object} config - Configuration complète
     * @returns {Promise<{erreurs: string[]}>}
     * @throws {NavinumAPIError} `VALIDATION` si `config` n'est pas un objet ; `EDITEUR_HORS_ADMIN`
     */
    proposer(config) {
        if (null === config || 'object' !== typeof config || Array.isArray(config)) {
            return Promise.reject(erreurs.creer('VALIDATION', 'La configuration proposée doit être un objet.'));
        }
        return this.demander('proposer', { config: JSON.parse(JSON.stringify(config)) });
    }

    /**
     * Ouvre la médiathèque de l'admin pour choisir une image.
     * @param {Object} [options]
     * @param {string} [options.actuel] - Valeur actuelle (mise en avant)
     * @returns {Promise<{valeur: string, adresse: string}|null>} `valeur` à mettre dans la configuration, `adresse`
     *   absolue pour l'afficher ; null si l'utilisateur ferme sans choisir
     * @throws {NavinumAPIError} `EDITEUR_HORS_ADMIN`
     */
    choisirMedia({ actuel = null } = {}) {
        return this.demander('choisirMedia', { actuel }, 0);
    }

    /**
     * Suit les erreurs affichées par l'admin pour la configuration : celles du serveur (au dernier enregistrement) et
     * celles de chaque proposition.
     * @param {function(string[]): void} rappel
     * @returns {function(): void} Fonction de retrait
     */
    valide(rappel) {
        this.ecouter();
        this.rappels.add(rappel);
        return () => this.rappels.delete(rappel);
    }

    /** @private */
    recevoir(message) {
        if ('erreurs' === message.type) this.prevenir(Array.isArray(message.erreurs) ? message.erreurs.map(String) : []);
    }
}

export default Editeur;
