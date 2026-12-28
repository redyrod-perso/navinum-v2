/*
 * Formes du ferry-boat (#729) : un petit vapeur de traversée, dessiné d'après les photographies anciennes du Vieux-Port
 * (sources, et ce qui reste supposé : README.md, « Ferry-boat d'après les photographies »). Calculs seuls, sans moteur 3D :
 * src/scene/vehicule.js en fait deux maillages, l'un en bois et en toile, l'autre en fer.
 *
 * Repère du bateau : l'avant vers +z, l'eau à y = 0 ; la coque reste dans 13,4 × 4 m (route dégagée, #516), les places des
 * joueurs (src/logique/ferry.js PLACES) restent libres : bancs, chaufferie et cheminée sont tous sous le tendelet.
 */
import { GABARITS, TENDELET } from '../logique/ferry.js';

/** Encombrement de la coque (m), bourrelets compris. */
export const COQUE = { longueur: 13.4, largeur: 4 };
/** Côté (pixels) de la carte du bois, qui couvre une planche en largeur et PAS_FIL m dans le sens du fil. */
export const TAILLE_BOIS = 64;
const PAS_FIL = 2;

const PONT = GABARITS.bateau.plancher;
const DEMI = 6.5;
/** Tranches de la coque de l'arrière (-1) à l'avant (1), plus serrées aux bouts, où elle s'arrondit. */
const TRANCHES = Array.from({ length: 19 }, (_, i) => Math.sin(((i / 9 - 1) * Math.PI) / 2));
/** Demi-largeur de la coque au plat-bord et hauteur de celui-ci (les bouts relevés), à la tranche `u`. */
const demiLargeur = (u) => 1 + 0.92 * (1 - Math.abs(u) ** 5);
const platBord = (u) => 0.86 + 0.24 * u * u;

/** Hasard toujours pareil : le même bateau chez tous les joueurs. */
function suite(graine) {
    let g = graine;
    return () => {
        g = (g * 16807) % 2147483647;
        return g / 2147483647;
    };
}

/** Maillage en cours : `quad` et `tri` ne se voient que du côté de leur normale. */
function nouveauMaillage() {
    const positions = [];
    const normales = [];
    const uvs = [];
    const couleurs = [];
    const indices = [];
    const normale = (a, b, c) => {
        const [u, v] = [b, c].map((p) => p.map((n, i) => n - a[i]));
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const lg = Math.hypot(...n) || 1;
        return n.map((t) => t / lg);
    };
    /** Quatre points dans l'ordre du tour ; `uv` : un couple par point ; `ns` : normales lissées, une par point. */
    const quad = (points, teinte, uv = null, ns = null) => {
        const i = positions.length / 3;
        const plate = ns ? null : normale(points[0], points[1], points[2]);
        points.forEach((p, k) => {
            positions.push(...p);
            normales.push(...(ns ? ns[k] : plate));
            uvs.push(...(uv ? uv[k] : [0.5, 0.5]));
            couleurs.push(...teinte, 1);
        });
        indices.push(i, i + 2, i + 1);
        if (points.length === 4) indices.push(i, i + 3, i + 2);
    };
    return { positions, normales, uvs, couleurs, indices, quad };
}

