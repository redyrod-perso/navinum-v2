/*
 * Chevaux et voitures attelées (#730) : cheval harnaché et ses jambes articulées, roue à rayons, calèche à capote, charrette de
 * barriques, voiture d'une ligne de tramway. Calculs seuls, sans moteur 3D : src/scene/circulation.js et src/scene/vehicule.js en
 * font des maillages. L'avant est vers +z, le sol à y = 0. `fin` : la version de près ; sinon la version simple, pour le loin.
 *
 * Dessins plausibles, pas des relevés (#549) : aucun texte du jeu ne doit les présenter comme des faits.
 */
import { CAISSE } from '../logique/ferry.js';
import { fuseau, lisser, mul, nappe, nouveauMaillage, piece, rond, suite } from './tracer.js';

const COTES = [-1, 1];
const melange = (a, b, k) => a.map((t, i) => t * (1 - k) + b[i] * k);
const borner = (t) => Math.min(1, Math.max(0, t));
/** Suite de `n` + 1 nombres de `a` à `b`. */
const de = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);



/* ---------- Cheval ---------- */

/** Jambes : côté et avant (m) de l'articulation du haut, `devant`, et rang dans le cycle au trot (en diagonale) et au pas (l'une après l'autre). */
export const JAMBES = Object.freeze([
    { cote: -0.15, avant: 0.5, devant: true, trot: 0, pas: 0.25 }, { cote: 0.15, avant: 0.5, devant: true, trot: 0.5, pas: 0.75 },
    { cote: -0.15, avant: -0.6, devant: false, trot: 0.5, pas: 0 }, { cote: 0.15, avant: -0.6, devant: false, trot: 0, pas: 0.5 },
]);
/** Hauteur (m) de l'articulation du haut (épaule, hanche), cachée dans le corps. */
export const HANCHE = 1.15;
/** Longueurs (m) du haut et du bas d'une jambe, et sens où l'articulation du milieu plie : le genou devant, le jarret derrière. */
const OS = { devant: { haut: 0.64, bas: 0.515, plie: 1 }, derriere: { haut: 0.65, bas: 0.56, plie: -1 } };
/** Allures : lever du pied (m) devant et derrière, balancement vertical du corps (m). */
const ALLURES = { trot: { lever: [0.27, 0.19], corps: 0.018 }, pas: { lever: [0.13, 0.1], corps: 0.008 } };
/** Chemin (m) d'un pied posé, sous le corps : il recule d'autant que le cheval avance, sans glisser. */
const APPUI = 0.82;
/** À l'arrêt : avance (m) de chaque pied, pas tout à fait d'aplomb. */
const REPOS = [0.03, -0.03, -0.05, 0.05];

/**
 * Pose du cheval après `metres` parcourus, `foulee` m par cycle (0 : à l'arrêt) à l'`allure` donnée : { corps (montée, m),
 * jambes: [{ genou: { y, z }, haut, bas (rotations en x, rad), pied: { y, z } }] }, dans l'ordre de JAMBES.
 */
export function poseCheval(metres, foulee, allure = 'trot') {
    const a = ALLURES[allure];
    const marche = foulee > 0;
    const cycle = marche ? metres / foulee : 0;
    const appui = marche ? Math.min(0.62, APPUI / foulee) : 1;
    const corps = marche ? a.corps * Math.cos(4 * Math.PI * (cycle - appui / 2 + 0.25)) : 0;
    const jambes = JAMBES.map((j, i) => {
        const { haut, bas, plie } = j.devant ? OS.devant : OS.derriere;
        const chemin = appui * foulee;
        const p = (((cycle + j[allure]) % 1) + 1) % 1;
        let pied = { y: 0, z: REPOS[i] };
        if (marche && p < appui) pied = { y: 0, z: chemin * (0.5 - p / appui) };
        else if (marche) {
            const t = (p - appui) / (1 - appui);
            pied = { y: a.lever[j.devant ? 0 : 1] * Math.sin(Math.PI * t ** 0.8), z: chemin * (0.5 - (1 + Math.cos(Math.PI * t)) / 2) };
        }
        // Deux os entre l'articulation du haut et le pied
        const [dy, dz] = [pied.y - HANCHE - corps, pied.z];
        const d = Math.min(Math.hypot(dy, dz), haut + bas - 0.002);
        const vers = Math.atan2(-dz, -dy);
        const angle = Math.acos(borner((haut * haut + d * d - bas * bas) / (2 * haut * d)));
        const rHaut = vers - plie * angle;
        const genou = { y: HANCHE + corps - haut * Math.cos(rHaut), z: j.avant - haut * Math.sin(rHaut) };
        const bout = { y: HANCHE + corps - d * Math.cos(vers), z: j.avant - d * Math.sin(vers) };
        return { genou, haut: rHaut, bas: Math.atan2(genou.z - bout.z, genou.y - bout.y), pied: bout };
    });
    return { corps, jambes };
}

/** Robe d'un cheval : ventre plus clair, dos et bout du nez plus sombres. */
const robeDe = ({ robe, crin }) => ([, y, z], [, ny]) => {
    const nez = borner((z - 1.28) / 0.14);
    return melange(mul(robe, 1.02 - 0.14 * ny + 0.05 * Math.sin(9 * z + 5 * y)), crin, 0.75 * nez);
};

