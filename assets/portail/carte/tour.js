/*
 * Le tour de la carte (#876) : place des lieux, tracé en pointillés, trajet de la caméra. Calcul seulement, aucun lieu connu d'avance : tout
 * vient de la liste, dans son ordre. L'avancée `v` compte les lieux, comme sur le chemin du portail : 0 sur le premier, 1 sur le deuxième…
 */
import { placer } from './geo.js';
import { DEGRE, borner, ecartAngle, lisser, melanger } from './outils.js';

/** Écart entre deux points du pointillé, et marge autour d'un lieu. */
export const PAS_POINTS = 0.115;
export const RAYON_LIEU = 0.27;
/** Deux repères plus proches que cela seraient l'un dans l'autre : ils sont écartés sur la carte. */
export const ECART_MIN = 0.3;
/** Rotation la plus rapide permise, en radians par lieu. */
export const ROTATION_MAX = 78 * DEGRE;
const FINESSE = 48; // relevés de cap par lieu

/** Détours entre deux lieux : plusieurs angles, trois dessins qui se suivent (`[part du trajet, écart sur le côté]`), dans l'esprit du portail. */
const DETOURS = [
    [[0.22, -0.55], [0.4, 0.75], [0.55, 0.35], [0.77, 1]],
    [[0.2, 0.8], [0.36, -0.3], [0.62, 0.7], [0.8, -0.35]],
    [[0.25, -0.7], [0.45, -0.2], [0.58, 0.85], [0.8, 0.45]],
];

/** Vue de la carte : distance, angle et lieux levés d'avance choisis par le porteur (caméra « haute », 02/01/2027). */
export const VUE = { recul: 1.75, site: 7 * DEGRE, avance: 1, repere: 1.3 };

const distance = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);

/** Ligne brisée d'un lieu au suivant : parmi les dessins et leurs reflets, celui qui va le moins sur la mer. */
export function detourner(a, b, rang, surTerre = () => true) {
    const d = distance(a, b);
    if (d < 1e-6) return [a, b];
    const cote = { x: -(b.z - a.z) / d, z: (b.x - a.x) / d };
    const ampleur = Math.min(0.24, d * 0.13);
    let meilleur = null;
    for (const serre of [1, 0.45]) for (let k = 0; k < 6; k++) {
        const dessin = DETOURS[(rang + (k >> 1)) % 3], signe = (k % 2 ? -1 : 1) * serre;
        const noeuds = [a, ...dessin.map(([part, e]) => ({
            x: melanger(a.x, b.x, part) + cote.x * e * ampleur * signe,
            z: melanger(a.z, b.z, part) + cote.z * e * ampleur * signe,
        })), b];
        let mer = 0;
        for (let i = 1; i < noeuds.length; i++) for (let s = 0; s < 1; s += 0.1) {
            if (!surTerre(melanger(noeuds[i - 1].x, noeuds[i].x, s), melanger(noeuds[i - 1].z, noeuds[i].z, s))) mer++;
        }
        const cout = mer + (serre < 1 ? 0.5 : 0) + k * 0.01;
        if (!meilleur || cout < meilleur.cout) meilleur = { cout, noeuds };
    }
    return meilleur.noeuds;
}

/** Points réguliers le long d'une ligne brisée, absents sous les deux lieux. `v` : avancée où le point s'allume. */
export function pointiller(noeuds, rang) {
    const longueurs = noeuds.slice(1).map((n, i) => distance(noeuds[i], n));
    const total = longueurs.reduce((a, b) => a + b, 0);
    const points = [];
    const nombre = Math.max(1, Math.round((total - 2 * RAYON_LIEU) / PAS_POINTS));
    for (let k = 0; k <= nombre; k++) {
        const s = RAYON_LIEU + ((total - 2 * RAYON_LIEU) * k) / nombre;
        if (s < 0 || s > total) continue;
        let i = 0, reste = s;
        while (i < longueurs.length - 1 && reste > longueurs[i]) reste -= longueurs[i++];
        const t = longueurs[i] ? reste / longueurs[i] : 0;
        points.push({ v: rang + s / total, x: melanger(noeuds[i].x, noeuds[i + 1].x, t), z: melanger(noeuds[i].z, noeuds[i + 1].z, t) });
    }
    return points;
}

