import { test } from 'node:test';
import { obstaclesPourCamera } from '../src/logique/camera.js';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
    dansPolygone, distanceBord, fusionnerReliefs, hauteurAffichee, hauteurSol, lireRampes, lireTerrain, touchePolygone,
} from '../src/logique/terrain.js';
import { touche, obstaclesAuSol } from '../src/logique/deplacement.js';
import { NIVEAU_MER } from '../src/logique/terrain.js';
import { visee } from '../src/logique/camera.js';
import { terrainsDe } from './aide-terrains.js';

const relief = { x0: 0, z0: 0, pas: 10, nx: 2, nz: 2, altitudes: [0, 10, 20, 30] };
const carre = { min: [0, -1000, 0], max: [10, 12, 10], polygone: [[0, 0], [10, 0], [10, 10], [0, 10]] };

test('relief : interpolation bilinéaire, bornée à la grille, 0 sans relief', () => {
    assert.equal(hauteurSol(null, 5, 5), 0);
    assert.equal(hauteurSol(relief, 0, 0), 0);
    assert.ok(Math.abs(hauteurSol(relief, 5, 5) - 15) < 1e-9);
    assert.ok(Math.abs(hauteurSol(relief, -50, 0)) < 1e-9);
    assert.ok(hauteurSol(relief, 99, 99) > 29.9);
});

test('polygone : dedans, bord, boîte englobante', () => {
    assert.ok(dansPolygone(5, 5, carre.polygone));
    assert.ok(!dansPolygone(15, 5, carre.polygone));
    assert.ok(Math.abs(distanceBord(12, 5, carre.polygone) - 2) < 1e-9);
    assert.ok(touchePolygone(10.3, 5, 0.35, carre));
    assert.ok(!touchePolygone(10.5, 5, 0.35, carre));
    assert.ok(!touchePolygone(50, 50, 0.35, carre));
});

test('déplacement : un bâtiment polygonal sur une colline arrête toujours le personnage, la mer aussi', () => {
    assert.equal(obstaclesAuSol([carre]).length, 1);
    assert.ok(touche(5, 5, 0.35, carre));
    const mer = { mer: relief };
    assert.equal(obstaclesAuSol([mer]).length, 1);
    assert.ok(touche(0.1, 0.1, 0.35, mer));
    assert.ok(!touche(8, 8, 0.35, mer));
});

test('caméra : elle vise au-dessus du personnage, à son altitude', () => {
    assert.equal(visee({ x: 1, z: 2 }).y, visee({ x: 1, y: 0, z: 2 }).y);
    assert.equal(visee({ x: 1, y: 10, z: 2 }).y - visee({ x: 1, z: 2 }).y, 10);
});

// Terrain binaire des quartiers (#487) : outils/ign/terrain.py --fixture écrit le même extrait en binaire et dans le
// format JSON de l'essai (terrain.json : { relief, obstacles }).
const fixture = (ext) => readFileSync(new URL(`./fixtures/terrain-essai.${ext}`, import.meta.url));
const sansNom = ({ nom, ...o }) => o; // eslint-disable-line no-unused-vars

test('terrain binaire : mêmes relief et obstacles que la version JSON de l’essai', () => {
    const attendu = JSON.parse(fixture('json'));
    const lu = lireTerrain(fixture('bin'));
    assert.deepEqual({ ...lu.relief, altitudes: [...lu.relief.altitudes] }, attendu.relief);
    assert.deepEqual(lu.obstacles.map(sansNom), attendu.obstacles);
    // les trois sortes d'obstacles sont dans l'extrait (bâtiments, étals, réverbères)
    assert.ok(lu.obstacles.some((o) => o.polygone) && lu.obstacles.some((o) => o.cercle));
    assert.ok(lu.obstacles.some((o) => !o.polygone && !o.cercle));
    assert.equal(new Set(lu.obstacles.map((o) => o.nom)).size, lu.obstacles.length);
});

test('terrain binaire : relief marché (terre ≥ 1,2 m, mer ≤ 0,4 m) et polygones qui arrêtent le personnage', () => {
    const { relief, obstacles } = lireTerrain(fixture('bin'));
    for (const a of relief.altitudes) assert.ok(a <= 0.1 || a >= 1.2, `altitude ${a}`);
    assert.ok([...relief.altitudes].some((a) => a <= NIVEAU_MER), 'le bord du bassin est dans l’extrait');
    const batiment = obstacles.find((o) => o.polygone);
    const [x, z] = batiment.polygone.reduce(([sx, sz], [px, pz], _, t) => [sx + px / t.length, sz + pz / t.length], [0, 0]);
    assert.ok(batiment.max[1] > hauteurSol(relief, x, z), 'le toit est au-dessus du sol');
    assert.ok(touche(batiment.polygone[0][0], batiment.polygone[0][1], 0.35, batiment));
});

