/*
 * Caméra : bornes de la salle à l'écran et zoom selon la taille de la fenêtre. Sans Phaser : la scène applique.
 */
import { TUILE, versEcran } from './projection.js';

/**
 * Rectangle de la salle à l'écran (pixels de la scène) : les quatre coins du sol, plus la hauteur des murs au fond
 * et une marge. Rend { x, y, largeur, hauteur }.
 */
export function rectangleSalle(monde, hauteurMurs, marge = 0, tuile = TUILE) {
    const coins = [[0, 0], [monde.largeur, 0], [0, monde.hauteur], [monde.largeur, monde.hauteur]].map(([x, y]) => versEcran(x, y, tuile));
    const xs = coins.map((c) => c.x);
    const ys = coins.map((c) => c.y);
    const x = Math.min(...xs) - marge;
    const y = Math.min(...ys) - hauteurMurs - marge;
    return { x, y, largeur: Math.max(...xs) + marge - x, hauteur: Math.max(...ys) + marge - y };
}

/**
 * Bornes de la caméra : la salle, élargie (et centrée) quand la vue zoomée est plus grande qu'elle ; la caméra ne
 * montre alors jamais plus de vide d'un côté que de l'autre.
 */
export function bornesCamera(salle, vueLargeur, vueHauteur, zoom) {
    const l = vueLargeur / zoom;
    const h = vueHauteur / zoom;
    const largeur = Math.max(salle.largeur, l);
    const hauteur = Math.max(salle.hauteur, h);
    return {
        x: salle.x - (largeur - salle.largeur) / 2,
        y: salle.y - (hauteur - salle.hauteur) / 2,
        largeur,
        hauteur,
    };
}

/**
 * Zoom de la caméra : environ `tuilesVisibles` tuiles dans la largeur de la vue, sans descendre sous `min` (lisible
 * sur téléphone) ni monter au-delà de `max` ; arrondi au quart pour garder des pixels nets.
 */
export function zoomPourVue(vueLargeur, vueHauteur, { tuilesVisibles = 12, min = 1, max = 3, tuile = TUILE } = {}) {
    const brut = Math.min(vueLargeur / (tuilesVisibles * tuile.largeur), vueHauteur / ((tuilesVisibles * tuile.hauteur) / 1.2));
    return Math.min(max, Math.max(min, Math.round(brut * 4) / 4));
}
