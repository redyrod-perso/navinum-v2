/*
 * Grande scène « Nantes vers 1880 » (#659) : bras de la Loire et bas de l'Erdre rouverts, île Feydeau entourée d'eau. Les
 * terrains sont écrits ici par Python à partir de l'extrait versionné (sans Blender ni ressources hors Git), puis on y marche
 * comme dans le jeu.
 */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { RAYON, avancer, libre, obstaclesAuSol, pasPersonnage } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { PORTEE } from '../src/logique/proximite.js';
import { quartierDe } from '../src/logique/quartiers.js';
import { dansPolygone, fusionnerReliefs, hauteurSol, lireTerrain } from '../src/logique/terrain.js';
import { chemin, commandeVers, nouveauTrajet, suivreTrajet } from '../src/logique/trajet.js';

const lire = (chemin_) => JSON.parse(readFileSync(new URL(chemin_, import.meta.url), 'utf8'));
const plan = lire('../src/scenes/nantes/plan.json');
const decoupage = lire('../outils/ign/nantes/quartiers.json');
const retouches = lire('../outils/ign/nantes/1880.json');
const ressources = lire('../public/navinum.json').configSchema['x-navinum'].ressources;
const ign = new URL('../outils/ign/', import.meta.url).pathname;
const python = (script) => JSON.parse(execFileSync('python3', ['-c', `import json, sys\nsys.path.insert(0, ${JSON.stringify(ign)})\n${script}`], { encoding: 'utf8', maxBuffer: 1e8 }));

let absent = false;
let ville = null;
let terrains = null;
const dossier = mkdtempSync(path.join(tmpdir(), 'nantes-'));
after(() => rmSync(dossier, { recursive: true, force: true }));
try {
    execFileSync('python3', ['--version']);
} catch {
    absent = 'python3 absent';
}
if (!absent) {
    ville = python(`import villes
villes.choisir('nantes')
import retouches, terrain
d, q = terrain.charger()
terrain.ecrire_terrains(d, q, ${JSON.stringify(dossier)})
b = max(d['bassin'], key=len)
print(json.dumps({'bassin': b, 'rives': retouches.aretes(b), 'batiments': d['batiments'],
    'sur_l_eau': [x['emprise'] for x in d['batiments'] if retouches.touche_l_eau(x['emprise'], b)]}))`);
    const lus = plan.quartiers.map((q) => lireTerrain(readFileSync(path.join(dossier, path.basename(q.terrain)))));
    terrains = { relief: fusionnerReliefs(lus.map((t) => t.relief)), obstacles: lus.flatMap((t) => t.obstacles) };
}
const obstacles = terrains ? indexer(obstaclesAuSol([...terrains.obstacles, { nom: 'mer', mer: terrains.relief }])) : [];
const { limites } = plan;
const sol = (p) => hauteurSol(terrains.relief, p.x, p.z);
const dansLEau = (x, z) => dansPolygone(x, z, ville.bassin);
const ile = retouches.iles[0].trace;
const FEYDEAU = plan.emplacements.find((e) => e.id === 'ile-feydeau');

/** (t le long du pont, écart à l'axe) d'un point. */
function surLePont(pont, x, z) {
    const lg = Math.hypot(pont.a[0] - pont.de[0], pont.a[1] - pont.de[1]);
    const [ux, uz] = [(pont.a[0] - pont.de[0]) / lg, (pont.a[1] - pont.de[1]) / lg];
    return { t: (x - pont.de[0]) * ux + (z - pont.de[1]) * uz, v: (z - pont.de[1]) * ux - (x - pont.de[0]) * uz, lg, ux, uz };
}
const pontSous = (x, z) => retouches.ponts.find((p) => {
    const { t, v, lg } = surLePont(p, x, z);
    return t >= 0 && t <= lg && Math.abs(v) <= p.largeur / 2;
});

/** Marche du départ à la cible comme dans le jeu ; rend les ponts empruntés. */
function marcher(depart, cible) {
    const etapes = chemin(depart, cible, { obstacles, limites, portee: PORTEE });
    assert.ok(etapes, `aucun chemin vers ${cible.x}, ${cible.z}`);
    const trajet = nouveauTrajet(etapes, 0);
    let etat = { x: depart.x, z: depart.z, angle: 0 };
    const ponts = new Set();
    for (let image = 1; image < 30 * 300; image++) {
        const suite = suivreTrajet(trajet, etat, (image * 1000) / 30);
        if (!suite.etape) {
            assert.ok(suite.fin, `coincé en ${etat.x.toFixed(1)}, ${etat.z.toFixed(1)}`);
            return [...ponts];
        }
        const avant = sol(etat);
        etat = pasPersonnage(etat, commandeVers(etat, suite.etape), { lacet: 0, course: false, dt: 1 / 30, obstacles, limites });
        assert.ok(Math.abs(sol(etat) - avant) < 0.3, `saut en ${etat.x.toFixed(1)}, ${etat.z.toFixed(1)}`);
        if (dansLEau(etat.x, etat.z)) {
            const pont = pontSous(etat.x, etat.z);
            assert.ok(pont, `dans l'eau en ${etat.x.toFixed(1)}, ${etat.z.toFixed(1)}`);
            ponts.add(pont.id);
        }
    }
    return assert.fail('trajet sans fin');
}

