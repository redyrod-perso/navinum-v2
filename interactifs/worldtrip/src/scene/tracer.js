/*
 * Outils de tracé des véhicules dessinés par le code (#729, #730) : ferry-boat (src/scene/bateau.js), chevaux, voitures et charrettes
 * (src/scene/attelage.js). Calculs seuls, sans moteur 3D : un maillage est { positions, normales, uvs, couleurs, indices },
 * couleurs par sommet, que src/scene/vehicule.js donne au moteur. L'avant est vers +z, les faces ne se voient que d'un côté.
 */

/** Longueur (m) de bois couverte par la carte des planches, dans le sens du fil. */
export const PAS_FIL = 2;

/** Hasard toujours pareil : le même dessin chez tous les joueurs. */
export function suite(graine) {
    let g = graine;
    return () => {
        g = (g * 16807) % 2147483647;
        return g / 2147483647;
    };
}

/** Maillage en cours : `quad` et `tri` ne se voient que du côté de leur normale. */
export function nouveauMaillage() {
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
export function piece(m, [l, h, p], [x, y, z], teinte, angle = 0) {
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
export function rond(m, sections, teinte, n = 6, ferme = true) {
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

export const mul = (teinte, k) => teinte.map((t) => Math.min(1, t * k));

/**
 * Surface lissée passant par `grille` = lignes de points [x, y, z], toutes de la même longueur. `tour` : la dernière colonne
 * rejoint la première. Elle se voit du côté opposé à `dedans(i)`, le point intérieur de la ligne i. `teinte` : [r, v, b], ou
 * une fonction (point, normale) → [r, v, b].
 */
export function nappe(m, grille, teinte, dedans, tour = false) {
    const colonnes = grille[0].length;
    const large = tour ? colonnes : colonnes - 1;
    const sommes = grille.map((l) => l.map(() => [0, 0, 0]));
    const mailles = [];
    let sens = 0;
    for (let i = 1; i < grille.length; i++) {
        for (let k = 0; k < large; k++) {
            const coins = [[i - 1, k], [i, k], [i, (k + 1) % colonnes], [i - 1, (k + 1) % colonnes]];
            const [a, b, c, d] = coins.map(([l, j]) => grille[l][j]);
            const [u, v] = [[a, c], [b, d]].map(([p, q]) => q.map((t, n) => t - p[n]));
            const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
            const centre = dedans(i - 0.5);
            sens += n.reduce((s, t, x) => s + t * ((a[x] + b[x] + c[x] + d[x]) / 4 - centre[x]), 0);
            for (const [l, j] of coins) n.forEach((t, x) => { sommes[l][j][x] += t; });
            mailles.push(coins);
        }
    }
    const signe = Math.sign(sens) || 1;
    const debut = m.positions.length / 3;
    grille.forEach((ligne, i) => {
        // Bout fermé en un seul point : une seule normale pour toute la ligne
        const pointe = ligne.every((p) => p.every((t, x) => Math.abs(t - ligne[0][x]) < 1e-6));
        const commune = pointe ? sommes[i].reduce((s, n) => s.map((t, x) => t + n[x])) : null;
        ligne.forEach((p, k) => {
            const n = commune ?? sommes[i][k];
            const lg = Math.hypot(...n) || 1;
            const normale = n.map((t) => (signe * t) / lg);
            m.positions.push(...p);
            m.normales.push(...normale);
            m.uvs.push(0.5, 0.5);
            m.couleurs.push(...(typeof teinte === 'function' ? teinte(p, normale) : teinte), 1);
        });
    });
    for (const coins of mailles) {
        const [a, b, c, d] = coins.map(([l, j]) => debut + l * colonnes + j);
        // Un coin replié sur son voisin (bout pointu) ne donne qu'un triangle
        for (const t of [[a, b, c], [a, c, d]]) {
            const [p, q, r] = t.map((s) => m.positions.slice(3 * s, 3 * s + 3).join());
            if (p === q || q === r || p === r) continue;
            m.indices.push(...(signe > 0 ? [t[0], t[2], t[1]] : t));
        }
    }
}

/** Courbe lisse par les points donnés (listes de nombres de même longueur) : `pas` morceaux entre deux points. */
export function lisser(points, pas) {
    if (pas < 2) return points;
    const p = (i) => points[Math.max(0, Math.min(points.length - 1, i))];
    const courbe = [];
    for (let i = 0; i < points.length - 1; i++) {
        for (let k = 0; k < pas; k++) {
            const t = k / pas;
            courbe.push(p(i).map((b, x) => {
                const [a, c, d] = [p(i - 1)[x], p(i + 1)[x], p(i + 2)[x]];
                return b + (t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))) / 2;
            }));
        }
    }
    return [...courbe, points.at(-1)];
}

/**
 * Volume lisse fermé dans le plan x = `x` : `sections` = [[y, z, demi-largeur, demi-hauteur], …], anneaux de `n` points
 * perpendiculaires à la ligne qu'ils suivent. `pas` : arrondi entre deux sections (lisser()).
 */
export function fuseau(m, x, sections, teinte, { n = 12, pas = 3 } = {}) {
    const s = lisser(sections, pas);
    const anneaux = s.map(([y, z, l, h], i) => {
        const [ya, za] = s[Math.max(0, i - 1)];
        const [yb, zb] = s[Math.min(s.length - 1, i + 1)];
        const lg = Math.hypot(yb - ya, zb - za) || 1;
        const [ny, nz] = [(zb - za) / lg, -(yb - ya) / lg];
        return Array.from({ length: n }, (_, k) => {
            const a = (2 * Math.PI * (k + 0.5)) / n;
            return [x + Math.cos(a) * l, y + ny * Math.sin(a) * h, z + nz * Math.sin(a) * h];
        });
    });
    const bout = ([y, z]) => Array.from({ length: n }, () => [x, y, z]);
    const centres = [s[0], ...s, s.at(-1)];
    nappe(m, [bout(s[0]), ...anneaux, bout(s.at(-1))], teinte, (i) => {
        const [a, b] = [centres[Math.floor(i)], centres[Math.ceil(i)]];
        return [x, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    }, true);
}