/** Cheval harnaché sans ses jambes, centré à l'origine. `teintes` : { robe, crin, cuir, fer } en [r, v, b]. */
export function formesCheval(teintes, fin = true) {
    const m = nouveauMaillage();
    const { crin, cuir, fer } = teintes;
    const robe = robeDe(teintes);
    const gros = fin ? { n: 16, pas: 3 } : { n: 7, pas: 1 };
    const petit = fin ? { n: 10, pas: 3 } : { n: 5, pas: 1 };
    // Tronc : croupe ronde, dos un peu creux, garrot, poitrail
    fuseau(m, 0, [[1.2, -0.94, 0.07, 0.1], [1.19, -0.86, 0.17, 0.21], [1.18, -0.68, 0.25, 0.3], [1.15, -0.42, 0.28, 0.325], [1.1, -0.1, 0.3, 0.335],
        [1.09, 0.18, 0.295, 0.35], [1.12, 0.42, 0.265, 0.37], [1.13, 0.6, 0.22, 0.32], [1.13, 0.74, 0.15, 0.22], [1.14, 0.8, 0.07, 0.11]], robe, gros);
    // Encolure et tête
    fuseau(m, 0, [[1.12, 0.36, 0.17, 0.34], [1.28, 0.56, 0.15, 0.3], [1.47, 0.73, 0.115, 0.225], [1.65, 0.87, 0.09, 0.17], [1.8, 0.97, 0.078, 0.135], [1.88, 1.03, 0.06, 0.1]], robe, gros);
    fuseau(m, 0, [[1.95, 0.93, 0.04, 0.05], [1.9, 1.0, 0.085, 0.115], [1.82, 1.09, 0.095, 0.145], [1.73, 1.18, 0.08, 0.125], [1.63, 1.275, 0.058, 0.09],
        [1.55, 1.355, 0.054, 0.072], [1.49, 1.415, 0.056, 0.066], [1.455, 1.45, 0.035, 0.04]], robe, petit);
    for (const s of COTES) {
        // Muscles de l'épaule et de la cuisse : le haut des jambes y entre
        fuseau(m, s * 0.15, [[1.4, 0.4, 0.05, 0.08], [1.25, 0.46, 0.1, 0.18], [1.06, 0.52, 0.115, 0.18], [0.9, 0.52, 0.09, 0.12], [0.8, 0.5, 0.05, 0.06]], robe, petit);
        fuseau(m, s * 0.15, [[1.42, -0.55, 0.05, 0.12], [1.28, -0.6, 0.115, 0.24], [1.08, -0.63, 0.13, 0.25], [0.88, -0.62, 0.1, 0.17], [0.76, -0.62, 0.05, 0.08]], robe, petit);
        rond(m, [[s * 0.055, 1.93, 0.96, 0.028], [s * 0.065, 1.99, 0.965, 0.032], [s * 0.06, 2.08, 0.985, 0.004]], teintes.robe, fin ? 6 : 3); // oreille
    }
    // Queue : un tronçon, puis les crins
    fuseau(m, 0, [[1.33, -0.88, 0.035, 0.035], [1.3, -0.97, 0.045, 0.05], [1.16, -1.06, 0.06, 0.06], [0.92, -1.11, 0.075, 0.07], [0.68, -1.12, 0.065, 0.055], [0.46, -1.1, 0.02, 0.02]], crin, petit);
    // Crinière : une nappe de mèches tombe d'un côté de l'encolure
    const crete = lisser([[1.49, 0.36], [1.59, 0.5], [1.72, 0.63], [1.85, 0.76], [1.95, 0.88], [1.97, 0.96]], fin ? 4 : 1);
    const hasard = suite(730);
    const largeur = lisser([[0.07], [0.1], [0.1], [0.085], [0.08], [0.06]], fin ? 4 : 1);
    const meches = crete.map(([y, z], i) => {
        const long = (0.23 + (fin ? 0.09 * hasard() : 0.03)) * (i ? 1 : 0.5);
        return [[0.02, y - 0.03, z + 0.02], [0, y + 0.025, z], [-0.045, y + 0.005, z + 0.01], [-largeur[i][0] - 0.035, y - long * 0.45, z + long * 0.28], [-largeur[i][0] - 0.05, y - long, z + long * 0.5]];
    });
    nappe(m, meches, ([, y]) => mul(crin, 0.9 + 0.35 * Math.abs(Math.sin(31 * y))), (i) => [0.12, crete[Math.floor(i)][0] - 0.2, crete[Math.floor(i)][1] + 0.12]);
    rond(m, [[0, 1.98, 0.95, 0.03], [0, 1.96, 1.05, 0.032], [-0.01, 1.85, 1.15, 0.006]], crin, fin ? 5 : 3); // toupet
    // Harnais : collier, sellette et sous-ventrière, avaloire, traits
    const anneau = (points, teinte, n) => rond(m, [...points, points[0], points[1]], teinte, n, false);
    const tour = (n, point, r) => Array.from({ length: n }, (_, k) => [...point(Math.cos((2 * Math.PI * k) / n), Math.sin((2 * Math.PI * k) / n)), r]);
    anneau(tour(fin ? 18 : 8, (c, s) => [0.205 * c, 1.27 + 0.25 * s, 0.65 - 0.235 * s], 0.05), cuir, fin ? 7 : 4);
    if (fin) anneau(tour(18, (c, s) => [0.215 * c, 1.285 + 0.26 * s, 0.7 - 0.24 * s], 0.014), fer, 4);
    anneau(tour(fin ? 16 : 8, (c, s) => [0.305 * c, 1.09 + 0.36 * s, 0.14], 0.02), cuir, 4);
    piece(m, [0.2, 0.05, 0.13], [0, 1.455, 0.14], cuir);
    for (const s of COTES) {
        rond(m, [[s * 0.23, 1.06, 0.74, 0.02], [s * 0.31, 0.98, 0.3, 0.02], [s * 0.33, 0.92, -0.5, 0.02], [s * 0.34, 0.84, -1.45, 0.02]], cuir, 4);
        if (!fin) continue;
        rond(m, [[s * 0.305, 1.1, 0.12, 0.018], [s * 0.3, 1.06, -0.35, 0.018], [s * 0.275, 1.03, -0.7, 0.018], [s * 0.15, 1.02, -0.93, 0.018], [0, 1.02, -0.96, 0.018]], cuir, 4);
        rond(m, [[0, 1.5, -0.55, 0.014], [s * 0.2, 1.4, -0.6, 0.014], [s * 0.275, 1.03, -0.68, 0.014]], cuir, 4);
        // Bride : montant, œillère, mors et rêne jusqu'au siège
        rond(m, [[s * 0.03, 1.985, 0.99, 0.011], [s * 0.095, 1.9, 1.04, 0.011], [s * 0.088, 1.72, 1.19, 0.011], [s * 0.066, 1.55, 1.33, 0.011]], cuir, 4);
        piece(m, [0.012, 0.09, 0.1], [s * 0.112, 1.845, 1.085], cuir, 0.7);
        rond(m, [[s * 0.07, 1.545, 1.33, 0.02], [s * 0.072, 1.51, 1.33, 0.02]], fer, 5);
        rond(m, [[s * 0.075, 1.53, 1.32, 0.008], [s * 0.17, 1.53, 0.72, 0.008], [s * 0.12, 1.5, 0.14, 0.008], [s * 0.1, 1.54, -1.7, 0.008]], cuir, 4);
        rond(m, [[s * 0.088, 1.86, 1.125, 0.006], [s * 0.1, 1.855, 1.135, 0.02], [s * 0.103, 1.85, 1.14, 0.004]], [0.01, 0.008, 0.006], 6); // œil
        rond(m, [[s * 0.045, 1.5, 1.43, 0.014], [s * 0.052, 1.495, 1.44, 0.004]], [0.01, 0.008, 0.006], 5); // naseau
    }
    if (fin) {
        rond(m, [[0, 1.5, 0.1, 0.014], [0, 1.45, -0.35, 0.014], [0, 1.49, -0.7, 0.014], [0, 1.36, -0.9, 0.014]], cuir, 4);
        for (const [y, z, l, h] of [[1.605, 1.3, 0.064, 0.092], [1.885, 1.02, 0.1, 0.135]]) {
            anneau(tour(12, (c, s) => [l * c, y + h * 0.7 * s, z + h * 0.7 * s], 0.011), cuir, 4);
        }
    }
    return m;
}

