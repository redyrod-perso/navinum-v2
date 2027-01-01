/*
 * Tracé du chemin animé (#599) : place des scènes, ligne brisée qui les relie, pointillés. Calcul seulement.
 *
 * L'avancée `v` compte les scènes : 0 sur la première, 1 sur la deuxième… Une ligne est une suite de nœuds `[v, x]`,
 * `v` croissant ; au sol, `z = -ecart × v`. Un « plan » (scènes, lignes, longueurs) suffit au moteur pour dessiner :
 * une autre disposition n'a qu'à rendre un plan de la même forme. Un nœud `[v, x, z]` donne sa place au sol : la ligne peut
 * alors revenir en arrière ou faire une boucle (`ecart` 0 : la caméra ne bouge pas).
 */
import { SINUS } from './camera.js';
import { RAYON_HALTE, porteesDesHaltes } from './halte.js';
import { borner, melanger } from './outils.js';

/** Rayon des scènes, en unités du sol. Diamètres validés (#596) : exposition 206 px à 390 de large, 381 à 1440 × 900 ; jeu 133 et 239. */
export const RAYONS = {
    exposition: { debout: 1.364, large: 1.276 },
    jeu: { debout: 0.88, large: 0.8 },
    medaille: { debout: 1.088, large: 0.992 },
};

/** Écart entre deux points du pointillé, et entre le pointillé et le bord d'une scène. */
export const PAS_POINTS = 0.27;
export const MARGE_SCENE = 0.12;
/** Défilement minimal d'une scène à la suivante, en px. */
export const PAS_MIN = 250;
/** Écarts au centre, variés pour que les scènes ne s'alignent pas (écran large). */
const ECARTS_LARGES = [1, 0.8, 1.15, 0.9];

/**
 * Détours entre deux scènes : quatre nœuds, donc plusieurs angles, selon trois dessins qui se suivent.
 * @param {[number, number]} depart - nœud `[v, x]`
 * @param {[number, number]} arrivee - nœud `[v, x]`
 * @param {number} rang - rang du tronçon, qui choisit le dessin
 * @param {number} max - écart au centre à ne pas dépasser
 * @returns {Array<[number, number]>}
 */
export function detours([v0, x0], [v1, x1], rang, max) {
    const d = x1 - x0;
    const sens = Math.sign(d) || (rang % 2 ? 1 : -1);
    const dessins = [
        [[0.33, x0 - 0.55 * sens], [0.47, x0 + 0.62 * d], [0.6, x0 + 0.34 * d], [0.73, x1 + 0.4 * sens]],
        [[0.31, x0 + 0.5 * sens], [0.42, x0 - 0.2 * sens], [0.58, x0 + 0.8 * d], [0.7, x0 + 0.5 * d]],
        [[0.34, x0 - 0.35 * sens], [0.44, x0 + 0.45 * d], [0.62, x0 + 0.45 * d], [0.72, x1 + 0.35 * sens]],
    ];
    return dessins[rang % 3].map(([part, x]) => [melanger(v0, v1, part), borner(x, -max, max)]);
}

/** Écart au centre d'une ligne à l'avancée `v` ; avant le premier nœud ou après le dernier, celui de ce nœud. */
export function placeSurLigne(noeuds, v) {
    if (!noeuds.length) return 0;
    if (v <= noeuds[0][0]) return noeuds[0][1];
    for (let i = 1; i < noeuds.length; i++) {
        const [va, xa] = noeuds[i - 1];
        const [vb, xb] = noeuds[i];
        if (v <= vb) return vb === va ? xb : melanger(xa, xb, (v - va) / (vb - va));
    }
    return noeuds[noeuds.length - 1][1];
}

/** Place au sol d'une ligne à l'avancée `v`. */
export function pointDeLigne(noeuds, ecart, v) {
    const x = placeSurLigne(noeuds, v);
    return { x, z: noeuds[0]?.length > 2 ? placeSurLigne(noeuds.map(([a, , z]) => [a, z]), v) : -ecart * v };
}

