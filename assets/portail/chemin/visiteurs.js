/*
 * Visiteurs présents autour d'une scène du chemin animé (#600) : ceux qui se montrent ont leur pion et leur pseudo,
 * devant la scène ; les autres sont des points de lumière anonymes. Calcul seulement.
 */
import { borner } from './outils.js';

/** Pions et lumières au plus par scène : au-delà, le nombre écrit dans la page suffit. */
export const PIONS_MAX = 3;
export const LUMIERES_MAX = 6;
/** Distance au bord de la scène, en unités du sol. */
const ECART = 0.42;
/** Angle au sol du premier pion, du côté opposé au texte, et écart entre deux pions. */
const PREMIER = 0.95;
const PAS = 0.56;
/** Lumières : angle du milieu de leur arc, derrière la scène et un peu à l'opposé du texte (jamais sous lui), et demi-arc. */
const MILIEU = Math.PI / 2 + 0.6;
const ARC = 1.1;

/**
 * Qui montrer autour d'une scène.
 * @param {number} nombre - visiteurs présents, ceux qui se montrent compris
 * @param {Array<Object>} visibles - ceux qui se montrent
 * @returns {{visibles: Array<Object>, autres: number}}
 */
export function repartirPresents(nombre, visibles) {
    const montres = visibles.slice(0, PIONS_MAX);
    return { visibles: montres, autres: Math.min(LUMIERES_MAX, Math.max(0, nombre - montres.length)) };
}

/**
 * Places autour d'une scène.
 * @param {{x: number, z: number, rayon: number, cote: number}} scene - scène d'un plan (`tracerChemin`)
 * @param {{visibles: Array<Object>, autres: number}} presents
 * @param {number} temps - en secondes ; les lumières vont et viennent lentement
 * @returns {Array<{x: number, z: number, y: number, devant: boolean, visible: ?Object}>} dans
 *   l'ordre du dessin, les pions en dernier ; `devant` : à dessiner après la scène ; `visible` : null pour une lumière
 */
export function placerPresents(scene, { visibles, autres }, temps) {
    const autour = (angle, y, visible = null) => ({
        x: scene.x + Math.cos(angle) * (scene.rayon + ECART),
        z: scene.z + Math.sin(angle) * (scene.rayon + ECART),
        y, visible, devant: Math.sin(angle) < 0,
    });
    const pions = visibles.map((visible, i) => {
        const angle = PREMIER + i * PAS;
        return autour(scene.cote > 0 ? Math.PI + angle : -angle, 0.05, visible);
    });
    const lumieres = Array.from({ length: autres }, (_, i) => {
        const place = ((i + 0.5) / autres) * 2 - 1 + 0.12 * Math.sin(temps * (0.3 + 0.07 * (i % 4)) + i * 2.4);
        const angle = MILIEU + ARC * borner(place, -1, 1);
        return autour(scene.cote > 0 ? angle : Math.PI - angle, 0.32 + 0.06 * Math.sin(temps * 2 + i * 2.4));
    });
    return [...lumieres, ...pions];
}