/** Cap du voyage à chaque relevé : directions voisines mêlées, puis adoucies jusqu'à ne jamais tourner trop vite. */
function relevesDeCap(lieux) {
    const directions = lieux.slice(1).map((b, i) => { const a = lieux[i], d = distance(a, b) || 1; return { x: (b.x - a.x) / d, z: (b.z - a.z) / d }; });
    if (!directions.length) return [0];
    const nombre = (lieux.length - 1) * FINESSE + 1;
    const caps = [];
    for (let k = 0; k < nombre; k++) {
        const v = k / FINESSE;
        let x = 0, z = 0;
        directions.forEach((d, j) => { const p = Math.exp(-(((v - j - 0.5) / 0.95) ** 2)); x += d.x * p; z += d.z * p; });
        const cap = Math.atan2(x, -z); // 0 = nord, sens des aiguilles d'une montre
        caps.push(k ? caps[k - 1] + ecartAngle(cap - caps[k - 1]) : cap);
    }
    const vitesse = (c) => c.reduce((max, x, i) => (i ? Math.max(max, Math.abs(x - c[i - 1]) * FINESSE) : 0), 0);
    let doux = caps;
    for (let tour = 0; tour < 160 && (tour < 2 || vitesse(doux) > ROTATION_MAX); tour++) {
        const r = (FINESSE >> 2) * (1 + Math.floor(tour / 20)); // un tour en zigzag demande d'adoucir plus large
        doux = doux.map((_, i) => { let s = 0; for (let j = -r; j <= r; j++) s += doux[borner(i + j, 0, nombre - 1)]; return s / (2 * r + 1); });
    }
    return doux;
}

/** Lieux trop proches (deux adresses d'une même ville) : poussés de part et d'autre, juste assez pour se voir et se toucher. */
export function ecarter(lieux, ecart = ECART_MIN) {
    const places = lieux.map(({ x, z }) => ({ x, z }));
    for (let passe = 0, bouge = true; bouge && passe < 200; passe++) {
        bouge = false;
        places.forEach((a, i) => places.slice(i + 1).forEach((b, k) => {
            const d = distance(a, b);
            if (d >= ecart - 1e-3) return;
            bouge = true;
            // Au même endroit : une direction par paire, toujours la même
            const angle = d < 1e-6 ? (i + k) * 2.4 : Math.atan2(b.z - a.z, b.x - a.x), pas = (ecart - d) / 2;
            a.x -= Math.cos(angle) * pas; a.z -= Math.sin(angle) * pas; b.x += Math.cos(angle) * pas; b.z += Math.sin(angle) * pas;
        }));
    }
    return lieux.map((lieu, i) => ({ ...lieu, ...places[i] }));
}

/**
 * @template {{latitude: number, longitude: number}} T
 * @param {T[]} donnees - lieux, dans l'ordre du tour
 * @param {Object} carte - `carte.json` du fond
 * @param {(x: number, z: number) => boolean} [surTerre] - le tracé évite la mer
 */
export function preparerTour(donnees, carte, surTerre) {
    const lieux = ecarter(donnees.map((l, i) => ({ ...l, i, ...placer(l.latitude, l.longitude, carte) })));
    const lignes = lieux.slice(1).map((b, i) => detourner(lieux[i], b, i, surTerre));
    const caps = relevesDeCap(lieux);
    lieux.forEach((l, i) => { l.face = capDuVoyage({ caps }, i) - 0.35; }); // repère vu de trois quarts
    return {
        lieux,
        fin: Math.max(0, lieux.length - 1),
        lignes,
        points: lignes.flatMap((noeuds, i) => pointiller(noeuds, i)),
        caps,
        ecarts: lignes.map((n) => distance(n[0], n[n.length - 1])),
    };
}

/** Hauteur de vue (distance à la caméra) devant un lieu : plus basse quand ses voisins sont proches. */
export function reculDuLieu(tour, i) {
    const voisins = [tour.ecarts[i - 1], tour.ecarts[i]].filter((e) => e !== undefined);
    return borner(1.55 + 0.75 * Math.min(...voisins, 3), 2.1, 3.3);
}

/** Cap relevé à l'avancée `v`. */
export function capDuVoyage(tour, v) {
    const k = borner(v * FINESSE, 0, tour.caps.length - 1), i = Math.floor(k);
    return melanger(tour.caps[i], tour.caps[Math.min(i + 1, tour.caps.length - 1)], k - i);
}

/**
 * Caméra à l'avancée `v`. Elle s'attarde devant chaque lieu, prend de la hauteur entre deux lieux éloignés, et ne penche jamais.
 * @returns {{x, z, cap, recul, site, proche: number, ecart: number}} `site` : angle au-dessus de l'horizon ; `ecart` : 0 devant un lieu, 0.5 à mi-chemin
 */
export function cameraDuTour(tour, v) {
    const { lieux, fin } = tour;
    const w = borner(v, 0, fin), i = Math.min(Math.floor(w), Math.max(0, fin - 1)), f = w - i;
    const a = lieux[i], b = lieux[Math.min(i + 1, fin)];
    const t = lisser(f, 0.1, 0.9);
    const ra = reculDuLieu(tour, i), rb = reculDuLieu(tour, b.i);
    const long = borner(1.5 + 0.9 * (tour.ecarts[i] ?? 0), 2.2, 6);
    const bosse = Math.max(0, long - (ra + rb) / 2) * Math.sin(Math.PI * t) ** 2;
    return {
        x: melanger(a.x, b.x, t), z: melanger(a.z, b.z, t),
        cap: capDuVoyage(tour, w),
        recul: (melanger(ra, rb, t) + bosse) * VUE.recul,
        site: (34 + 4 * bosse) * DEGRE + VUE.site,
        proche: Math.round(w), ecart: Math.abs(w - Math.round(w)),
    };
}
