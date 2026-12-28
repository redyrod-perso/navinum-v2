/*
 * Eau du Vieux-Port en cran « haute » (#520, partie 3), sans DOM ni moteur 3D (testé par `npm test`). Affichage :
 * src/scene/eau.js.
 *
 * - Vagues : carte de normales périodique (somme de houles à nombres d'onde entiers, plus un clapot de bruit), calculée
 *   au chargement (aucune ressource), répétée sur l'eau et déplacée avec le temps ; figée en mouvements réduits.
 * - Reflets : du ciel et des façades (miroir à mi-résolution, déformé par les vagues).
 * - Écume : bande au pied des quais (outils/blender/ville.py, matière « ecume »), texture à transparence : blanche
 *   contre le mur, effilochée vers le large.
 * Dans les autres crans, l'eau garde la matière du modèle (et son scintillement si le cran a des effets).
 */

/** Côté des cartes de vagues et d'écume (px). */
export const TAILLE_VAGUES = 128;
export const TAILLE_ECUME = 128;
/** Mètres couverts par une répétition de la carte de vagues, et sa vitesse (m/s) dans deux directions. */
export const VAGUES = { motif: 6, vitesse: [0.12, 0.05], force: 0.45, relief: 0.5 };
/** Reflet : part de la résolution de rendu du miroir, intensité, flou (px), rugosité de l'eau et portée (m). */
export const REFLET = { ratio: 0.5, niveau: 0.8, flou: 16, rugosite: 0.12, portee: 400 };

/**
 * Un maillage dont la sphère est à `distance` m de la caméra (`rayon` m) se reflète-t-il ? Au-delà de REFLET.portee, son reflet
 * ridé ne se remarque plus, alors que le redessiner coûte autant que le maillage lui-même (#593).
 */
export function dansLeReflet(distance, rayon) {
    return distance - rayon < REFLET.portee;
}

/** Deux plans d'eau à moins de tant de m de hauteur l'un de l'autre partagent le miroir. */
export const ECART_NIVEAUX = 1;
/** Un bassin plus haut que la mer prend le miroir à moins de tant de m de la caméra (#717). */
export const PORTEE_NAPPE = 120;

/**
 * Hauteur du plan du miroir (#717). Un miroir ne vaut que pour une hauteur, et redessine la ville : on n'en a qu'un, posé sur
 * l'eau qu'on voit de près. `eaux` : [{ hauteur, min, max }] (boîte [x, z] de chaque plan d'eau), `camera` { x, z }. Toutes à la même
 * hauteur : la dernière arrivée. Sinon, la plus petite des eaux proches (la mer s'étend sous toute la ville), à défaut la plus grande.
 */
export function niveauDuMiroir(eaux, camera) {
    if (!eaux.length) return null;
    const { hauteur } = eaux.at(-1);
    if (eaux.every((e) => Math.abs(e.hauteur - hauteur) < ECART_NIVEAUX)) return hauteur;
    const aire = ({ min, max }) => (max[0] - min[0]) * (max[1] - min[1]);
    const ecart = (v, a, b) => Math.max(a - v, 0, v - b);
    const triees = [...eaux].sort((a, b) => aire(a) - aire(b));
    const proche = triees.find(({ min, max }) => Math.hypot(ecart(camera.x, min[0], max[0]), ecart(camera.z, min[1], max[1])) < PORTEE_NAPPE);
    return (proche ?? triees.at(-1)).hauteur;
}

/** Réglages de l'eau pour un cran et les mouvements réduits : { riche, animee } (riche : cran qui a `eau`). */
export function reglagesEau(cran, mouvementsReduits = false) {
    const riche = Boolean(cran?.eau);
    return { riche, animee: riche && !mouvementsReduits };
}

const hacher = (i, j, graine) => {
    let h = (i * 374761393 + j * 668265263 + graine * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
/** Bruit de valeur lissé, périodique de `periode` cellules. */
function bruit(x, y, periode, graine) {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = x - i;
    const fy = y - j;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const p = (a) => ((a % periode) + periode) % periode;
    const a = hacher(p(i), p(j), graine);
    const b = hacher(p(i + 1), p(j), graine);
    const c = hacher(p(i), p(j + 1), graine);
    const d = hacher(p(i + 1), p(j + 1), graine);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

// Houles : nombres d'onde entiers (périodiques sur la carte), amplitudes décroissantes
const HOULES = [[1, 2, 0.5], [3, -1, 0.3], [-2, 5, 0.18], [7, 3, 0.1]];

/** Hauteur des vagues en (u, v) de 0 à 1 (périodique de 1 dans les deux sens). */
export function hauteurVagues(u, v) {
    let h = 0;
    for (const [a, b, amp] of HOULES) h += amp * Math.sin(2 * Math.PI * (a * u + b * v));
    return h + 0.25 * (bruit(u * 16, v * 16, 16, 3) - 0.5);
}

/** Carte de normales RGBA 8 bits (convention des cartes de normales : bleu = vers le haut de la surface). */
export function carteVagues(taille = TAILLE_VAGUES, force = VAGUES.force) {
    const px = new Uint8Array(taille * taille * 4);
    const e = 1 / taille;
    for (let y = 0; y < taille; y++) {
        for (let x = 0; x < taille; x++) {
            const u = x / taille;
            const v = y / taille;
            const dx = (hauteurVagues(u + e, v) - hauteurVagues(u - e, v)) * force * 4;
            const dy = (hauteurVagues(u, v + e) - hauteurVagues(u, v - e)) * force * 4;
            const n = Math.hypot(dx, dy, 1);
            const k = (y * taille + x) * 4;
            px[k] = Math.round((0.5 - dx / n / 2) * 255);
            px[k + 1] = Math.round((0.5 - dy / n / 2) * 255);
            px[k + 2] = Math.round((0.5 + 0.5 / n) * 255);
            px[k + 3] = 255;
        }
    }
    return px;
}

/**
 * Écume RGBA 8 bits : blanc, transparence = présence d'écume. v (lignes) de 0 au pied du mur à 1 au large : pleine
 * contre le mur, en lambeaux plus loin, nulle au bout ; périodique en u (le long du quai).
 */
export function carteEcume(taille = TAILLE_ECUME) {
    const px = new Uint8Array(taille * taille * 4);
    for (let y = 0; y < taille; y++) {
        const v = y / (taille - 1);
        for (let x = 0; x < taille; x++) {
            const u = x / taille;
            const n = 0.6 * bruit(u * 8, v * 4, 8, 5) + 0.4 * bruit(u * 32, v * 16, 32, 6);
            const seuil = 0.25 + 0.75 * v; // plus on s'éloigne du mur, plus il faut de bruit pour de l'écume
            const a = Math.max(0, Math.min(1, (n - seuil) * 4 + (1 - v) * (1 - v) * 0.6)) * (1 - v);
            const k = (y * taille + x) * 4;
            px[k] = 255;
            px[k + 1] = 255;
            px[k + 2] = 255;
            px[k + 3] = Math.round(a * 255);
        }
    }
    return px;
}

/** Décalage de la carte de vagues (en répétitions) à l'instant `t` (s). */
export function decalageVagues(t) {
    return [(t * VAGUES.vitesse[0]) / VAGUES.motif % 1, (t * VAGUES.vitesse[1]) / VAGUES.motif % 1];
}