/** Haut et bas d'une jambe, chacun pendu à son articulation (y = 0) : { haut, bas }. */
export function formesJambe({ robe, crin }, devant, fin = true) {
    const reglage = fin ? { n: 9, pas: 2 } : { n: 5, pas: 1 };
    const os = devant ? OS.devant : OS.derriere;
    const [haut, bas] = [nouveauMaillage(), nouveauMaillage()];
    fuseau(haut, 0, devant
        ? [[0, 0, 0.07, 0.1], [-0.2, 0, 0.085, 0.12], [-0.38, 0, 0.066, 0.085], [-0.54, 0, 0.047, 0.055], [-0.64, 0.004, 0.05, 0.056], [-0.69, 0, 0.03, 0.035]]
        : [[0, 0, 0.09, 0.14], [-0.2, 0.01, 0.1, 0.165], [-0.38, 0.01, 0.07, 0.11], [-0.54, 0, 0.045, 0.066], [-0.65, -0.012, 0.044, 0.06], [-0.7, -0.01, 0.025, 0.035]],
    ([, y]) => melange(robe, crin, 0.55 * borner((-y - 0.3) / 0.35)), reglage);
    const sol = -os.bas;
    const sombre = melange(robe, crin, 0.7);
    fuseau(bas, 0, [[0.04, 0, 0.03, 0.035], [0, 0, 0.046, 0.052], [-0.09, -0.004, 0.034, 0.042], [sol + 0.24, -0.008, 0.029, 0.037], [sol + 0.16, -0.012, 0.04, 0.048],
        [sol + 0.1, 0.012, 0.032, 0.036], [sol + 0.07, 0.022, 0.042, 0.046]], sombre, reglage);
    // Sabot : un tronc de cône, plus large au sol
    rond(bas, [[0, sol + 0.085, 0.022, 0.044], [0, sol, 0.034, 0.064]], mul(crin, 0.8), fin ? 9 : 5);
    return { haut, bas };
}

/* ---------- Roues ---------- */

/**
 * Roue de rayon 1 dans le plan yz : bandage de fer, jante, rayons et moyeu de bois. L'épaisseur (x) est en mètres : la roue
 * se met à l'échelle en y et z seulement.
 */
export function formesRoue({ bois, fer }, fin = true) {
    const m = nouveauMaillage();
    const n = fin ? 28 : 12;
    const cercle = de(0, 2 * Math.PI, n).slice(0, -1);
    const couronne = (r0, r1, l, teinte) => nappe(m, cercle.concat(0).map((a) => [[-l, r1], [l, r1], [l, r0], [-l, r0]].flatMap(([x, r], k, coins) => {
        // Chaque arête deux fois : les quatre faces restent franches
        const [xs, rs] = coins[(k + 1) % 4];
        return [[x, r], [x * 0.98 + xs * 0.02, r * 0.98 + rs * 0.02]].map(([u, v]) => [u, v * Math.cos(a), v * Math.sin(a)]);
    })), teinte, (i) => { const a = (2 * Math.PI * i) / n; const r = (r0 + r1) / 2; return [0, r * Math.cos(a), r * Math.sin(a)]; }, true);
    couronne(0.93, 1, 0.028, fer);
    couronne(0.84, 0.935, 0.034, bois);
    const rayons = fin ? 12 : 8;
    for (let k = 0; k < rayons; k++) {
        const [c, s] = [Math.cos((2 * Math.PI * k) / rayons), Math.sin((2 * Math.PI * k) / rayons)];
        rond(m, [[0, 0.12 * c, 0.12 * s, 0.036], [0, 0.87 * c, 0.87 * s, 0.026]], bois, fin ? 5 : 3, false);
    }
    rond(m, [[-0.1, 0, 0, 0.1], [-0.06, 0, 0, 0.17], [0.06, 0, 0, 0.17], [0.1, 0, 0, 0.1]], bois, fin ? 12 : 6);
    rond(m, [[-0.13, 0, 0, 0.07], [0.13, 0, 0, 0.07]], fer, fin ? 8 : 4);
    return m;
}

/* ---------- Voitures de la ville ---------- */

/** Brancards, de la voiture (`arriere`) aux épaules du cheval (`avant`), et leur traverse où s'attachent les traits. */
function brancards(m, teinte, fer, { arriere, avant, y }, fin) {
    for (const s of COTES) {
        const points = [[s * 0.46, y, arriere], [s * 0.44, y + 0.02, arriere + 0.7], [s * 0.4, 1.02, avant - 1.1], [s * 0.38, 1.08, avant - 0.4], [s * 0.36, 1.05, avant]];
        rond(m, lisser(points, fin ? 3 : 1).map((p, i, t) => [...p, 0.042 - (0.014 * i) / t.length]), teinte, fin ? 7 : 4);
        if (fin) rond(m, [[s * 0.4, 1.075, avant - 0.95, 0.05], [s * 0.4, 1.08, avant - 0.85, 0.05]], fer, 7);
    }
    rond(m, [[-0.46, y, arriere + 0.12, 0.035], [0.46, y, arriere + 0.12, 0.035]], teinte, fin ? 6 : 4);
}

/** Garde-boue : une bande arrondie au-dessus d'une roue, de l'angle `a0` à l'angle `a1` (0 : devant, π/2 : au-dessus). */
function gardeBoue(m, x, { z, r }, [a0, a1], teinte, fin) {
    const rayon = r + 0.09;
    for (const e of [0, 0.02]) {
        nappe(m, de(a0, a1, fin ? 10 : 4).map((a) => [-0.1, 0.1].map((l) => [x + l, r + (rayon + e) * Math.sin(a), z + (rayon + e) * Math.cos(a)])), teinte,
            () => (e ? [x, r, z] : [x, r + 4 * rayon, z]));
    }
}

/**
 * Calèche à un cheval : caisse galbée, banquette de cuir, capote relevée sur ses cerceaux, siège du cocher devant, ressorts,
 * garde-boue et lanternes. `teintes` : { caisse, capote, bois, fer, cuir }.
 */
