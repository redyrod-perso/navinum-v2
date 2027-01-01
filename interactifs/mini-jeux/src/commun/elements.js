/* Petits éléments de page : jamais de HTML construit à partir d'un texte de la configuration. */
export function el(balise, attributs = {}, ...enfants) {
    const noeud = document.createElement(balise);
    for (const [nom, valeur] of Object.entries(attributs)) {
        if (nom.startsWith('on')) noeud.addEventListener(nom.slice(2), valeur);
        else if (valeur !== false && valeur != null) noeud.setAttribute(nom, valeur === true ? '' : valeur);
    }
    noeud.append(...enfants.flat().filter((e) => e != null && e !== false));
    return noeud;
}

const SVG = 'http://www.w3.org/2000/svg';
const TRACES = {
    pause: [{ d: 'M6 4h4v16H6zM14 4h4v16h-4z' }],
    son: [{ d: 'M3 9v6h4l5 5V4L7 9z' }, { d: 'M15 8a5 5 0 0 1 0 8M17.5 5a9 9 0 0 1 0 14', trait: 2 }],
    muet: [{ d: 'M3 9v6h4l5 5V4L7 9z' }, { d: 'M16 9l6 6M22 9l-6 6', trait: 2 }],
    gauche: [{ d: 'M16 4v16L5 12z' }],
    droite: [{ d: 'M8 4v16l11-8z' }],
    saut: [{ d: 'M12 3l8 9h-5v8H9v-8H4z' }],
    doigt: [{ d: 'M10 13V5a2 2 0 0 1 4 0v7l4 1c2 1 2 2 1 4l-2 5h-7l-4-6c-1-2 1-3 4-3zM3 6h4M3 6l2-2M3 6l2 2M21 6h-4M21 6l-2-2M21 6l-2 2', trait: 1.8 }],
};

/** Icône dessinée en code, de la couleur du texte ; décorative : le bouton porte son nom. */
export function icone(nom) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    for (const { d, trait } of TRACES[nom]) {
        const chemin = document.createElementNS(SVG, 'path');
        const pose = trait
            ? { fill: 'none', stroke: 'currentColor', 'stroke-width': trait, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
            : { fill: 'currentColor' };
        for (const [cle, valeur] of Object.entries({ d, ...pose })) chemin.setAttribute(cle, valeur);
        svg.append(chemin);
    }
    return svg;
}
