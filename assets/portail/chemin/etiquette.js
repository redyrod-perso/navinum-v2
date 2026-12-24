/*
 * Place du texte d'une scène du chemin animé (#600) : à côté d'elle, du côté libre. Calcul seulement ; la page mesure
 * et déplace son HTML.
 */
import { projeter } from './camera.js';
import { borner } from './outils.js';

const LARGEUR_MAX = 340;
/** Marge gardée au bord de l'écran, en px. */
export const BORD = 8;
/** Espace entre le bord de la scène et son texte, en unités du sol. */
const ECART = 0.17;
/** Décalage vers le haut, en unités du sol : le texte est à la hauteur des objets, pas au ras du sol. */
const HAUSSE = 0.25;
/** Bandes du haut et du bas de l'écran laissées à l'en-tête et aux boutons, en px : le texte s'y efface en fondu. */
export const HAUT = 52;
export const BAS = 58;

/** Largeur donnée au texte d'une scène, en px : la place qui reste à côté d'elle quand le visiteur est devant. */
export function largeurEtiquette(cadre, { x, rayon, cote }) {
    const bord = cadre.centreX + (x + cote * (rayon + ECART)) * cadre.echelle;
    return Math.round(borner(cote > 0 ? cadre.largeur - bord - BORD : bord - BORD, 0, LARGEUR_MAX));
}

/**
 * Place du texte d'une scène.
 * @param {Object} vue - voir `placerCamera`
 * @param {{x: number, z: number, rayon: number, cote: number}} scene - scène d'un plan (`tracerChemin`)
 * @param {{largeur: number, hauteur: number}} taille - taille du texte, en px
 * @returns {{x: number, y: number, opacite: number}} coin en haut à gauche, en px ; `opacite` 0 : hors de l'écran, ou sous
 *   l'en-tête ou les boutons du bas
 */
export function placerEtiquette(vue, scene, { largeur, hauteur }) {
    const p = projeter(vue, scene.x + scene.cote * (scene.rayon + ECART), 0, scene.z);
    const x = borner(scene.cote > 0 ? p.x : p.x - largeur, BORD, Math.max(BORD, vue.largeur - largeur - BORD));
    const y = p.y - hauteur / 2 - HAUSSE * p.k;
    const opacite = borner((y - HAUT) / 34) * borner((vue.hauteur - BAS - y - hauteur * 0.7) / 46);
    return { x, y, opacite };
}