test('Nantes : le plan a les quartiers de quartiers.json, publiés, au plus 11,67 Mo chacun ; scène en préparation', () => {
    assert.equal(plan.enPreparation, true);
    assert.deepEqual(plan.quartiers.map(({ id, nom, polygone }) => ({ id, nom, polygone })),
        decoupage.quartiers.map(({ id, nom, polygone }) => ({ id, nom, polygone })));
    for (const q of plan.quartiers) {
        for (const r of [q.modele, q.allege, q.terrain]) assert.ok(ressources[r], `${r} non déclarée`);
        assert.ok(ressources[q.modele].taille <= 11.67e6, `${q.nom} : ${ressources[q.modele].taille} octets`);
    }
});

test('aucun nom de Nantes dans le moteur ni dans les scripts communs : des données seulement', () => {
    const src = new URL('../src/', import.meta.url);
    const nom = /\bnantes|nantais|feydeau|\berdre\b|gloriette/i;
    for (const f of readdirSync(src, { recursive: true }).filter((n) => n.endsWith('.js') && !n.startsWith('scenes'))) {
        assert.doesNotMatch(readFileSync(new URL(f, src), 'utf8'), nom, f);
    }
    for (const f of ['ign/extraire.py', 'ign/terrain.py', 'ign/retouches.py', 'blender/ville.py']) {
        assert.doesNotMatch(readFileSync(new URL(`../outils/${f}`, import.meta.url), 'utf8'), nom, f);
    }
});

test('chaîne : une île percée dans le bassin a sa rive, la fente qui la relie n’en est pas une', { skip: absent }, () => {
    const r = python(`import retouches as r
b = [[0, 0], [100, 0], [100, 60], [0, 60]]
ile = [[40, 20], [60, 20], [60, 40], [40, 40]]
p = r.percer(b, ile)
try:
    r.percer(b, [[90, 20], [120, 20], [120, 40]]); dehors = False
except ValueError:
    dehors = True
print(json.dumps({'dedans': [r.dans(x, z, p) for x, z in ((50, 30), (20, 30), (50, 10), (80, 50), (120, 30))],
    'aretes': len(r.aretes(p)), 'pleines': r.aretes(b) == [(tuple(a), tuple(c)) for a, c in zip(b, b[1:] + b[:1])],
    'rive': [r.distance_rive(q, p) for q in ((50, 30), (20, 10))], 'dehors': dehors,
    'touche': [r.touche_l_eau(e, p) for e in ([[45, 25], [55, 25], [55, 35]], [[55, 25], [65, 25], [65, 35]], [[-10, 20], [110, 20], [110, 22], [-10, 22]], [[-9, 0], [-1, 0], [-1, 9]])]}))`);
    assert.deepEqual(r.dedans, [false, true, true, true, false]);
    assert.equal(r.aretes, 8, 'quatre côtés du bassin, quatre de l’île');
    assert.ok(r.pleines, 'bassin sans île : toutes ses arêtes, dans l’ordre');
    assert.deepEqual(r.rive, [10, 10]);
    assert.ok(r.dehors, 'une île à cheval sur la rive est refusée');
    assert.deepEqual(r.touche, [false, true, true, false]);
});

test('l’île Feydeau est entourée d’eau, et aucun bâtiment n’est posé sur les bras', { skip: absent }, () => {
    assert.deepEqual(ville.sur_l_eau, []);
    assert.ok(!dansLEau(FEYDEAU.x, FEYDEAU.z));
    ile.forEach(([xa, za], k) => {
        const [xb, zb] = ile[(k + 1) % ile.length];
        const lg = Math.hypot(xb - xa, zb - za);
        const n = [-(zb - za) / lg, (xb - xa) / lg];
        const [mx, mz] = [(xa + xb) / 2, (za + zb) / 2];
        const s = dansPolygone(mx + n[0], mz + n[1], ile) ? -1 : 1;
        for (const d of [2, 10, 20]) assert.ok(dansLEau(mx + s * n[0] * d, mz + s * n[1] * d), `terre à ${d} m de l'île en ${mx.toFixed(0)}, ${mz.toFixed(0)}`);
    });
});

