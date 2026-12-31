/*
 * Carreaux d'une grande ville au cran « basse » (#715), sans DOM ni moteur 3D (testé par `npm test`).
 *
 * Les modèles d'un quartier, détaillé et allégé, sont découpés sur la même grille (outils/blender/ville.py : maillages
 * `<quartier>-<colonne>-<ligne>-<matière>`). Là où le cran donne un budget à la ville (`dalles` de qualite.js), chaque carreau est
 * montré dans l'une ou l'autre version : les plus proches en détail, puis les suivants tant que la vue tient dans le budget, où que
 * regarde la caméra. Le choix ne dépend donc que de l'endroit : rien ne change quand on tourne la tête.
 */

/** Un carreau à moins de ceci (m) est toujours en détail, budget ou pas. */
export const DALLE_PROCHE = 150;
/** … et le reste jusqu'à ceci (m) de plus. */
export const MARGE_PROCHE = 25;
/** Directions essayées autour du joueur. */
export const DIRECTIONS = 24;
/** Un carreau déjà en détail compte pour plus proche qu'il n'est (pas de va-et-vient). */
export const GARDE_DALLE = 0.8;
/** … et un carreau n'entre en détail que s'il laisse cette part du budget libre ; déjà là, il a droit au budget entier. */
export const MARGE_BUDGET = 0.06;
/** Recul ordinaire de la caméra (m). */
const RECUL = 6;
/** Le choix est refait quand le joueur a bougé de ceci (m). */
export const PAS_DALLES = 15;

/** « q1-2-5-etages » → « 2,5 » (une ligne peut être négative : « q2-1--1-rdc »), ou null : un objet posé (arbre, barque), l'eau. */
export function carreauDe(nom) {
    const m = /^q\d+-(-?\d+)-(-?\d+)-[a-z]+$/.exec(nom ?? '');
    return m ? `${m[1]},${m[2]}` : null;
}

/** Champ horizontal (radians) d'une caméra de champ vertical `vertical`, pour un écran de rapport `rapport` (largeur / hauteur). */
export const champHorizontal = (vertical, rapport) => 2 * Math.atan(Math.tan(vertical / 2) * rapport);

/** Distance (m) de `position` au bord d'une boîte { minX, maxX, minZ, maxZ } ; 0 dedans. */
const auBord = (b, p) => Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX), Math.max(b.minZ - p.z, 0, p.z - b.maxZ));

/** Directions (sur DIRECTIONS) d'où l'on voit la boîte `b` depuis `p`, avec un champ horizontal `champ` ; toutes si l'on est dedans. */
export function directionsDe(b, p, champ) {
    const toutes = Array.from({ length: DIRECTIONS }, (_, i) => i);
    // La caméra est quelques mètres derrière le joueur : boîte élargie d'autant
    const [x0, x1, z0, z1] = [b.minX - RECUL, b.maxX + RECUL, b.minZ - RECUL, b.maxZ + RECUL];
    if (p.x >= x0 && p.x <= x1 && p.z >= z0 && p.z <= z1) return toutes;
    const vers = Math.atan2((x0 + x1) / 2 - p.x, (z0 + z1) / 2 - p.z);
    const ecart = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const coins = [[x0, z0], [x0, z1], [x1, z0], [x1, z1]].map(([x, z]) => ecart(Math.atan2(x - p.x, z - p.z) - vers));
    const [bas, haut] = [Math.min(...coins) - champ / 2, Math.max(...coins) + champ / 2];
    return toutes.filter((i) => {
        const e = ecart((i * 2 * Math.PI) / DIRECTIONS - vers);
        return [e - 2 * Math.PI, e, e + 2 * Math.PI].some((a) => a >= bas && a <= haut);
    });
}

const ajouter = (t, appels, triangles, objets = []) => {
    const avant = t.objets.size;
    for (const o of objets) t.objets.add(o);
    t.appels += appels + t.objets.size - avant;
    t.triangles += triangles;
};

/**
 * Carreaux à montrer en détail. `carreaux` : [{ cle, boite, detail, allege }] (`boite` : { minX, maxX, minZ, maxZ } en m ; coût de chaque
 * version : { appels, triangles, objets }, `objets` : modèles posés en plusieurs copies, dessinées en un appel pour toute la vue) ; `position` { x, z } du joueur ; `champ` : champ horizontal de la caméra ; `budget` : { appels,
 * triangles, proche } pour toute la ville (`proche` : distance m où un carreau est toujours en détail, DALLE_PROCHE sinon) ; `avant` : choix précédent. Rend l'ensemble des clés.
 */
export function carreauxEnDetail(carreaux, position, champ, budget, avant = new Set()) {
    const charge = Array.from({ length: DIRECTIONS }, () => ({ appels: 0, triangles: 0, objets: new Set() }));
    const vus = carreaux.map((c) => {
        const directions = directionsDe(c.boite, position, champ).map((i) => charge[i]);
        for (const t of directions) ajouter(t, c.allege.appels, c.allege.triangles, c.allege.objets);
        const bord = auBord(c.boite, position);
        const garde = avant.has(c.cle);
        return { c, directions, garde, rang: bord < (budget.proche ?? DALLE_PROCHE) + (garde ? MARGE_PROCHE : 0) ? -1 : bord * (garde ? GARDE_DALLE : 1) };
    }).sort((a, b) => a.rang - b.rang);
    const choisis = new Set();
    for (const { c, directions, garde, rang } of vus) {
        const appels = c.detail.appels - c.allege.appels;
        const triangles = c.detail.triangles - c.allege.triangles;
        const part = garde ? 1 : 1 - MARGE_BUDGET;
        const nouveaux = (t) => (c.detail.objets ?? []).filter((o) => !t.objets.has(o)).length;
        const deborde = (t) => t.appels + appels + nouveaux(t) > part * budget.appels || t.triangles + triangles > part * budget.triangles;
        if (rang >= 0 && directions.some(deborde)) continue;
        for (const t of directions) ajouter(t, appels, triangles, c.detail.objets);
        choisis.add(c.cle);
    }
    return choisis;
}
