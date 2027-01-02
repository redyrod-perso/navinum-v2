/*
 * Passages couverts où l'on marche (#864) : leurs couloirs, sans DOM ni moteur 3D (testé par `npm test`). Écrits par outils/ign/passages.py dans
 * src/scenes/<ville>/passages.json : `passages` [{ id, emprise, haut }] (rectangles au sol, qui se touchent) et `clarte` [x, z, clarté].
 * La caméra, le compagnon et la clarté des personnages sont dans passage.js.
 */

const coupe = (c, [x, z]) => c.x * x + c.z * z;

/** Un couloir prêt à l'emploi : ses faces (dedans : x·X + z·Z ≤ d) et sa boîte. */
function lireCouloir({ id, emprise, haut }) {
    const faces = emprise.map(([ax, az], k) => {
        const [bx, bz] = emprise[(k + 1) % emprise.length];
        const l = Math.hypot(bx - ax, bz - az);
        const face = { x: (bz - az) / l, z: (ax - bx) / l };
        const d = coupe(face, [ax, az]);
        const milieu = coupe(face, [0, 1].map((i) => emprise.reduce((s, p) => s + p[i], 0) / emprise.length));
        return milieu <= d ? { ...face, d } : { x: -face.x, z: -face.z, d: -d };
    });
    const [xs, zs] = [emprise.map((p) => p[0]), emprise.map((p) => p[1])];
    return { id, haut, faces, min: [Math.min(...xs), Math.min(...zs)], max: [Math.max(...xs), Math.max(...zs)] };
}

/** Plan d'une ville avec ses passages : `couloirs`, `clarte`, et les mêmes couloirs dans `limites` (`etroits`), pour qui cherche un chemin. */
export function avecCouloirs(plan, { passages, clarte }) {
    const couloirs = passages.map(lireCouloir);
    return { ...plan, couloirs, clarte, limites: { ...plan.limites, etroits: couloirs } };
}

/** Le point { x, z } est-il dans un couloir (à `bord` m près) ? */
export function dansCouloir({ x, z }, couloirs, bord = 0) {
    return couloirs.some((c) => x > c.min[0] - bord && x < c.max[0] + bord && z > c.min[1] - bord && z < c.max[1] + bord
        && c.faces.every((f) => f.x * x + f.z * z <= f.d + bord));
}

/** Distance (m) de { x, z } à la boîte du couloir le plus proche du passage `id`. */
export function distancePassage({ x, z }, couloirs, id) {
    return couloirs.reduce((l, c) => (c.id === id
        ? Math.min(l, Math.hypot(Math.max(c.min[0] - x, 0, x - c.max[0]), Math.max(c.min[1] - z, 0, z - c.max[1]))) : l), Infinity);
}
