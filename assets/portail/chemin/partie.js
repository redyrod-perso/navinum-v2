/*
 * Partie ouverte aux autres visiteurs, greffée sur une scène du chemin animé (#500) : sur le bord de l'anneau, du côté du
 * texte, l'avatar de son hôte et une place vide à prendre. Calcul seulement ; dessin dans dessin-visiteurs.js, texte et
 * bouton en HTML dans la page. De même pour un rendez-vous programmé (#501) : une horloge posée à la place vide.
 */
import { projeter } from './camera.js';
import { TOUR } from './outils.js';
import { ZONE_MIN } from './scene.js';

/** Diamètre des deux pions, en unités du sol. */
export const PION_PARTIE = 0.52;
/** Diamètre de l'horloge d'un rendez-vous, à plat sur le sol. */
export const HORLOGE = 0.6;
/** L'horloge annoncée seule rentre plus dans l'anneau que les pions : à plat, elle toucherait le texte. */
const RETRAIT_HORLOGE = 0.2;
/** Angle au sol de la place vide, vers l'avant de la scène, et écart jusqu'à l'hôte, en diamètres. */
const ANGLE = 0.22;
const ECART = 1.42;
/** Les pions mordent un peu sur l'anneau, en unités du sol. */
const RETRAIT = 0.06;

/** Point du bord d'une scène, du côté de son texte. */
function autour({ x, z, rayon, cote, texte }, angle, retrait = RETRAIT) {
    const sens = (texte?.place ?? 'cote') === 'cote' && cote < 0 ? -1 : 1;
    return { x: x + sens * Math.cos(angle) * (rayon - retrait), z: z - Math.sin(angle) * (rayon - retrait) };
}

/**
 * Pieds des deux pions.
 * @param {{x: number, z: number, rayon: number, cote: number, texte?: {place: string}}} scene - scène d'un plan
 * @returns {{libre: {x: number, z: number}, hote: {x: number, z: number}}} `libre` : la place à prendre, la plus près du texte
 */
export function placerPartie(scene) {
    return { libre: autour(scene, ANGLE), hote: autour(scene, ANGLE + (ECART * PION_PARTIE) / scene.rayon) };
}

/** Centre de l'horloge d'un rendez-vous annoncé : à la place vide, un peu plus à l'intérieur. */
export const placerHorloge = (scene) => autour(scene, ANGLE, RETRAIT_HORLOGE);

/**
 * Angles au sol des aiguilles d'une horloge vue par la caméra (midi vers le fond).
 * @param {{heures: number, minutes: number}} heure
 */
export const anglesDesAiguilles = ({ heures, minutes }) => ({
    heures: TOUR / 4 - (TOUR * ((heures % 12) + minutes / 60)) / 12,
    minutes: TOUR / 4 - (TOUR * minutes) / 60,
});

/** Vrai si le point de la toile touche l'un des deux pions. */
export function touchePartie(vue, scene, px, py) {
    return Object.values(placerPartie(scene)).some(({ x, z }) => {
        const p = projeter(vue, x, 0, z);
        const rayon = (PION_PARTIE * p.k) / 2;
        return Math.hypot(px - p.x, py - (p.y - rayon)) <= Math.max(ZONE_MIN / 2, rayon);
    });
}