export function formesCaleche({ caisse, capote, bois, fer, cuir }, fin = true) {
    const m = nouveauMaillage();
    const pas = fin ? 3 : 1;
    // Caisse : sections en U, du dossier au marchepied ; vue dehors et dedans
    const U = lisser([[-1.56, 1.2, 1.46, 0.5], [-1.44, 0.96, 1.46, 0.57], [-1.1, 0.76, 1.42, 0.62], [-0.72, 0.7, 1.34, 0.63], [-0.42, 0.68, 1.08, 0.62], [-0.15, 0.68, 0.86, 0.6], [0.1, 0.7, 0.98, 0.56]], pas);
    const coupe = ([z, y0, y1, l], e) => de(-Math.PI, 0, fin ? 14 : 6).map((a) => {
        const [c, s] = [Math.cos(a), Math.sin(a)];
        return [Math.sign(c) * Math.abs(c) ** 0.45 * (l - e), y1 + (y1 - y0 - e) * Math.sign(s) * Math.abs(s) ** 0.6, z + (z < -1.5 ? e : 0)];
    });
    const milieu = (i) => { const [z, , y1] = U[Math.round(i)]; return [0, y1, z]; };
    nappe(m, U.map((u) => coupe(u, 0)), ([, , z], [, ny]) => mul(caisse, 1 - 0.25 * ny + (z > 0 ? 0.1 : 0)), milieu);
    nappe(m, U.map((u) => coupe(u, 0.04)), mul(cuir, 0.7), (i) => { const [z, y0] = U[Math.round(i)]; return [0, y0 - 3, z]; });
    for (const s of COTES) rond(m, U.map(([z, , y, l]) => [s * (l - 0.02), y, z, 0.028]), caisse, fin ? 6 : 3); // bord
    nappe(m, [coupe(U[0], 0), coupe(U[0], 0).map(([x]) => [x * 0.9, U[0][2], U[0][0]])], caisse, () => [0, 1.3, -1]);
    if (fin) for (const s of COTES) rond(m, U.slice(2, -2).map(([z, y0, y, l]) => [s * (l + 0.002), y - (y - y0) * 0.42, z, 0.009]), bois, 4); // filet peint
    // Banquette et dossier capitonnés
    const coussin = (y, z, l, h, p) => fuseau(m, 0, [[y, z - p, l * 0.96, h * 0.5], [y, z - p * 0.8, l, h], [y, z + p * 0.8, l, h], [y, z + p, l * 0.96, h * 0.5]], cuir, { n: fin ? 12 : 6, pas: 1 });
    coussin(1.02, -1.02, 0.56, 0.1, 0.3);
    piece(m, [0.94, 0.46, 0.09], [0, 1.27, -1.33], cuir, -0.18);
    if (fin) for (const x of de(-0.42, 0.42, 6)) rond(m, [[x, 1.1, -1.27, 0.02], [x, 1.32, -1.3, 0.03], [x, 1.52, -1.35, 0.02]], mul(cuir, 1.15), 5);
    // Capote : cerceaux en éventail autour de l'articulation, toile un peu creuse entre deux
    const [py, pz, rayon] = [1.36, -0.72, 0.84];
    const cerceaux = 5;
    const divisions = (cerceaux - 1) * (fin ? 4 : 1);
    const arc = (i, e) => {
        const a = Math.PI * (0.97 - (0.66 * i) / divisions);
        const creux = fin ? 0.035 * Math.sin((Math.PI * (i % 4)) / 4) : 0;
        const r = (rayon - 0.06 * (1 - Math.sin(a)) - creux - e);
        return de(Math.PI, 0, fin ? 16 : 6).map((t) => {
            const [c, s] = [Math.cos(t), Math.max(0, Math.sin(t))];
            const h = s ** 0.4 * r;
            return [Math.sign(c) * Math.abs(c) ** 0.4 * (0.655 - e), py + h * Math.sin(a), pz + h * Math.cos(a)];
        });
    };
    const centre = () => [0, py + 0.25, pz - 0.1];
    nappe(m, de(0, divisions, divisions).map((i) => arc(i, 0)), ([, y]) => mul(capote, 0.9 + 0.25 * (y - py)), centre);
    nappe(m, de(0, divisions, divisions).map((i) => arc(i, 0.02)), mul(capote, 0.75), () => [0, py + 9, pz - 9]);
    if (fin) for (let i = 0; i <= divisions; i += 4) rond(m, arc(i, 0).filter((_, k) => k > 0 && k < 16).map((p) => [...p, i === divisions ? 0.024 : 0.012]), capote, 5);
    if (fin) for (const s of COTES) rond(m, [[s * 0.675, py, pz, 0.02], [s * 0.68, py + 0.28, pz + 0.12, 0.012], [s * 0.67, py + 0.5, pz + 0.38, 0.016]], fer, 5); // compas
    // Siège du cocher (assis à 1,35 m), son coffre et la planche où il pose les pieds
    piece(m, [0.86, 0.09, 0.46], [0, 1.3, 0.28], cuir);
    nappe(m, [[0.5, 0.05], [0.66, 0.16], [0.95, 0.12], [1.25, 0.05]].map(([y, z], i) => [[-0.4, y + 0.2 - i * 0.06, z], [0.4, y + 0.2 - i * 0.06, z]]), caisse, () => [0, 1, 1]);
    piece(m, [0.8, 0.5, 0.42], [0, 1.02, 0.29], caisse);
    rond(m, [[-0.42, 1.36, 0.42, 0.014], [-0.42, 1.52, 0.1, 0.014], [0, 1.56, 0.03, 0.014], [0.42, 1.52, 0.1, 0.014], [0.42, 1.36, 0.42, 0.014]], fer, 4);
    const planche = lisser([[0.74, 0], [0.74, 0.55], [0.78, 0.82], [0.98, 0.99], [1.24, 1.06]], pas);
    for (const e of [0, 0.03]) nappe(m, planche.map(([y, z]) => [-0.44, 0.44].map((x) => [x, y + e, z - e * 0.5])), e ? caisse : mul(caisse, 0.8), () => (e ? [0, -9, 9] : [0, 9, -9]));
    // Train : essieux, ressorts en ellipse, flèche
    const [arriere, avant] = ROUES_CALECHE.map(({ z, r }) => ({ z, r }));
    rond(m, [[-0.76, arriere.r, arriere.z, 0.032], [0.76, arriere.r, arriere.z, 0.032]], fer, 6);
    rond(m, [[-0.7, avant.r, avant.z, 0.032], [0.7, avant.r, avant.z, 0.032]], fer, 6);
    rond(m, [[0, 0.6, -0.95, 0.035], [0, 0.56, -0.2, 0.035], [0, 0.62, 0.55, 0.035]], fer, fin ? 6 : 4);
    for (const s of COTES) {
        for (const [{ z, r }, haut, x] of [[arriere, 0.79, 0.46], [avant, 0.74, 0.4]]) {
            for (const [a, b] of [[r + 0.04, (r + haut) / 2 + 0.02], [haut, (r + haut) / 2 + 0.02]]) {
                rond(m, lisser([[b, -0.36], [a, 0], [b, 0.36]], fin ? 4 : 1).map(([y, dz]) => [s * x, y, z + dz, 0.017]), fer, 4);
            }
        }
        gardeBoue(m, s * 0.76, arriere, [0.5, 2.7], capote, fin);
        gardeBoue(m, s * 0.7, avant, [0.75, 2.3], capote, fin);
        // Lanterne : cage de fer, verre clair, chapeau
        const lanterne = (y0, y1, r0, r1, t) => rond(m, [[s * 0.56, y0, 0.24, r0], [s * 0.56, y1, 0.24, r1]], t, fin ? 8 : 4);
        lanterne(1.2, 1.32, 0.02, 0.05, fer);
        lanterne(1.32, 1.5, 0.056, 0.062, melange(fer, [0.75, 0.62, 0.36], 0.8));
        lanterne(1.5, 1.62, 0.075, 0.015, fer);
        rond(m, [[s * 0.42, 1.25, 0.24, 0.012], [s * 0.56, 1.22, 0.24, 0.012]], fer, 4);
        piece(m, [0.2, 0.025, 0.3], [s * 0.68, 0.46, -0.2], fer); // marchepied
        rond(m, [[s * 0.66, 0.46, -0.2, 0.014], [s * 0.58, 0.74, -0.2, 0.014]], fer, 4);
    }
    brancards(m, bois, fer, { arriere: 0.72, avant: 3.2, y: 0.7 }, fin);
    return m;
}
/** Roues de la calèche et de la charrette : place dans le repère de la voiture, rayon (m). */
export const ROUES_CALECHE = [{ x: 0.78, z: -0.95, r: 0.52 }, { x: 0.72, z: 0.55, r: 0.42 }];
export const ROUES_CHARRETTE = [{ x: 0.85, z: -0.55, r: 0.72 }];

