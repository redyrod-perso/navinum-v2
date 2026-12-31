/*
 * Terrain d'une grande scène (« Marseille vers 1880 », #487) : relief en grille et obstacles polygonaux, sans DOM ni
 * moteur 3D (testé par `npm test`).
 *
 * `relief` : { x0, z0, pas, nx, nz, altitudes, solMin? } (altitudes ligne par ligne, z croissant), lu par interpolation
 * bilinéaire et borné à la grille. Sans relief, le sol est à 0. `solMin` (#522) : hauteur minimale de la terre, celle du
 * sol affiché par le modèle ; au-dessus du niveau de la mer, le sol interpolé n'est jamais plus bas (au bord d'un quai,
 * l'interpolation entre la terre et la mer, sur une case de 10 m, enfonçait le personnage dans le sol affiché).
 *
 * Chaque quartier a son terrain en binaire compact (ressource hors Git, #485), écrit par outils/ign/terrain.py et lu
 * par `lireTerrain()` ; `fusionnerReliefs()` assemble les reliefs des quartiers chargés.
 */

/**
 * Rampes d'une scène (plan, `rampes`, #665) : escaliers et galeries, bandes droites de `de` à `a` ([x, z]) larges de `largeur` m,
 * dont le sol suit `profil` ([[m depuis `de`, altitude], …]). La grille du relief (10 m) ne sait faire ni un palier ni une
 * volée étroite. Rendues prêtes à lire par hauteurSol().
 */
export function lireRampes(rampes = []) {
    return rampes.map(({ de, a, largeur, profil }) => {
        const longueur = Math.hypot(a[0] - de[0], a[1] - de[1]);
        return { x: de[0], z: de[1], ux: (a[0] - de[0]) / longueur, uz: (a[1] - de[1]) / longueur, longueur, demi: largeur / 2, profil };
    });
}

/** Altitude de la rampe qui passe en { x, z }, ou null. */
function hauteurRampe(rampes, x, z) {
    for (const r of rampes) {
        const t = (x - r.x) * r.ux + (z - r.z) * r.uz;
        if (t < 0 || t > r.longueur || Math.abs((z - r.z) * r.ux - (x - r.x) * r.uz) > r.demi) continue;
        const k = r.profil.findIndex(([d]) => d >= t);
        if (k <= 0) return r.profil.at(k)[1];
        const [[ta, ya], [tb, yb]] = [r.profil[k - 1], r.profil[k]];
        return ya + ((yb - ya) * (t - ta)) / (tb - ta);
    }
    return null;
}

/** Altitude du sol (m) en { x, z }. `relief.rampes` (lireRampes()) passe avant la grille. */
export function hauteurSol(relief, x, z) {
    if (!relief) return 0;
    const rampe = relief.rampes?.length ? hauteurRampe(relief.rampes, x, z) : null;
    if (rampe !== null) return rampe;
    const { x0, z0, pas, nx, nz, altitudes: a } = relief;
    const fi = Math.min(Math.max((x - x0) / pas, 0), nx - 1.001);
    const fj = Math.min(Math.max((z - z0) / pas, 0), nz - 1.001);
    const i = Math.floor(fi);
    const j = Math.floor(fj);
    const u = fi - i;
    const v = fj - j;
    const haut = a[j * nx + i] * (1 - u) + a[j * nx + i + 1] * u;
    const bas = a[(j + 1) * nx + i] * (1 - u) + a[(j + 1) * nx + i + 1] * u;
    const h = haut * (1 - v) + bas * v;
    return relief.solMin && h > NIVEAU_MER ? Math.max(h, relief.solMin) : h;
}

/** Altitude sous laquelle le sol est la mer (le personnage s'arrête au bord du quai). */
export const NIVEAU_MER = 0.4;

