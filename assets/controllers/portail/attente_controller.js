import { Controller } from '@hotwired/stimulus';
import { api } from '../../portail/navinum.js';
import { ACCUEIL } from '../../portail/poste.js';

/** Écran du musée qui attend le premier jeu de son exposition (#775) : il redemande sa destination, sauf si quelqu'un s'en sert. */
const ECART = 60 * 1000;

export default class extends Controller {
    connect() {
        this.minuterie = setInterval(() => {
            // Le serveur d'abord : hors ligne, l'écran resterait sur une page d'erreur du navigateur
            if (this.libre()) api.portails.contactDuPoste().then(() => { if (this.libre()) window.location.replace(ACCUEIL); }).catch(() => {});
        }, ECART);
    }

    libre() {
        return !api.auth.joueur() && !document.querySelector('dialog[open]');
    }

    disconnect() {
        clearInterval(this.minuterie);
    }
}