/** Charrette à deux hautes roues : plateau de planches, ridelles, barriques cerclées. `teintes` : { bois, barrique, fer }. */
export function formesCharrette({ bois, barrique, fer }, fin = true) {
    const m = nouveauMaillage();
    const hasard = suite(1880);
    const planches = fin ? 7 : 1;
    const large = 1.26 / planches;
    for (let k = 0; k < planches; k++) {
        piece(m, [large - (fin ? 0.012 : 0), 0.05, 2.9 - (fin ? 0.05 * hasard() : 0)], [-0.63 + large * (k + 0.5), 1.005, -0.55], mul(bois, 0.85 + 0.3 * hasard()));
    }
    for (const z of [-1.8, -0.55, 0.7]) piece(m, [1.3, 0.07, 0.09], [0, 0.945, z], mul(bois, 0.8));
    for (const s of COTES) {
        piece(m, [0.09, 0.12, 2.9], [s * 0.46, 0.88, -0.55], mul(bois, 0.75));
        for (const y of [1.2, 1.42]) rond(m, [[s * 0.645, y, -2, 0.028], [s * 0.66, y + 0.02, -0.6, 0.028], [s * 0.645, y, 0.85, 0.028]], bois, fin ? 6 : 4);
        for (const z of de(-1.9, 0.75, fin ? 8 : 3)) rond(m, [[s * 0.625, 0.94, z, 0.022], [s * 0.655, 1.47, z, 0.018]], mul(bois, 0.9), fin ? 5 : 3);
    }
    rond(m, [[-0.83, 0.72, -0.55, 0.045], [0.83, 0.72, -0.55, 0.045]], fer, fin ? 8 : 4);
    for (const s of COTES) piece(m, [0.1, 0.16, 0.16], [s * 0.46, 0.78, -0.55], mul(bois, 0.7));
    // Barriques couchées, douelles et cercles de fer
    const tonneau = (x, y, z) => {
        const ventre = [[0.45, 0.235], [0.3, 0.275], [0.12, 0.3], [-0.12, 0.3], [-0.3, 0.275], [-0.45, 0.235]];
        const n = fin ? 16 : 7;
        nappe(m, ventre.map(([dz, r]) => Array.from({ length: n }, (_, k) => [x + r * Math.cos((2 * Math.PI * k) / n), y + r * Math.sin((2 * Math.PI * k) / n), z + dz])),
            ([px, py]) => mul(barrique, 0.92 + 0.16 * Math.abs(Math.sin(4 * Math.atan2(py - y, px - x)))), (i) => [x, y, z + 0.45 - 0.18 * i], true);
        for (const s of COTES) {
            const fond = s * 0.42;
            rond(m, [[x, y, z + fond, 0.232], [x, y, z + fond + s * 0.005, 0.232]], mul(barrique, 0.8), n);
            if (fin) for (const [dz, r] of [[0.41, 0.25], [0.27, 0.285]]) rond(m, [[x, y, z + s * dz - 0.02, r], [x, y, z + s * dz + 0.02, r]], fer, n, false);
        }
    };
    for (const z of [-1.5, -0.5]) for (const s of COTES) tonneau(s * 0.31, 1.33, z);
    tonneau(0, 1.84, -1);
    // Corde qui les retient
    if (fin) for (const z of [-1.25, -0.75]) rond(m, [[-0.65, 1.2, z, 0.012], [-0.5, 1.6, z, 0.012], [-0.26, 2.02, z, 0.012], [0, 2.15, z, 0.012], [0.26, 2.02, z, 0.012], [0.5, 1.6, z, 0.012], [0.65, 1.2, z, 0.012]], melange(barrique, [0.6, 0.5, 0.35], 0.6), 4);
    brancards(m, mul(bois, 0.9), fer, { arriere: 0.8, avant: 3, y: 0.92 }, fin);
    return m;
}

/** Omnibus à impériale : ses trois chevaux de front, ses roues, et le siège (m) du cocher et des voyageurs du haut. */
export const CHEVAUX_OMNIBUS = [{ x: 0, z: 3.3 }, { x: -0.8, z: 3.3 }, { x: 0.8, z: 3.3 }];
export const ROUES_OMNIBUS = [{ x: 0.92, z: -1.55, r: 0.66 }, { x: 0.86, z: 1.05, r: 0.46 }];
export const SIEGES_OMNIBUS = Object.freeze({ cocher: { y: 2.5, z: 1.5 }, haut: { x: 0.24, y: 3.02 } });

/**
 * Omnibus à impériale : caisse vitrée, banc dos à dos sur le toit et sa rambarde, escalier tournant sur la plate-forme de l'arrière,
 * siège du cocher à l'avant, à hauteur du toit. `teintes` : { caisse, clair, bois, toit, fer }.
 */
