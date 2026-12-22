/*
 * Grande scène « Bordeaux vers 1880 » (#551) : une seconde ville passe par la même chaîne que Marseille (outils/ign/,
 * outils/blender/ville.py). Les terrains sont écrits ici par Python à partir de l'extrait versionné (sans Blender ni
 * ressources hors Git), puis on y marche comme dans le jeu : quai haut, pont de pierre, bord du contour.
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
const plan = lire('../src/scenes/bordeaux/plan.json');
const decoupage = lire('../outils/ign/bordeaux/quartiers.json');
const extrait = lire('../outils/ign/bordeaux/extrait.json');
const [pont] = lire('../outils/ign/bordeaux/1880.json').ponts;
const ressources = lire('../public/navinum.json').configSchema['x-navinum'].ressources;
const garonne = extrait.bassin[0];
const ign = new URL('../outils/ign/', import.meta.url).pathname;

/** Lance un script Python avec les outils de la chaîne ; rend le JSON qu'il écrit. */
const python = (script, ...args) => JSON.parse(execFileSync('python3', ['-c', `import json, sys\nsys.path.insert(0, ${JSON.stringify(ign)})\n${script}`, ...args], { encoding: 'utf8', maxBuffer: 1e8 }));

let absent = false;
let terrains = null;
const dossier = mkdtempSync(path.join(tmpdir(), 'bordeaux-'));
after(() => rmSync(dossier, { recursive: true, force: true }));
try {
    execFileSync('python3', ['--version']);
} catch {
    absent = 'python3 absent';
}
if (!absent) {
    python(`import villes
villes.choisir('bordeaux')
import terrain
d, q = terrain.charger()
print(json.dumps(terrain.ecrire_terrains(d, q, ${JSON.stringify(dossier)})))`);
    const lus = plan.quartiers.map((q) => lireTerrain(readFileSync(path.join(dossier, path.basename(q.terrain)))));
    terrains = { relief: fusionnerReliefs(lus.map((t) => t.relief)), obstacles: lus.flatMap((t) => t.obstacles) };
}
const obstacles = terrains ? indexer(obstaclesAuSol([...terrains.obstacles, { nom: 'mer', mer: terrains.relief }])) : [];
const { limites } = plan;
const sol = (p) => hauteurSol(terrains.relief, p.x, p.z);

/** Point à `t` m du départ du pont (rive gauche) et `v` m de son axe. */
const longueur = Math.hypot(pont.a[0] - pont.de[0], pont.a[1] - pont.de[1]);
const [ux, uz] = [(pont.a[0] - pont.de[0]) / longueur, (pont.a[1] - pont.de[1]) / longueur];
const surLePont = (t, v = 0) => ({ x: pont.de[0] + ux * t - uz * v, z: pont.de[1] + uz * t + ux * v });

test('Bordeaux : le plan a les quartiers et les polygones de quartiers.json, publiés, du même ordre de poids que Marseille', () => {
    assert.deepEqual(plan.quartiers.map(({ id, nom, polygone }) => ({ id, nom, polygone })),
        decoupage.quartiers.map(({ id, nom, polygone }) => ({ id, nom, polygone })));
    const plusLourd = (version) => Math.max(...['q1', 'q2', 'q3'].map((q) => ressources[`modeles/marseille-${q}${version}.glb`].taille));
    for (const q of plan.quartiers) {
        for (const r of [q.modele, q.allege, q.terrain]) assert.ok(ressources[r], `${r} non déclarée`);
        assert.ok(ressources[q.modele].taille <= plusLourd(''), `${q.nom} : ${ressources[q.modele].taille} octets`);
        assert.ok(ressources[q.allege].taille <= plusLourd('-allege'), `${q.nom} allégé : ${ressources[q.allege].taille} octets`);
    }
});

test('Bordeaux en préparation : ouverte par ?scene=bordeaux, pas proposée dans l’admin', () => {
    assert.equal(plan.enPreparation, true);
    const schema = JSON.stringify({ ...lire('../public/navinum.json').configSchema, 'x-navinum': null });
    assert.ok(schema.includes('"marseille/'));
    assert.ok(!schema.includes('bordeaux'), 'une scène en préparation est dans le schéma de la configuration');
});

test('aucun nom de la nouvelle ville dans le moteur : des données seulement (src/scenes/, outils/ign/)', () => {
    const src = new URL('../src/', import.meta.url);
    const fichiers = readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.js') && !f.startsWith('scenes'));
    assert.ok(fichiers.length > 30);
    for (const f of fichiers) assert.doesNotMatch(readFileSync(new URL(f, src), 'utf8'), /bordeaux|garonne|bastide/i, f);
    for (const f of ['ign/extraire.py', 'ign/terrain.py', 'ign/retouches.py', 'blender/ville.py']) {
        assert.doesNotMatch(readFileSync(new URL(`../outils/${f}`, import.meta.url), 'utf8'), /bordeaux|garonne|bastide/i, f);
    }
});

