import { Controller } from '@hotwired/stimulus';

/* Envoie son formulaire dès l'ouverture de la page (#128) ; sans script, le visiteur appuie sur le bouton. */
export default class extends Controller {
    connect() {
        this.element.requestSubmit();
    }
}
