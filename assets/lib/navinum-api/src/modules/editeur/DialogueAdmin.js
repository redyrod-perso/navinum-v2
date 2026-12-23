import { erreurs } from '../erreurs/Erreurs.js';

/** Délai d'attente d'une réponse de l'admin (ms), sauf quand l'utilisateur prend son temps (médiathèque). */
const DELAI = 10000;

/**
 * Dialogue d'une page du build avec l'admin qui l'a ouverte dans un `iframe` : base de {@link Editeur} (#411) et de
 * {@link Apercu} (#580). `postMessage` seulement ; l'origine de l'admin est passée dans l'adresse (`?admin=`), chaque
 * message reçu est vérifié (origine, fenêtre parente, marque du protocole), et rien ne part vers une autre origine.
 */
export class DialogueAdmin {
    /**
     * @param {Object} options
     * @param {string} options.protocole - Marque des messages (les autres sont ignorés)
     * @param {string} [options.horsAdmin] - Message de l'erreur `EDITEUR_HORS_ADMIN` (défaut : celui du catalogue)
     * @param {Window} [options.fenetre] - Fenêtre de la page (tests) ; par défaut `window`
     * @param {number} [options.delai] - Délai d'attente d'une réponse de l'admin, en ms (défaut 10 000)
     */
    constructor({ protocole, horsAdmin, fenetre, delai = DELAI }) {
        this.protocole = protocole;
        this.horsAdmin = horsAdmin;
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
     * Origine de l'admin qui a ouvert la page (`?admin=` de l'adresse de la page), ou null si la page n'est pas ouverte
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

    /** La page est-elle ouverte par l'admin ? @returns {boolean} */
    disponible() {
        return null !== this.origineAdmin();
    }

    /**
     * Message à l'admin, réponse attendue (délai 0 : sans limite).
     * @private
     */
    demander(type, donnees = {}, delai = this.delai) {
        const origine = this.origineAdmin();
        if (null === origine) {
            return Promise.reject(erreurs.creer('EDITEUR_HORS_ADMIN', this.horsAdmin));
        }
        this.ecouter();
        const id = this.suivant++;
        return new Promise((resolve, reject) => {
            const minuterie = delai > 0 ? setTimeout(() => {
                this.attentes.delete(id);
                reject(erreurs.creer('EDITEUR_HORS_ADMIN', 'L’admin ne répond pas.'));
            }, delai) : null;
            this.attentes.set(id, { resolve, reject, minuterie });
            this.fenetre().parent.postMessage({ protocole: this.protocole, type, id, ...donnees }, origine);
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
            if (!message || this.protocole !== message.protocole) return;
            if ('reponse' !== message.type) {
                this.recevoir(message);
                return;
            }
            const attente = this.attentes.get(message.id);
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

    /**
     * Message de l'admin qui n'est pas une réponse (déjà vérifié) : à traiter par chaque dialogue.
     * @private
     */
    recevoir() {}

    /**
     * Appelle les fonctions inscrites ; l'une d'elles, fautive, n'empêche pas les autres.
     * @private
     */
    prevenir(valeur) {
        for (const rappel of this.rappels) {
            try { rappel(valeur); } catch (e) { console.error('[navinum] rappel en erreur :', e); }
        }
    }

    /** Cesse d'écouter l'admin (fin de page, tests). */
    arreter() {
        const f = this.fenetre();
        if (this.ecoute && f) f.removeEventListener('message', this.ecoute);
        this.ecoute = null;
        for (const { reject, minuterie } of this.attentes.values()) {
            if (minuterie) clearTimeout(minuterie);
            reject(erreurs.creer('EDITEUR_HORS_ADMIN', 'Dialogue avec l’admin arrêté.'));
        }
        this.attentes.clear();
        this.rappels.clear();
    }
}

export default DialogueAdmin;