export function formesOmnibus({ caisse, clair, bois, toit, fer }, fin = true) {
    const m = nouveauMaillage();
    const [arriere, avant, dl, plancher, haut] = [-2.35, 1.2, 0.93, 0.78, 2.5];
    const [long, milieu] = [avant - arriere, (avant + arriere) / 2];
    const [bas, linteau] = [plancher + 0.82, haut - 0.28];
    const n = fin ? 6 : 3;
    const barre = (points, r, t = fer) => rond(m, points.map((p) => [...p, r]), t, n);
    const vitre = mul(fer, 1.5);
    for (const s of COTES) {
        // Flanc : le bas rentre vers les roues, bande claire, vitres sombres entre les montants
        nappe(m, [arriere, avant].map((z) => [[plancher - 0.1, 0.22], [plancher + 0.4, 0.05], [bas, 0]].map(([y, r]) => [s * (dl - r), y, z])), caisse, () => [0, bas - 0.4, milieu]);
        piece(m, [0.04, 0.16, long], [s * (dl + 0.005), bas - 0.06, milieu], clair);
        piece(m, [0.03, linteau - bas, long - 0.04], [s * (dl - 0.05), (linteau + bas) / 2, milieu], vitre);
        piece(m, [0.05, haut - linteau, long], [s * dl, (haut + linteau) / 2, milieu], clair);
        for (const z of de(arriere + 0.05, avant - 0.05, fin ? 6 : 3)) piece(m, [0.07, linteau - bas, 0.09], [s * (dl - 0.02), (linteau + bas) / 2, z], caisse);
        // Rambarde de l'impériale
        for (const y of fin ? [2.72, 2.98] : [2.98]) barre([[s * (dl - 0.02), y, arriere], [s * (dl - 0.02), y, avant - 0.1]], 0.02);
        for (const z of de(arriere, avant - 0.1, fin ? 6 : 2)) barre([[s * (dl - 0.02), haut, z], [s * (dl - 0.02), 2.98, z]], 0.018);
        // Banc du haut : assise, dossier commun au milieu
        piece(m, [0.42, 0.06, long - 0.5], [s * 0.26, 2.99, milieu - 0.1], bois);
        for (const z of [arriere + 0.3, avant - 0.4]) piece(m, [0.4, 0.44, 0.07], [s * 0.25, 2.74, z], mul(bois, 0.75));
        // Plate-forme : garde-corps, montant
        barre([[s * (dl - 0.04), 0.6, -3.05], [s * (dl - 0.04), 2.98, -3.05]], 0.022);
        barre([[s * (dl - 0.04), 1.5, -3.05], [s * (dl - 0.04), 1.5, arriere]], 0.02);
        piece(m, [0.09, 0.12, long + 0.4], [s * 0.5, plancher - 0.14, milieu], fer);
        // Lanterne du cocher
        if (fin) rond(m, [[s * 0.8, 1.95, avant + 0.12, 0.05], [s * 0.8, 2.15, avant + 0.12, 0.07], [s * 0.8, 2.22, avant + 0.12, 0.02]], melange(fer, [0.75, 0.62, 0.36], 0.8), 6);
    }
    piece(m, [0.05, 0.4, long - 0.5], [0, 3.2, milieu - 0.1], bois); // dossier
    // Bouts de la caisse, porte sombre à l'arrière, plancher et toit
    for (const [z, d] of [[arriere, -1], [avant, 1]]) {
        piece(m, [2 * dl - 0.06, haut - plancher + 0.1, 0.05], [0, (haut + plancher - 0.1) / 2, z], caisse);
        piece(m, [d < 0 ? 0.6 : 1.3, d < 0 ? 1.45 : 0.5, 0.02], [0, d < 0 ? plancher + 0.75 : 1.95, z + d * 0.035], vitre);
    }
    piece(m, [2 * dl - 0.4, 0.08, long], [0, plancher - 0.08, milieu], mul(bois, 0.7));
    piece(m, [2 * dl + 0.1, 0.07, long + 0.12], [0, haut + 0.01, milieu], toit);
    // Plate-forme de l'arrière, marche, escalier tournant jusqu'au toit
    piece(m, [2 * dl - 0.1, 0.07, 0.75], [0, 0.57, -2.72], bois);
    piece(m, [0.6, 0.05, 0.22], [0, 0.32, -3.05], fer);
    for (const s of COTES) barre([[s * 0.27, 0.32, -3.05], [s * 0.27, 0.56, -2.95]], 0.018);
    const marches = fin ? 8 : 4;
    const pas = (k) => { const a = Math.PI * (0.05 + (0.9 * k) / (marches - 1)); return [0.62 * Math.cos(a), 0.75 + (1.7 * (k + 0.5)) / marches, -2.45 - 0.5 * Math.sin(a)]; };
    for (let k = 0; k < marches; k++) piece(m, [0.34, 0.04, 0.24], pas(k), mul(bois, 0.85));
    barre(lisser(Array.from({ length: marches }, (_, k) => pas(k)).map(([x, y, z]) => [x * 1.25, y + 0.75, z - 0.1]), 1), 0.02);
    // Siège du cocher, coffre et planche où il pose les pieds
    const { y, z } = SIEGES_OMNIBUS.cocher;
    piece(m, [1.0, 0.09, 0.44], [0, y - 0.05, z - 0.03], bois);
    piece(m, [0.94, 0.5, 0.3], [0, y - 0.33, avant + 0.17], caisse);
    piece(m, [1.0, 0.05, 0.6], [0, y - 0.62, z + 0.42], bois, -0.35);
    piece(m, [0.95, 1.05, 0.08], [0, 1.4, avant + 0.08], caisse);
    // Essieux, timons entre les chevaux, volée et palonniers
    for (const r of ROUES_OMNIBUS) barre([[-r.x, r.r, r.z], [r.x, r.r, r.z]], 0.045);
    piece(m, [0.7, 0.1, 0.9], [0, 0.62, 1.1], fer);
    const sombre = melange(fer, bois, 0.3);
    barre([[-1.12, 0.72, 1.62], [1.12, 0.72, 1.62]], 0.04, sombre);
    for (const s of COTES) barre([[s * 0.4, 0.6, 1.2], [s * 0.4, 0.74, 1.7], [s * 0.4, 0.98, 4.0]], 0.036, sombre);
    if (fin) for (const { x } of CHEVAUX_OMNIBUS) barre([[x - 0.34, 0.8, 1.82], [x + 0.34, 0.8, 1.82]], 0.025, sombre);
    return m;
}

/* ---------- Voiture d'une ligne ---------- */

/** Roues basses de la voiture d'une ligne, sous la caisse : places en z, rayon (m) et écart des rails (demi). */
export const ROUES_VOITURE = Object.freeze({ z: [-1.15, 1.75], r: 0.36, x: 0.72 });

/**
 * Voiture d'une ligne (#555) : caisse vitrée au bas rentré, montants à baies arrondies, toit bombé à lanterneau, plates-formes. Rend
 * { caisse, fer } ; avec un `reservoir` (#662) : ni timon ni palonniers, et { reservoir } en plus. Les cotes sont celles de
 * src/logique/ferry.js (GABARITS). `teintes` : { caisse, bois, toit, fer, reservoir }.
 */