/** Octets d'un terrain fait à la main (même format qu'outils/ign/terrain.py). */
function terrainBinaire({ signature = 'WTT1', version = 1, solMin = 0, nx = 2, nz = 2, altitudes = [0, 1.2, 2.5, -0.3], obstacles = [] } = {}) {
    const morceaux = [];
    const ecrire = (taille, f) => { const v = new DataView(new ArrayBuffer(taille)); f(v); morceaux.push(new Uint8Array(v.buffer)); };
    ecrire(4, (v) => [...signature].forEach((c, i) => v.setUint8(i, c.charCodeAt(0))));
    ecrire(4, (v) => { v.setUint16(0, version, true); v.setUint16(2, Math.round(solMin * 10), true); });
    ecrire(28, (v) => { v.setFloat64(0, -5, true); v.setFloat64(8, 10, true); v.setFloat64(16, 2, true); v.setUint16(24, nx, true); v.setUint16(26, nz, true); });
    ecrire(altitudes.length * 2, (v) => altitudes.forEach((a, i) => v.setInt16(i * 2, Math.round(a * 10), true)));
    ecrire(4, (v) => v.setUint32(0, obstacles.length, true));
    for (const o of obstacles) morceaux.push(Uint8Array.from(o));
    const tout = new Uint8Array(morceaux.reduce((n, m) => n + m.length, 0));
    let k = 0;
    for (const m of morceaux) { tout.set(m, k); k += m.length; }
    return tout;
}

test('terrain binaire : une voûte est un polygone suspendu, hauteurs depuis le sol, qui n\'arrête pas le personnage (#720)', () => {
    const v = new DataView(new ArrayBuffer(1 + 2 + 4 + 12));
    v.setUint8(0, 4);
    [3, 52, 220, 0, 0, 40, 0, 0, 40].forEach((n, i) => v.setInt16(1 + 2 * i, n, true));
    const { obstacles } = lireTerrain(terrainBinaire({ obstacles: [new Uint8Array(v.buffer)] }));
    assert.deepEqual(obstacles, [{ nom: 'voute-0', min: [0, 5.2, 0], max: [4, 22, 4], polygone: [[0, 0], [4, 0], [0, 4]] }]);
    assert.deepEqual(obstaclesAuSol(obstacles), []);
});

test('terrain binaire : pont où passe un bateau (#756), dessous pour la caméra seule, parapet plein pour un piéton et ouvert dessous', () => {
    const [dessous, parapet] = [5, 6].map((sorte) => {
        const v = new DataView(new ArrayBuffer(1 + 2 + 4 + 12));
        v.setUint8(0, sorte);
        [3, 52, 90, 0, 0, 40, 0, 0, 40].forEach((n, i) => v.setInt16(1 + 2 * i, n, true));
        return new Uint8Array(v.buffer);
    });
    const { obstacles } = lireTerrain(terrainBinaire({ obstacles: [dessous, parapet] }));
    const polygone = [[0, 0], [4, 0], [0, 4]];
    assert.deepEqual(obstacles, [
        { nom: 'suspendu-0', min: [0, 5.2, 0], max: [4, 9, 4], polygone, suspendu: true },
        { nom: 'parapet-1', min: [0, -1000, 0], max: [4, 9, 4], polygone, bas: 5.2 },
    ]);
    assert.deepEqual(obstaclesAuSol(obstacles).map((o) => o.nom), ['parapet-1']);
    // Altitudes absolues : le sol (ici à 3 m) ne les relève pas
    assert.deepEqual(obstaclesPourCamera(obstacles, () => 3).map((o) => [o.min[1], o.max[1]]), [[5.2, 9], [5.2, 9]]);
});

test('terrain binaire : relief à la main, ArrayBuffer ou Uint8Array, sans obstacle', () => {
    const octets = terrainBinaire();
    for (const entree of [octets, octets.buffer]) {
        const { relief, obstacles } = lireTerrain(entree);
        assert.deepEqual({ ...relief, altitudes: [...relief.altitudes] },
            { x0: -5, z0: 10, pas: 2, nx: 2, nz: 2, altitudes: [0, 1.2, 2.5, -0.3] });
        assert.deepEqual(obstacles, []);
        assert.ok(Math.abs(hauteurSol(relief, -4, 11) - (0 + 1.2 + 2.5 - 0.3) / 4) < 1e-9);
    }
});

