/** Morceaux communs aux écrans : la page (titre du jeu puis l'écran) et le message d'erreur de la dernière action. */
import { el, remplacer } from '../affichage/dom.js';
import { app, etatLocal } from '../etat.js';

export function afficher(...contenu) {
    remplacer(app, el('h1', {}, etatLocal.nom), ...contenu);
}

export function alerte() {
    return etatLocal.erreur ? el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, etatLocal.erreur) : null;
}
