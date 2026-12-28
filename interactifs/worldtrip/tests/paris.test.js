/*
 * Grande scène « Paris, juillet 1880 » (#749, #750) : la Seine et ses deux bras, quais hauts et quais bas, quatre quartiers dont un à 4 km de
 * l'origine, trajets des trois niveaux prévus. Les terrains sont écrits ici par Python à partir de l'extrait versionné (sans Blender ni
 * ressources hors Git), puis on y marche comme dans le jeu.
 */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { terrainDeMarche, trajetsDesNiveaux } from '../outils/ign/trajets.mjs';
import { directionRecul, obstaclesPourCamera, reculLibre, visee } from '../src/logique/camera.js';
import { RAYON, libre } from '../src/logique/deplacement.js';
import { cercleDuTour } from '../src/logique/drone.js';
import { indexer } from '../src/logique/grille.js';
import { dansPolygone, hauteurSol, lireTerrain } from '../src/logique/terrain.js';

const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, import.meta.url), 'utf8'));
const plan = lire('../src/scenes/paris/plan.json');
const decoupage = lire('../outils/ign/paris/quartiers.json');
const retouches = lire('../outils/ign/paris/1880.json');
const niveaux = lire('../outils/ign/paris/niveaux.json');
const ressources = lire('../public/navinum.json').configSchema['x-navinum'].ressources;
const ign = new URL('../outils/ign/', import.meta.url).pathname;
const python = (script) => JSON.parse(execFileSync('python3', ['-c', `import json, sys\nsys.path.insert(0, ${JSON.stringify(ign)})\n${script}`], { encoding: 'utf8', maxBuffer: 1e8 }));

let absent = false;
let ville = null;
let octets = null;
let terrain = null;
const dossier = mkdtempSync(path.join(tmpdir(), 'paris-'));
after(() => rmSync(dossier, { recursive: true, force: true }));
try {
    execFileSync('python3', ['--version']);
} catch {
    absent = 'python3 absent';
}
if (!absent) {
    ville = python(`import villes
villes.choisir('paris')
import terrain
d, q = terrain.charger()
terrain.ecrire_terrains(d, q, ${JSON.stringify(dossier)})
b = max(d['bassin'], key=len)
print(json.dumps({'bassin': b, 'batiments': d['batiments'], 'decor': d['decor'],
    'tabliers': [[terrain.point_pont(p, t, v)[:2] for t, v in ((-2, -p['largeur'] / 2 - 1), (terrain.repere_pont(p)[4] + 2, -p['largeur'] / 2 - 1),
        (terrain.repere_pont(p)[4] + 2, p['largeur'] / 2 + 1), (-2, p['largeur'] / 2 + 1))] for p in d['ponts'] + d['ports']]}))`);
    octets = plan.quartiers.map((q) => readFileSync(path.join(dossier, path.basename(q.terrain))));
    terrain = terrainDeMarche(plan, octets);
}
const { limites, depart } = plan;
const surTablier = (x, z) => ville.tabliers.some((t) => dansPolygone(x, z, t));
const surLEau = (x, z) => dansPolygone(x, z, ville.bassin) && !surTablier(x, z);

/** Partout où l'on va à pied depuis un point, de proche en proche (pas de 1 m). */
const promenades = new Map();
function promenade({ x: x0, z: z0 }) {
    const nom = `${x0},${z0}`;
    if (promenades.has(nom)) return promenades.get(nom);
    const vus = new Set([nom]);
    const pile = [[x0, z0]];
    while (pile.length) {
        const [x, z] = pile.pop();
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const [a, b] = [x + dx, z + dz];
            const cle = `${a},${b}`;
            if (vus.has(cle) || a < limites.minX + 1 || a > limites.maxX - 1 || b < limites.minZ + 1 || b > limites.maxZ - 1) continue;
            if (![0.25, 0.5, 0.75, 1].every((t) => libre(x + dx * t, z + dz * t, RAYON, terrain.obstacles))) continue;
            vus.add(cle);
            pile.push([a, b]);
        }
    }
    promenades.set(nom, vus);
    return vus;
}
const pres = (vus, x, z, r = 3) => {
    for (let a = Math.floor(x - r); a <= x + r; a += 0.5) for (let b = Math.floor(z - r); b <= z + r; b += 0.5) if (vus.has(`${a},${b}`)) return true;
    return false;
};
const ile = { x: depart.x, z: depart.z };
const tuileries = { x: -1388, z: -866 };
const champ = { x: -4050, z: -688 };

test('Paris : les quartiers de quartiers.json, publiés, au plus 11,67 Mo chacun ; pas encore proposée dans l\'admin', () => {
    assert.deepEqual(plan.quartiers.map(({ id, nom, polygone }) => ({ id, nom, polygone })),
        decoupage.quartiers.map(({ id, nom, polygone }) => ({ id, nom, polygone })));
    for (const q of plan.quartiers) {
        for (const r of [q.modele, q.allege, q.terrain]) assert.ok(ressources[r], `${r} non déclarée`);
        assert.ok(ressources[q.modele].taille <= 11.67e6, `${q.nom} : ${ressources[q.modele].taille} octets`);
    }
    assert.equal(plan.enPreparation, true);
});

