/**
 * Plein écran (#197) : mettre la page (le jeu, le portail) en plein écran, en sortir, savoir si c'est possible.
 * Utilisé par le bouton du bandeau Navinum et par celui du portail ; un jeu peut aussi l'appeler directement.
 *
 * Toujours sur action du joueur (le navigateur l'exige). Non disponible sur iPhone (Safari ne met pas une page en plein
 * écran) : `possible()` rend alors false et le bouton est masqué.
 *
 * @example
 * if (api.pleinEcran.possible()) bouton.hidden = false;
 * bouton.onclick = () => api.pleinEcran.basculer();
 * api.pleinEcran.onChange(actif => bouton.setAttribute('aria-pressed', String(actif)));
 */
export class PleinEcran {
    /** @param {Document} [doc] - Document (tests) ; par défaut celui de la page */
    constructor(doc) {
        this.docInjecte = doc || null;
    }

    /** @private */
    doc() {
        return this.docInjecte || (typeof document !== 'undefined' ? document : null);
    }

    /** Le plein écran est-il possible sur cet appareil ? @returns {boolean} */
    possible() {
        const d = this.doc();
        if (!d || !d.documentElement) return false;
        const el = d.documentElement;
        return Boolean((d.fullscreenEnabled || d.webkitFullscreenEnabled) && (el.requestFullscreen || el.webkitRequestFullscreen));
    }

    /** La page est-elle en plein écran ? @returns {boolean} */
    actif() {
        const d = this.doc();
        return Boolean(d && (d.fullscreenElement || d.webkitFullscreenElement));
    }

    /**
     * Entre en plein écran, ou en sort. Jamais bloquant : un refus du navigateur est ignoré.
     * @returns {Promise<boolean>} l'état après la bascule
     */
    async basculer() {
        const d = this.doc();
        if (!this.possible()) return false;
        try {
            if (this.actif()) {
                await (d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen());
            } else {
                const el = d.documentElement;
                await (el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen());
            }
        } catch (e) {
            /* refusé par le navigateur (pas d'action du joueur, réglage) : on reste comme on était */
        }
        return this.actif();
    }

    /**
     * Écran de la page (`screen`), celui du document injecté en test.
     * @private
     */
    ecran() {
        if (this.docInjecte) return this.docInjecte.defaultView?.screen || null;
        return typeof screen !== 'undefined' ? screen : null;
    }

    /**
     * Verrouille l'orientation de l'écran (#321), par exemple en paysage pour un jeu qui s'y joue mieux. Le navigateur
     * ne l'accepte qu'en plein écran et sur certains appareils (Android ; pas sur iPhone ni sur ordinateur) : ailleurs,
     * rend false, sans erreur. Le verrou tombe de lui-même à la sortie du plein écran.
     *
     * @param {'landscape'|'portrait'|'any'|'natural'|string} [orientation='landscape'] - Valeur de `screen.orientation.lock()`
     * @returns {Promise<boolean>} true si l'orientation est verrouillée
     * @example
     * // Jeu en paysage : verrouiller dès que le joueur passe en plein écran (bouton du bandeau)
     * api.pleinEcran.onChange(actif => { if (actif) api.pleinEcran.verrouillerOrientation('landscape'); });
     */
    async verrouillerOrientation(orientation = 'landscape') {
        const o = this.ecran()?.orientation;
        if (!o || typeof o.lock !== 'function' || !this.actif()) return false;
        try {
            await o.lock(orientation);
            return true;
        } catch (e) {
            return false; // appareil qui ne le permet pas, ou refus du navigateur
        }
    }

    /** Libère l'orientation verrouillée par {@link PleinEcran#verrouillerOrientation} (sans effet sinon). */
    deverrouillerOrientation() {
        const o = this.ecran()?.orientation;
        try {
            if (o && typeof o.unlock === 'function') o.unlock();
        } catch (e) {
            /* rien de verrouillé */
        }
    }

    /**
     * Suit les entrées et sorties du plein écran (bouton, touche Échap, geste du système).
     * @param {function(boolean): void} callback
     * @returns {function(): void} Fonction de désabonnement
     */
    onChange(callback) {
        const d = this.doc();
        if (!d || !d.addEventListener) return () => {};
        const ecoute = () => callback(this.actif());
        d.addEventListener('fullscreenchange', ecoute);
        d.addEventListener('webkitfullscreenchange', ecoute);
        return () => {
            d.removeEventListener('fullscreenchange', ecoute);
            d.removeEventListener('webkitfullscreenchange', ecoute);
        };
    }
}

export default PleinEcran;
