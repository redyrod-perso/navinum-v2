/*
 * Repères cachés par un bâtiment, sans DOM ni moteur 3D (testé par `npm test`).
 *
 * Les repères sont dessinés par-dessus l'image : sans rien dire, un losange posé sur une façade semble désigner cette
 * façade alors que le point est dans une rue derrière. `estCache()` suit la ligne de vue de la caméra au repère à
 * travers les obstacles de la caméra (emprises et hauteurs exactes des bâtiments) ; `suiviCaches()` en garde le
 * résultat entre deux calculs, pour ne pas refaire tous les rayons à chaque image.
 */
import { distanceObstacle } from './camera.js';
import { obstaclesDuSegment } from './grille.js';

/** Hauteur (m) en dessous de laquelle un obstacle n'est pas un bâtiment (étal, caisse, charrette). */
export const HAUTEUR_BATIMENT = 3;
/** Durée (ms) pendant laquelle le résultat d'un point est gardé. */
export const DUREE_VUE = 250;
/** Calculs au plus par image : une ville a des dizaines de points. */
export const CALCULS_PAR_IMAGE = 4;
/** Un mur à moins de cette distance (m) du point ne le cache pas : il est adossé à lui (porte, façade). */
const MARGE_POINT = 1;

/** Un bâtiment coupe-t-il la ligne de `oeil` à `point` ({ x, y, z }) ? */
export function estCache(oeil, point, obstacles) {
    const v = { x: point.x - oeil.x, y: point.y - oeil.y, z: point.z - oeil.z };
    const longueur = Math.hypot(v.x, v.y, v.z);
    if (longueur <= MARGE_POINT) return false;
    const direction = { x: v.x / longueur, y: v.y / longueur, z: v.z / longueur };
    const fin = longueur - MARGE_POINT;
    return obstaclesDuSegment(obstacles, oeil, point).some((o) => o.min && !o.mer && !o.cercle && !o.petit
        && o.max[1] - o.min[1] >= HAUTEUR_BATIMENT && distanceObstacle(oeil, direction, o, fin) < fin);
}

/**
 * Suivi des repères cachés d'une image à l'autre : `pas(points, maintenant, calculer)` rend l'ensemble des id cachés.
 * `calculer(point)` : estCache() pour ce point. Les résultats les plus anciens sont refaits d'abord.
 */
export function suiviCaches() {
    let connus = new Map();
    return {
        pas(points, maintenant, calculer) {
            const suite = new Map();
            for (const p of points) suite.set(p.id, connus.get(p.id) ?? { cache: false, quand: -Infinity });
            connus = suite;
            points
                .filter((p) => maintenant - connus.get(p.id).quand >= DUREE_VUE)
                .sort((a, b) => connus.get(a.id).quand - connus.get(b.id).quand)
                .slice(0, CALCULS_PAR_IMAGE)
                .forEach((p) => connus.set(p.id, { cache: calculer(p), quand: maintenant }));
            return new Set([...connus].filter(([, c]) => c.cache).map(([id]) => id));
        },
    };
}

/**
 * Le repère caché qui porte un texte : le plus proche, à toute distance (un seul, pour ne pas couvrir l'écran), ou null. `points` : du plus proche au plus loin (autourDeMoi()) ; `visible(point)` : à l'écran.
 */
export function cacheANommer(points, caches, visible = () => true) {
    return points.find((p) => caches.has(p.id) && visible(p))?.id ?? null;
}
