/*
 * Grande scène « Nantes vers 1880 » (#659, #660) : bras de la Loire et bas de l'Erdre rouverts, île Feydeau entourée d'eau,
 * reconstitution, quais, ponts, port et chemin de fer. Les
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
print(json.dumps({'bassin': b, 'cale': terrain.bord_de_cale(d['cales'][0], b), 'rives': retouches.aretes(b), 'batiments': d['batiments'],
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
    for (const f of ['ign/extraire.py', 'ign/terrain.py', 'ign/retouches.py', 'blender/ville.py', 'blender/port.py']) {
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

test('on passe à pied sur l’île Feydeau par deux ponts, et sur l’Erdre par quatre ; les ponts de Gloriette sont fermés', { skip: absent }, () => {
    const cotes = (id) => {
        const pont = retouches.ponts.find((p) => p.id === id);
        const { lg, ux, uz } = surLePont(pont, 0, 0);
        return [[-6, pont.de], [6, pont.a]].map(([d, [x, z]]) => ({ x: x + ux * d, z: z + uz * d })).concat(lg);
    };
    const fermes = retouches.ponts.filter((p) => p.ferme !== undefined);
    assert.deepEqual(fermes.map((p) => p.id), ['pont-ouest-de-gloriette', 'pont-est-de-gloriette']);
    for (const pont of fermes) { // la barrière arrête, sur toute la largeur du tablier
        const { ux, uz } = surLePont(pont, 0, 0);
        for (const v of [-0.4, 0, 0.4].map((f) => f * pont.largeur)) {
            const depart = { x: pont.de[0] - ux * 1.5 - uz * v, z: pont.de[1] - uz * 1.5 + ux * v };
            const arret = avancer(depart, { x: ux * 40, z: uz * 40 }, obstacles, limites);
            assert.ok(surLePont(pont, arret.x, arret.z).t < pont.ferme, `barrière franchie : ${pont.id}`);
        }
        assert.equal(chemin(cotes(pont.id)[0], cotes(pont.id)[1], { obstacles, limites, portee: PORTEE }), null, `${pont.id} contourné`);
    }
    const ouverts = retouches.ponts.filter((p) => p.ferme === undefined);
    assert.equal(ouverts.length, 6);
    for (const pont of ouverts) {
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

// ---------- reconstitution, port et chemin de fer (#660) ----------

const surLaLigne = (trace, pas) => trace.slice(1).flatMap(([xb, zb], k) => {
    const [xa, za] = trace[k];
    const lg = Math.hypot(xb - xa, zb - za);
    const n = Math.max(1, Math.ceil(lg / pas));
    return Array.from({ length: n }, (_, i) => ({ x: xa + ((xb - xa) * i) / n, z: za + ((zb - za) * i) / n, ux: (xb - xa) / lg, uz: (zb - za) / lg }));
});
const milieu = (e) => [e.reduce((t, p) => t + p[0], 0) / e.length, e.reduce((t, p) => t + p[1], 0) / e.length];
const RAILS = Object.fromEntries(retouches.rails.map((r) => [r.id, surLaLigne(r.trace, 2)]));

test('1880.json de Nantes : ids uniques, raisons et sources ; ce qui est plausible est marqué provisoire ; sources citées', () => {
    const licence = readFileSync(new URL('../LICENCE-GRAPHISMES.md', import.meta.url), 'utf8');
    const regles = Object.entries(retouches).filter(([k, v]) => Array.isArray(v) && k !== 'sources').flatMap(([, v]) => v);
    assert.equal(new Set(regles.map((r) => r.id)).size, regles.length);
    for (const r of regles) {
        assert.ok(r.raison?.length > 20, `${r.id} : raison manquante`);
        assert.ok(r.sources?.length, `${r.id} : sources manquantes`);
        for (const s of r.sources) assert.ok(retouches.sources[s], `${r.id} : source inconnue ${s}`);
        if (/non trouvé|plausible|supposé|à vérifier/i.test(r.raison)) assert.equal(r.provisoire, true, `${r.id} : à marquer provisoire`);
    }
    for (const s of Object.values(retouches.sources)) assert.ok(licence.includes(s.lien), `${s.lien} absent de LICENCE-GRAPHISMES.md`);
});

test('1880 : hangars, tours et îlots reconstruits ôtés ou ramenés à la hauteur d’alors, bâtiments sans date compris', { skip: absent }, () => {
    const extrait = lire('../outils/ign/nantes/extrait.json').batiments;
    const en = (liste, x, z) => liste.find((b) => b.emprise.length > 2 && dansPolygone(x, z, b.emprise));
    // Hangar du quai de la Fosse, barre de la butte Sainte-Anne, Salorges
    for (const [x, z] of [[-1345, 1178], [-1391, 1107], [-1247, 768]]) {
        assert.ok(en(extrait, x, z), `rien en ${x}, ${z} dans l'extrait`);
        const b = en(ville.batiments, x, z);
        assert.ok(!b || b.retouche, `encore un bâtiment d'aujourd'hui en ${x}, ${z}`);
    }
    const avant = new Map(extrait.map((b) => [JSON.stringify(b.emprise), b.hauteur]));
    const remplaces = ville.batiments.filter((b) => b.remplace);
    assert.ok(remplaces.length > 350, `${remplaces.length} bâtiments ramenés`);
    assert.ok(remplaces.some((b) => !b.annee), 'la règle vaut aussi pour les bâtiments sans date');
    for (const b of remplaces) {
        assert.ok(b.hauteur < avant.get(JSON.stringify(b.emprise)));
        assert.ok(!b.annee || b.annee > 1880, `bâtiment ancien abaissé en ${milieu(b.emprise)}`);
    }
    // Plus rien de récent au-dessus des plus hautes maisons d'alors
    const hautes = Math.max(...extrait.filter((b) => b.annee && b.annee <= 1880).map((b) => b.hauteur ?? 0));
    const gardes = ['Eglise', 'Château', 'Tour, donjon', 'Monument'];
    for (const b of ville.batiments) {
        if ((b.annee && b.annee <= 1880) || gardes.includes(b.nature)) continue;
        assert.ok((b.hauteur ?? 0) <= hautes, `${b.hauteur} m en ${milieu(b.emprise).map(Math.round)}`);
    }
    for (const [x, z] of [[573, -580], [588, -329], [-4, -240], [-59, 36]]) assert.ok(ville.batiments.some((b) => Math.hypot(milieu(b.emprise)[0] - x, milieu(b.emprise)[1] - z) < 3), `monument perdu en ${x}, ${z}`);
});

test('rails du chemin de fer et du tramway : voie libre, au sec, sans virage brusque, loin l’un de l’autre et des emplacements', { skip: absent }, () => {
    for (const [id, points] of Object.entries(RAILS)) {
        for (const { x, z, ux, uz } of points) {
            for (const v of [-1.6, 0, 1.6]) {
                const [a, b] = [x - uz * v, z + ux * v];
                if (!dansPolygone(a, b, decoupage.contour)) continue;
                assert.ok(!dansLEau(a, b) || pontSous(a, b), `${id} dans l'eau en ${a.toFixed(0)}, ${b.toFixed(0)}`);
                const gene = terrains.obstacles.find((o) => o.max[1] > 0.1 && a > o.min[0] && a < o.max[0] && b > o.min[2] && b < o.max[2]
                    && (!o.polygone || dansPolygone(a, b, o.polygone)));
                assert.ok(!gene, `${id} : ${gene?.nom} en ${a.toFixed(0)}, ${b.toFixed(0)}`);
            }
        }
    }
    for (const { trace, id } of retouches.rails) {
        for (let k = 1; k < trace.length - 1; k += 1) {
            const [a, b] = [k - 1, k].map((i) => Math.atan2(trace[i + 1][1] - trace[i][1], trace[i + 1][0] - trace[i][0]));
            const angle = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
            assert.ok(angle < 0.25, `${id} : virage de ${(angle * 57.3).toFixed(0)}° en ${trace[k]}`);
        }
    }
    const train = RAILS['chemin-de-fer'];
    const tram = RAILS.tramway;
    for (const p of tram) assert.ok(train.every((q) => Math.hypot(p.x - q.x, p.z - q.z) > 3.3), `voies trop proches en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
    for (const e of [plan.depart, ...plan.emplacements]) {
        assert.ok(tram.every((q) => Math.hypot(e.x - q.x, e.z - q.z) > 3), `${e.id ?? 'départ'} sur les rails du tramway`);
    }
});

test('gares : entre l’eau et la voie ferrée, solides, on en fait le tour', { skip: absent }, () => {
    assert.deepEqual(retouches.abris.map((a) => a.id), ['gare-de-la-bourse', 'gare-des-salorges']);
    for (const a of retouches.abris) {
        const [ca, sa] = [Math.cos(a.angle), Math.sin(a.angle)];
        const place = (u, v) => ({ x: a.x + u * ca + v * sa, z: a.z - u * sa + v * ca });
        const [u, v] = [a.taille[0] / 2 + 1.2, a.taille[1] / 2 + 1.2];
        assert.ok(!libre(a.x, a.z, RAYON, obstacles), `${a.id} traversée`);
        const tour = [[-u, -v], [0, -v], [u, -v], [u, v], [0, v], [-u, v]].map(([p, q]) => place(p, q));
        for (const p of tour) assert.ok(libre(p.x, p.z, RAYON, obstacles) && !dansLEau(p.x, p.z), `${a.id} : passage fermé en ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
        tour.forEach((p, k) => marcher(p, tour[(k + 1) % tour.length]));
    }
});

test('cale de la Petite-Hollande : le sol y descend vers l’eau, on y marche, le bord arrête', { skip: absent }, () => {
    const [cale] = retouches.cales;
    const [[xa, za], [xb, zb]] = [ville.cale[0], ville.cale.at(-1)];
    const m = { x: (xa + xb) / 2, z: (za + zb) / 2 };
    const lg = Math.hypot(xb - xa, zb - za);
    let n = { x: -(zb - za) / lg, z: (xb - xa) / lg };
    if (dansLEau(m.x + n.x * 6, m.z + n.z * 6)) n = { x: -n.x, z: -n.z };
    const haut = { x: m.x + n.x * (cale.recul + 6), z: m.z + n.z * (cale.recul + 6) };
    const bas = avancer(haut, { x: -n.x * 40, z: -n.z * 40 }, obstacles, limites);
    assert.ok(!dansLEau(bas.x, bas.z));
    assert.ok(sol(haut) - sol(bas) > 1.5, `pente : ${sol(haut).toFixed(1)} → ${sol(bas).toFixed(1)} m`);
});

test('navires et barques : dans l’eau, hors des ponts, sans se toucher', { skip: absent }, () => {
    const { amarres, voiliers, barques } = lire('../outils/ign/nantes/bateaux.json');
    assert.ok(amarres.length >= 12);
    const coins = ([x, z, cap, lo, la]) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => [
        x + (Math.sin(cap) * u * lo + Math.cos(cap) * v * la) / 2, z + (Math.cos(cap) * u * lo - Math.sin(cap) * v * la) / 2]);
    const tous = [...amarres, ...voiliers, ...barques];
    for (const b of [...amarres, ...voiliers]) {
        for (const [x, z] of coins(b)) {
            assert.ok(dansLEau(x, z), `à terre en ${x.toFixed(0)}, ${z.toFixed(0)}`);
            assert.ok(!pontSous(x, z), `sous un pont en ${x.toFixed(0)}, ${z.toFixed(0)}`);
        }
        for (const c of tous) {
            if (c !== b) assert.ok(!coins(b).some((p) => dansPolygone(...p, coins(c))) && !coins(c).some((p) => dansPolygone(...p, coins(b))), `collision en ${b[0]}, ${b[1]}`);
        }
    }
});