export function formesVoiture(teintes, { plancher, reservoir = null, proue = 3.35 }, fin = true) {
    const m = nouveauMaillage();
    const f = nouveauMaillage();
    const { demiLargeur: dl, arriere, avant, haut } = CAISSE;
    const poupe = -4.1;
    const long = avant - arriere;
    const milieu = (avant + arriere) / 2;
    const baies = 4;
    const bas = plancher + 0.95; // bas des vitres
    const linteau = haut - 0.45;
    const clair = melange(teintes.caisse, teintes.toit, 0.75);
    const n = fin ? 6 : 4;
    const hasard = suite(555);

    // Flancs : le bas rentre vers les roues ; dehors et dedans
    const profil = fin ? [[plancher - 0.12, 0.17], [plancher + 0.12, 0.1], [plancher + 0.4, 0.045], [bas - 0.2, 0.015], [bas, 0.01]] : [[plancher - 0.12, 0.17], [plancher + 0.4, 0.045], [bas, 0.01]];
    for (const s of COTES) {
        nappe(m, [arriere, avant].map((z) => profil.map(([y, r]) => [s * (dl - r), y, z])), ([, y]) => mul(teintes.caisse, y < plancher ? 0.7 : 1), () => [0, bas - 0.5, milieu]);
        nappe(m, [arriere, avant].map((z) => profil.map(([y, r]) => [s * (dl - r - 0.05), y, z])), teintes.bois, () => [s * 9, bas, milieu]);
        piece(m, [0.06, haut - 0.12 - linteau, long], [s * (dl - 0.03), (haut - 0.12 + linteau) / 2, milieu], clair);
        piece(m, [0.09, 0.05, long + 0.04], [s * (dl - 0.03), bas, milieu], teintes.bois);
        piece(m, [0.08, 0.04, long + 0.04], [s * (dl - 0.02), linteau + 0.02, milieu], teintes.caisse);
        if (fin) piece(m, [0.02, 0.035, long], [s * (dl - 0.012), bas - 0.2, milieu], clair);
        for (let i = 0; i <= baies; i++) {
            const z = arriere + (i * long) / baies;
            piece(m, [0.08, linteau - bas, 0.09], [s * (dl - 0.03), (linteau + bas) / 2, z], teintes.caisse);
            // Coins arrondis des baies
            for (const d of fin ? COTES : []) {
                if ((i === 0 && d < 0) || (i === baies && d > 0)) continue;
                const [y, zc, r] = [linteau, z + d * 0.045, 0.16];
                for (const x of [s * dl, s * (dl - 0.05)]) {
                    const arcs = de(0, Math.PI / 2, 4).map((a) => [x, y - r + r * Math.sin(a), zc + d * (r - r * Math.cos(a))]);
                    nappe(m, [arcs, arcs.map(() => [x, y, zc])], teintes.caisse, () => [x === s * dl ? 0 : s * 9, y, z]);
                }
            }
        }
        for (const z of [arriere, avant]) {
            piece(m, [0.6, bas - plancher, 0.06], [s * (dl - 0.35), (bas + plancher) / 2, z], teintes.caisse);
            piece(m, [0.09, haut - 0.12 - bas, 0.06], [s * (dl - 0.62), (haut - 0.12 + bas) / 2, z], teintes.caisse);
            piece(m, [0.62, 0.3, 0.06], [s * (dl - 0.31), haut - 0.27, z], clair);
        }
        // Banquette à lattes le long des vitres
        piece(m, [0.4, 0.38, long - 0.35], [s * (dl - 0.33), plancher + 0.2, milieu], mul(teintes.bois, 0.75));
        for (const k of fin ? [0, 1, 2, 3] : [1.5]) piece(m, [fin ? 0.1 : 0.44, 0.045, long - 0.3], [s * (dl - 0.14 - 0.112 * k), plancher + 0.42, milieu], mul(teintes.bois, 1 + 0.06 * (k % 2)));
    }
    // Plancher en planches, arrondi devant comme le tablier
    const rond2 = (x) => proue - 0.32 * (x / dl) ** 2;
    const lames = fin ? 14 : 6;
    for (let k = 0; k < lames; k++) {
        const x = -dl + (2 * dl * (k + 0.5)) / lames;
        const bout = rond2(x);
        piece(m, [(2 * dl) / lames - (fin ? 0.008 : 0), 0.08, bout - poupe], [x, plancher - 0.04, (bout + poupe) / 2], mul(teintes.bois, 0.8 + 0.25 * hasard()));
    }
    // Tablier du cocher, galbé
    const plan = de(-dl + 0.04, dl - 0.04, fin ? 12 : 4);
    for (const e of [0, 0.04]) {
        nappe(m, [plancher - 0.12, plancher + 0.5, plancher + 0.96].map((y, i) => plan.map((x) => [x, y, rond2(x) - e - (i === 0 ? 0.05 : 0)])), e ? teintes.bois : teintes.caisse, () => (e ? [0, plancher, 9] : [0, plancher + 0.5, 0]));
    }
    rond(m, plan.map((x) => [x, plancher + 0.98, rond2(x) - 0.02, 0.03]), teintes.bois, n);
    if (fin) rond(m, plan.map((x) => [x, plancher + 0.62, rond2(x) + 0.004, 0.012]), clair, 4);
    // Toit bombé, avec son dessous, et lanterneau
    const [z0, z1] = [arriere - 0.12, proue + 0.18];
    const toit = (z, e) => plan.map((x) => {
        const u = x / (dl - 0.04);
        const tombe = 0.1 * borner((z - avant - 0.4) / (z1 - avant - 0.4)) ** 2;
        return [u * (dl + 0.08), haut + 0.02 - 0.14 * Math.abs(u) ** 2.4 - tombe - e, z];
    });
    const travees = fin ? [z0, milieu, avant + 0.4, avant + 0.8, z1] : [z0, avant + 0.4, z1];
    nappe(m, travees.map((z) => toit(z, 0)), teintes.toit, () => [0, 0, milieu]);
    nappe(m, travees.map((z) => toit(z, 0.05)), mul(teintes.toit, 0.8), () => [0, 9, milieu]);
    for (const s of COTES) rond(m, travees.map((z) => [...toit(z, 0.025)[s < 0 ? 0 : plan.length - 1], 0.03]), teintes.caisse, 4);
    for (const z of [z0, z1]) rond(m, toit(z, 0.025).map((p) => [...p, 0.03]), teintes.caisse, 4);
    const [l0, l1] = [arriere + 0.2, avant - 0.2];
    for (const s of COTES) piece(m, [0.04, 0.17, l1 - l0], [s * 0.5, haut + 0.045, (l0 + l1) / 2], clair);
    for (const z of [l0, l1]) piece(m, [1.0, 0.17, 0.04], [0, haut + 0.045, z], clair);
    if (fin) for (const s of COTES) for (const z of de(l0 + 0.3, l1 - 0.3, 5)) piece(m, [0.02, 0.08, 0.42], [s * 0.522, haut + 0.06, z], mul(teintes.fer, 1.2));
    nappe(m, [l0 - 0.07, l1 + 0.07].map((z) => de(-1, 1, fin ? 8 : 4).map((u) => [0.58 * u, haut + 0.2 - 0.07 * u * u, z])), teintes.toit, () => [0, 0, milieu]);

    // Fer : châssis, garde-corps, poteaux, marchepieds, manivelle du frein, lanternes
    const barre = (points, r, t = teintes.fer) => rond(f, points.map((p) => [...p, r]), t, n);
    for (const s of COTES) {
        piece(f, [0.09, 0.16, long + 1.4], [s * 0.62, plancher - 0.16, milieu], teintes.fer);
        for (const z of ROUES_VOITURE.z) {
            piece(f, [0.09, 0.16, 0.16], [s * 0.87, ROUES_VOITURE.r + 0.02, z], teintes.fer); // boîte d'essieu
            if (fin) for (const d of COTES) barre([[s * 0.86, ROUES_VOITURE.r - 0.02, z + d * 0.12], [s * 0.86, plancher - 0.1, z + d * 0.42]], 0.02);
        }
        barre([[s * (dl - 0.06), plancher - 0.02, rond2(dl - 0.06) - 0.03], [s * (dl - 0.06), haut - 0.14, rond2(dl - 0.06) - 0.03]], 0.024);
        // Garde-corps : les côtés et l'arrière, ouvert près de la caisse (on monte par là)
        const coin = [[s * (dl - 0.03), poupe + 1.9], [s * (dl - 0.03), poupe + 0.2], [s * (dl - 0.11), poupe + 0.06], [s * (dl - 0.25), poupe], [0, poupe]];
        for (const [h, r] of [[1, 0.028], [0.12, 0.016]]) barre(coin.map(([x, z]) => [x, plancher + h, z]), r);
        for (const z of de(poupe + 0.2, poupe + 1.9, fin ? 10 : 3)) barre([[s * (dl - 0.03), plancher, z], [s * (dl - 0.03), plancher + 1, z]], z > poupe + 1.85 ? 0.028 : 0.011);
        for (const x of de(0.09, dl - 0.25, fin ? 5 : 1)) barre([[s * x, plancher, poupe], [s * x, plancher + 1, poupe]], 0.011);
        piece(f, [0.28, 0.035, 0.62], [s * (dl - 0.03), 0.36, arriere - 0.36], teintes.fer);
        for (const d of COTES) barre([[s * (dl - 0.03), 0.36, arriere - 0.36 + d * 0.28], [s * (dl - 0.1), plancher - 0.04, arriere - 0.36 + d * 0.28]], 0.016);
        barre([[s * (dl + 0.0), plancher + 0.1, arriere - 0.05], [s * (dl + 0.0), bas + 0.35, arriere - 0.05]], 0.016, melange(teintes.fer, [0.6, 0.42, 0.16], 0.7)); // main montoire
    }
    const laiton = melange(teintes.fer, [0.6, 0.42, 0.16], 0.7);
    const zf = proue - (reservoir ? 0.75 : 0.28);
    barre([[0.6, plancher, zf], [0.6, plancher + 1.12, zf]], 0.024);
    barre([[0.6, plancher + 1.12, zf], [0.42, plancher + 1.14, zf - 0.04], [0.42, plancher + 1.26, zf - 0.04]], 0.018, laiton);
    for (const s of COTES) {
        const zl = rond2(0.62) + 0.05;
        const lanterne = (y0, y1, r0, r1, t) => rond(f, [[s * 0.62, y0, zl, r0], [s * 0.62, y1, zl, r1]], t, fin ? 8 : 4);
        lanterne(plancher + 0.72, plancher + 0.92, 0.07, 0.07, melange(teintes.fer, [0.75, 0.62, 0.36], 0.8));
        lanterne(plancher + 0.92, plancher + 1.02, 0.09, 0.02, teintes.fer);
        lanterne(plancher + 0.67, plancher + 0.72, 0.05, 0.08, teintes.fer);
    }
    if (reservoir) {
        // Cylindre debout, à fond bombé, et ses deux cercles de fer
        const { avant: z, rayon: r, haut: h } = reservoir;
        const cylindre = (cible, sections, teinte) => rond(cible, sections.map(([y, l]) => [0, plancher + y, z, l]), teinte, fin ? 20 : 10);
        for (const y of [0.3, h - 0.4]) cylindre(f, [[y, r + 0.02], [y + 0.07, r + 0.02]], teintes.fer);
        const cuve = nouveauMaillage();
        cylindre(cuve, [[0, r], [h - 0.16, r], [h - 0.05, r * 0.75], [h, r * 0.3]], teintes.reservoir);
        return { caisse: m, fer: f, reservoir: cuve };
    }
    // Attelage : timon entre les deux chevaux, volée et ses deux palonniers
    const sombre = melange(teintes.fer, teintes.bois, 0.22);
    barre([[0, plancher - 0.16, proue - 0.3], [0, 0.72, proue + 0.4], [0, 0.95, proue + 3.1]], 0.04, sombre);
    barre([[-0.62, 0.72, proue + 0.4], [0.62, 0.72, proue + 0.4]], 0.035, sombre);
    for (const s of COTES) barre([[s * 0.52 - 0.36, 0.82, proue + 0.55], [s * 0.52 + 0.36, 0.82, proue + 0.55]], 0.026, sombre);
    if (fin) for (const s of COTES) barre([[s * 0.52, 0.82, proue + 0.55], [s * 0.52, 0.73, proue + 0.4]], 0.018);
    return { caisse: m, fer: f };
}

/** Un essieu de la voiture d'une ligne et ses deux roues à rayons, centrés sur l'axe : il tourne d'un bloc. */
export function formesEssieu({ fer }, fin = true) {
    const m = nouveauMaillage();
    const { r, x } = ROUES_VOITURE;
    rond(m, [[-x - 0.1, 0, 0, 0.045], [x + 0.1, 0, 0, 0.045]], fer, fin ? 8 : 4);
    const roue = formesRoue({ bois: mul(fer, 1.6), fer: mul(fer, 1.9) }, fin);
    for (const s of COTES) {
        const debut = m.positions.length / 3;
        for (let i = 0; i < roue.positions.length; i += 3) m.positions.push(roue.positions[i] + s * x, roue.positions[i + 1] * r, roue.positions[i + 2] * r);
        for (const cle of ['normales', 'uvs', 'couleurs']) m[cle].push(...roue[cle]);
        m.indices.push(...roue.indices.map((i) => i + debut));
    }
    return m;
}
