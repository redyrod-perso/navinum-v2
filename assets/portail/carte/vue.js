/* La caméra (#876) : matrice de vue, et place à l'écran d'un point de la maquette. Jamais de roulis : l'horizon reste droit. */
import { DEGRE } from './outils.js';

const CHAMP = 34 * DEGRE;

/**
 * @param {Object} camera - `{ x, y, z, cap, recul, site }`, voir cameraDuTour
 * @param {Object} ecran - `{ largeur, hauteur, libre: { x, y, l, h } }` ; `libre` : partie de l'écran que rien ne cache
 */
export function regarder({ x, y, z, cap, recul, site }, { largeur, hauteur, libre }) {
    // Même taille apparente debout et couché : on se règle sur la partie libre
    const petit = Math.min(libre.h, libre.l * 1.45);
    const r = recul * (hauteur / petit) * 0.86;
    const f = { x: Math.sin(cap) * Math.cos(site), y: -Math.sin(site), z: -Math.cos(cap) * Math.cos(site) };
    const oeil = { x: x - f.x * r, y: y - f.y * r, z: z - f.z * r };
    const d = { x: Math.cos(cap), z: Math.sin(cap) };                       // droite, toujours horizontale
    const h = { x: Math.sin(cap) * Math.sin(site), y: Math.cos(site), z: -Math.cos(cap) * Math.sin(site) };
    const k = 1 / Math.tan(CHAMP / 2), a = (k * hauteur) / largeur, pres = Math.max(0.02, r * 0.05), loin = 60;
    const cx = ((libre.x + libre.l / 2) / largeur) * 2 - 1, cy = 1 - ((libre.y + libre.h * 0.56) / hauteur) * 2;
    const p = (v) => v.x * oeil.x + (v.y ?? 0) * oeil.y + v.z * oeil.z;
    const X = [d.x, 0, d.z, -p(d)], Y = [h.x, h.y, h.z, -p(h)], Z = [f.x, f.y, f.z, -p(f)];
    const q = (loin + pres) / (loin - pres), s = (-2 * loin * pres) / (loin - pres), m = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
        m[c * 4] = a * X[c] + cx * Z[c]; m[c * 4 + 1] = k * Y[c] + cy * Z[c];
        m[c * 4 + 2] = q * Z[c] + (c === 3 ? s : 0); m[c * 4 + 3] = Z[c];
    }
    return { matrice: m, oeil, recul: r, pixel: (2 * Math.tan(CHAMP / 2)) / hauteur, largeur, hauteur };
}

/** Place à l'écran, en pixels ; `devant` : faux si le point est derrière la caméra. `w` : distance. */
export function projeter({ matrice: m, largeur, hauteur }, x, y, z) {
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return { x: ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * largeur, y: (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * hauteur, w, devant: w > 0.05 };
}
