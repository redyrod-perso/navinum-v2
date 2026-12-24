/*
 * Caméra du chemin animé (#599) : un sol vu de haut, incliné, comme une table. Calcul seulement, aucun accès à la page.
 *
 * Unités du sol : `x` vers la droite, `z` vers le fond, `y` la hauteur au-dessus du sol. Une « vue » réunit le cadre
 * (taille de la toile, échelle, centre) et la place de la caméra au sol (`x`, `z`).
 */

const INCLINAISON = 0.68;
/** Écrasement d'un cercle posé au sol, vu par la caméra. */
export const SINUS = Math.sin(INCLINAISON);
const COSINUS = Math.cos(INCLINAISON);
const DISTANCE = 26;
/** Rapetissement le plus fort accepté : au-delà, on est trop près de l'horizon (ou derrière la caméra). */
const RECUL_MIN = 0.3;
const RECUL_MAX = 6;

/**
 * Cadre d'une toile : échelle et centre, calés sur les tailles de scène validées (#596).
 * @param {number} largeur - px
 * @param {number} hauteur - px
 * @returns {{largeur: number, hauteur: number, large: boolean, echelle: number, centreX: number, centreY: number, demi: number}}
 *   `large` : ordinateur ou téléphone couché ; `echelle` : px pour une unité du sol ; `demi` : demi-largeur visible, en unités
 */
export function cadrer(largeur, hauteur) {
    const l = Math.max(1, largeur);
    const h = Math.max(1, hauteur);
    const large = l / h > 1.05;
    const echelle = Math.min((l * 0.425) / 2.2, (h * (large ? 0.83 : 0.6)) / 5);
    return { largeur: l, hauteur: h, large, echelle, centreX: l / 2, centreY: h * (large ? 0.56 : 0.47), demi: l / echelle / 2 };
}

/** Vue : un cadre et la place de la caméra au sol. */
export const placerCamera = (cadre, x, z) => ({ ...cadre, x, z });

/**
 * Point du monde → point de la toile.
 * @returns {{x: number, y: number, k: number}} `k` : px pour une unité à cet endroit
 */
export function projeter(vue, x, y, z) {
    const dz = z - vue.z;
    const k = vue.echelle / Math.max(RECUL_MIN, 1 + (dz * COSINUS - y * SINUS) / DISTANCE);
    return { x: vue.centreX + (x - vue.x) * k, y: vue.centreY - (y * COSINUS + dz * SINUS) * k, k };
}

/**
 * Point de la toile → point du sol (l'inverse de `projeter` pour y = 0). Au-dessus de l'horizon, le point le plus loin.
 * @returns {{x: number, z: number, k: number}}
 */
export function versLeSol(vue, px, py) {
    const t = (vue.centreY - py) / vue.echelle;
    const pente = SINUS - (t * COSINUS) / DISTANCE;
    const loin = ((RECUL_MAX - 1) * DISTANCE) / COSINUS;
    const dz = pente > 0 ? Math.min(loin, t / pente) : loin;
    const k = vue.echelle / Math.max(RECUL_MIN, 1 + (dz * COSINUS) / DISTANCE);
    return { x: vue.x + (px - vue.centreX) / k, z: vue.z + dz, k };
}

/** Points dessinés par px de la page : ceux de l'écran, limités pour qu'une grande toile reste fluide. */
export const densite = (largeur, hauteur, ecran = 1) => Math.min(ecran || 1, largeur * hauteur > 1.2e6 ? 1.25 : 2);
