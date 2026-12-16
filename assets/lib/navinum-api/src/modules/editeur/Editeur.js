import { erreurs } from '../erreurs/Erreurs.js';

/** Marque des messages échangés entre l'éditeur et l'admin (les autres messages sont ignorés). */
export const PROTOCOLE = 'navinum-editeur';

/** Délai d'attente d'une réponse de l'admin (ms), sauf pour `choisirMedia` (l'utilisateur prend son temps). */
const DELAI = 10000;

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
export class Editeur {
    /**
     * @param {Object} [options]
     * @param {Window} [options.fenetre] - Fenêtre de la page (tests) ; par défaut `window`
     * @param {number} [options.delai] - Délai d'attente d'une réponse de l'admin, en ms (défaut 10 000)
     */
    constructor({ fenetre, delai = DELAI } = {}) {
        this.fenetreInjectee = fenetre || null;
        this.delai = delai;
        this.attentes = new Map();
        this.rappels = new Set();
        this.suivant = 1;
        this.ecoute = null;
    }

    /** @private */
    fenetre() {
        return this.fenetreInjectee || (typeof window !== 'undefined' ? window : null);
    }

    /**
     * Origine de l'admin qui a ouvert l'éditeur (`?admin=` de l'adresse de la page), ou null si la page n'est pas ouverte
     * par l'admin (adresse absente ou qui n'est pas une origine : `https://hote[:port]`, sans chemin).
     * @returns {string|null}
     */
    origineAdmin() {
        const f = this.fenetre();
        if (!f || !f.location || !f.parent || f.parent === f) return null;
        let valeur;
        try {
            valeur = new URL(f.location.href).searchParams.get('admin');
            return valeur && /^https?:$/.test(new URL(valeur).protocol) && new URL(valeur).origin === valeur ? valeur : null;
        } catch (e) {
            return null;
        }
    }

    /** La page est-elle ouverte par l'admin (onglet « Éditeur du jeu ») ? @returns {boolean} */
    disponible() {
        return null !== this.origineAdmin();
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

    /**
     * Message à l'admin, réponse attendue (délai 0 : sans limite).
     * @private
     */
    demander(type, donnees = {}, delai = this.delai) {
        const origine = this.origineAdmin();
        if (null === origine) {
            return Promise.reject(erreurs.creer('EDITEUR_HORS_ADMIN'));
        }
        this.ecouter();
        const id = this.suivant++;
        return new Promise((resolve, reject) => {
            const minuterie = delai > 0 ? setTimeout(() => {
                this.attentes.delete(id);
                reject(erreurs.creer('EDITEUR_HORS_ADMIN', 'L’admin ne répond pas.'));
            }, delai) : null;
            this.attentes.set(id, { resolve, reject, minuterie });
            this.fenetre().parent.postMessage({ protocole: PROTOCOLE, type, id, ...donnees }, origine);
        });
    }

    /**
     * Réception : seulement de l'admin (origine et fenêtre parente vérifiées).
     * @private
     */
    ecouter() {
        const f = this.fenetre();
        if (this.ecoute || !f) return;
        this.ecoute = (event) => {
            const message = event.data;
            const origine = this.origineAdmin();
            if (null === origine || event.origin !== origine || event.source !== f.parent) return;
            if (!message || PROTOCOLE !== message.protocole) return;
            if ('erreurs' === message.type) {
                this.annoncer(message.erreurs);
                return;
            }
            const attente = 'reponse' === message.type ? this.attentes.get(message.id) : null;
            if (!attente) return;
            this.attentes.delete(message.id);
            if (attente.minuterie) clearTimeout(attente.minuterie);
            if (message.erreur) {
                attente.reject(erreurs.creer(message.code || 'VALIDATION', String(message.erreur)));
            } else {
                attente.resolve(message.resultat ?? null);
            }
        };
        f.addEventListener('message', this.ecoute);
    }

    /** @private */
    annoncer(liste) {
        const propres = Array.isArray(liste) ? liste.map(String) : [];
        for (const rappel of this.rappels) {
            try { rappel(propres); } catch (e) { /* un rappel fautif n'empêche pas les autres */ }
        }
    }

    /** Cesse d'écouter l'admin (fin de page, tests). */
    arreter() {
        const f = this.fenetre();
        if (this.ecoute && f) f.removeEventListener('message', this.ecoute);
        this.ecoute = null;
        for (const { reject, minuterie } of this.attentes.values()) {
            if (minuterie) clearTimeout(minuterie);
            reject(erreurs.creer('EDITEUR_HORS_ADMIN', 'Éditeur arrêté.'));
        }
        this.attentes.clear();
        this.rappels.clear();
    }
}

export default Editeur;