/**
 * Une case d'altitudes a, b (z), c, d (z + pas) est-elle coupée de a à d ? Par sa diagonale la plus courte ; à égalité, de b à c, comme
 * Blender le plus souvent. Altitudes au décimètre : un écart plus petit n'est qu'un arrondi.
 */
export const parDiagonaleAD = (a, b, c, d) => Math.abs(b - c) - Math.abs(a - d) > 0.05;

const AUTRE_DIAGONALE = 1;
const AFFINEE = 2;

/**
 * Cases où les modèles ne suivent pas parDiagonaleAD() (#814), prêtes à lire par hauteurAffichee() (`relief.cases`) : un octet par case.
 * `releve` : la ville dans src/scenes/relief.json, écrit par outils/relief.mjs. null sans relevé, ou s'il est d'une autre grille (la règle seule).
 */
export function casesDuRelief(relief, releve) {
    const { x0, z0, nx, nz } = relief;
    if (!releve || [x0, z0, nx, nz].some((v, k) => v !== releve.grille[k])) return null;
    const cases = new Uint8Array(nx * nz);
    for (const [liste, sorte] of [[releve.autres, AUTRE_DIAGONALE], [releve.affinees, AFFINEE]]) {
        let k = 0;
        for (const ecart of liste) cases[k += ecart] = sorte;
    }
    return cases;
}

/**
 * Altitude (m) du sol tel que le modèle le dessine (#714) : chaque case du relief y est coupée en deux triangles par une diagonale
 * (outils/blender/ville.py, relief()). hauteurSol(), lissée, passe jusqu'à 30 cm au-dessous ou au-dessus dans une
 * rue en pente : les pieds s'y enfonceraient. Tout ce qui se voit se pose ici ; hauteurSol() dit seulement où commence la mer. Au bord de l'eau
 * et dans les cases affinées à 5 m (`relief.cases`, #814), les deux se valent.
 */
export function hauteurAffichee(relief, x, z) {
    if (!relief || (relief.rampes?.length && hauteurRampe(relief.rampes, x, z) !== null)) return hauteurSol(relief, x, z);
    const { x0, z0, pas, nx, nz, altitudes, cases } = relief;
    const [fi, fj] = [(x - x0) / pas, (z - z0) / pas];
    const [i, j] = [Math.floor(fi), Math.floor(fj)];
    if (i < 0 || j < 0 || i > nx - 2 || j > nz - 2) return hauteurSol(relief, x, z);
    const sorte = cases?.[j * nx + i];
    const coins = [j * nx + i, j * nx + i + 1, (j + 1) * nx + i, (j + 1) * nx + i + 1].map((k) => altitudes[k]);
    if (sorte === AFFINEE || Math.min(...coins) <= NIVEAU_MER) return hauteurSol(relief, x, z);
    const [a, b, c, d] = coins.map((h) => Math.max(h, relief.solMin ?? h));
    const [u, v] = [fi - i, fj - j];
    if (parDiagonaleAD(a, b, c, d) !== (sorte === AUTRE_DIAGONALE)) return u > v ? a + u * (b - a) + v * (d - b) : a + v * (c - a) + u * (d - c);
    return u + v < 1 ? a + u * (b - a) + v * (c - a) : d + (1 - u) * (c - d) + (1 - v) * (b - d);
}

/** Le point { x, z } est-il dans le polygone [[x, z], …] ? (règle pair-impair) */
export function dansPolygone(x, z, polygone) {
    let dedans = false;
    for (let i = 0, j = polygone.length - 1; i < polygone.length; j = i++) {
        const [xi, zi] = polygone[i];
        const [xj, zj] = polygone[j];
        if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) dedans = !dedans;
    }
    return dedans;
}

/** Distance du point { x, z } au bord du polygone. */
export function distanceBord(x, z, polygone) {
    let min = Infinity;
    for (let i = 0, j = polygone.length - 1; i < polygone.length; j = i++) {
        const [ax, az] = polygone[j];
        const [bx, bz] = polygone[i];
        const dx = bx - ax;
        const dz = bz - az;
        const l2 = dx * dx + dz * dz;
        const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
        const ex = x - (ax + t * dx);
        const ez = z - (az + t * dz);
        min = Math.min(min, ex * ex + ez * ez); // une seule racine, à la fin (#731)
    }
    return Math.sqrt(min);
}

