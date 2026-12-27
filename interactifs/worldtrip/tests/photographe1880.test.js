// Photographe de 1880 et sa chambre en bois (#654). src/photographe1880.json est écrit par outils/blender/photographe.py ; les
// modèles, hors du build, ne sont relus que s'ils sont générés sur cette machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { indexer } from '../src/logique/grille.js';
import { libre } from '../src/logique/deplacement.js';
import { cadreDuGroupe, choisirPlace } from '../src/logique/photo.js';
import PHOTOGRAPHE from '../src/photographe1880.json' with { type: 'json' };

const GESTES = ['voile', 'mise_au_point', 'bouchon', 'chassis', 'pose'];
const PIECES = ['chambre', 'depoli', 'molette', 'bouchon', 'chassis', 'tirette', 'loupe', 'voile'];
const somme = (o) => Object.values(o).reduce((a, b) => a + b, 0);

/** Contenu d'un .glb : { gltf, lire(accesseur) → [[…], …] } (flottants seulement). */
function glb(fichier) {
    const chemin = new URL(`../ressources/${fichier}`, import.meta.url);
    if (!existsSync(chemin)) return null;
    const octets = readFileSync(chemin);
    const long = octets.readUInt32LE(12);
    const gltf = JSON.parse(octets.subarray(20, 20 + long).toString('utf8'));
    const lire = (i) => {
        const a = gltf.accessors[i];
        const n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
        const debut = 28 + long + (gltf.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0);
        return Array.from({ length: a.count }, (_, k) => Array.from({ length: n }, (__, j) => octets.readFloatLE(debut + 4 * (k * n + j))));
    };
    return { octets, gltf, lire };
}
/** Valeurs de la piste `chemin` du nœud `noeud` dans l'animation `geste`. */
function piste({ gltf, lire }, geste, noeud, chemin) {
    const animation = gltf.animations.find((a) => a.name === geste);
    const canal = animation.channels.find((c) => gltf.nodes[c.target.node].name === noeud && c.target.path === chemin);
    return lire(animation.samplers[canal.sampler].output);
}

test('budget : moins de 1,6 Mo et 25 000 triangles pour l’homme, 0,8 Mo et 11 000 pour la chambre', () => {
    const { photographe, chambre } = PHOTOGRAPHE;
    assert.ok(photographe.poids < 1_600_000 && somme(photographe.triangles) < 25_000);
    assert.ok(chambre.poids < 800_000 && somme(chambre.triangles) < 11_000);
    assert.deepEqual(Object.keys(chambre.triangles).sort(), [...PIECES].sort());
    for (const m of ['coiffe', 'moustache', 'vetement', 'peau']) assert.ok(photographe.triangles[m] > 0, m);
});

test('gestes : les cinq, dans les deux modèles, avec les pièces qu’ils montrent', () => {
    assert.deepEqual(Object.keys(PHOTOGRAPHE.gestes).sort(), [...GESTES].sort());
    for (const [nom, g] of Object.entries(PHOTOGRAPHE.gestes)) {
        assert.ok(g.duree >= 2 && g.duree <= 6, nom);
        for (const p of g.pieces) assert.ok(PIECES.includes(p), `${nom} : ${p}`);
    }
    // Sous le voile, ni melon ni bouchon ; la loupe ne sert qu'à la mise au point, la tirette ne va pas sans son châssis
    assert.deepEqual(GESTES.filter((g) => !PHOTOGRAPHE.gestes[g].coiffe), ['voile', 'mise_au_point']);
    assert.deepEqual(GESTES.filter((g) => PHOTOGRAPHE.gestes[g].pieces.includes('loupe')), ['mise_au_point']);
    assert.deepEqual(GESTES.filter((g) => PHOTOGRAPHE.gestes[g].pieces.includes('bouchon')), ['bouchon', 'chassis', 'pose']);
    for (const g of GESTES) assert.equal(PHOTOGRAPHE.gestes[g].pieces.includes('tirette'), PHOTOGRAPHE.gestes[g].pieces.includes('chassis'), g);
    for (const cle of ['photographe', 'chambre']) {
        const modele = glb(PHOTOGRAPHE[cle].fichier);
        if (!modele) continue;
        assert.equal(modele.octets.length, PHOTOGRAPHE[cle].poids);
        assert.deepEqual(modele.gltf.animations.map((a) => a.name).sort(), [...GESTES].sort(), cle);
    }
});

test('poignets : aucun avant-bras vrillé, aucun poignet cassé, à chaque image des cinq gestes (#686)', () => {
    // Degrés, mesurés par articulation() dans outils/blender/photographe.py ; avant #686, la main au bouchon : vrille de -168
    const limites = { vrille: [-80, 80], pli: [-70, 75], cote: [-25, 35] };
    for (const [geste, { poignets }] of Object.entries(PHOTOGRAPHE.gestes)) {
        for (const main of ['l', 'r']) {
            for (const [angle, [min, max]] of Object.entries(limites)) {
                const [a, b] = poignets[main][angle];
                assert.ok(a >= min && b <= max, `${geste}, main ${main}, ${angle} : de ${a} à ${b}°`);
            }
        }
    }
});

