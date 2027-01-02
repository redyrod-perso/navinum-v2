/* Le relief (#876) : lecture de hauteurs.bin (format : public/cartes/README.md), hauteur en un point, surface à dessiner. */
import { borner, lisser, melanger } from './outils.js';

export function lireRelief(tampon, carte) {
    const n = carte.mailles, ecarts = new Int16Array(tampon), h = new Float32Array(n * n);
    const k = (carte.pasAltitude * carte.exageration) / 100000;
    for (let i = 0; i < n; i++) for (let j = 0, s = 0; j < n; j++) { s += ecarts[i * n + j]; h[i * n + j] = s * k; }
    return { n, h, cote: carte.cote / 100 };
}

const maille = (relief, x) => borner(((x + relief.cote / 2) / relief.cote) * relief.n - 0.5, 0, relief.n - 1.001);

export function hauteur(relief, x, z) {
    const { n, h } = relief, a = maille(relief, x), b = maille(relief, z), i = Math.floor(b), j = Math.floor(a);
    return melanger(melanger(h[i * n + j], h[i * n + j + 1], a - j), melanger(h[(i + 1) * n + j], h[(i + 1) * n + j + 1], a - j), b - i);
}

/** Le sol est aplani sous chaque lieu, pour y poser son repère. */
export function aplanir(relief, lieux, rayon) {
    const { n, h, cote } = relief, pas = cote / n;
    for (const lieu of lieux) {
        const y = lieu.y = hauteur(relief, lieu.x, lieu.z), r = Math.ceil((rayon * 2) / pas), a = Math.round(maille(relief, lieu.x)), b = Math.round(maille(relief, lieu.z));
        for (let i = Math.max(0, b - r); i <= Math.min(n - 1, b + r); i++) for (let j = Math.max(0, a - r); j <= Math.min(n - 1, a + r); j++) {
            const d = Math.hypot((j + 0.5) * pas - cote / 2 - lieu.x, (i + 0.5) * pas - cote / 2 - lieu.z);
            h[i * n + j] = melanger(y, h[i * n + j], lisser(d, rayon, rayon * 2));
        }
    }
}

/** Surface des terres : les mailles toutes en mer sont laissées à un simple plan. `enMer(x, z)` : vrai loin de toute côte. */
export function surface(relief, enMer) {
    const { n, h, cote } = relief, pas = cote / n, numeros = new Int32Array(n * n).fill(-1), sommets = [], indices = [];
    const x = (j) => (j + 0.5) * pas - cote / 2;
    const sommet = (i, j) => {
        const k = i * n + j;
        if (numeros[k] < 0) { numeros[k] = sommets.length / 3; sommets.push(x(j), h[k], x(i)); }
        return numeros[k];
    };
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) {
        if (enMer(x(j + 0.5), x(i + 0.5))) continue;
        const a = sommet(i, j), b = sommet(i, j + 1), c = sommet(i + 1, j), d = sommet(i + 1, j + 1);
        indices.push(a, c, b, b, c, d);
    }
    return { position: new Float32Array(sommets), indices: new Uint32Array(indices) };
}
