/* Petit outil de rendu de la page : du DOM, jamais de HTML construit à partir de textes (configuration, joueur). */
import { app, jeu } from '../contexte.js';

export function el(balise, attributs = {}, ...enfants) {
    const noeud = document.createElement(balise);
    for (const [nom, valeur] of Object.entries(attributs)) {
        if (nom.startsWith('on')) noeud.addEventListener(nom.slice(2), valeur);
        else if (valeur === true) noeud.setAttribute(nom, '');
        else if (valeur !== false && valeur != null) noeud.setAttribute(nom, valeur);
    }
    for (const enfant of enfants.flat()) {
        if (enfant != null && enfant !== false) noeud.append(enfant instanceof Node ? enfant : document.createTextNode(String(enfant)));
    }
    return noeud;
}

export const nombre = (n) => Math.round(n).toLocaleString('fr-FR');

/** Le mineur du plateau (#319), en vignette décorative dans le titre des écrans (pose : repos ou inquiet). */
export function mascotte(pose = 'repos') {
    return el('span', {
        class: `dv-mascotte dv-mascotte--${pose}`,
        'aria-hidden': 'true',
        style: `background-image: url("${new URL('graphismes/mineur.png', document.baseURI).href}")`,
    });
}

export function afficher(...contenu) {
    app.className = 'nv-conteneur dv-page';
    app.replaceChildren(el('h1', { class: 'dv-titre' }, mascotte(), jeu.nom), ...contenu);
}
