/*
 * Grande scène « Nantes vers 1880 » (#659, #660, #661, #664, #665) : bras de la Loire et bas de l'Erdre rouverts, île Feydeau entourée d'eau,
 * reconstitution, quais, ponts, port, chemin de fer et monuments faits à la main. Les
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
import { GABARITS, aBord, assiette, lireVehicule, positionBateau, toitDuBateau, traversee } from '../src/logique/ferry.js';
import { indexer } from '../src/logique/grille.js';
import {
    RAYON_DECOUVERTE, destinationsRapides, lieuxDeLaCarte, lieuxANommer, lieuxDecouverts, lireCarte, lireLieux,
    traitDeLigne, voyageRapidePermis,
} from '../src/logique/carte.js';
import { MAX_LIEUX } from '../src/logique/carnet.js';
import { destinationsDepuis } from '../src/logique/ferry.js';
import { projeterSurTrace } from '../src/logique/ligne.js';
import { PORTEE } from '../src/logique/proximite.js';
import { lireQuartiers, quartierDe, quartiersFermes } from '../src/logique/quartiers.js';
import { planDuNiveau } from '../src/logique/niveaux.js';
import { dansPolygone, fusionnerReliefs, hauteurSol, lireRampes, lireTerrain } from '../src/logique/terrain.js';
import { FORMES_CIRCUIT, FOULE, POSTE, habitants, lireVie, obstaclesDesPostes, positionCircuit, positionPassant, vehiculesDesCircuits } from '../src/logique/vie.js';
import { APPARENCES } from '../src/logique/voyage.js';
import { chemin, commandeVers, ligneLibre, nouveauTrajet, suivreTrajet } from '../src/logique/trajet.js';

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
    terrains = { relief: { ...fusionnerReliefs(lus.map((t) => t.relief)), rampes: lireRampes(plan.rampes) }, obstacles: lus.flatMap((t) => t.obstacles) };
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

test('Nantes : le plan a les quartiers de quartiers.json, publiés, au plus 11,67 Mo chacun', () => {
    assert.deepEqual(plan.quartiers.map(({ id, nom, polygone }) => ({ id, nom, polygone })),
        decoupage.quartiers.map(({ id, nom, polygone }) => ({ id, nom, polygone })));
    for (const q of plan.quartiers) {
        for (const r of [q.modele, q.allege, q.terrain]) assert.ok(ressources[r], `${r} non déclarée`);
        assert.ok(ressources[q.modele].taille <= 11.67e6, `${q.nom} : ${ressources[q.modele].taille} octets`);
    }
});

test('Nantes est proposée dans l’admin (#667), avec tous ses emplacements', () => {
    assert.equal(plan.enPreparation, undefined);
    const { properties } = lire('../public/navinum.json').configSchema.properties.destinations.items;
    assert.ok(properties.scene.enum.includes('nantes'));
    for (const e of plan.emplacements) assert.ok(properties.pnj.items.properties.emplacement.enum.includes(`nantes/${e.id}`), e.id);
});

test('voyage (#667) : chaque emplacement est dans son quartier ; Découverte reste au cœur du port', () => {
    const prevus = {
        q1: ['place-du-commerce', 'petite-hollande', 'rue-kervegan', 'quai-turenne', 'billet-commerce', 'cale-de-la-petite-hollande'],
        q2: ['salorges', 'atelier-du-ferblantier', 'caisse-de-fer-blanc', 'caisse-de-sardines'],
        q3: ['place-graslin'],
        q4: ['cathedrale', 'chantier-de-la-cathedrale'],
    };
    const decouverte = planDuNiveau(plan, 'decouverte');
    assert.deepEqual(decouverte.quartiers.map((q) => q.id), ['q1']);
    for (const [q, ids] of Object.entries(prevus)) {
        for (const id of ids) {
            assert.equal(quartierDe(plan.quartiers, plan.emplacements.find((e) => e.id === id)), q, id);
            assert.equal(decouverte.emplacements.some((e) => e.id === id), q === 'q1', id);
        }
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
    for (const [x, z] of [[-4, -240], [-56, 33]]) assert.ok(ville.batiments.some((b) => Math.hypot(milieu(b.emprise)[0] - x, milieu(b.emprise)[1] - z) < 3), `monument perdu en ${x}, ${z}`);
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

test('cale de la Petite-Hollande : tout autour de la pointe, le sol descend vers l’eau, on y marche, le bord arrête', { skip: absent }, () => {
    const [cale] = retouches.cales;
    let bords = 0;
    ville.cale.slice(1).forEach(([xb, zb], k) => {
        const [xa, za] = ville.cale[k];
        const lg = Math.hypot(xb - xa, zb - za);
        if (lg < 12) return;
        const m = { x: (xa + xb) / 2, z: (za + zb) / 2 };
        let n = { x: -(zb - za) / lg, z: (xb - xa) / lg };
        if (dansLEau(m.x + n.x * 6, m.z + n.z * 6)) n = { x: -n.x, z: -n.z };
        const haut = { x: m.x + n.x * cale.recul * 0.8, z: m.z + n.z * cale.recul * 0.8 };
        const bas = avancer(haut, { x: -n.x * 40, z: -n.z * 40 }, obstacles, limites);
        assert.ok(!dansLEau(bas.x, bas.z));
        assert.ok(sol(haut) - sol(bas) > 0.9, `pente en ${m.x.toFixed(0)}, ${m.z.toFixed(0)} : ${sol(haut).toFixed(1)} → ${sol(bas).toFixed(1)} m`);
        bords += 1;
    });
    assert.ok(bords >= 4, `${bords} bords`);
    // Du quai de la halle à la pointe, en contournant le parapet de l'hémicycle, qui, lui, arrête
    const halle = { x: -27, z: 152 };
    const pointe = { x: -65, z: 184 };
    marcher(halle, pointe);
    const arret = avancer(halle, { x: pointe.x - halle.x, z: pointe.z - halle.z }, obstacles, limites);
    assert.ok(Math.hypot(arret.x - pointe.x, arret.z - pointe.z) > 20, 'parapet traversé');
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

// ---------- monuments faits à la main (#661) ----------

test('monuments de Nantes : à la place des bâtiments de l’IGN, sans en chevaucher un seul ; on arrive à leur pied', { skip: absent }, () => {
    const pieces = ville.batiments.filter((b) => b.monument);
    const gardes = ville.batiments.filter((b) => !b.monument && b.emprise.length > 2);
    for (const m of retouches.monuments) {
        const ids = [...m.pieces.map((p) => p.id), ...(m.murs ?? []).flatMap((x) => x.ligne.slice(1).map((_, k) => `${x.id}-${k}`))];
        assert.equal(new Set(ids).size, ids.length, `${m.id} : pièces en double`);
        assert.deepEqual(pieces.filter((b) => b.monument === m.id).map((b) => b.piece).sort(), ids.sort(), m.id);
    }
    for (const p of pieces) {
        const [xs, zs] = [0, 1].map((k) => p.emprise.map((c) => c[k]));
        const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
        assert.ok(p.emprise.every(([x, z]) => !dansLEau(x, z)), `${p.piece} dans l'eau`);
        for (const b of gardes) {
            const [bx, bz] = [0, 1].map((k) => b.emprise.map((c) => c[k]));
            if (Math.max(...bx) < x0 || Math.min(...bx) > x1 || Math.max(...bz) < z0 || Math.min(...bz) > z1) continue;
            let commun = 0;
            for (let x = x0; x < x1; x += 0.5) for (let z = z0; z < z1; z += 0.5) {
                if (dansPolygone(x, z, p.emprise) && dansPolygone(x, z, b.emprise)) commun += 0.25;
            }
            assert.ok(commun <= 1, `${p.monument}/${p.piece} : ${commun} m² sur un bâtiment gardé en ${b.emprise[0]}`);
        }
        const [cx, cz] = milieu(p.emprise);
        assert.ok(!libre(cx, cz, RAYON, obstacles), `${p.piece} se traverse`);
    }
    // Sans la partie ouest de la Bourse, ajoutée de 1889 à 1891 : la place est ouverte
    assert.ok(libre(-76, 53, RAYON, obstacles), 'aile de 1891 encore là');
    for (const [nom, x, z] of [['ouest de la Bourse', -76, 53], ['portail de Sainte-Croix', 257, -238], ['rue Kervégan', 90, 80], ['quai Turenne', 110, 125], ['devant la halle', -27, 152], ['portail de la cathédrale', 505, -563], ['chevet en chantier', 636, -592], ['devant la porte du château', 566, -351], ['quai du château', 650, -270], ['perron de Graslin', -341, -8], ['devant la fontaine', -60, -139], ['porche de la rue Santeuil', -197, -55], ['porche de la rue de la Fosse', -96, -8]]) {
        assert.ok(libre(x, z, RAYON, obstacles) && !dansLEau(x, z), `${nom} : point occupé`);
        assert.ok(chemin(plan.depart, { x, z }, { obstacles, limites, portee: PORTEE }), `${nom} : aucun chemin`);
    }
});

test('château et cathédrale en 1880 : cour fermée, sans la tour des Espagnols ni les sacristies ; chantier clos ; douves à sec', { skip: absent }, () => {
    const parId = Object.fromEntries(retouches.monuments.map((m) => [m.id, m]));
    const [chateau, cathedrale] = [parId['chateau-des-ducs'], parId['cathedrale-saint-pierre']];
    assert.deepEqual(chateau.pieces.filter((p) => p.id.startsWith('tour-')).map((p) => p.id).sort(),
        ['tour-de-la-boulangerie', 'tour-de-la-riviere', 'tour-des-jacobins', 'tour-du-fer-a-cheval', 'tour-du-pied-de-biche', 'tour-du-port']);
    assert.ok(!cathedrale.pieces.some((p) => p.id.includes('sacristie')), 'sacristies, encore en projet');
    // Remplissage de proche en proche depuis l'intérieur : on ne sort ni de la cour, ni de l'atelier (donc on n'y entre pas)
    for (const [nom, x, z, rayon] of [['cour du château', 635, -325, 95], ['atelier des tailleurs de pierre', 603, -547, 30]]) {
        assert.ok(libre(x, z, RAYON, obstacles), `${nom} : point de départ occupé`);
        const vus = new Set([`${x},${z}`]);
        const file = [[x, z]];
        while (file.length) {
            const [a, b] = file.pop();
            assert.ok(Math.hypot(a - x, b - z) < rayon, `${nom} : on sort en ${a}, ${b}`);
            for (const [i, j] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
                const cle = `${a + i},${b + j}`;
                if (vus.has(cle) || !libre(a + i, b + j, RAYON, obstacles)) continue;
                vus.add(cle);
                file.push([a + i, b + j]);
            }
        }
        assert.ok(vus.size > 100, `${nom} : ${vus.size} points`);
    }
    // Fossé comblé en partie : plus bas que la place, bien au-dessus de l'eau ; la chaussée mène à la porte sans creux
    for (const [x, z] of [[565, -325], [560, -300], [610, -400], [690, -395], [640, -270]]) {
        assert.ok(sol({ x, z }) >= 3.6 && sol({ x, z }) < 9, `douve en ${x}, ${z} : ${sol({ x, z }).toFixed(1)} m`);
    }
    marcher({ x: 546, z: -369 }, { x: 576, z: -348 });
});

test('escalier Sainte-Anne et passage Pommeraye : on monte et on descend sans accroc, les côtés arrêtent, le relief ne perce pas', { skip: absent }, () => {
    const cles = ['id', 'de', 'a', 'largeur', 'profil'];
    assert.deepEqual(plan.rampes, retouches.rampes.map((r) => Object.fromEntries(cles.map((k) => [k, r[k]]))), 'plan.json et 1880.json');
    const grille = { ...terrains.relief, rampes: [] };
    for (const r of retouches.rampes) {
        const { lg, ux, uz } = surLePont(r, 0, 0);
        const place = (t, v = 0) => ({ x: r.de[0] + ux * t - uz * v, z: r.de[1] + uz * t + ux * v });
        assert.equal(r.profil[0][0], 0);
        assert.ok(Math.abs(r.profil.at(-1)[0] - lg) < 0.2, `${r.id} : profil de ${r.profil.at(-1)[0]} m pour ${lg.toFixed(1)} m`);
        // Aux deux bouts, le sol rejoint la rampe ; entre eux, il reste dessous, d'un garde-corps à l'autre
        for (const v of [-0.45, 0, 0.45].map((f) => f * r.largeur)) {
            for (const [dedans, dehors] of [[0.05, -0.05], [lg - 0.05, lg + 0.05]]) {
                const marche = Math.abs(sol(place(dedans, v)) - sol(place(dehors, v)));
                assert.ok(marche < 0.35, `${r.id} : marche de ${marche.toFixed(2)} m au bout`);
            }
            for (let t = 1; t < lg - 1; t += 0.5) {
                const p = place(t, v);
                assert.ok(hauteurSol(grille, p.x, p.z) < sol(p) + 0.12, `${r.id} : le relief perce à ${t} m, ${v.toFixed(1)} m de l'axe`);
            }
        }
        // À pied, dans les deux sens (la statue est sur l'axe, en haut de l'escalier)
        const [haut, bas] = [place(-1.5, 2.2 * (r.monument === 'escalier-sainte-anne')), place(lg + 1.5)];
        assert.ok(sol(haut) - sol(bas) > 8, `${r.id} : ${(sol(haut) - sol(bas)).toFixed(1)} m de dénivelé`);
        marcher(haut, bas);
        marcher(bas, haut);
        for (let t = 9; t < lg; t += 6) {
            for (const cote of [-1, 1]) {
                const arret = avancer(place(t), { x: -uz * cote * 15, z: ux * cote * 15 }, obstacles, limites);
                assert.ok(Math.abs(surLePont(r, arret.x, arret.z).v) < r.largeur / 2, `${r.id} : on sort par le côté à ${t} m`);
            }
        }
    }
    // Le palier de 1857 est plat, à mi-pente
    const [escalier] = retouches.rampes;
    const palier = [38, 40].map((t) => escalier.profil.findIndex(([d]) => d >= t));
    assert.equal(palier[0], palier[1]);
    assert.equal(escalier.profil[palier[0]][1], escalier.profil[palier[0] - 1][1]);
});

/** Dessine les monuments sans Blender : un atelier qui compte les faces, les figures et relève les hauteurs. */
const dessin = `import villes
villes.choisir('nantes')
import collections, importlib, math, terrain
sys.path.insert(0, ${JSON.stringify(new URL('../outils/blender/monuments/', import.meta.url).pathname)})
import formes, ordonnance as o, gothique as go, ile_feydeau as ile, eglise_sainte_croix as croix, place_royale as royale
d, _ = terrain.charger()
appels = collections.Counter()
for module, nom in ((o, 'colonne'), (o, 'statue'), (ile, 'visage'), (croix, 'ange'), (formes, 'echafaudage'), (go, 'fleche'),
                    (royale, 'assise'), (royale, 'couchee'), (royale, 'genie')):
    def compter(*a, _f=getattr(module, nom), _n=nom, **k):
        appels[_n] += 1
        return _f(*a, **k)
    setattr(module, nom, compter)
class Atelier:
    def __init__(s, m, detail):
        s.monument, s.detail, s.terrain, s.relief = m, detail, terrain, d['relief']
        s.rampe = next((r for r in d['rampes'] if r['monument'] == m['id']), None)
        s.triangles, s.matieres, s.pts, s.fautes = 0, set(), [], 0
    def rgb(s, h, f=1):
        return tuple(min(1, int(h[i:i + 2], 16) / 255 * f) for i in (1, 3, 5)) + (1,)
    def sol(s, x, z):
        return max(terrain.altitude(d['relief'], x, z), 1.2)
    def ajouter(s, matiere, couleur, sommets, faces, uvs=None):
        s.matieres.add(matiere)
        s.pts += sommets
        for k, face in enumerate(faces):
            s.triangles += len(face) - 2
            s.fautes += max(face) >= len(sommets) or any(not math.isfinite(v) for p in sommets for v in p)
            s.fautes += matiere != 'couleurs' and s.detail and (not uvs or len(uvs[k]) != len(face))
res = {}
for m in d['monuments']:
    script = importlib.import_module(m['script'])
    for detail in (True, False):
        appels.clear()
        a = Atelier(m, detail)
        script.construire(a)
        pieces = [p for x in m['pieces'] for p in x['emprise']]
        res[m['id'] + ('' if detail else '-allege')] = dict(triangles=a.triangles, fautes=a.fautes, appels=dict(appels),
            inconnues=sorted(a.matieres - set(script.TEXTURES) - {'couleurs'}), haut=max(p[1] for p in a.pts) - min(a.sol(x, z) for x, z in pieces))
print(json.dumps(res))`;