const chambre = glb(PHOTOGRAPHE.chambre.fichier);
const absent = chambre ? false : 'modèles absents (hors Git)';

test('pièces : la tirette sort et reste sortie, le bouchon quitte l’objectif trois secondes puis y revient', { skip: absent }, () => {
    const hauteur = (geste, i) => piste(chambre, geste, 'tirette', 'translation').at(i)[1];
    const sortie = hauteur('chassis', -1) - hauteur('chassis', 0);
    assert.ok(Math.abs(sortie - PHOTOGRAPHE.chambre.course) < 1e-3);
    assert.ok(Math.abs(hauteur('pose', 0) - hauteur('chassis', -1)) < 1e-3, 'même place d’un geste au suivant');
    const pose = piste(chambre, 'pose', 'bouchon', 'translation');
    const ecart = pose.map((p) => Math.hypot(...p.map((v, k) => v - pose[0][k])));
    assert.ok(ecart.at(-1) < 1e-3, 'remis exactement');
    const ouvert = (ecart.filter((e) => e > 0.03).length * PHOTOGRAPHE.gestes.pose.duree) / (pose.length - 1);
    assert.ok(ouvert >= 3 && ouvert < 4, `${ouvert} s`);
    const remis = piste(chambre, 'bouchon', 'bouchon', 'translation');
    assert.ok(Math.hypot(...remis.at(-1).map((v, k) => v - pose[0][k])) < 1e-3);
    const angles = piste(chambre, 'mise_au_point', 'molette', 'rotation').map((q) => q[0]);
    assert.ok(Math.max(...angles) - Math.min(...angles) > 0.5, 'la molette tourne');
});

test('voile : quatre formes d’un même maillage, une seule à la fois hors passage, serré à la fin du geste', { skip: absent }, () => {
    const formes = chambre.gltf.meshes.find((m) => m.name === 'voile').extras.targetNames;
    assert.deepEqual(['rabattu', ...formes], PHOTOGRAPHE.chambre.formes);
    const poids = piste(chambre, 'voile', 'voile', 'weights').map(([v]) => v);
    const images = Array.from({ length: poids.length / formes.length }, (_, i) => poids.slice(i * formes.length, (i + 1) * formes.length));
    assert.deepEqual(images[0], [0, 0, 0]);
    assert.deepEqual(images.at(-1), formes.map((f) => Number(f === 'serre')));
    for (const f of formes) assert.ok(images.some((p) => p[formes.indexOf(f)] > 0.99), f);
    for (const p of images) assert.ok(somme(p) <= 1 + 1e-5 && Math.min(...p) >= 0);
    // Rejeté sur la chambre pour la suite
    for (const g of ['bouchon', 'chassis', 'pose']) assert.ok(piste(chambre, g, 'voile', 'weights').every(([v]) => v === 0), g);
});

const plat = { sol: () => 0, limites: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 }, soleil: { x: 0, z: -1 }, photographe: PHOTOGRAPHE };
const mur = (x0, z0, x1, z1) => ({ min: [x0, 0, z0], max: [x1, 10, z1] });

test('place de la chambre : face au groupe, l’objectif là d’où la photo est prise, le photographe dégagé', () => {
    const obstacles = indexer([mur(-60, -45, 60, -40), mur(-3, -3, -1, -1)]);
    for (const n of [1, 3, 8]) {
        const p = choisirPlace({ centre: { x: 0, z: 0 }, n, obstacles, vue: obstacles, ...plat });
        const { chambre: c } = p;
        const [, , avance] = PHOTOGRAPHE.chambre.objectif;
        assert.ok(Math.hypot(c.x + Math.sin(c.angle) * avance - p.oeil.x, c.z + Math.cos(c.angle) * avance - p.oeil.z) < 1e-6);
        assert.ok(Math.abs(Math.hypot(p.x - p.oeil.x, p.z - p.oeil.z) - cadreDuGroupe(n).recul) < 1e-6);
        assert.ok(Math.cos(c.angle - p.angle) < -0.999, 'face au groupe');
        for (const { place: [x, , z] } of Object.values(PHOTOGRAPHE.gestes)) {
            assert.ok(libre(c.x + Math.cos(c.angle) * x + Math.sin(c.angle) * z, c.z - Math.sin(c.angle) * x + Math.cos(c.angle) * z, 0.3, obstacles));
        }
    }
    assert.ok(cadreDuGroupe(2).recul > 3.8 && cadreDuGroupe(2).recul < 4.5, 'environ 4 m');
});

test('un mur juste derrière l’appareil : la photo reste possible, sans photographe', () => {
    const { recul } = cadreDuGroupe(1);
    // Un couloir où le groupe et l'appareil tiennent, mais pas un homme derrière la chambre
    const fin = recul + 0.75;
    const obstacles = indexer([mur(-40, -40, 40, -1.3), mur(-40, fin, 40, 40), mur(-40, -2, -1.2, fin + 1), mur(1.2, -2, 40, fin + 1)]);
    const p = choisirPlace({ centre: { x: 0, z: 2.5 }, n: 1, obstacles, vue: obstacles, ...plat });
    assert.ok(p);
    assert.equal(p.chambre, null);
});