test('terrain binaire : sol minimal de la terre (#522), jamais plus bas au-dessus du niveau de la mer', () => {
    // Case entre la mer (0) et la terre (1,2) : l'interpolation descendait jusqu'à la mer, sous le sol affiché
    const { relief } = lireTerrain(terrainBinaire({ solMin: 1.2, altitudes: [0, 1.2, 0, 1.2] }));
    assert.equal(relief.solMin, 1.2);
    assert.equal(hauteurSol(relief, -5, 11), 0, 'la mer reste la mer');
    assert.ok(hauteurSol(relief, -4.5, 11) <= NIVEAU_MER, 'au ras de l\'eau, toujours la mer (le personnage s\'arrête)');
    assert.equal(hauteurSol(relief, -4, 11), 1.2, 'au milieu de la case : le sol affiché, pas 0,6 m');
    assert.equal(hauteurSol(relief, -3, 11), 1.2);
    // Sans sol minimal (0 dans l'en-tête) : interpolation seule ; les quartiers assemblés le gardent
    assert.ok(Math.abs(hauteurSol(lireTerrain(terrainBinaire({ altitudes: [0, 1.2, 0, 1.2] })).relief, -4, 11) - 0.6) < 1e-9);
    assert.equal(fusionnerReliefs([relief, { ...relief, x0: -3 }]).solMin, 1.2);
});

test('terrain binaire : un fichier illisible lève une erreur claire', () => {
    assert.throws(() => lireTerrain(terrainBinaire({ signature: 'GLTF' })), /signature/);
    assert.throws(() => lireTerrain(terrainBinaire({ version: 3 })), /version 3/);
    assert.throws(() => lireTerrain(terrainBinaire({ nx: 1, altitudes: [0, 0] })), /vide/);
    assert.throws(() => lireTerrain(terrainBinaire().subarray(0, 30)), /tronqué/);
    assert.throws(() => lireTerrain(terrainBinaire({ obstacles: [[9]] })), /sorte 9/);
    // polygone annoncé de 2 points
    assert.throws(() => lireTerrain(terrainBinaire({ obstacles: [[1, 2, 0, 10, 0, 0, 0, 0, 0, 10, 0, 0, 0]] })), /trois points/);
    // nombre d'obstacles plus grand que le contenu, ou octets en trop
    const plus = terrainBinaire();
    new DataView(plus.buffer).setUint32(plus.length - 4, 1, true);
    assert.throws(() => lireTerrain(plus), /tronqué/);
    const trop = new Uint8Array([...terrainBinaire(), 0]);
    assert.throws(() => lireTerrain(trop), /en trop/);
});

test('reliefs des quartiers : assemblés sur la même grille, marges communes, trous à 0 (la mer)', () => {
    assert.equal(fusionnerReliefs([]), null);
    const a = { x0: 0, z0: 0, pas: 10, nx: 3, nz: 2, altitudes: [1, 2, 3, 4, 5, 6] };
    assert.equal(fusionnerReliefs([a, null]), a);
    // b recouvre la dernière colonne de a (marge) et descend d'une ligne
    const b = { x0: 20.000000001, z0: 10, pas: 10, nx: 2, nz: 2, altitudes: [6, 7, 8, 9] };
    const r = fusionnerReliefs([a, b]);
    assert.deepEqual({ ...r, altitudes: [...r.altitudes] },
        { x0: 0, z0: 0, pas: 10, nx: 4, nz: 3, altitudes: [1, 2, 3, 0, 4, 5, 6, 7, 0, 0, 8, 9] });
    assert.equal(hauteurSol(r, 20, 10), hauteurSol(b, 20, 10));
    assert.throws(() => fusionnerReliefs([a, { ...b, pas: 5 }]), /pas différents/);
});

// Terrains produits par outils/blender/marseille.py (hors Git) : vérifiés seulement s'ils ont été générés ici
const reels = ['q1', 'q2', 'q3'].map((q) => new URL(`../ressources/terrains/marseille-${q}.bin`, import.meta.url));
test('terrains des quartiers de Marseille (si générés) : lisibles, reliefs alignés, quai des Belges au sec', {
    skip: !reels.every((u) => existsSync(u)) && 'ressources/terrains absent (blender -b -P outils/blender/marseille.py)',
}, () => {
    const terrains = reels.map((u) => lireTerrain(readFileSync(u)));
    for (const t of terrains) assert.ok(t.obstacles.length > 100);
    const relief = fusionnerReliefs(terrains.map((t) => t.relief));
    assert.ok(hauteurSol(relief, 6, 0) >= 1.2, 'départ du quai des Belges sur la terre');
    assert.ok(hauteurSol(relief, -400, 60) <= NIVEAU_MER, 'milieu du bassin dans la mer');
});

