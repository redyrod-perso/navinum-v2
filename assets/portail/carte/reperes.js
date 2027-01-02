/*
 * Les repères (#876) : petites pièces de bois et de papier, construites ici d'après leurs formes, sans modèle à charger. Un lieu où l'on peut
 * jouer est peint ; un lieu à venir reste en bois clair.
 */
const BOIS = [0.86, 0.74, 0.56], BOIS_2 = [0.78, 0.64, 0.46];
const PEINTURE = { mur: [0.97, 0.92, 0.80], pierre: [0.88, 0.80, 0.66], toit: [0.86, 0.38, 0.26], ardoise: [0.30, 0.42, 0.50], bois: [0.55, 0.36, 0.22], voile: [1, 0.97, 0.90], or: [0.93, 0.72, 0.30] };
const SORTES = ['face', 'bloc', 'toit', 'tour', 'maison'];
const TOITS = new Set(['toit', 'ardoise', 'or', 'bois']);

/** Accumule des faces planes : chaque pièce est `(formes) => …`, en unités de repère (1 = rayon du lieu). */
class Formes {
    constructor() { this.faces = []; }
    face(teinte, ...points) { this.faces.push({ teinte, points }); return this; }
    /** Bloc posé en (x, z), de la hauteur y à y + h. */
    bloc(teinte, x, z, l, p, h, y = 0) {
        const a = x - l / 2, b = x + l / 2, c = z - p / 2, d = z + p / 2, t = y + h;
        return this.face(teinte, [a, y, d], [b, y, d], [b, t, d], [a, t, d]).face(teinte, [b, y, c], [a, y, c], [a, t, c], [b, t, c])
            .face(teinte, [b, y, d], [b, y, c], [b, t, c], [b, t, d]).face(teinte, [a, y, c], [a, y, d], [a, t, d], [a, t, c]).face(teinte, [a, t, d], [b, t, d], [b, t, c], [a, t, c]);
    }
    /** Toit à deux pentes, faîte le long de x. */
    toit(teinte, x, z, l, p, h, y) {
        const a = x - l / 2, b = x + l / 2, c = z - p / 2, d = z + p / 2, t = y + h;
        return this.face(teinte, [a, y, d], [b, y, d], [b, t, z], [a, t, z]).face(teinte, [b, y, c], [a, y, c], [a, t, z], [b, t, z])
            .face(teinte, [b, y, d], [b, y, c], [b, t, z]).face(teinte, [a, y, c], [a, y, d], [a, t, z]);
    }
    /** Tour ronde ou pointue : rayon en bas, rayon en haut (0 : pointe). */
    tour(teinte, x, z, r0, r1, h, y = 0, n = 10) {
        const p = (k, r, yy) => [x + Math.sin((k / n) * 2 * Math.PI) * r, yy, z + Math.cos((k / n) * 2 * Math.PI) * r];
        for (let k = 0; k < n; k++) {
            if (r1 > 0) this.face(teinte, p(k, r0, y), p(k + 1, r0, y), p(k + 1, r1, y + h), p(k, r1, y + h)).face(teinte, [x, y + h, z], p(k, r1, y + h), p(k + 1, r1, y + h));
            else this.face(teinte, p(k, r0, y), p(k + 1, r0, y), [x, y + h, z]);
        }
        return this;
    }
    maison(x, z, l, p, h, toit = 'toit') { return this.bloc('mur', x, z, l, p, h).toit(toit, x, z, l * 1.12, p * 1.2, h * 0.75, h); }
}

/** Un repère, d'après ses formes (`public/cartes/reperes/<clé>.json`). Une pièce inconnue est laissée de côté. */
function construire(formes, pieces) {
    for (const [sorte, ...valeurs] of pieces) if (SORTES.includes(sorte)) formes[sorte](...valeurs);
}

const normale = ([a, b, c]) => {
    const u = b.map((x, i) => x - a[i]), v = c.map((x, i) => x - a[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], d = Math.hypot(...n) || 1;
    return n.map((x) => x / d);
};

/**
 * Toutes les pièces en une seule surface ; `base` : pied du lieu et son rang, pour les faire monter une à une.
 * @param {Object<string, Array>} reperes - formes par clé ; `maisons` pour un lieu sans repère
 */
export function surfaceDesReperes(lieux, reperes, taille) {
    const position = [], normal = [], couleur = [], base = [], indices = [];
    for (const lieu of lieux) {
        const c0 = Math.cos(lieu.face ?? 0), s0 = Math.sin(lieu.face ?? 0), tourner = ([x, y, z]) => [x * c0 - z * s0, y, x * s0 + z * c0]; // de face quand la caméra arrive
        const formes = new Formes();
        formes.tour('mur', 0, 0, 1.12, 1.06, 0.07, 0, 28); // socle
        const socle = formes.faces.length;
        construire(formes, reperes[lieu.repere] ?? reperes.maisons ?? []);
        formes.faces.forEach(({ teinte, points: plats }, k) => {
            const points = plats.map(tourner), n = normale(points), debut = position.length / 3, y = k < socle ? 0 : 0.07;
            const c = lieu.ouvert ? PEINTURE[teinte] : TOITS.has(teinte) ? BOIS_2 : BOIS;
            for (const p of points) {
                position.push(p[0] * taille, (p[1] + y) * taille, p[2] * taille); normal.push(...n); couleur.push(...c); base.push(lieu.x, lieu.y, lieu.z, lieu.i);
            }
            for (let i = 2; i < points.length; i++) indices.push(debut, debut + i - 1, debut + i);
        });
    }
    return { position: new Float32Array(position), normal: new Float32Array(normal), couleur: new Float32Array(couleur), base: new Float32Array(base), indices: new Uint32Array(indices) };
}