test('terrain : bâtiments du contour seulement, chacun dans un quartier ; monuments à garder dans le bon quartier', { skip: absent }, () => {
    const centre = (o) => ({ x: (o.min[0] + o.max[0]) / 2, z: (o.min[2] + o.max[2]) / 2 });
    assert.ok(terrains.obstacles.length > 5000);
    // À une emprise près : le tri se fait sur la moyenne des sommets, pas sur le milieu de la boîte
    const loin = terrains.obstacles.map(centre).filter((c) => !dansPolygone(c.x, c.z, decoupage.contour)
        && ![[40, 0], [-40, 0], [0, 40], [0, -40]].some(([dx, dz]) => dansPolygone(c.x + dx, c.z + dz, decoupage.contour)));
    assert.deepEqual(loin, []);
    for (const [id, x, z] of [['q1', -79, 0], ['q1', -410, -134], ['q1', -166, -456], ['q1', 63, 345], ['q2', -182, -1102],
        ['q3', -174, 679], ['q3', 284, 790], ['q3', 142, 1169], ['q4', 610, -70], ['q5', -600, 412]]) {
        assert.equal(quartierDe(plan.quartiers, { x, z }), id, `${x}, ${z}`);
        assert.ok(dansPolygone(x, z, decoupage.contour), `${x}, ${z} hors du contour`);
    }
});

test('quai haut : le sol reste au niveau du quai jusqu’au bord de l’eau, et le bord arrête le personnage', { skip: absent }, () => {
    let bords = 0;
    for (let k = 0; k < garonne.length; k++) {
        const [xa, za] = garonne[k];
        const [xb, zb] = garonne[(k + 1) % garonne.length];
        const lg = Math.hypot(xb - xa, zb - za);
        if (lg < 4) continue;
        const m = { x: (xa + xb) / 2, z: (za + zb) / 2 };
        let n = { x: -(zb - za) / lg, z: (xb - xa) / lg };
        if (dansPolygone(m.x + n.x, m.z + n.z, garonne)) n = { x: -n.x, z: -n.z };
        const quai = { x: m.x + n.x * 2, z: m.z + n.z * 2 };
        const [t, v] = [(m.x - pont.de[0]) * ux + (m.z - pont.de[1]) * uz, (m.z - pont.de[1]) * ux - (m.x - pont.de[0]) * uz];
        if (t > -5 && t < longueur + 5 && Math.abs(v) < pont.largeur) continue; // sous le pont : on y passe au-dessus de l'eau
        if (!dansPolygone(quai.x, quai.z, decoupage.contour) || !libre(quai.x, quai.z, RAYON, obstacles)) continue;
        const arriere = { x: m.x + n.x * 12, z: m.z + n.z * 12 };
        // Pas de pente vers l'eau : le bord n'est jamais bien plus bas que le quai 10 m derrière (talus d'aujourd'hui compris)
        assert.ok(sol(quai) >= 1.2, `quai à ${sol(quai)} m en ${quai.x.toFixed(0)}, ${quai.z.toFixed(0)}`);
        if (sol(quai) > sol(arriere) - 1) bords += 1;
        const arret = avancer(quai, { x: -n.x * 15, z: -n.z * 15 }, obstacles, limites);
        assert.ok(!dansPolygone(arret.x, arret.z, garonne), `dans l'eau en ${arret.x.toFixed(1)}, ${arret.z.toFixed(1)}`);
    }
    assert.ok(bords > 60, `${bords} bords de quai plats`);
});