/** Pièce droite centrée en `c`, tournée de `angle` autour de l'axe x ; le fil du bois suit son plus long côté. */
function piece(m, [l, h, p], [x, y, z], teinte, angle = 0) {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const point = (a, b, c) => [x + (a * l) / 2, y + (b * h * cos - c * p * sin) / 2, z + (b * h * sin + c * p * cos) / 2];
    const face = (coins, largeur, longueur, tourner) => {
        const [u, v] = [Math.min(0.8, largeur * 2), longueur / PAS_FIL];
        const uv = [[0.1, 0], [0.1 + u, 0], [0.1 + u, v], [0.1, v]];
        m.quad(coins.map((c) => point(...c)), teinte, tourner ? [uv[0], uv[3], uv[2], uv[1]] : uv);
    };
    face([[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]], Math.min(l, p), Math.max(l, p), p >= l);
    face([[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], Math.min(l, p), Math.max(l, p), p < l);
    for (const s of [-1, 1]) {
        const cote = [[s, -1, -s], [s, 1, -s], [s, 1, s], [s, -1, s]];
        face(cote, Math.min(h, p), Math.max(h, p), h > p);
        const bout = [[s, -1, s], [s, 1, s], [-s, 1, s], [-s, -1, s]];
        face(bout, Math.min(h, l), Math.max(h, l), h > l);
    }
}

/**
 * Pièce ronde à `n` côtés, lissée, le long de `sections` = [[x, y, z, rayon], …] ; `ferme` : ses deux bouts sont bouchés.
 */
function rond(m, sections, teinte, n = 6, ferme = true) {
    const vers = (a, b) => [0, 1, 2].map((i) => b[i] - a[i]);
    const unite = (v) => { const lg = Math.hypot(...v) || 1; return v.map((t) => t / lg); };
    const croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const sens = sections.map((_, i) => unite(vers(sections[Math.max(0, i - 1)], sections[Math.min(sections.length - 1, i + 1)])));
    // Un seul repère pour toute la pièce, l'axe qu'elle suit le moins : elle ne se vrille pas d'une section à l'autre
    const ecarts = [0, 1, 2].map((axe) => Math.max(...sens.map((d) => Math.abs(d[axe]))));
    const repere = [0, 1, 2].map((axe) => (axe === ecarts.indexOf(Math.min(...ecarts)) ? 1 : 0));
    const anneaux = sections.map((s, i) => {
        const d = sens[i];
        const e1 = unite(croix(repere, d));
        const e2 = croix(d, e1);
        return Array.from({ length: n }, (_, k) => {
            const a = (2 * Math.PI * k) / n;
            const nm = e1.map((t, j) => t * Math.cos(a) + e2[j] * Math.sin(a));
            return { p: nm.map((t, j) => s[j] + t * s[3]), nm };
        });
    });
    for (let i = 1; i < anneaux.length; i++) {
        for (let k = 0; k < n; k++) {
            const q = [anneaux[i - 1][k], anneaux[i - 1][(k + 1) % n], anneaux[i][(k + 1) % n], anneaux[i][k]];
            m.quad(q.map((t) => t.p), teinte, null, q.map((t) => t.nm));
        }
    }
    if (!ferme) return;
    for (let k = 1; k < n - 1; k++) {
        const [a, b] = [anneaux[0], anneaux.at(-1)];
        m.quad([a[0].p, a[k + 1].p, a[k].p], teinte);
        m.quad([b[0].p, b[k].p, b[k + 1].p], teinte);
    }
}

const mul = (teinte, k) => teinte.map((t) => Math.min(1, t * k));

/** Coque bordée de virures, bourrelets, pavois et pont en planches. */
function coque(m, teintes) {
    const hasard = suite(1880);
    // Virures de la quille au plat-bord : [part de la hauteur, part de la largeur, part de la longueur]
    const lignes = [[-0.5, 0.62, 0.9], [-0.18, 0.82, 0.94], [0.1, 0.91, 0.965], [0.34, 0.955, 0.98], [0.56, 0.985, 0.99], [0.78, 1, 1], [1, 1, 1]];
    const bord = (u, [t, l, lg], s) => [s * demiLargeur(u) * l, t < 0 ? t : t * platBord(u), DEMI * u * lg];
    /** Normale lissée le long de la coque ; chaque virure garde son arête, comme un bordage à clins. */
    const normaleBord = (u, s) => {
        const e = 0.01;
        const pente = ((demiLargeur(Math.min(1, u + e)) - demiLargeur(Math.max(-1, u - e))) / (Math.min(1, u + e) - Math.max(-1, u - e))) / DEMI;
        const lg = Math.hypot(1, pente, 0.25);
        return [s / lg, -0.25 / lg, -pente / lg];
    };
    for (let r = 1; r < lignes.length; r++) {
        for (const s of [-1, 1]) {
            const teinte = mul(teintes.coque, 0.85 + 0.3 * hasard());
            const fil = hasard();
            for (let i = 1; i < TRANCHES.length; i++) {
                const [a, b] = [TRANCHES[i - 1], TRANCHES[i]];
                const uv = (u, h) => [h, fil + (u * DEMI) / PAS_FIL];
                const tour = [[a, 0], [a, 1], [b, 1], [b, 0]];
                if (s < 0) tour.reverse();
                m.quad(tour.map(([u, h]) => bord(u, lignes[r - 1 + h], s)), teinte, tour.map(([u, h]) => uv(u, h)), tour.map(([u]) => normaleBord(u, s)));
            }
        }
        // Bouts presque plats : on y monte, face au quai
        for (const u of [-1, 1]) {
            const [bas, haut] = [lignes[r - 1], lignes[r]];
            if (haut[0] * platBord(u) > PONT + 0.35) continue; // ouvert au-dessus du pont
            const tour = [bord(u, bas, 1), bord(u, haut, 1), bord(u, haut, -1), bord(u, bas, -1)];
            m.quad(u > 0 ? tour : tour.reverse(), mul(teintes.coque, 0.9 + 0.2 * hasard()), [[0, 0], [1, 0], [1, 1], [0, 1]]);
        }
    }
    const lisse = (f, epaisseur, teinte, n = 4) => {
        for (const s of [-1, 1]) rond(m, TRANCHES.map((u) => [s * f(u).x, f(u).y, DEMI * u, epaisseur]), teinte, n);
    };
    lisse((u) => ({ x: demiLargeur(u), y: platBord(u) }), 0.07, teintes.verni); // plat-bord
    lisse((u) => ({ x: demiLargeur(u) + 0.01, y: platBord(u) * 0.66 }), 0.045, teintes.clair); // liston clair des photographies
    // Pavois vu du pont
    for (const s of [-1, 1]) {
        for (let i = 1; i < TRANCHES.length; i++) {
            const tour = [[TRANCHES[i - 1], 1], [TRANCHES[i - 1], 0], [TRANCHES[i], 0], [TRANCHES[i], 1]];
            if (s < 0) tour.reverse();
            m.quad(tour.map(([u, h]) => [s * (demiLargeur(u) - 0.06), h ? platBord(u) : PONT - 0.02, DEMI * u]), mul(teintes.pont, 0.8),
                tour.map(([u, h]) => [h, (u * DEMI) / PAS_FIL]));
        }
    }
    // Pont : seize planches qui suivent la forme de la coque
    const planches = 16;
    for (let k = 0; k < planches; k++) {
        const teinte = mul(teintes.pont, 0.7 + 0.35 * hasard());
        const fil = hasard();
        const x = (u, j) => ((2 * j) / planches - 1) * (demiLargeur(u) - 0.05);
        for (let i = 1; i < TRANCHES.length; i++) {
            const [a, b] = [TRANCHES[i - 1], TRANCHES[i]];
            m.quad([[a, k], [b, k], [b, k + 1], [a, k + 1]].map(([u, j]) => [x(u, j), PONT, DEMI * u]), teinte,
                [[0, a], [0, b], [1, b], [1, a]].map(([j, u]) => [j, fil + (u * DEMI) / PAS_FIL]));
        }
    }
    // Défenses en cordage roulé, en travers des deux bouts
    for (const s of [-1, 1]) {
        rond(m, Array.from({ length: 25 }, (_, i) => [(i - 12) * 0.08, PONT - 0.12, s * (DEMI + 0.07), i % 2 ? 0.12 : 0.095]), teintes.cordage, 7);
    }
}

/** Garde-corps : balustres tournés et main courante, ouverts aux deux bouts. */
function gardeCorps(m, teintes) {
    const u = Array.from({ length: 13 }, (_, i) => -0.93 + (1.86 * i) / 12);
    for (const s of [-1, 1]) {
        const x = (v) => s * (demiLargeur(v) - 0.04);
        for (const v of u) {
            const [y, z] = [platBord(v), DEMI * v];
            rond(m, [[0, 0.03], [0.18, 0.045], [0.34, 0.025], [0.5, 0.03]].map(([h, r]) => [x(v), y + h, z, r]), teintes.clair, 5, false);
        }
        rond(m, u.map((v) => [x(v), platBord(v) + 0.52, DEMI * v, 0.04]), teintes.verni, 5);
    }
}

/** Tendelet : toile à deux pans tendue sur des arceaux, creusée entre eux, et sa partie arrière roulée. */
function tendelet(m, teintes) {
    const { demiLargeur: dl, arriere, avant } = TENDELET;
    const arceaux = 5;
    const pas = (avant - arriere) / (arceaux - 1);
    const profil = [[-dl, 2.42], [-dl * 0.55, 2.56], [0, 2.66], [dl * 0.55, 2.56], [dl, 2.42]];
    const divisions = 4 * (arceaux - 1);
    const hauteur = (k, i) => profil[k][1] - 0.045 * Math.sin((Math.PI * (i % 4)) / 4);
    for (let i = 1; i <= divisions; i++) {
        for (let k = 1; k < profil.length; k++) {
            const tour = [[k - 1, i - 1], [k - 1, i], [k, i], [k, i - 1]];
            const points = tour.map(([a, b]) => [profil[a][0], hauteur(a, b), arriere + (b * pas) / 4]);
            const uv = tour.map(([a, b]) => [0.15 + (0.7 * a) / 4, b / 8]);
            const teinte = mul(teintes.toile, i % 2 ? 1 : 0.94);
            m.quad(points, teinte, uv);
            m.quad(points.map(([x, y, z]) => [x, y - 0.015, z]).reverse(), mul(teintes.toile, 0.8), uv.reverse()); // vue de dessous
        }
    }
    for (let a = 0; a < arceaux; a++) {
        const z = Math.min(avant - 0.04, Math.max(arriere + 0.04, arriere + a * pas));
        rond(m, profil.map(([x, y]) => [x, y - 0.05, z, 0.03]), teintes.bois, 4);
        const large = demiLargeur(z / DEMI) - 0.04;
        for (const s of [-1, 1]) rond(m, [[s * large, platBord(z / DEMI), z, 0.035], [s * Math.min(large, dl - 0.1), 2.4, z, 0.03]], teintes.clair, 5, false);
    }
    rond(m, [-dl + 0.05, -1, 0, 1, dl - 0.05].map((x) => [x, 2.6 - 0.09 * Math.abs(x), arriere + 0.02, 0.09]), mul(teintes.toile, 0.9), 8);
}

/** Bancs : un double, dos à dos au milieu du pont, et un de chaque côté, sous le tendelet. */
function bancs(m, teintes) {
    const banc = (x, l, z0, z1) => {
        const [milieu, long] = [(z0 + z1) / 2, z1 - z0];
        for (const k of [0, 1, 2]) piece(m, [l / 3 - 0.02, 0.04, long], [x + ((k - 1) * l) / 3, PONT + 0.44, milieu], mul(teintes.verni, 1 + 0.12 * k));
        for (const z of [z0 + 0.15, milieu, z1 - 0.15]) piece(m, [l - 0.06, 0.42, 0.06], [x, PONT + 0.21, z], teintes.sombre);
    };
    const [z0, z1] = [2.75, 5.05];
    for (const s of [-1, 1]) {
        banc(s * 0.27, 0.42, z0, z1);
        banc(s * 1.6, 0.36, 1.1, 4.1);
    }
    for (const y of [0.62, 0.8, 0.98]) piece(m, [0.05, 0.15, z1 - z0], [0, PONT + y, (z0 + z1) / 2], teintes.sombre);
    // Chaufferie : une caisse en bois autour du pied de la cheminée
    piece(m, [0.96, 0.95, 1.1], [0, PONT + 0.475, 2.1], teintes.sombre);
    piece(m, [1.06, 0.05, 1.2], [0, PONT + 0.97, 2.1], teintes.verni);
}

/** Pièces en fer : cheminée, roue de barre, bittes d'amarrage. */
function ferrures(m, teintes) {
    const z = 2.1;
    const tuyau = (y0, y1, r, teinte) => rond(m, [[0, y0, z, r], [0, y1, z, r]], teinte, 14);
    tuyau(PONT + 0.97, 3.85, 0.19, teintes.fer);
    tuyau(2.6, 2.74, 0.25, teintes.cuivre); // collerette à la traversée de la toile
    tuyau(3.55, 3.62, 0.205, teintes.cuivre);
    tuyau(3.8, 3.88, 0.22, teintes.fer);
    // Barre, à l'avant
    const [y, zb, r] = [PONT + 0.85, 5.55, 0.4];
    const cercle = Array.from({ length: 17 }, (_, i) => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)]);
    rond(m, cercle.map(([c, s]) => [r * c, y + r * s, zb, 0.025]), teintes.cuivre, 5, false);
    for (let k = 0; k < 4; k++) {
        const [c, s] = cercle[2 * k + 1];
        rond(m, [[-(r + 0.1) * c, y - (r + 0.1) * s, zb, 0.016], [(r + 0.1) * c, y + (r + 0.1) * s, zb, 0.016]], teintes.cuivre, 4);
    }
    rond(m, [[0, PONT, zb + 0.1, 0.06], [0, y, zb + 0.1, 0.045]], teintes.fer, 6);
    for (const s of [-1, 1]) for (const zc of [-5.9, 5.9]) rond(m, [[s * 0.85, PONT, zc, 0.06], [s * 0.85, PONT + 0.25, zc, 0.06], [s * 0.85, PONT + 0.3, zc, 0.09]], teintes.fer, 6);
}