test('Marseille : chaque quartier d’outils/ign/quartiers.json a son modèle, son allégé et son terrain publiés (#485)', () => {
    const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, import.meta.url)));
    const plan = lire('../src/scenes/marseille/plan.json');
    const { quartiers } = lire('../outils/ign/quartiers.json');
    const declares = lire('../public/navinum.json').configSchema['x-navinum'].ressources;
    assert.deepEqual(plan.quartiers.map((q) => q.id), quartiers.map((q) => q.id));
    for (const q of plan.quartiers) {
        assert.deepEqual([q.modele, q.allege, q.terrain],
            [`modeles/marseille-${q.id}.glb`, `modeles/marseille-${q.id}-allege.glb`, `terrains/marseille-${q.id}.bin`]);
        for (const chemin of [q.modele, q.allege, q.terrain]) assert.ok(declares[chemin]?.fichier, `${chemin} déclaré`);
    }
    // ni modèle ni terrain de la grande scène dans le build
    assert.equal(existsSync(new URL('../public/modeles/marseille.glb', import.meta.url)), false);
});

test('rampes (#665) : le sol suit leur profil exact dans la bande, la grille ailleurs ; ordre des bouts et biais indifférents', () => {
    const plat = { x0: 0, z0: 0, pas: 10, nx: 5, nz: 5, altitudes: new Array(25).fill(2) };
    const rampes = lireRampes([
        { de: [10, 20], a: [30, 20], largeur: 4, profil: [[0, 2], [5, 6], [9, 6], [20, 12]] },
        { de: [30, 40], a: [24, 32], largeur: 2, profil: [[0, 1], [10, 0]] },
    ]);
    const relief = { ...plat, rampes };
    for (const [x, z, y] of [[10, 20, 2], [12.5, 21.9, 4], [17, 18.1, 6], [30, 20, 12], [27, 36, 0.5], [9.9, 20, 2], [17, 22.1, 2], [30.1, 20, 2]]) {
        assert.ok(Math.abs(hauteurSol(relief, x, z) - y) < 1e-9, `${x}, ${z} : ${hauteurSol(relief, x, z)} au lieu de ${y}`);
    }
    assert.equal(hauteurSol({ ...plat, rampes: lireRampes() }, 17, 20), 2, 'scène sans rampe');
});

test('pieds sur le sol dessiné, à tous les crans : le monde n’a qu’un sol, hauteurAffichee() ; il suit les rampes et la mer comme hauteurSol()', () => {
    const monde = readFileSync(new URL('../src/scene/monde.js', import.meta.url), 'utf8');
    assert.match(monde, /const sol = \(x, z\) => hauteurAffichee\(relief, x, z\);/);
    assert.doesNotMatch(monde, /hauteurSol\(/, 'plus de second sol, lissé, où les pieds s’enfoncent');
    const relief = { x0: 0, z0: 0, pas: 10, nx: 3, nz: 2, altitudes: [10, 12, -3, 12, 11, -3], rampes: lireRampes([{ de: [2, 5], a: [8, 5], largeur: 2, profil: [[0, 20], [6, 23]] }]) };
    assert.equal(hauteurAffichee(relief, 5, 5), 21.5, 'escalier : le profil de la rampe');
    assert.equal(hauteurAffichee(relief, 5, 7), hauteurAffichee({ ...relief, rampes: [] }, 5, 7), 'à côté de la rampe : la pente');
    for (let x = 10; x <= 20; x += 0.5) assert.equal(hauteurAffichee(relief, x, 4), hauteurSol(relief, x, 4), 'bord de l’eau : le quai');
});

for (const ville of ['bordeaux', 'marseille', 'nantes', 'paris']) {
    const plan = JSON.parse(readFileSync(new URL(`../src/scenes/${ville}/plan.json`, import.meta.url)));
    const terrains = terrainsDe(plan);
    test(`${ville} : le sol dessiné est praticable, sans marche que le sol lissé n’a pas`, { skip: !terrains && 'terrains non générés' }, () => {
        const { relief } = terrains;
        const { minX, maxX, minZ, maxZ } = plan.limites;
        const pas = 0.25;
        let pire = 0;
        for (let x = minX; x < maxX; x += 7.3) {
            for (let z = minZ; z < maxZ; z += 7.3) {
                const [a, b] = [[x, z], [x + pas, z]];
                if ([a, b].some((p) => hauteurSol(relief, ...p) <= NIVEAU_MER)) continue;
                const [lisse, dessine] = [hauteurSol, hauteurAffichee].map((h) => Math.abs(h(relief, ...b) - h(relief, ...a)));
                pire = Math.max(pire, dessine - lisse);
            }
        }
        assert.ok(pire < 0.45, `marche de ${pire.toFixed(2)} m`);
    });
}