test('pont de pierre : on passe à pied d’une rive à l’autre, au niveau du tablier ; les parapets arrêtent', { skip: absent }, () => {
    const depart = surLePont(-25);
    const cible = surLePont(longueur + 25);
    const etapes = chemin(depart, cible, { obstacles, limites, portee: PORTEE });
    assert.ok(etapes, 'aucun chemin d’une rive à l’autre');
    const trajet = nouveauTrajet(etapes, 0);
    let etat = { ...depart, angle: 0 };
    let fin = null;
    let haut = 0;
    for (let image = 1; image < 30 * 600 && !fin; image++) {
        const suite = suivreTrajet(trajet, etat, (image * 1000) / 30);
        if (!suite.etape) fin = suite.fin ? 'arrivé' : 'coincé';
        else {
            const avant = sol(etat);
            etat = pasPersonnage(etat, commandeVers(etat, suite.etape), { lacet: 0, course: false, dt: 1 / 30, obstacles, limites });
            assert.ok(Math.abs(sol(etat) - avant) < 0.3, `saut en ${etat.x.toFixed(1)}, ${etat.z.toFixed(1)}`);
            haut = Math.max(haut, sol(etat));
        }
    }
    assert.equal(fin, 'arrivé', `${fin} en ${etat.x.toFixed(1)}, ${etat.z.toFixed(1)}`);
    assert.ok(haut > 11 && haut < 11.6, `tablier à ${haut} m`);
    assert.equal(quartierDe(plan.quartiers, depart), 'q3');
    assert.equal(quartierDe(plan.quartiers, etat), 'q4');
    for (const t of [40, 137, 254, 371, 470]) {
        for (const cote of [-1, 1]) {
            const bord = surLePont(t, cote * (pont.largeur / 2 - RAYON - 0.3));
            assert.ok(libre(bord.x, bord.z, RAYON, obstacles), `bord du tablier à ${t} m`);
            assert.ok(Math.abs(sol(bord) - sol(surLePont(t))) < 0.25, `tablier de travers à ${t} m`);
            const arret = avancer(surLePont(t), { x: -uz * cote * 30, z: ux * cote * 30 }, obstacles, limites);
            const ecart = Math.abs(-(arret.x - pont.de[0]) * uz + (arret.z - pont.de[1]) * ux);
            assert.ok(ecart < pont.largeur / 2, `parapet traversé à ${t} m (${ecart.toFixed(1)} m de l'axe)`);
        }
    }
});

test('bord du contour : une bande arrête le personnage à terre, sans gêner la caméra', { skip: absent }, () => {
    // Trois rues qui sortent du contour : vers l'ouest à Saint-André, vers le nord aux Chartrons, vers l'est à La Bastide
    for (const [x, z, dx, dz] of [[-730, 440, -1, 0], [-380, -1150, 0, -1], [1040, 250, 1, 0]]) {
        const depart = { x, z };
        for (let essai = 0; essai < 40 && !libre(depart.x, depart.z, RAYON, obstacles); essai++) depart.z += 1;
        const arret = avancer(depart, { x: dx * 120, z: dz * 120 }, obstacles, limites);
        assert.ok(dansPolygone(arret.x, arret.z, decoupage.contour), `sorti du contour en ${arret.x.toFixed(0)}, ${arret.z.toFixed(0)}`);
    }
    const bandes = terrains.obstacles.filter((o) => o.polygone && o.max[1] === 0);
    assert.ok(bandes.length > 100, `${bandes.length} bandes`);
});

test('chaîne : tronçons du fleuve réunis, zone coupée, quai ouvert sous un pont, ville choisie en ligne de commande', { skip: absent }, () => {
    const r = python(`sys.argv = ['x', 'bordeaux']
import extraire as x, terrain as t, villes as v
a, b = [(0, 0), (10, 0), (10, 10), (0, 10)], [(10, 0), (20, 0), (20, 10), (10, 10)]
pont = {'id': 'p', 'de': [0, 0], 'a': [100, 0], 'largeur': 10, 'profil': [[0, 5], [50, 9], [100, 5]]}
relief = {'x0': 0, 'z0': 0, 'pas': 10, 'nx': 5, 'nz': 2, 'altitudes': [6, 5, 0, 0, 0, 6, 5, 0, 0, 0]}
print(json.dumps({
    'ville': v.courante()['nom'],
    'joints': [sorted(map(list, x.joindre([a, b]))), sorted(map(list, x.joindre([a, b[::-1]])))],
    'coupe': sorted(map(list, x.couper([(0, 0), (10, 0), (10, 10), (0, 10)], 5, -5, 50, 50))),
    'dessous': t.hors_des_ponts((50, -20), (50, 20), [pont]),
    'ailleurs': t.hors_des_ponts((150, -20), (150, 20), [pont]),
    'tout': t.hors_des_ponts((50, -3), (50, 3), [pont]),
    'niveaux': [t.niveau_tablier(pont, k) for k in (-5, 25, 50, 120)],
    'berge': t.prolonger_berges(relief, [(15, -5), (60, -5), (60, 60), (15, 60)])['altitudes'],
}))`);
    assert.equal(r.ville, 'bordeaux');
    const union = [[0, 0], [0, 10], [10, 0], [10, 10], [20, 0], [20, 10]];
    assert.deepEqual(r.joints, [union, union]);
    assert.deepEqual(r.coupe, [[5, 0], [5, 10], [10, 0], [10, 10]]);
    assert.deepEqual(r.dessous, [[[50, -20], [50, -5]], [[50, 5], [50, 20]]]);
    assert.deepEqual(r.ailleurs, [[[150, -20], [150, 20]]]);
    assert.deepEqual(r.tout, []);
    assert.deepEqual(r.niveaux, [5, 7, 9, 5]);
    assert.deepEqual(r.berge, [6, 5, 5, 0, 0, 6, 5, 5, 0, 0]);
});
