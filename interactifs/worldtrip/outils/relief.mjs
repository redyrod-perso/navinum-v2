/*
 * Cases du relief où le sol dessiné ne suit pas la règle du jeu (#814) : relevées dans les modèles livrés, écrites dans
 * src/scenes/relief.json, lues par hauteurAffichee() (src/logique/terrain.js). À relancer quand le terrain d'une ville est reconstruit.
 *
 *   node outils/relief.mjs [ville…]              écrit src/scenes/relief.json (toutes les villes dont les modèles sont là)
 *   node outils/relief.mjs --bilan [ville…]      écart entre hauteurAffichee() et le sol des modèles, sans rien écrire
 *   … --ressources <dossier>                     modèles et terrains d'une autre copie du jeu (lecture seule)
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { NIVEAU_MER, casesDuRelief, fusionnerReliefs, hauteurAffichee, hauteurSol, lireTerrain, parDiagonaleAD } from '../src/logique/terrain.js';

const FICHIER = new URL('../src/scenes/relief.json', import.meta.url);
const RESSOURCES = new URL('../ressources/', import.meta.url);
/** Précision (m) des positions d'un modèle (outils/blender/quantifier.py). */
const PRECISION = 0.06;
/** Côtés des cases dessinées par ville.py, en parts d'une case du relief : entière, 5 m, 2 m. */
const DECOUPES = [1, 2, 5];

const TYPES = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] };

/** Triangles d'un modèle .glb, un maillage à la fois : { p: positions du jeu, i: indices }. */
function* maillages(fichier) {
    const octets = readFileSync(fichier);
    const taille = octets.readUInt32LE(12);
    const gltf = JSON.parse(octets.subarray(20, 20 + taille));
    const vue = new DataView(octets.buffer, octets.byteOffset + 28 + taille);
    const lire = (n, composantes) => {
        const a = gltf.accessors[n];
        const v = gltf.bufferViews[a.bufferView];
        const [methode, pas, max] = TYPES[a.componentType];
        const debut = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
        const saut = v.byteStride ?? pas * composantes;
        const r = new Float64Array(a.count * composantes);
        for (let k = 0; k < r.length; k++) {
            r[k] = vue[methode](debut + Math.floor(k / composantes) * saut + (k % composantes) * pas, true) / (a.normalized ? max : 1);
        }
        return r;
    };
    for (const { mesh, scale = [1, 1, 1], translation = [0, 0, 0], rotation } of gltf.nodes) {
        if (mesh === undefined || rotation) continue; // objets posés, tournés : jamais le sol
        for (const { attributes, indices } of gltf.meshes[mesh].primitives) {
            yield { p: lire(attributes.POSITION, 3).map((c, k) => c * scale[k % 3] + translation[k % 3]), i: lire(indices, 1) };
        }
    }
}

/**
 * Triangles du sol d'un modèle : { case, part, x, z, y (centre), ad, coins } ; `part` : 1 (case entière), 2 ou 5 (affinée), `ad` : coupée du coin
 * (x, z) au coin opposé. Un triangle est du sol quand ses trois coins sont sur la grille, à la hauteur du relief.
 */
function* trianglesDuSol(relief, fichier) {
    const { x0, z0, pas, nx, nz } = relief;
    const sol = (x, z) => Math.max(hauteurSol(relief, x, z), relief.solMin ?? -Infinity);
    for (const { p, i } of maillages(fichier)) {
        for (let k = 0; k < i.length; k += 3) {
            const s = [i[k], i[k + 1], i[k + 2]].map((n) => [(p[3 * n] - x0) / pas, (p[3 * n + 2] - z0) / pas, p[3 * n + 1]]);
            const cote = Math.max(...s.map((c) => c[0])) - Math.min(...s.map((c) => c[0]));
            const part = DECOUPES.find((d) => Math.abs(cote * d - 1) < 0.01);
            if (!part) continue;
            const g = s.map(([a, b]) => [Math.round(a * part), Math.round(b * part)]);
            if (s.some(([a, b], n) => Math.hypot(a * part - g[n][0], b * part - g[n][1]) > 0.01 * part)) continue;
            const [ci, cj] = [Math.min(...g.map((c) => c[0])), Math.min(...g.map((c) => c[1]))];
            const coins = new Set(g.map(([a, b]) => a - ci + 2 * (b - cj)));
            if (coins.size < 3 || Math.max(...g.map((c) => c[1])) !== cj + 1) continue;
            if (ci < 0 || cj < 0 || ci >= (nx - 1) * part || cj >= (nz - 1) * part) continue;
            if (s.some(([, , y], n) => Math.abs(y - sol(x0 + (g[n][0] / part) * pas, z0 + (g[n][1] / part) * pas)) > PRECISION)) continue;
            yield {
                case: Math.floor(cj / part) * nx + Math.floor(ci / part), part, ad: coins.has(0) && coins.has(3),
                x: x0 + (pas * (s[0][0] + s[1][0] + s[2][0])) / 3, z: z0 + (pas * (s[0][1] + s[1][1] + s[2][1])) / 3, y: (s[0][2] + s[1][2] + s[2][2]) / 3,
                coins: s.map(([a, b, y]) => [x0 + a * pas, y, z0 + b * pas]),
            };
        }
    }
}