test('monuments de Nantes dessinés : faces valides, colonnes et statues comptées, budget ; quelques maisons penchent un peu', { skip: absent }, () => {
    const r = python(dessin);
    assert.equal(Object.keys(r).length, 2 * retouches.monuments.length);
    const total = { q1: 0, q2: 0, q3: 0, q4: 0 };
    const quartier = { 'chateau-des-ducs': 'q4', 'cathedrale-saint-pierre': 'q4', 'porte-saint-pierre': 'q4', 'theatre-graslin': 'q3', 'place-royale': 'q3', 'passage-pommeraye': 'q3', 'escalier-sainte-anne': 'q2' };
    for (const [id, m] of Object.entries(r)) {
        assert.equal(m.fautes, 0, `${id} : faces invalides`);
        assert.deepEqual(m.inconnues, [], `${id} : matière absente de TEXTURES`);
        if (id.endsWith('-allege')) assert.ok(m.triangles < 3000, `${id} : ${m.triangles} triangles`);
        else total[quartier[id] ?? 'q1'] += m.triangles;
    }
    // Bordeaux : 105 000 pour ses dix monuments ; ici, 46 maisons à façades sur rue en font l'essentiel
    assert.ok(total.q1 < 90000 && total.q2 < 5000 && total.q3 < 45000 && total.q4 < 30000, `${JSON.stringify(total)} triangles`);
    assert.deepEqual(r['palais-de-la-bourse'].appels, { colonne: 14, statue: 14 }, 'quatre colonnes et quatre marins, dix colonnes et dix statues');
    assert.deepEqual(r['theatre-graslin'].appels, { colonne: 8, statue: 8 }, 'huit colonnes, huit Muses');
    assert.deepEqual(r['place-royale'].appels, { assise: 1, couchee: 4, genie: 8, statue: 1 }, 'la Loire, quatre affluents, huit génies, Nantes');
    assert.equal(r['escalier-sainte-anne'].appels.statue, 2, 'sainte Anne et la Vierge enfant');
    assert.ok(r['maisons-de-feydeau'].appels.visage >= 46, 'au moins un visage par maison');
    assert.equal(r['eglise-sainte-croix'].appels.ange, 8);
    assert.ok(Math.abs(r['eglise-sainte-croix'].haut - 45) < 2, `Sainte-Croix : ${r['eglise-sainte-croix'].haut} m`);
    // 63 m au sommet des tours ; abside et chapelles dans les échafaudages, aucune flèche
    assert.ok(Math.abs(r['cathedrale-saint-pierre'].haut - 63) < 4, `cathédrale : ${r['cathedrale-saint-pierre'].haut} m`);
    assert.ok(r['cathedrale-saint-pierre'].appels.echafaudage >= 10, 'chœur sans échafaudages');
    for (const id of ['cathedrale-saint-pierre', 'chateau-des-ducs']) assert.ok(!r[id].appels.fleche, id);
    // #832 : murs de 20,5 m, flèche de la tourelle ; même silhouette de loin
    assert.ok(Math.abs(r['porte-saint-pierre'].haut - 31.2) < 1, `porte Saint-Pierre : ${r['porte-saint-pierre'].haut} m`);
    assert.ok(r['porte-saint-pierre'].haut - r['porte-saint-pierre-allege'].haut < 1.6, 'même silhouette, l’épi de la flèche en moins');
    const { taille } = ressources[plan.lointain];
    assert.ok(taille < 200000, `${taille} octets`);
    for (const q of plan.quartiers) assert.ok(ressources[q.modele].taille < 11.67e6, `${q.id} trop lourd`);
    const pentes = python(`sys.path.insert(0, ${JSON.stringify(new URL('../outils/blender/monuments/', import.meta.url).pathname)})
import ile_feydeau
print(json.dumps(list(ile_feydeau.PENTES.values())))`);
    assert.ok(pentes.length >= 3 && pentes.length <= 8 && pentes.flat().every((p) => Math.abs(p) < 0.02), 'penchées, mais à peine');
});

