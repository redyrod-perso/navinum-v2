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
/** Rang de la case (i, j) : un nombre, bien plus vite retrouvé qu'un texte (#731) ; cases de −32 768 à 32 767. */
const cle = (i, j) => (i + 32768) * 65536 + j + 32768;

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
 * Un obstacle voisin du cercle (x, z, rayon) répond-il vrai à `test` ? Comme obstaclesPres(…).some(test), sans créer de liste : le
 * calcul d'un chemin (src/logique/trajet.js) pose la question des dizaines de milliers de fois (#731).
 */
export function unObstaclePres(obstacles, x, z, rayon, test) {
    const g = obstacles.grille;
    if (!g) return obstacles.some(test);
    const i1 = Math.floor((x + rayon) / g.taille);
    const j0 = Math.floor((z - rayon) / g.taille);
    const j1 = Math.floor((z + rayon) / g.taille);
    for (let i = Math.floor((x - rayon) / g.taille); i <= i1; i++) {
        for (let j = j0; j <= j1; j++) if (g.cases.get(cle(i, j))?.some(test)) return true;
    }
    return g.partout.some(test);
}

/**
 * Obstacles des cases traversées par le segment `a` → `b` ({ x, z }), chacun une fois, et ceux sans emprise ; sans
 * grille, tous. Pour une longue ligne de vue : le cercle d'obstaclesPres() prendrait toute la ville.
 */
export function obstaclesDuSegment(obstacles, a, b) {
    const g = obstacles.grille;
    if (!g) return obstacles;
    const [debut, fin] = a.x <= b.x ? [a, b] : [b, a];
    const pente = fin.x - debut.x > 1e-9 ? (fin.z - debut.z) / (fin.x - debut.x) : null;
    const resultat = new Set(g.partout);
    for (let i = Math.floor(debut.x / g.taille); i <= Math.floor(fin.x / g.taille); i++) {
        // Part du segment dans cette colonne de cases
        const x0 = Math.max(debut.x, i * g.taille);
        const x1 = Math.min(fin.x, (i + 1) * g.taille);
        const z0 = pente === null ? debut.z : debut.z + (x0 - debut.x) * pente;
        const z1 = pente === null ? fin.z : debut.z + (x1 - debut.x) * pente;
        for (let j = Math.floor(Math.min(z0, z1) / g.taille); j <= Math.floor(Math.max(z0, z1) / g.taille); j++) {
            const c = g.cases.get(cle(i, j));
            if (c) for (const o of c) resultat.add(o);
        }
    }
    return [...resultat];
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