/**
 * Les deux maillages du bateau : { bois, fer }, chacun { positions, normales, uvs, couleurs, indices } (couleurs par sommet).
 * `teintes` : [r, v, b] linéaires de la coque, de la toile, du bois et du fer ; les autres s'en déduisent.
 */
export function formesBateau({ coque: noir, toile, bois, fer }) {
    const melange = (a, b, k) => a.map((t, i) => t * (1 - k) + b[i] * k);
    const gris = (a) => a.map(() => (a[0] + a[1] + a[2]) / 3);
    const teintes = {
        coque: noir, toile, bois, fer,
        pont: melange(bois, gris(bois), 0.55), verni: melange(bois, noir, 0.45),
        clair: melange(toile, bois, 0.25), sombre: melange(noir, bois, 0.3), cordage: mul(melange(toile, bois, 0.7), 0.6), cuivre: melange(bois, fer, 0.35),
    };
    const m = nouveauMaillage();
    for (const partie of [coque, gardeCorps, tendelet, bancs]) partie(m, teintes);
    const f = nouveauMaillage();
    ferrures(f, teintes);
    return { bois: m, fer: f };
}

/**
 * Cartes du bois, calculées une fois : { couleur, relief } (RGBA, TAILLE_BOIS de côté) ; le fil le long de v, un joint
 * sombre et creux au bord de chaque planche (u = 0 et 1).
 */
export function cartesBois() {
    const n = TAILLE_BOIS;
    const hasard = suite(729);
    const veines = Array.from({ length: n }, () => [hasard(), hasard() * 2 * Math.PI, 1 + Math.floor(hasard() * 3)]);
    const h = (x, y) => {
        const i = (x + n) % n;
        const [force, phase, tours] = veines[i];
        const fil = 0.55 + 0.45 * force + 0.16 * Math.sin((2 * Math.PI * tours * y) / n + phase);
        const joint = Math.min(i, n - 1 - i) < 2 ? 0.35 : 1;
        return fil * joint;
    };
    const couleur = new Uint8Array(n * n * 4);
    const relief = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            const i = 4 * (y * n + x);
            const gris = Math.round(255 * Math.min(1, 0.55 + 0.45 * h(x, y)));
            couleur.set([gris, gris, gris, 255], i);
            const pente = [h(x - 1, y) - h(x + 1, y), h(x, y - 1) - h(x, y + 1)];
            const lg = Math.hypot(...pente, 1);
            relief.set([...pente.map((p) => Math.round(127.5 * (1 + p / lg))), Math.round(127.5 * (1 + 1 / lg)), 255], i);
        }
    }
    return { couleur, relief };
}