test('#832 : porte Saint-Pierre prise dans l’évêché, ni tour LU ni ruine de la porte Sauvetout', { skip: absent }, () => {
    const extrait = lire('../outils/ign/nantes/extrait.json').batiments;
    const natures = ['Tour, donjon', 'Monument'];
    const en = (liste, x, z) => liste.filter((b) => b.emprise.length > 2 && dansPolygone(x, z, b.emprise));
    for (const [nom, x, z] of [['porte', 563, -631], ['tour LU', 869, -251], ['tour Haut-le-Pied', -12, -395]]) {
        assert.ok(en(extrait, x, z).some((b) => natures.includes(b.nature)), `${nom} : absente de l'extrait de l'IGN`);
    }
    assert.deepEqual(en(ville.batiments, 869, -251), [], 'tour LU, 1909');
    assert.ok(libre(868, -251, RAYON, obstacles), 'obstacle à la place de la tour LU');
    assert.deepEqual(en(ville.batiments, -12, -395).map((b) => b.retouche), ['maison-de-la-porte-sauvetout']);
    assert.deepEqual(en(ville.batiments, 563, -631).map((b) => b.piece), ['logis']);

    // Façade du nord au sud (u), vers la place (v) : l'arche est fermée, comme la terrasse de l'évêché devant elle
    const { centre: [cx, cz], axe: [ax, az] } = retouches.monuments.find((m) => m.id === 'porte-saint-pierre').repere;
    const n = Math.hypot(ax, az);
    const lieu = (u, v) => ({ x: cx + (ax * u + az * v) / n, z: cz + (az * u - ax * v) / n });
    for (const [nom, u, v] of [['arche', 7.1, -4], ['terrasse', 7.1, 1.6], ['terrasse, au sud', 25, 0], ['tourelle', 17.5, -4], ['aile', 24, -6]]) {
        const { x, z } = lieu(u, v);
        assert.ok(!libre(x, z, RAYON, obstacles), `${nom} : on entre dans l'évêché`);
    }
    // On fait le tour à pied : la place, puis la rue de l'Évêché, puis le parvis
    for (const [nom, p] of [['devant la terrasse', lieu(12, 4.6)], ['au bout de la terrasse', lieu(36, 0)], ['rue de l’Évêché', { x: 540, z: -628 }]]) {
        assert.ok(libre(p.x, p.z, RAYON, obstacles), `${nom} : occupé`);
        assert.ok(chemin({ x: 505, z: -590 }, p, { obstacles, limites, portee: PORTEE }), `${nom} : aucun chemin depuis le parvis`);
    }
});