/**
 * Pointillé à pas régulier le long d'une ligne, angles compris, interrompu sous les scènes.
 * @param {Array<[number, number]|[number, number, number]>} noeuds
 * @param {number} ecart - longueur au sol d'une unité de `v`
 * @param {Array<{x: number, z: number, rayon: number}>} scenes
 * @returns {Array<{v: number, x: number, z: number}>}
 */
export function pointiller(noeuds, ecart, scenes = []) {
    const points = [];
    let reste = 0; // distance entre le début du segment et son premier point
    for (let i = 1; i < noeuds.length; i++) {
        const [va, xa, za = -ecart * va] = noeuds[i - 1];
        const [vb, xb, zb = -ecart * vb] = noeuds[i];
        const longueur = Math.hypot(xb - xa, zb - za);
        let d = reste;
        for (; d < longueur; d += PAS_POINTS) {
            const part = d / longueur;
            const point = { v: melanger(va, vb, part), x: melanger(xa, xb, part), z: melanger(za, zb, part) };
            if (!scenes.some((s) => Math.hypot(s.x - point.x, s.z - point.z) < s.rayon + MARGE_SCENE)) points.push(point);
        }
        reste = d - longueur;
    }
    return points;
}

/**
 * Plan d'un chemin simple : des scènes de même genre, de part et d'autre d'une seule ligne.
 * @param {number} nombre - nombre de scènes
 * @param {Object} cadre - voir `cadrer`
 * @param {Object} [options]
 * @param {string} [options.genre='exposition'] - clé de `RAYONS`
 * @param {number} [options.suite=0.12] - avancée possible après la dernière scène (place d'un pied de page)
 * @param {number[]} [options.haltes] - avancée de chaque halte posée sur le chemin (`avanceesDesHaltes`)
 * @returns {{scenes: Array, haltes: Array, lignes: Array, ecart: number, fin: number, pas: number, hauteurPage: number}}
 *   `scenes` : `{ rang, v, x, z, rayon, cote }`, `cote` = côté libre pour le texte (-1 gauche, 1 droite) ;
 *   `haltes` : `{ rang, v, x, z, rayon, portee }`, voir halte.js ; `lignes` : `{ noeuds, points, debut, fin }` ; `fin` : avancée la plus grande ; `pas` : px de défilement pour une
 *   unité de `v` ; `hauteurPage` : hauteur de la page qui permet d'aller jusqu'à `fin`
 */
export function tracerChemin(nombre, cadre, { genre = 'exposition', suite = 0.12, haltes: avancees = [] } = {}) {
    const { large, demi, echelle, hauteur } = cadre;
    const rayon = RAYONS[genre][large ? 'large' : 'debout'];
    const ecart = ((large ? 3.1 : 4.05) * rayon) / 1.27 + (large ? 1.5 : 2.1);
    // Une scène reste entière à l'écran, même sur une fenêtre presque carrée
    const xMax = Math.max(0.2, demi - rayon - 0.18);
    const scenes = Array.from({ length: nombre }, (_, rang) => {
        const x = Math.min(xMax, large ? 2.05 * ECARTS_LARGES[rang % 4] : 0.98) * (rang % 2 ? -1 : 1);
        return { rang, v: rang, x, z: -ecart * rang, rayon, cote: x > 0 ? -1 : 1 };
    });
    const noeuds = scenes.flatMap((scene, rang) => {
        const noeud = [scene.v, scene.x];
        const suivante = scenes[rang + 1];
        return suivante ? [noeud, ...detours(noeud, [suivante.v, suivante.x], rang, demi - 0.35)] : [noeud];
    });
    const portees = porteesDesHaltes(avancees);
    const haltes = avancees.map((v, rang) => ({ rang, v, x: placeSurLigne(noeuds, v), z: -ecart * v, rayon: RAYON_HALTE, portee: portees[rang] }));
    const derniere = Math.max(0, nombre - 1);
    const fin = nombre ? derniere + suite : 0;
    const pas = Math.max(PAS_MIN, ecart * SINUS * echelle * 1.2);
    return {
        scenes,
        haltes,
        lignes: nombre > 1 ? [{ noeuds, points: pointiller(noeuds, ecart, [...scenes, ...haltes]), debut: 0, fin: derniere }] : [],
        ecart,
        fin,
        pas,
        hauteurPage: Math.ceil(fin * pas + hauteur),
    };
}
