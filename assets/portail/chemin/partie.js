/*
 * Partie ouverte aux autres visiteurs, greffée sur une scène du chemin animé (#500) : sur le bord de l'anneau, du côté du
 * texte, l'avatar de son hôte et une place vide à prendre. Calcul seulement ; dessin dans dessin-visiteurs.js, texte et
 * bouton en HTML dans la page.
 */
import { projeter } from './camera.js';
import { ZONE_MIN } from './scene.js';

/** Diamètre des deux pions, en unités du sol. */
export const PION_PARTIE = 0.52;
/** Angle au sol de la place vide, vers l'avant de la scène, et écart jusqu'à l'hôte, en diamètres. */
const ANGLE = 0.22;
const ECART = 1.42;
/** Les pions mordent un peu sur l'anneau, en unités du sol. */
const RETRAIT = 0.06;

/**
 * Pieds des deux pions.
 * @param {{x: number, z: number, rayon: number, cote: number, texte?: {place: string}}} scene - scène d'un plan
 * @returns {{libre: {x: number, z: number}, hote: {x: number, z: number}}} `libre` : la place à prendre, la plus près du texte
 */
export function placerPartie({ x, z, rayon, cote, texte }) {
    const sens = (texte?.place ?? 'cote') === 'cote' && cote < 0 ? -1 : 1;
    const bord = rayon - RETRAIT;
    const autour = (angle) => ({ x: x + sens * Math.cos(angle) * bord, z: z - Math.sin(angle) * bord });
    return { libre: autour(ANGLE), hote: autour(ANGLE + (ECART * PION_PARTIE) / rayon) };
}

/** Vrai si le point de la toile touche l'un des deux pions. */
export function touchePartie(vue, scene, px, py) {
    return Object.values(placerPartie(scene)).some(({ x, z }) => {
        const p = projeter(vue, x, 0, z);
        const rayon = (PION_PARTIE * p.k) / 2;
        return Math.hypot(px - p.x, py - (p.y - rayon)) <= Math.max(ZONE_MIN / 2, rayon);
    });
}