test('les quais bas du plan sont ceux du terrain, et leur haut est au niveau de la rue', { skip: absent }, () => {
    assert.deepEqual(plan.rampes, retouches.ports.map(({ de, a, largeur, profil }) => ({ de, a, largeur, profil })));
    for (const p of retouches.ports) {
        assert.equal(p.provisoire, true, `${p.id} : hauteur plausible, à noter comme telle`);
        const lg = Math.hypot(p.a[0] - p.de[0], p.a[1] - p.de[1]);
        const [ux, uz] = [(p.a[0] - p.de[0]) / lg, (p.a[1] - p.de[1]) / lg];
        // De chaque côté du haut, l'un est l'eau et l'autre la rue
        const marche = [-1, 1].map((c) => [p.de[0] + ux * 3 - uz * c * (p.largeur / 2 + 2), p.de[1] + uz * 3 + ux * c * (p.largeur / 2 + 2)])
            .filter(([x, z]) => !dansPolygone(x, z, ville.bassin)).map(([x, z]) => Math.abs(hauteurSol(terrain.relief, x, z) - p.profil[0][1]));
        assert.equal(marche.length, 1, p.id);
        assert.ok(marche[0] < 0.6, `${p.id} : marche de ${marche[0].toFixed(2)} m`);
        assert.ok(Math.abs(hauteurSol(terrain.relief, p.a[0] - ux * 5, p.a[1] - uz * 5) - 1.8) < 0.01, p.id);
    }
});

test('on ne marche jamais sur l\'eau ; on descend à chaque ponton et on en remonte', { skip: absent }, () => {
    for (const [nom, de] of Object.entries({ ile, tuileries, champ })) {
        const vus = promenade(de);
        assert.ok(vus.size > 20000, `${nom} : ${vus.size} m² seulement`);
        for (const cle of vus) {
            const [x, z] = cle.split(',').map(Number);
            assert.ok(!surLEau(x, z), `${nom} : sur la Seine en ${cle}`);
        }
    }
    for (const [de, id] of [[ile, 'ponton-cite'], [ile, 'ponton-hotel-de-ville'], [tuileries, 'ponton-tuileries'], [champ, 'ponton-champ-de-mars']]) {
        const e = plan.emplacements.find((p) => p.id === id);
        assert.ok(pres(promenade(de), e.x, e.z), id);
    }
});

test('aucun mur invisible : seuls arrêtent un bâtiment, le bord de l\'eau, un parapet et la limite de la ville', { skip: absent }, () => {
    const cotes = (p) => p.map((a, k) => [a, p[(k + 1) % p.length]]);
    const bords = [...cotes(ville.bassin), ...cotes(decoupage.contour), ...ville.batiments.flatMap((b) => cotes(b.emprise)), ...ville.tabliers.flatMap(cotes)];
    const distance = (x, z, [[ax, az], [bx, bz]]) => {
        const l2 = (bx - ax) ** 2 + (bz - az) ** 2;
        const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2)) : 0;
        return Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az));
    };
    const mobilier = lire('../outils/ign/paris/marche.json').map((o) => o.polygone).filter(Boolean);
    for (let x = limites.minX; x < limites.maxX; x += 7) for (let z = limites.minZ; z < limites.maxZ; z += 7) {
        if (!dansPolygone(x, z, decoupage.contour) || dansPolygone(x, z, ville.bassin) || libre(x, z, RAYON, terrain.obstacles)) continue;
        assert.ok(ville.batiments.some((b) => dansPolygone(x, z, b.emprise)) || bords.some((b) => distance(x, z, b) < 1.6)
            || mobilier.some((o) => cotes(o).some((c) => distance(x, z, c) < RAYON + 0.05)), `arrêté par rien en ${x}, ${z}`);
    }
});

test('trajets des trois niveaux : jamais plus de 100 m sur ses pas, rien des niveaux d\'avant, durées proches', { skip: absent }, () => {
    const res = trajetsDesNiveaux(niveaux, plan, terrain);
    assert.deepEqual(res.map((r) => r.id), ['decouverte', 'explorateur', 'troisieme']);
    for (const r of res) {
        assert.ok(r.retour <= 100, `${r.id} : retour de ${r.retour} m`);
        assert.ok(r.dejaAvant < 0.05, `${r.id} : ${r.dejaAvant}`);
        assert.ok(r.minutes >= 11 && r.minutes <= 20, `${r.id} : ${r.minutes.toFixed(1)} min`);
    }
});

