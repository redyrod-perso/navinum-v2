import { erreurs } from '../erreurs/Erreurs.js';
import { VueRelance } from './VueRelance.js';

/** Page du portail d'où ce jeu a été lancé, gardée pour cet onglet. */
const CLE = 'navinum.relance';

/**
 * Lancement qui ne vaut plus (`?nv=` inconnu ou expiré : page restée ouverte, lien ancien, contenu remplacé) : la librairie le
 * dit par-dessus le jeu et ramène au portail, d'où il se relance proprement. Rien à faire dans le jeu, qui reçoit toujours l'erreur.
 *
 * @class
 * @private
 */
export class Relance {
    /**
     * @param {NavinumAPI} api
     * @param {Window} [fenetre]
     */
    constructor(api, fenetre = globalThis.window) {
        this.api = api;
        this.fenetre = fenetre;
        this.vue = null;
    }

    /** Lancement réussi : la page du portail où revenir est retenue (l'erreur, elle, ne dit plus l'exposition). */
    retenir() {
        if (this.api.contexte?.exposition) this.stocker(this.api.bandeau.urlPortail());
    }

    /** Montre le retour au portail si le lancement ne vaut plus ; toute autre erreur (réseau, serveur) reste au jeu. */
    surErreur(erreur) {
        const doc = this.fenetre?.document;
        const perime = erreurs.est(erreur, 'LIEN_INVALIDE', 'LIEN_EXPIRE', 'INTROUVABLE'); // INTROUVABLE : jeton mal recopié
        if (!perime || this.vue || !doc?.body || this.fenetre.top !== this.fenetre.self) return; // cadre de l'admin : rien
        this.api.theme.completer(doc);
        this.vue = new VueRelance(doc, () => this.api.bandeau.naviguer(this.adresse()));
        this.vue.montrer();
    }

    /** Page retenue, seulement si elle est bien de ce Navinum ; sinon l'accueil du portail. @private */
    adresse() {
        const accueil = `${this.api.bandeau.base()}/`;
        let retenue = null;
        try { retenue = this.fenetre.sessionStorage.getItem(this.cle()); } catch (e) { /* stockage indisponible */ }
        return retenue?.startsWith(accueil) ? retenue : accueil;
    }

    /** @private */
    stocker(adresse) {
        try { this.fenetre.sessionStorage.setItem(this.cle(), adresse); } catch (e) { /* stockage indisponible */ }
    }

    /** Un même onglet peut ouvrir plusieurs jeux. @private */
    cle() {
        return `${CLE}:${this.fenetre.location.pathname}`;
    }
}

export default Relance;