/** Les quatre coins d'une case : altitudes affichées [a, b, c, d]. */
const coinsDe = ({ nx, altitudes, solMin }, k) => [k, k + 1, k + nx, k + nx + 1].map((n) => Math.max(altitudes[n], solMin ?? -Infinity));

/** Relief et modèles livrés d'une ville, ou null s'ils ne sont pas dans `ressources`. */
export function villeLivree(ville, ressources = RESSOURCES) {
    const terrains = [];
    const modeles = [];
    for (let q = 1; existsSync(new URL(`terrains/${ville}-q${q}.bin`, ressources)); q++) {
        terrains.push(lireTerrain(readFileSync(new URL(`terrains/${ville}-q${q}.bin`, ressources))).relief);
        modeles.push(new URL(`modeles/${ville}-q${q}.glb`, ressources));
    }
    return terrains.length && modeles.every((m) => existsSync(m)) ? { relief: fusionnerReliefs(terrains), modeles } : null;
}

/** Triangles du sol de toute la ville ; une case au bord de deux quartiers est dans les deux modèles. */
export const solDessine = ({ relief, modeles }) => modeles.flatMap((m) => [...trianglesDuSol(relief, m)]);

const ecarts = (liste) => [...liste].sort((a, b) => a - b).map((k, n, l) => k - (l[n - 1] ?? 0));

/** Ce que relief.json garde d'une ville : la grille, les cases coupées dans l'autre sens, les cases affinées (écarts d'une case à la suivante). */
export function relever({ relief, modeles }, sol = solDessine({ relief, modeles })) {
    const autres = new Set();
    const affinees = new Set();
    for (const t of sol) {
        const [a, b, c, d] = coinsDe(relief, t.case);
        if (Math.abs(a + d - b - c) < 0.01) continue; // plane : les deux diagonales se valent partout
        if (Math.min(...[0, 1, relief.nx, relief.nx + 1].map((n) => relief.altitudes[t.case + n])) <= NIVEAU_MER) continue; // bord de l'eau : hauteurSol()
        if (t.part > 1) affinees.add(t.case);
        else if (t.ad !== parDiagonaleAD(a, b, c, d)) autres.add(t.case);
    }
    const { x0, z0, nx, nz } = relief;
    return { grille: [x0, z0, nx, nz], autres: ecarts(autres), affinees: ecarts([...affinees].filter((k) => !autres.has(k))) };
}

/** Altitude du sol dessiné en { x, z }, ou null (sol d'un monument, d'un pont, d'une rampe : un autre maillage). */
export function hauteurDessinee(sol, x, z) {
    for (const { coins: [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] } of sol) {
        const aire = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
        const u = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / aire;
        const v = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / aire;
        if (u >= 0 && v >= 0 && u + v <= 1) return ay + u * (by - ay) + v * (cy - ay);
    }
    return null;
}

/** Écart entre hauteurAffichee() et le sol dessiné : { cases, fausses (plus de `seuil` m), pire (m), ou: [x, z] }. */
export function bilan(relief, sol, seuil = 0.03) {
    const cases = new Set();
    const fausses = new Set();
    let [pire, ou] = [0, null];
    for (const t of sol) {
        if (hauteurSol(relief, t.x, t.z) <= NIVEAU_MER) continue; // la mer : personne n'y marche
        cases.add(t.case);
        const e = Math.abs(hauteurAffichee(relief, t.x, t.z) - t.y);
        if (e > seuil) fausses.add(t.case);
        if (e > pire) [pire, ou] = [e, [Math.round(t.x), Math.round(t.z)]];
    }
    return { cases: cases.size, fausses: fausses.size, pire, ou };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
    const args = process.argv.slice(2);
    const n = args.indexOf('--ressources');
    const ressources = n < 0 ? RESSOURCES : pathToFileURL(`${args.splice(n, 2)[1]}/`);
    const seulementBilan = args.includes('--bilan');
    const villes = args.filter((a) => a !== '--bilan');
    const connues = readdirSync(new URL('../src/scenes/', import.meta.url)).filter((v) => existsSync(new URL(`terrains/${v}-q1.bin`, ressources)));
    const garde = existsSync(FICHIER) ? JSON.parse(readFileSync(FICHIER, 'utf8')) : {};
    for (const ville of villes.length ? villes : connues) {
        const livree = villeLivree(ville, ressources);
        if (!livree) {
            console.log(`${ville} : modèles absents, inchangée`);
            continue;
        }
        const sol = solDessine(livree);
        const dire = (titre, relief) => {
            const b = bilan(relief, sol);
            console.log(`${ville}, ${titre} : ${b.fausses} cases fausses sur ${b.cases}, pire ${Math.round(b.pire * 100)} cm en ${b.ou}`);
        };
        dire('règle seule', livree.relief);
        const releve = seulementBilan ? garde[ville] : relever(livree, sol);
        if (releve) dire('avec relief.json', { ...livree.relief, cases: casesDuRelief(livree.relief, releve) });
        if (!seulementBilan) garde[ville] = releve;
    }
    if (!seulementBilan) {
        const lignes = Object.keys(garde).sort().map((v) => `    ${JSON.stringify(v)}: ${JSON.stringify(garde[v])}`);
        writeFileSync(FICHIER, `{\n${lignes.join(',\n')}\n}\n`);
    }
}