test('on passe à pied sur l’île Feydeau par deux ponts, et sur l’Erdre par trois', { skip: absent }, () => {
    const cotes = (id) => {
        const pont = retouches.ponts.find((p) => p.id === id);
        const { lg, ux, uz } = surLePont(pont, 0, 0);
        return [[-6, pont.de], [6, pont.a]].map(([d, [x, z]]) => ({ x: x + ux * d, z: z + uz * d })).concat(lg);
    };
    assert.equal(retouches.ponts.length, 5);
    for (const pont of retouches.ponts) {
        const [a, b] = cotes(pont.id);
        assert.deepEqual(marcher(a, b), [pont.id]);
        assert.deepEqual(marcher(b, a), [pont.id]);
        const { lg, ux, uz } = surLePont(pont, 0, 0);
        for (const cote of [-1, 1]) { // les parapets arrêtent
            const m = { x: pont.de[0] + (ux * lg) / 2, z: pont.de[1] + (uz * lg) / 2 };
            const arret = avancer(m, { x: -uz * cote * 30, z: ux * cote * 30 }, obstacles, limites);
            assert.ok(Math.abs(surLePont(pont, arret.x, arret.z).v) < pont.largeur / 2, `parapet traversé : ${pont.id}`);
        }
    }
    // Du départ à l'île : par le pont de la Bourse
    assert.deepEqual(marcher(plan.depart, FEYDEAU), ['pont-de-la-bourse']);
});

test('départ, sortie et emplacements : au sec, libres, dans le contour ; quartier du départ', { skip: absent }, () => {
    for (const p of [plan.depart, plan.sortie, ...plan.emplacements]) {
        assert.ok(!dansLEau(p.x, p.z) && dansPolygone(p.x, p.z, decoupage.contour), `${p.id ?? p.libelle ?? 'départ'}`);
        assert.ok(libre(p.x, p.z, RAYON, obstacles), `${p.id ?? p.libelle ?? 'départ'} : occupé`);
    }
    assert.equal(quartierDe(plan.quartiers, plan.depart), 'q1');
    for (const [id, x, z] of [['q1', -57, 30], ['q1', 360, -165], ['q1', 298, -229], ['q2', -900, 540], ['q3', -347, -60], ['q3', -58, -140], ['q4', 640, -330], ['q4', 560, -560]]) {
        assert.equal(quartierDe(plan.quartiers, { x, z }), id, `${x}, ${z}`);
    }
});

test('aucun creux : partout à terre, le sol est au-dessus de l’eau, jusqu’aux pointes de l’île', { skip: absent }, () => {
    const creux = [];
    let points = 0;
    for (let x = limites.minX; x <= limites.maxX; x += 4) {
        for (let z = limites.minZ; z <= limites.maxZ; z += 4) {
            if (!dansPolygone(x, z, decoupage.contour) || dansLEau(x, z)) continue;
            points += 1;
            if (sol({ x, z }) < 1.2) creux.push(`${x.toFixed(0)}, ${z.toFixed(0)} (${sol({ x, z }).toFixed(1)} m)`);
        }
    }
    assert.ok(points > 30000, `${points} points`);
    assert.deepEqual(creux, [], `${creux.length} creux`);
});

test('bord des bras : le quai arrête au ras de l’eau, ni avant (mur invisible) ni après', { skip: absent }, () => {
    let bords = 0;
    for (const [[xa, za], [xb, zb]] of ville.rives) {
        const lg = Math.hypot(xb - xa, zb - za);
        for (let s = 3; s < lg - 3; s += 10) {
            const m = { x: xa + ((xb - xa) * s) / lg, z: za + ((zb - za) * s) / lg };
            let n = { x: -(zb - za) / lg, z: (xb - xa) / lg };
            if (dansLEau(m.x + n.x, m.z + n.z)) n = { x: -n.x, z: -n.z };
            const quai = { x: m.x + n.x * 4, z: m.z + n.z * 4 };
            const pres = retouches.ponts.some((p) => { const { t, v, lg: l } = surLePont(p, m.x, m.z); return t > -8 && t < l + 8 && Math.abs(v) < p.largeur / 2 + 6; });
            if (pres || !dansPolygone(quai.x, quai.z, decoupage.contour) || !dansPolygone(m.x, m.z, decoupage.contour)
                || !libre(quai.x, quai.z, RAYON, obstacles)) continue;
            const arret = avancer(quai, { x: -n.x * 15, z: -n.z * 15 }, obstacles, limites);
            const reste = (arret.x - m.x) * n.x + (arret.z - m.z) * n.z;
            assert.ok(reste > 0 && !dansLEau(arret.x, arret.z), `dans l'eau en ${arret.x.toFixed(1)}, ${arret.z.toFixed(1)}`);
            assert.ok(reste < 1.5, `arrêté à ${reste.toFixed(1)} m du bord en ${m.x.toFixed(0)}, ${m.z.toFixed(0)}`);
            bords += 1;
        }
    }
    assert.ok(bords > 250, `${bords} bords`);
});
