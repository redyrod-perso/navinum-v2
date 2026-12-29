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

/** Distance (m) à laquelle le repère de l'objectif montre son nom, avant d'être à portée. */
export const PRES = 10;

/**
 * Texte d'un repère ('' : aucun) : le nom du point, seulement quand on est tout près (#709). La distance n'est que dans la ligne « À faire ».
 * `principal` : celui de l'objectif courant (#690).
 */
export function texteRepere({ libelle, distance, principal = false, aPortee = false }) {
    return aPortee || (principal && distance <= PRES) ? libelle : '';
}

/**
 * Place libre pour une étiquette entre les hauteurs `haut` et `bas` : { gauche, droite } (px), sans les boutons posés sur les bords
 * (`obstacles` : rectangles { gauche, haut, droite, bas }) qui la couvriraient (#685). Trop étroite pour `largeur` : tout l'écran.
 */
export function placeLibre(obstacles, { haut, bas, largeur, ecran }) {
    let gauche = 0;
    let droite = ecran;
    for (const o of obstacles) {
        if (o.bas <= haut || o.haut >= bas || o.droite <= o.gauche) continue;
        if (o.gauche + o.droite > ecran) droite = Math.min(droite, o.gauche);
        else gauche = Math.max(gauche, o.droite);
    }
    return droite - gauche >= largeur + 8 ? { gauche, droite } : { gauche: 0, droite: ecran };
}

/**
 * Décalage (px) d'une étiquette de `largeur` centrée sur `x`, pour qu'elle reste entière dans un écran de `ecran` px, et entre
 * `gauche` et `droite` (placeLibre()).
 */
export function decalageEtiquette(x, largeur, ecran, { marge = 4, gauche = 0, droite = ecran } = {}) {
    if (x < 0 || x > ecran) return 0; // le repère lui-même est hors de l'écran
    const demi = Math.min(largeur / 2 + marge, (droite - gauche) / 2);
    return Math.min(Math.max(x, gauche + demi), droite - demi) - x;
}

/**
 * Descente (px) d'une étiquette de `hauteur` posée `ecart` px au-dessus de son repère (à la hauteur `y` de l'écran), quand
 * les éléments du haut de l'écran (jusqu'à `hud`) la couvriraient : elle passe sous son repère, et sous eux (repère plus haut que
 * l'écran compris). Sinon 0.
 */
export function descenteEtiquette(y, hauteur, ecart, hud, marge = 4) {
    const haut = y - ecart - hauteur;
    if (haut >= hud) return 0;
    return Math.max(y + 18, hud + marge) - haut;
}

/**
 * Étiquette du point à portée (#780), entière dans l'écran même quand le point en sort : `etiquette` = { x (milieu), haut, largeur, hauteur },
 * `ecran` = { largeur, hauteur }, `hud` : bas des éléments du haut. Rend son rectangle { gauche, haut, droite, bas }.
 */
export function versLEcran({ x, haut, largeur, hauteur }, ecran, hud = 0, marge = 4) {
    const borner = (v, min, max) => Math.max(min, Math.min(v, Math.max(min, max)));
    const gauche = borner(x - largeur / 2, marge, ecran.largeur - marge - largeur);
    const h = borner(haut, Math.max(hud, 0) + marge, ecran.hauteur - marge - hauteur);
    return { gauche, haut: h, droite: gauche + largeur, bas: h + hauteur };
}
