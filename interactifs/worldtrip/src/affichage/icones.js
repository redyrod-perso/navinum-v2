/*
 * Icônes du HUD (#513) : petits dessins vectoriels en `currentColor` (la couleur vient du thème, styles.css), purement
 * décoratifs (`aria-hidden`) : le nom accessible est porté par le texte du bouton ou du compteur.
 */
const SVG = 'http://www.w3.org/2000/svg';

const TRACES = {
    // Cadenas (niveau encore fermé, #697)
    cadenas: 'M12 2a5 5 0 0 0-5 5v3H5v12h14V10h-2V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 0 1 6 0v3H9Z',
    // Sac (objets ramassés)
    objets: 'M8 8V6a4 4 0 0 1 8 0v2h3l1 13H4L5 8h3Zm2 0h4V6a2 2 0 0 0-4 0v2Z',
    // Étoile (XP)
    xp: 'M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.5L12 17.3l-5.9 3.2 1.3-6.5-4.9-4.6 6.6-.8Z',
    // Édifice à colonnes (monuments)
    monuments: 'M12 2 2 7v2h20V7L12 2ZM4 11h2.5v7H4v-7Zm4.75 0h2.5v7h-2.5v-7Zm4 0h2.5v7h-2.5v-7Zm4.75 0H20v7h-2.5v-7ZM2 20h20v2H2v-2Z',
    // Boussole (lieux proches)
    autour: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm4 4-5.5 2.5L8 16l5.5-2.5L16 8Zm-4 2.6a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8Z',
    // Silhouette (portrait du tutoriel sans image, #581)
    personnage: 'M12 3a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9ZM3 22c0-5 4-8 9-8s9 3 9 8H3Z',
    // Coche (tutoriel lu)
    coche: 'M9.2 18.6 2.8 12.2l2-2 4.4 4.4L19.2 4.6l2 2-12 12Z',
    // Croix (fermer, masquer)
    croix: 'M5.6 4.2 12 10.6l6.4-6.4 1.4 1.4-6.4 6.4 6.4 6.4-1.4 1.4-6.4-6.4-6.4 6.4-1.4-1.4 6.4-6.4-6.4-6.4 1.4-1.4Z',
    // Carnet
    carnet: 'M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm0 2v11h12V4H6Zm0 13v3h12v-3H6Z',
    // Menu (trois traits)
    menu: 'M3 5h18v2.5H3V5Zm0 5.75h18v2.5H3v-2.5Zm0 5.75h18V19H3v-2.5Z',
    // Chevron (mission dépliable)
    chevron: 'M6.4 8.6 12 14.2l5.6-5.6L19 10l-7 7-7-7 1.4-1.4Z',
    // Drapeau (progression du voyage)
    drapeau: 'M5 2h2v20H5V2Zm3 1h11l-2.5 4.5L19 12H8V3Z',
    // Micro (parler, messages vocaux #528)
    parler: 'M12 2a3.5 3.5 0 0 1 3.5 3.5v6a3.5 3.5 0 0 1-7 0v-6A3.5 3.5 0 0 1 12 2Zm-7 9.5h2a5 5 0 0 0 10 0h2a7 7 0 0 1-6 6.93V21h3v2H8v-2h3v-2.57a7 7 0 0 1-6-6.93Z',
    // Haut-parleur (sons du jeu, #676)
    son: 'M3 9h4l5-4.5v15L7 15H3V9Zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4ZM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6Z',
    // Haut-parleur barré (sons du jeu coupés)
    sonCoupe: 'M3 9h4l5-4.5v15L7 15H3V9Zm13.3-.7 2.2 2.2 2.2-2.2 1.4 1.4-2.2 2.3 2.2 2.2-1.4 1.4-2.2-2.2-2.2 2.2-1.4-1.4 2.2-2.2-2.2-2.3 1.4-1.4Z',
    // Bulle de paroles, et barrée (voix des autres joueurs, à ne pas confondre avec les sons du jeu, #676)
    voix: 'M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-5 5v-5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 4v2h12V7H6Zm0 4v2h8v-2H6Z',
    voixCoupee: 'M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-5 5v-5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm5.4 2.8L8 7.2l2.6 2.8L8 12.8l1.4 1.4 2.6-2.8 2.6 2.8 1.4-1.4-2.6-2.8L16 7.2l-1.4-1.4L12 8.6 9.4 5.8Z',
    // Lecture (écouter un message bloqué par le navigateur)
    ecouter: 'M7 4v16l13-8L7 4Z',
    // Flèche vers la droite, et demi-tour (bulle de direction, #675)
    fleche: 'M12.5 3.5 21 12l-8.5 8.5-2.1-2.1 4.9-4.9H3v-3h12.3l-4.9-4.9 2.1-2.1Z',
    demiTour: 'M19 21h-2.5V10a4.5 4.5 0 0 0-9 0v4H11l-4.8 5.5L1.5 14H5v-4a7 7 0 0 1 14 0v11Z',
    // Aiguille de la boussole « À faire » (#766), vers le haut
    aiguille: 'M12 1.5 18.6 21 12 16.8 5.4 21Z',
    // Clavier (rappel des touches)
    touches: 'M2 6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6Zm2 0v12h16V6H4Zm2 2h2v2H6V8Zm4 0h2v2h-2V8Zm4 0h2v2h-2V8Zm4 0h2v2h-2V8ZM6 12h2v2H6v-2Zm4 0h2v2h-2v-2Zm4 0h2v2h-2v-2Zm-6 4h8v2H8v-2Z',
};

/** Icône `nom` (clé de TRACES) en SVG, classe `wt-icone` (+ `classe`). */
export function icone(nom, classe = '') {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', `wt-icone ${classe}`.trim());
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const chemin = document.createElementNS(SVG, 'path');
    chemin.setAttribute('d', TRACES[nom]);
    chemin.setAttribute('fill', 'currentColor');
    chemin.setAttribute('fill-rule', 'evenodd');
    svg.append(chemin);
    return svg;
}
