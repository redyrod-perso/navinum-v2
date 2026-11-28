import { Controller } from '@hotwired/stimulus';
import { api } from '../../portail/navinum.js';

/*
 * « Mot de passe oublié » (#90) : envoi de la demande puis page de confirmation ; sur la confirmation, « Renvoyer »
 * se réactive après un délai (compte à rebours). La réponse ne dit jamais si le compte existe.
 */
export default class extends Controller {
    static targets = ['erreur', 'info', 'renvoyer'];
    static values = { confirmation: String, email: String, retour: String, delai: Number };

    connect() {
        if (this.hasRenvoyerTarget) this.attendre();
    }

    disconnect() {
        clearInterval(this.minuteur);
    }

    async envoyer(event) {
        event.preventDefault();
        const email = new FormData(event.target).get('email');
        this.erreurTarget.hidden = true;
        try {
            await api.auth.motDePasseOublie(email, { retour: this.retourValue || undefined });
            const parametres = new URLSearchParams({ email });
            if (this.retourValue) parametres.set('retour', this.retourValue);
            window.location.assign(`${this.confirmationValue}?${parametres}`);
        } catch (error) {
            this.erreur(error);
        }
    }

    async renvoyer() {
        this.renvoyerTarget.disabled = true;
        try {
            const { message } = await api.auth.motDePasseOublie(this.emailValue, { retour: this.retourValue || undefined });
            this.infoTarget.textContent = message;
            this.infoTarget.hidden = false;
            this.erreurTarget.hidden = true;
        } catch (error) {
            this.erreur(error);
        }
        this.attendre();
    }

    /** « Renvoyer » désactivé pendant le délai, avec le temps restant. */
    attendre() {
        let reste = this.delaiValue || 60;
        const maj = () => {
            this.renvoyerTarget.disabled = reste > 0;
            this.renvoyerTarget.textContent = reste > 0 ? `Renvoyer (${reste} s)` : 'Renvoyer';
            reste -= 1;
            if (reste < -1) clearInterval(this.minuteur);
        };
        clearInterval(this.minuteur);
        maj();
        this.minuteur = setInterval(maj, 1000);
    }

    erreur(error) {
        const info = window.NavinumAPI.erreurs.decrire(error);
        this.erreurTarget.textContent = `${info.titre} : ${info.message}`;
        this.erreurTarget.hidden = false;
    }
}