test('tramway : une automotrice sur les rails de 1880.json, cinq arrêts, deux en Découverte ; elle ne touche rien dans les deux sens', { skip: absent }, () => {
    const ligne = lireVehicule(plan);
    assert.equal(ligne.forme, 'automotrice');
    assert.deepEqual(plan.vehicule.trace, retouches.rails.find((r) => r.id === 'tramway').trace);
    const arrets = (niveau) => lireVehicule(plan, { niveau }).embarcaderes.map((e) => [e.id, quartierDe(plan.quartiers, e.arrivee)]);
    assert.deepEqual(arrets(null), [['sainte-anne', 'q2'], ['quai-de-la-fosse', 'q2'], ['place-du-commerce', 'q1'], ['bouffay', 'q1'], ['chateau', 'q4']]);
    assert.deepEqual(arrets('decouverte'), [['place-du-commerce', 'q1'], ['bouffay', 'q1']]);
    const { demi, emprise } = GABARITS[ligne.forme].aTerre;
    for (const [de, a] of [['sainte-anne', 'chateau'], ['chateau', 'sainte-anne']]) {
        const tr = traversee(ligne, de, a);
        for (let s = 0; s <= tr.duree; s += 0.05) { // au plus 0,6 m entre deux positions
            const b = positionBateau(tr, s);
            for (const cote of [-emprise.demiLargeur, 0, emprise.demiLargeur]) {
                for (let avant = emprise.arriere; avant <= emprise.avant; avant += 0.7) {
                    const p = aBord(b, { cote, avant });
                    assert.ok(libre(p.x, p.z, 0.1, obstacles), `la voiture touche un obstacle en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
                }
            }
            const { pente } = assiette(b, (x, z) => sol({ x, z }), demi);
            assert.ok(Math.abs(pente) < 0.1, `pente de ${pente.toFixed(2)} en ${b.x.toFixed(0)}, ${b.z.toFixed(0)}`);
        }
    }
    for (const e of [plan.depart, plan.sortie, ...plan.emplacements]) assert.ok(projeterSurTrace(ligne.trace, e).ecart > 3, `${e.id ?? 'départ'} sur les rails`);
});

test('arrêts du tramway : voiture arrêtée, on descend, on rejoint le conducteur et on remonte à pied', { skip: absent }, () => {
    const ligne = lireVehicule(plan);
    const { emprise } = GABARITS[ligne.forme].aTerre;
    for (const [i, e] of ligne.embarcaderes.entries()) {
        const { angle } = traversee(ligne, e.id, ligne.embarcaderes[i === 0 ? 1 : i - 1].id);
        for (const cap of [angle, angle + Math.PI]) {
            const arretee = indexer([...obstacles, toitDuBateau({ ...e.bateau, angle: cap }, emprise)]);
            assert.ok(libre(e.passeur.x, e.passeur.z, RAYON, arretee), `conducteur de ${e.nom}`);
            assert.ok(libre(e.arrivee.x, e.arrivee.z, RAYON, arretee), `descente à ${e.nom}`);
        }
        marcher(e.arrivee, e.passeur);
    }
    marcher(plan.depart, ligne.embarcaderes.find((e) => e.id === 'place-du-commerce').passeur);
});

/* ---- Carte, plaques, voyage rapide et quartiers à ouvrir (#663) ---- */

const { plaques } = lire('../src/scenes/nantes/plaques.json');
const missions = [{ id: 'm1', titre: 'Première' }, { id: 'm2', titre: 'Deuxième' }, { id: 'm3', titre: 'Troisième' }];
const quartiers = lireQuartiers(plan);
const fermesApres = (n) => quartiersFermes(quartiers, { missions, reussies: missions.slice(0, n).map((m) => m.id), depart: plan.depart });

test('Nantes, carte : aux limites de la scène, image publiée, source citée ; lieux uniques, un par quartier au moins, le départ découvert', () => {
    const carte = lireCarte(plan);
    for (const k of ['minX', 'maxX', 'minZ', 'maxZ']) assert.equal(carte[k], limites[k]);
    assert.match(carte.source, /IGN.*Etalab/);
    assert.ok(ressources[carte.image], 'image déclarée dans le manifeste');
    const lieux = lireLieux(plan);
    assert.equal(lieux.length, plan.lieux.length);
    assert.ok(lieux.length <= MAX_LIEUX);
    const nommes = lieuxDeLaCarte(plan, lireVehicule(plan));
    assert.equal(nommes.length, plan.lieux.length + plan.reperes.length + 5, 'aucun identifiant en double');
    for (const l of nommes) {
        assert.ok(l.x > limites.minX && l.x < limites.maxX && l.z > limites.minZ && l.z < limites.maxZ, l.nom);
    }
    assert.deepEqual([...new Set(lieux.map((l) => quartierDe(quartiers, l)))].sort(), ['q1', 'q2', 'q3', 'q4']);
    assert.deepEqual(lieuxDecouverts(lieux, plan.depart), ['commerce']);
    for (const [i, a] of lieux.entries()) for (const b of lieux.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 2 * RAYON_DECOUVERTE, `${a.nom} et ${b.nom}`);
});

test('Nantes, voyage rapide : chaque lieu est libre, à terre, hors des rails, et on y va à pied depuis le départ', { skip: absent }, () => {
    const rails = lireVehicule(plan).trace;
    for (const l of plan.lieux) {
        assert.ok(libre(l.x, l.z, 1, obstacles), `${l.nom} encombré`);
        assert.ok(dansPolygone(l.x, l.z, decoupage.contour) && !dansLEau(l.x, l.z), l.nom);
        assert.ok(projeterSurTrace(rails, l).ecart > 3, `${l.nom} sur les rails`);
    }
    // Tout ce qu'on atteint à pied, de mètre en mètre (chemin() est trop lent d'un bout à l'autre de la ville)
    const cle = (x, z) => x * 10000 + z;
    const file = [[Math.round(plan.depart.x), Math.round(plan.depart.z)]];
    const vus = new Set([cle(...file[0])]);
    for (const [x, z] of file) { // la file s'allonge pendant le parcours
        for (const [u, v] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) {
            if (vus.has(cle(u, v)) || u < limites.minX || u > limites.maxX || v < limites.minZ || v > limites.maxZ) continue;
            if (!libre(u, v, RAYON, obstacles)) continue;
            vus.add(cle(u, v));
            file.push([u, v]);
        }
    }
    for (const l of plan.lieux) assert.ok(vus.has(cle(Math.round(l.x), Math.round(l.z))), `${l.nom} : on n'y arrive pas à pied`);
});

test('Nantes, quartiers : la Fosse après une mission, Graslin et le château ensemble après deux ; Découverte reste au cœur du port', () => {
    assert.deepEqual(fermesApres(0).map((f) => [f.id, f.mission.id]), [['q2', 'm1'], ['q3', 'm2'], ['q4', 'm2']]);
    assert.deepEqual(fermesApres(1).map((f) => f.id), ['q3', 'q4']);
    assert.deepEqual(fermesApres(2), []);
    assert.deepEqual(plan.quartiers.filter((q) => !q.niveaux || q.niveaux.includes('decouverte')).map((q) => q.id), ['q1']);
    // Voyage rapide : même découvert, un lieu d'un quartier fermé reste refusé
    const permis = (n) => destinationsRapides({
        lieux: lireLieux(plan), quartiers, fermes: fermesApres(n), decouverts: plan.lieux.map((l) => l.id), position: plan.depart,
    }).filter(voyageRapidePermis).map((l) => quartierDe(quartiers, l));
    assert.deepEqual([...new Set(permis(0))], ['q1']);
    assert.deepEqual([...new Set(permis(1))].sort(), ['q1', 'q2']);
    assert.equal(permis(2).length, plan.lieux.length - 1);
    // Carte : seuls les lieux des quartiers ouverts sont nommés, le nom d'un quartier fermé s'écrit à leur place
    const nommes = (n) => lieuxANommer(lieuxDeLaCarte(plan), fermesApres(n).map((f) => quartiers.find((q) => q.id === f.id)));
    assert.ok(nommes(0).length > 0 && nommes(0).every((l) => quartierDe(quartiers, l) === 'q1'));
    assert.equal(nommes(2).length, plan.lieux.length + plan.reperes.length);
    // Tramway : un arrêt d'un quartier fermé ne s'atteint pas
    const ligne = lireVehicule(plan);
    const atteints = (n) => destinationsDepuis(ligne, 'place-du-commerce', { quartiers, fermes: fermesApres(n) }).filter((d) => !d.ferme).map((d) => d.arret.id);
    assert.deepEqual([atteints(0).length, atteints(1).length, atteints(2).length], [1, 3, 4]);
    assert.deepEqual(atteints(0), ['bouffay']);
});

test('Nantes, ligne sur la carte : du premier au dernier arrêt desservi ; en Découverte, deux arrêts seulement', () => {
    const pres = (p, e) => assert.ok(Math.hypot(p.x - e.bateau.x, p.z - e.bateau.z) < 1, e.id);
    for (const [niveau, ids] of [['explorateur', ['sainte-anne', 'quai-de-la-fosse', 'place-du-commerce', 'bouffay', 'chateau']], ['decouverte', ['place-du-commerce', 'bouffay']]]) {
        const ligne = lireVehicule(plan, { niveau });
        const trait = traitDeLigne(ligne);
        pres(trait[0], ligne.embarcaderes[0]);
        pres(trait.at(-1), ligne.embarcaderes.at(-1));
        assert.deepEqual(lieuxDeLaCarte(plan, ligne).filter((l) => l.type === 'arret').map((l) => l.id), ids.map((i) => `arret:${i}`));
    }
});

test('Nantes, rues de 1880 : chaque rue renommée a sa source et sa raison, chaque voie d’aujourd’hui est classée une seule fois', () => {
    const { noms, absentes, provisoire } = retouches.rues;
    assert.equal(provisoire, true, 'à valider par le porteur du projet');
    const liste = (r) => [r.aujourdhui].flat();
    const simple = (s) => s.normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase();
    // Abréviations et petits mots de la BD TOPO (« R CARDINE », « Rue de Mascara »)
    const abreges = { r: 'rue', qu: 'quai', pl: 'place', crs: 'cours', pas: 'passage' };
    const mots = (s) => s.split(/[^\p{L}]+/u).map((m) => simple(m)).map((m) => abreges[m] ?? m)
        .filter((m) => m && !['de', 'du', 'des', 'd', 'la', 'le', 'l'].includes(m)).sort().join(' ');
    for (const r of noms) {
        for (const s of r.sources ?? []) assert.ok(retouches.sources[s], `${r.nom} : source inconnue ${s}`);
        if (r.nom === null) {
            assert.ok(r.raison, `${liste(r)} : voie sans nom, sans raison`);
        } else {
            assert.ok(r.sources?.length, `${r.nom} : nom sans source`);
            if (!liste(r).some((n) => mots(n) === mots(r.nom))) assert.ok(r.raison, `${r.nom} : rue renommée sans raison`);
        }
    }
    for (const a of absentes) assert.ok(a.raison, `${liste(a)} : raison manquante`);
    const classees = [...noms, ...absentes].flatMap(liste);
    assert.equal(new Set(classees).size, classees.length, 'une voie classée deux fois');
    const { voies } = lire('../outils/ign/nantes/voies.json');
    const connues = new Set(voies.map((v) => v.nom));
    assert.deepEqual([...connues].filter((n) => !classees.includes(n)), [], 'voies oubliées');
    assert.deepEqual(classees.filter((n) => !connues.has(n)), [], 'voies inconnues');
});

test('Nantes, plaques : les noms de 1880, jamais ceux qui les ont remplacés ; écrites par carte.py, à terre et hors des rails', { skip: absent }, () => {
    const lus = new Set(plaques.flatMap((p) => p.noms));
    for (const nom of ['Quai Brancas', 'Haute-Grande-Rue', 'Basse-Grande-Rue', 'Rue Haute-du-Château', 'Rue Meuris', 'Quai des Constructions']) assert.ok(lus.has(nom), nom);
    for (const nom of lus) {
        assert.ok(retouches.rues.noms.some((r) => r.nom === nom), nom);
        assert.doesNotMatch(nom, /Verdun|Marne|Foch|Leclerc|Roi.Albert|Otages|Roosevelt|Dunkerque|Renaud|Mathelin|Bossuet|Peccot|Henri|Allée/);
    }
    const rails = lireVehicule(plan).trace;
    for (const p of plaques) {
        assert.ok(p.noms.length >= 2);
        assert.ok(dansPolygone(p.x, p.z, decoupage.contour), `${p.noms} hors de la scène`);
        assert.ok(!dansLEau(p.x, p.z) || pontSous(p.x, p.z), `${p.noms} dans l'eau`);
        assert.ok(projeterSurTrace(rails, p).ecart >= 1.9, `${p.noms} sur les rails`);
    }
    const refaites = python(`import villes
villes.choisir('nantes')
import carte, terrain
d, _ = terrain.charger()
print(json.dumps(carte.hors_des_rails(carte.visibles(carte.carrefours(d['rues']), d), d['rails'])))`);
    assert.deepEqual(refaites, plaques, 'plaques.json à refaire : python3 outils/ign/carte.py nantes');
});

/*
 * Vie de la ville (#666) : passants, fiacres, charrettes, bateaux et groupes à leur poste, sur les vrais terrains.
 */
const vie = lireVie(plan);
/** Places utiles : personne n'y passe ni ne s'y tient. */
const LIEUX_OCCUPES = [plan.depart, plan.sortie, ...plan.emplacements, ...plan.lieux, ...plan.vehicule.arrets.flatMap((a) => [a.passeur, a.arrivee])];
/** Points de l'emprise d'un véhicule de la vie de la ville en `p` { x, z, angle }. */
const pointsDeLEmprise = (p, { demiLargeur, arriere, avant }, pas) => {
    const liste = [];
    for (const cote of [-demiLargeur, 0, demiLargeur]) for (let a = arriere; a < avant + pas; a += pas) liste.push(aBord(p, { cote, avant: Math.min(a, avant) }));
    return liste;
};
/** Distance d'un point à une coque [x, z, cap, longueur, largeur]. */
const distanceCoque = (p, [x, z, cap, long, large]) => {
    const [dx, dz] = [p.x - x, p.z - z];
    const [u, v] = [dx * Math.sin(cap) + dz * Math.cos(cap), dx * Math.cos(cap) - dz * Math.sin(cap)];
    return Math.hypot(Math.max(0, Math.abs(u) - long / 2), Math.max(0, Math.abs(v) - large / 2));
};
/** Tours complets des circuits à terre : [{ id, points }], pour vérifier que rien ni personne ne s'y trouve. */
const tours = vie.circuits.filter((c) => !FORMES_CIRCUIT[c.forme].surEau).flatMap((c) => {
    const liste = [];
    for (let s = 0; s < c.boucle.longueur; s += 0.7) liste.push({ id: c.id, points: pointsDeLEmprise(positionCircuit({ depart: s }, c, 0), FORMES_CIRCUIT[c.forme].emprise, 0.8) });
    return liste;
});
const surUnCircuit = (p, marge) => tours.find((t) => Math.abs(t.points[0].x - p.x) < 12 && Math.abs(t.points[0].z - p.z) < 12
    && t.points.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < marge));


test('Nantes, vie de la ville : tout ce que le plan déclare est lu, dans chaque quartier ; costumes de 1880', () => {
    for (const cle of ['trajets', 'circuits', 'amarres', 'vapeurs', 'mouettes', 'postes']) assert.equal(vie[cle].length, plan.vie[cle].length, cle);
    vie.postes.forEach((p, i) => assert.equal(p.gens.length, plan.vie.postes[i].gens.length, p.id));
    vie.postes.forEach((p, i) => assert.equal(p.objets.length, plan.vie.postes[i].objets?.length ?? 0, p.id));
    // Toutes les formes du moteur, sauf l'omnibus, propre à une autre ville (#757)
    assert.deepEqual(new Set(vie.circuits.map((c) => c.forme)), new Set(Object.keys(FORMES_CIRCUIT).filter((f) => !['omnibus', 'vapeur'].includes(f))));
    for (const q of plan.quartiers) assert.ok(vie.trajets.some((t) => quartierDe(plan.quartiers, t.points[0]) === q.id), `personne dans ${q.nom}`);
    const ligne = lireVehicule(plan);
    assert.equal(ligne.voyageurs.length, plan.vehicule.voyageurs.length);
    assert.ok(ligne.voyageurs.length >= 4 && ligne.voyageurs.length <= GABARITS.automotrice.banquettes.length);
    for (const v of [...ligne.voyageurs, ...vie.postes.flatMap((p) => p.gens.map((g) => g.apparence))]) {
        assert.match(APPARENCES[v]?.libelle ?? '', /^1880/, `${v} n'est pas en costume de 1880`);
    }
    const lanceur = readFileSync(new URL('../outils/blender/nantes.py', import.meta.url), 'utf8');
    for (const a of vie.amarres) assert.ok(lanceur.includes(`ajouter('${a.nom}'`), `aucun navire « ${a.nom} »`);
});

test('Nantes, passants : trajets libres d’obstacles, hors des rails, des circuits et des groupes ; au départ, la rue est vivante sur téléphone', { skip: absent }, () => {
    const rails = lireVehicule(plan).trace;
    const gensPostes = vie.postes.flatMap((p) => [...p.gens.map((g) => ({ ...g, rayon: POSTE.rayon })), ...p.objets]);
    for (const t of vie.trajets) {
        for (let i = 1; i < t.points.length; i++) assert.ok(ligneLibre(t.points[i - 1], t.points[i], obstacles, limites), `${t.id}, segment ${i}`);
        for (let s = 0; s < t.longueur; s += 1) {
            const p = positionPassant({ depart: s, vitesse: 1 }, t, 0);
            assert.ok(projeterSurTrace(rails, p).ecart > 2, `${t.id} sur les rails en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
            assert.equal(surUnCircuit(p, 1.2)?.id, undefined, `${t.id} sur un circuit en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
            assert.ok(gensPostes.every((g) => Math.hypot(g.x - p.x, g.z - p.z) > g.rayon + 0.5), `${t.id} bouscule un groupe en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
        }
    }
    const gens = habitants(vie.trajets, vie.ecart);
    for (const secondes of [0, 60, 600]) {
        const pres = gens.map((p) => positionPassant(p, vie.trajets[p.trajet], secondes)).filter((p) => Math.hypot(p.x - plan.depart.x, p.z - plan.depart.z) < 130);
        assert.ok(pres.length >= FOULE.basse.passants, `${pres.length} passants à moins de 130 m du départ`);
    }
});

test('Nantes, fiacres et charrettes : aucun obstacle sur leur tour, pente douce, ni rails du tramway, ni arrêt, ni emplacement, ni lieu', { skip: absent }, () => {
    const rails = lireVehicule(plan).trace;
    for (const t of tours) {
        for (const p of t.points) {
            assert.ok(libre(p.x, p.z, 0.1, obstacles), `${t.id} touche un obstacle en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
            assert.ok(projeterSurTrace(rails, p).ecart > GABARITS.automotrice.aTerre.emprise.demiLargeur + 0.5, `${t.id} sur les rails en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
        }
    }
    for (const c of vie.circuits.filter((x) => !FORMES_CIRCUIT[x.forme].surEau)) {
        for (let s = 0; s < c.boucle.longueur; s += 1) {
            const p = positionCircuit({ depart: s }, c, 0);
            assert.ok(Math.abs(assiette(p, (x, z) => sol({ x, z }), FORMES_CIRCUIT[c.forme].demi).pente) < 0.26, `${c.id} : pente en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
        }
    }
    for (const e of [...LIEUX_OCCUPES, ...vie.postes.flatMap((p) => [...p.gens, ...p.objets])]) assert.equal(surUnCircuit(e, 1.2)?.id, undefined, `un circuit passe sur ${e.id ?? e.libelle ?? 'un arrêt ou un groupe'}`);
});

test('Nantes, groupes à leur poste : chacun sur un sol libre, au marché et au chantier ; ils arrêtent le joueur sans gêner une place utile', { skip: absent }, () => {
    const devant = indexer(obstaclesDesPostes(vie));
    const tous = vie.postes.flatMap((p) => p.gens);
    for (const p of vie.postes) {
        for (const g of p.gens) {
            assert.ok(libre(g.x, g.z, POSTE.rayon, obstacles) && !dansLEau(g.x, g.z), `${p.id} : ${g.x}, ${g.z} occupé`);
            assert.ok(!libre(g.x, g.z, RAYON, devant), `${p.id} se traverse`);
            assert.ok(LIEUX_OCCUPES.every((e) => Math.hypot(e.x - g.x, e.z - g.z) > 3), `${p.id} gêne une place utile`);
            assert.ok(tous.every((a) => a === g || Math.hypot(a.x - g.x, a.z - g.z) > 0.7), `${p.id} : deux personnes au même endroit`);
        }
    }
    for (const o of vie.postes.flatMap((p) => p.objets)) {
        assert.ok(libre(o.x, o.z, o.rayon, obstacles), `${o.forme} sur un obstacle en ${o.x}, ${o.z}`);
        assert.ok(LIEUX_OCCUPES.every((e) => Math.hypot(e.x - o.x, e.z - o.z) > 3), `${o.forme} gêne une place utile`);
        assert.ok(tous.every((g) => Math.hypot(g.x - o.x, g.z - o.z) > (o.forme === 'etal' ? 0.65 : 0.7)), `quelqu’un dans un ${o.forme}`);
    }
    const marche = plan.lieux.find((l) => l.id === 'petite-hollande');
    assert.ok(vie.postes.filter((p) => Math.hypot(p.x - marche.x, p.z - marche.z) < 60 && p.objets.some((o) => o.forme === 'etal')).length >= 3, 'marché sans étal');
    const [mur] = retouches.monuments.filter((m) => m.id.startsWith('cathedrale')).flatMap((m) => m.murs ?? []);
    assert.ok(vie.postes.filter((p) => p.gens.every((g) => dansPolygone(g.x, g.z, mur.ligne))).length >= 2, 'chantier désert');
});

test('Nantes, bateaux : en route ou au mouillage, dans l’eau, hors des ponts, au large des autres', { skip: absent }, () => {
    const coques = [...Object.values(lire('../outils/ign/nantes/bateaux.json')).flat(), ...vie.vapeurs.map((v) => [v.x, v.z, v.angle, 38, 7])];
    const auSec = (p, nom) => assert.ok(dansLEau(p.x, p.z) && !pontSous(p.x, p.z), `${nom} à terre ou sous un pont en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
    for (const c of vie.circuits.filter((x) => FORMES_CIRCUIT[x.forme].surEau)) {
        const marge = c.forme === 'bateau-plat' ? 1 : 3; // l'Erdre est étroite
        for (let s = 0; s < c.boucle.longueur; s += 2) {
            for (const p of pointsDeLEmprise(positionCircuit({ depart: s }, c, 0), FORMES_CIRCUIT[c.forme].emprise, 2)) {
                auSec(p, c.id);
                for (const b of coques) assert.ok(distanceCoque(p, b) > marge, `${c.id} contre un navire en ${b[0]}, ${b[1]}`);
            }
        }
    }
    const fixes = coques.slice(0, -vie.vapeurs.length);
    for (const v of vie.vapeurs) {
        for (const p of pointsDeLEmprise(v, { demiLargeur: 3.5, arriere: -19, avant: 19 }, 2)) {
            auSec(p, 'vapeur');
            for (const b of fixes) assert.ok(distanceCoque(p, b) > 3, `vapeur contre un navire en ${b[0]}, ${b[1]}`);
        }
    }
    const points = vie.circuits.map((c) => Array.from({ length: Math.floor(c.boucle.longueur / 4) }, (_, k) => positionCircuit({ depart: 4 * k }, c, 0)));
    for (let i = 0; i < points.length; i++) {
        for (let j = i + 1; j < points.length; j++) {
            assert.ok(points[i].every((p) => points[j].every((q) => Math.hypot(p.x - q.x, p.z - q.z) > 14)), `${vie.circuits[i].id} croise ${vie.circuits[j].id}`);
        }
    }
    assert.ok(vehiculesDesCircuits(vie.circuits).length > FOULE.haute.circuits, 'plus de véhicules dans la ville qu’on n’en montre');
});
