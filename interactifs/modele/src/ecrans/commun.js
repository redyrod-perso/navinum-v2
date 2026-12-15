/** Morceaux communs aux écrans : la page (titre du jeu puis l'écran) et le message d'erreur de la dernière action. */
import { el, remplacer } from '../affichage/dom.js';
import { app, etatLocal } from '../etat.js';

/** Écran du jeu, sous son titre. Les écrans communs d'entrée, s'ils étaient affichés, sont retirés. */
export function afficher(...contenu) {
    afficherPage(el('h1', {}, etatLocal.nom), ...contenu);
}

/** Page sans le titre du jeu (écrans communs d'entrée en partie : ils affichent eux-mêmes le nom du jeu). */
export function afficherPage(...contenu) {
    etatLocal.retirerEntree?.();
    etatLocal.retirerEntree = null;
    etatLocal.zoneEntree = null;
    app.classList.remove('en-page--entree');
    remplacer(app, ...contenu);
}

export function alerte() {
    return etatLocal.erreur ? el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, etatLocal.erreur) : null;
}
