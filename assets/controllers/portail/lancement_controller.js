import { Controller } from '@hotwired/stimulus';
import { api } from '../../portail/navinum.js';

/*
 * Lancement direct d'une étape (#94, page des QR codes) : reprend le joueur de l'appareil s'il y en a un, crée le
 * lancement et ouvre l'interactif. En cas d'échec, un bouton « Jouer » permet de réessayer.
 */
export default class extends Controller {
    static targets = ['statut', 'erreur', 'bouton'];
    static values = { etape: String };

    connect() {
        if (this.hasStatutTarget) this.lancer();
    }

    async lancer() {
        this.erreurTarget.hidden = true;
        this.boutonTarget.hidden = true;
        this.statutTarget.hidden = false;
        try {
            await api.auth.reprendre().catch(() => null);
            window.location.replace(await api.portail.lancer(this.etapeValue));
        } catch (error) {
            const info = window.NavinumAPI.erreurs.decrire(error);
            this.statutTarget.hidden = true;
            this.erreurTarget.textContent = `${info.titre} : ${info.message}`;
            this.erreurTarget.hidden = false;
            this.boutonTarget.hidden = false;
        }
    }
}