/** Le cercle (x, z, rayon) touche-t-il le polygone ? (boîte englobante `min`/`max` testée d'abord) */
export function touchePolygone(x, z, rayon, { min, max, polygone }) {
    if (x < min[0] - rayon || x > max[0] + rayon || z < min[2] - rayon || z > max[2] + rayon) return false;
    return dansPolygone(x, z, polygone) || distanceBord(x, z, polygone) < rayon;
}

const MAGIE = 'WTT1';
const VERSION = 1;
const VERSION_LOIN = 2; // polygones comptés depuis un point du quartier, loin de l'origine de la ville (#750)
const SORTE_POLYGONE = 1;
const SORTE_BOITE = 2;
const SORTE_CERCLE = 3;
const SORTE_VOUTE = 4;
// Ponts sous lesquels passe un bateau (#756), altitudes absolues : dessous du tablier (caméra seulement), parapet (plein pour un piéton, ouvert dessous pour la caméra)
const SORTE_SUSPENDU = 5;
const SORTE_PARAPET = 6;
const NOMS_POLYGONES = { [SORTE_POLYGONE]: 'polygone', [SORTE_VOUTE]: 'voute', [SORTE_SUSPENDU]: 'suspendu', [SORTE_PARAPET]: 'parapet' };

/** Coordonnée au décimètre `dm` comptée depuis `origine` (m), sans l'erreur d'arrondi d'une somme. */
const decale = (origine, dm) => (origine * 10 + dm) / 10;

/**
 * Terrain d'un quartier lu depuis ses octets (ArrayBuffer ou Uint8Array, format décrit dans outils/ign/terrain.py) :
 * { relief, obstacles }. Les obstacles ont la forme de src/scenes/<id>/plan.json : polygone (boîte englobante en
 * min/max), boîte, ou cercle. Lève une erreur si le fichier n'est pas un terrain lisible (signature, version, taille).
 */
