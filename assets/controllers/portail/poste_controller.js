import { Controller } from '@hotwired/stimulus';
import { api } from '../../portail/navinum.js';

/*
 * Page ouverte sur un poste (#128, posé par le serveur) : une page laissée ouverte ne fait plus de requête, elle signale
 * donc que l'écran est toujours là. Un jeu lancé depuis le poste le fait lui-même (librairie, module lancement).
 */
const ECART = 5 * 60 * 1000;

export default class extends Controller {
    connect() {
        this.minuterie = setInterval(() => { api.portails.contactDuPoste().catch(() => {}); }, ECART);
    }

    disconnect() {
        clearInterval(this.minuterie);
    }
}