test('trois départs dégagés, tour de drone compris ; celui du plan est celui du premier niveau (#760)', { skip: absent }, () => {
    const { x, z, angle } = niveaux.niveaux[0].depart;
    assert.deepEqual({ x, z, angle }, depart);
    const sol = (a, b) => hauteurSol(terrain.relief, a, b);
    const obstacles = indexer(obstaclesPourCamera(octets.flatMap((o) => lireTerrain(o).obstacles), sol));
    for (const { id, depart: d } of niveaux.niveaux) {
        assert.ok(libre(d.x, d.z, 1.5, terrain.obstacles), `${id} : gêné`);
        const joueur = { ...d, y: sol(d.x, d.z) };
        const cercle = cercleDuTour(joueur, obstacles, { sol });
        assert.ok(cercle.distance >= 7, `${id} : ${JSON.stringify(cercle)}`);
        for (let a = 0; a < 2 * Math.PI; a += 0.05) {
            const dir = directionRecul({ lacet: d.angle + a, tangage: cercle.tangage });
            assert.ok(reculLibre(visee(joueur), dir, cercle.distance, obstacles) > cercle.distance - 0.6, `${id} : mur à ${a.toFixed(2)} rad`);
        }
    }
});

test('horizon : la Seine et les terres vont plus loin que la brume, dans toutes les directions', { skip: absent }, () => {
    const brume = Math.max(...Object.values(plan.brume).map(([, fin]) => fin));
    const eaux = decoupage.quartiers.map((q) => q.eau).filter((e) => e.length);
    for (const p of [...niveaux.niveaux.map((n) => n.depart), { x: 100, z: 100 }, tuileries, champ, { x: -3400, z: 250 }]) {
        for (let a = 0; a < 2 * Math.PI; a += 0.05) for (let d = 25; d < brume; d += 25) {
            const [px, pz] = [p.x + Math.sin(a) * d, p.z + Math.cos(a) * d];
            assert.ok([decoupage.contour, ...retouches.terres.map((t) => t.contour), ...eaux].some((c) => dansPolygone(px, pz, c)), `trou en ${px.toFixed(0)}, ${pz.toFixed(0)}`);
        }
    }
});

test('décor léger : hors du contour, sans aucun obstacle', { skip: absent }, () => {
    assert.ok(ville.decor.length > 200, `${ville.decor.length}`);
    const centre = (e) => [e.reduce((s, p) => s + p[0], 0) / e.length, e.reduce((s, p) => s + p[1], 0) / e.length];
    for (const b of ville.decor) assert.ok(!ville.batiments.some((c) => c.emprise === b.emprise) && b.decor && centre(b.emprise).every(Number.isFinite));
    assert.ok(ville.batiments.every((b) => !b.decor));
});

test('terrain à plus de 3 276 m de l\'origine (version 2) : mêmes obstacles au décimètre ; plus près, la version 1 ne change pas', { skip: absent }, () => {
    assert.deepEqual(octets.map((o) => o.readUInt16LE(4)), [1, 1, 1, 2]);
    const r = python(`import base64, terrain
relief = {'x0': 0, 'z0': 0, 'pas': 10, 'nx': 3, 'nz': 3, 'altitudes': [5.0] * 9}
def essai(dx, dz):
    p = [[dx + 1.2, dz + 3.4], [dx + 9.9, dz + 3.4], [dx + 9.9, dz - 7.1]]
    boite = {'min': [dx + 1.2, -1000, dz - 7.1], 'max': [dx + 9.9, 6, dz + 3.4], 'polygone': p}
    voute = {'min': [dx + 1.2, 5, dz - 7.1], 'max': [dx + 9.9, 9, dz + 3.4], 'polygone': p}
    return base64.b64encode(terrain.encoder(dict(relief, x0=dx, z0=dz), [boite, voute])).decode()
print(json.dumps([essai(3260, 0), essai(-4100, -800), essai(500, 3300)]))`).map((t) => Buffer.from(t, 'base64'));
    assert.deepEqual(r.map((o) => o.readUInt16LE(4)), [1, 2, 2]);
    assert.equal(r[1].length, r[0].length + 16);
    for (const [o, dx, dz] of [[r[0], 3260, 0], [r[1], -4100, -800], [r[2], 500, 3300]]) {
        const { obstacles, relief } = lireTerrain(o);
        assert.equal(relief.x0, dx);
        assert.equal(obstacles.length, 2);
        for (const { polygone } of obstacles) {
            [[1.2, 3.4], [9.9, 3.4], [9.9, -7.1]].forEach(([x, z], k) => {
                assert.ok(Math.abs(polygone[k][0] - dx - x) < 1e-6 && Math.abs(polygone[k][1] - dz - z) < 1e-6, `${polygone[k]}`);
            });
        }
    }
});

test('rangee() donne le même résultat que dans(), point par point', { skip: absent }, () => {
    assert.equal(python(`import villes, random
villes.choisir('paris')
import terrain
random.seed(750)
b = max(terrain.charger()[0]['bassin'], key=len)
xs = [random.uniform(-4500, 500) for _ in range(120)]
zs = [random.uniform(-1300, 400) for _ in range(25)] + [b[k][1] for k in range(0, len(b), max(1, len(b) // 10))]
print(json.dumps(all(terrain.rangee(xs, z, b) == [terrain.dans(x, z, b) for x in xs] for z in zs)))`), true);
});
