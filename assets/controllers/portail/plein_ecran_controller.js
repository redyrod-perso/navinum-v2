import { Controller } from '@hotwired/stimulus';
import { api } from '../../portail/navinum.js';

/*
 * Bouton plein écran du portail (#197), le même que celui du bandeau des jeux : visible seulement si l'appareil le
 * permet (pas sur iPhone), état suivi même quand on sort par Échap ou par un geste du système.
 */
export default class extends Controller {
    connect() {
        if (!api.pleinEcran.possible()) return;
        this.element.hidden = false;
        this.majEtat(api.pleinEcran.actif());
        this.arret = api.pleinEcran.onChange((actif) => this.majEtat(actif));
    }

    disconnect() {
        if (this.arret) this.arret();
    }

    basculer() {
        api.pleinEcran.basculer();
    }

    majEtat(actif) {
        const texte = actif ? 'Quitter le plein écran' : 'Plein écran';
        if (!this.element.querySelector('svg')) { // bouton du menu du profil (#704) : son texte dit tout
            this.element.textContent = texte;
            return;
        }
        this.element.setAttribute('aria-pressed', String(actif));
        this.element.setAttribute('aria-label', texte);
        this.element.title = texte;
        this.element.classList.toggle('portail-plein-ecran--actif', actif);
    }
}
