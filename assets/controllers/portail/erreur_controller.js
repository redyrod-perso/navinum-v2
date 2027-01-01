import { Controller } from '@hotwired/stimulus';
import { Chemin } from '../../portail/chemin/chemin.js';
import { tracerErreur } from '../../portail/erreur.js';

/* Page d'erreur (#747) : le chemin se trace une fois, tout seul. Décoratif : le message et le bouton n'en dépendent pas. */
const DUREE = 5;

export default class extends Controller {
    static targets = ['toile'];

    connect() {
        this.chemin = new Chemin(this.toileTarget, { scenes: [], duree: DUREE, tracer: (nombre, cadre) => tracerErreur(cadre, this.lirePage()) });
    }

    disconnect() {
        this.chemin.arreter();
    }

    /** Place laissée aux chiffres au-dessus du message, et place du bouton. */
    lirePage() {
        const haut = this.toileTarget.getBoundingClientRect().top;
        const message = this.element.querySelector('main');
        const texte = document.createRange(); // ses lignes, pas la largeur du titre
        texte.selectNodeContents(message.querySelector('h1'));
        const titre = texte.getBoundingClientRect();
        const bouton = message.querySelector('a').getBoundingClientRect();
        const ecart = parseFloat(getComputedStyle(message).paddingBottom);
        return {
            zone: { haut: Math.max(message.getBoundingClientRect().top - haut, ecart), bas: titre.top - haut - 2 * ecart },
            texte: titre.right,
            bouton: { droite: bouton.right, milieu: (bouton.top + bouton.bottom) / 2 - haut },
        };
    }
}