export function lireTerrain(octets) {
    const vue = octets instanceof ArrayBuffer
        ? new DataView(octets)
        : new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
    let k = 0;
    const lire = (methode, taille) => {
        if (k + taille > vue.byteLength) throw new Error('Terrain illisible : fichier tronqué.');
        const v = vue[methode](k, true);
        k += taille;
        return v;
    };
    const u8 = () => lire('getUint8', 1);
    const u16 = () => lire('getUint16', 2);
    const i16 = () => lire('getInt16', 2);
    const u32 = () => lire('getUint32', 4);
    const f64 = () => lire('getFloat64', 8);
    const signature = String.fromCharCode(u8(), u8(), u8(), u8());
    if (signature !== MAGIE) throw new Error('Terrain illisible : signature inconnue.');
    const version = u16();
    if (version !== VERSION && version !== VERSION_LOIN) throw new Error(`Terrain illisible : version ${version} inconnue.`);
    const solMin = u16() / 10;
    const x0 = f64();
    const z0 = f64();
    const pas = f64();
    const nx = u16();
    const nz = u16();
    if (nx < 2 || nz < 2 || !(pas > 0)) throw new Error('Terrain illisible : grille du relief vide.');
    const [ox, oz] = version === VERSION_LOIN ? [f64(), f64()] : [0, 0];
    const altitudes = new Float64Array(nx * nz);
    for (let i = 0; i < altitudes.length; i++) altitudes[i] = i16() / 10;
    const relief = solMin ? { x0, z0, pas, nx, nz, altitudes, solMin } : { x0, z0, pas, nx, nz, altitudes };

    const obstacles = [];
    const nombre = u32();
    for (let n = 0; n < nombre; n++) {
        const sorte = u8();
        if (Object.hasOwn(NOMS_POLYGONES, sorte)) {
            const points = u16();
            // Voûte (#720) : volume suspendu, hauteurs comptées depuis le sol ; il arrête la caméra, pas le personnage qui passe dessous
            const bas = sorte === SORTE_POLYGONE ? -1000 : i16() / 10;
            const haut = i16() / 10;
            const polygone = [];
            let minX = Infinity;
            let minZ = Infinity;
            let maxX = -Infinity;
            let maxZ = -Infinity;
            for (let p = 0; p < points; p++) {
                const x = decale(ox, i16());
                const z = decale(oz, i16());
                polygone.push([x, z]);
                minX = Math.min(minX, x);
                maxX = Math.max(maxX, x);
                minZ = Math.min(minZ, z);
                maxZ = Math.max(maxZ, z);
            }
            if (points < 3) throw new Error('Terrain illisible : polygone de moins de trois points.');
            obstacles.push({
                nom: `${NOMS_POLYGONES[sorte]}-${n}`, min: [minX, sorte === SORTE_PARAPET ? -1000 : bas, minZ], max: [maxX, haut, maxZ], polygone,
                ...(sorte === SORTE_SUSPENDU ? { suspendu: true } : sorte === SORTE_PARAPET ? { bas } : {}),
            });
        } else if (sorte === SORTE_BOITE) {
            const min = [f64(), f64(), f64()];
            obstacles.push({ nom: `boite-${n}`, min, max: [f64(), f64(), f64()] });
        } else if (sorte === SORTE_CERCLE) {
            const cercle = { x: f64(), z: f64(), r: f64() };
            const min = [f64(), f64(), f64()];
            obstacles.push({ nom: `cercle-${n}`, cercle, min, max: [f64(), f64(), f64()] });
        } else {
            throw new Error(`Terrain illisible : obstacle de sorte ${sorte} inconnue.`);
        }
    }
    if (k !== vue.byteLength) throw new Error('Terrain illisible : octets en trop.');
    return { relief, obstacles };
}

/**
 * Un seul relief couvrant ceux des quartiers chargés (même pas, grilles alignées : outils/ign/terrain.py les découpe
 * dans la même grille). Une case qu'aucun quartier ne couvre est à 0 (la mer : le personnage ne s'y engage pas). Les
 * marges communes à deux quartiers ont les mêmes altitudes.
 */
export function fusionnerReliefs(reliefs) {
    const liste = reliefs.filter(Boolean);
    if (liste.length === 0) return null;
    if (liste.length === 1) return liste[0];
    const { pas } = liste[0];
    if (liste.some((r) => Math.abs(r.pas - pas) > 1e-9)) throw new Error('Reliefs de pas différents.');
    const x0 = Math.min(...liste.map((r) => r.x0));
    const z0 = Math.min(...liste.map((r) => r.z0));
    const decalage = (r) => [Math.round((r.x0 - x0) / pas), Math.round((r.z0 - z0) / pas)];
    let nx = 0;
    let nz = 0;
    for (const r of liste) {
        const [di, dj] = decalage(r);
        nx = Math.max(nx, di + r.nx);
        nz = Math.max(nz, dj + r.nz);
    }
    const altitudes = new Float64Array(nx * nz);
    for (const r of liste) {
        const [di, dj] = decalage(r);
        for (let j = 0; j < r.nz; j++) {
            altitudes.set(r.altitudes.subarray
                ? r.altitudes.subarray(j * r.nx, (j + 1) * r.nx)
                : r.altitudes.slice(j * r.nx, (j + 1) * r.nx), (dj + j) * nx + di);
        }
    }
    const solMin = Math.max(0, ...liste.map((r) => r.solMin ?? 0));
    return solMin ? { x0, z0, pas, nx, nz, altitudes, solMin } : { x0, z0, pas, nx, nz, altitudes };
}
