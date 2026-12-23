/*
 * Obstacles rangés dans une grille (#488), sans DOM ni moteur 3D (testé par `npm test`).
 *
 * Une grande scène compte des milliers d'obstacles (bâtiments, étals, réverbères : src/logique/terrain.js) ; à chaque
 * pas, on ne teste que ceux des cases voisines du personnage. `indexer(obstacles)` rend une copie de la liste, munie
 * d'une grille cachée ; `obstaclesPres(obstacles, x, z, rayon)` rend ceux qui peuvent toucher le cercle (x, z, rayon) :
 * ceux des cases qu'il couvre, plus ceux qui n'ont pas d'emprise (la mer, partout). Une liste sans grille (petite
 * scène, liste filtrée) est rendue telle quelle : le résultat est le même, seulement plus lent.
 */

/** Côté d'une case (m) : un personnage (0,35 m) ou un trajet d'une image couvre une à quatre cases. */
export const CASE = 8;

const VIDE = Object.freeze([]);
const cle = (i, j) => `${i},${j}`;

/** Liste `obstacles` (copiée) munie d'une grille de cases de `taille` m. */
export function indexer(obstacles, taille = CASE) {
    const liste = [...obstacles];
    const cases = new Map();
    const partout = [];
    for (const o of liste) {
        if (!o.min || !o.max) {
            partout.push(o);
            continue;
        }
        for (let i = Math.floor(o.min[0] / taille); i <= Math.floor(o.max[0] / taille); i++) {
            for (let j = Math.floor(o.min[2] / taille); j <= Math.floor(o.max[2] / taille); j++) {
                const k = cle(i, j);
                const c = cases.get(k);
                if (c) c.push(o);
                else cases.set(k, [o]);
            }
        }
    }
    Object.defineProperty(liste, 'grille', { value: { taille, cases, partout }, enumerable: false });
    return liste;
}

/**
 * Obstacles de `obstacles` qui peuvent toucher le cercle (x, z, rayon) : avec une grille, ceux des cases couvertes
 * (un obstacle à cheval sur deux cases peut venir deux fois) et ceux sans emprise ; sans grille, tous.
 */
export function obstaclesPres(obstacles, x, z, rayon) {
    const g = obstacles.grille;
    if (!g) return obstacles;
    const i0 = Math.floor((x - rayon) / g.taille);
    const i1 = Math.floor((x + rayon) / g.taille);
    const j0 = Math.floor((z - rayon) / g.taille);
    const j1 = Math.floor((z + rayon) / g.taille);
    if (i0 === i1 && j0 === j1 && g.partout.length === 0) return g.cases.get(cle(i0, j0)) ?? VIDE;
    const resultat = [...g.partout];
    for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
            const c = g.cases.get(cle(i, j));
            if (c) for (const o of c) resultat.push(o);
        }
    }
    return resultat;
}

/**
 * `obstacles` avec `o` en plus, testé partout, sans refaire la grille (#558) : un véhicule qui s'arrête et repart n'est
 * qu'un obstacle de plus parmi des milliers.
 */
export function avecObstacle(obstacles, o) {
    const liste = [...obstacles, o];
    const g = obstacles.grille;
    if (g) Object.defineProperty(liste, 'grille', { value: { ...g, partout: [...g.partout, o] }, enumerable: false });
    return liste;
}
