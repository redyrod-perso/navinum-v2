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
import { RECUL_JOUEUR, distanceObstacle, obstaclesPourCamera } from '../src/logique/camera.js';
import { indexer } from '../src/logique/grille.js';
import { PORTEE } from '../src/logique/proximite.js';
import { GABARITS, aBord, assiette, lireVehicule, positionBateau, toitDuBateau, traversee } from '../src/logique/ferry.js';
import {
    RAYON_DECOUVERTE, destinationsRapides, lieuxDeLaCarte, lieuxANommer, lieuxDecouverts, lireCarte, lireLieux,
    traitDeLigne, voyageRapidePermis,
} from '../src/logique/carte.js';
import { MAX_LIEUX } from '../src/logique/carnet.js';
import { destinationsDepuis } from '../src/logique/ferry.js';
import { monumentDeSilhouette } from '../src/logique/lointain.js';
import { projeterSurTrace } from '../src/logique/ligne.js';
import { FORMES_CIRCUIT, FOULE, habitants, lireVie, positionCircuit, positionPassant, vehiculesDesCircuits } from '../src/logique/vie.js';
import { APPARENCES } from '../src/logique/voyage.js';
import { planDuNiveau } from '../src/logique/niveaux.js';
import { lireQuartiers, quartierDe, quartiersFermes } from '../src/logique/quartiers.js';
import { NIVEAU_MER, dansPolygone, fusionnerReliefs, hauteurSol, lireTerrain } from '../src/logique/terrain.js';
import { chemin, commandeVers, ligneLibre, nouveauTrajet, suivreTrajet } from '../src/logique/trajet.js';

const lire = (chemin_) => JSON.parse(readFileSync(new URL(chemin_, import.meta.url), 'utf8'));
const plan = lire('../src/scenes/bordeaux/plan.json');
const decoupage = lire('../outils/ign/bordeaux/quartiers.json');
const extrait = lire('../outils/ign/bordeaux/extrait.json');
const retouches = lire('../outils/ign/bordeaux/1880.json');
const [pont] = retouches.ponts;
const ressources = lire('../public/navinum.json').configSchema['x-navinum'].ressources;
let garonne = extrait.bassin[0]; // puis la rive de 1880 (règles `rives`), une fois les retouches appliquées
const ign = new URL('../outils/ign/', import.meta.url).pathname;

/** Lance un script Python avec les outils de la chaîne ; rend le JSON qu'il écrit. */
const python = (script, ...args) => JSON.parse(execFileSync('python3', ['-c', `import json, sys\nsys.path.insert(0, ${JSON.stringify(ign)})\n${script}`, ...args], { encoding: 'utf8', maxBuffer: 1e8 }));

let ville = null; // extrait retouché pour 1880 (terrain.charger())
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
    ville = python(`import villes
villes.choisir('bordeaux')
import terrain
d, _ = terrain.charger()
b = max(d['bassin'], key=len)
print(json.dumps({**{k: d[k] for k in ('batiments', 'cales', 'ponts', 'ponts_decor', 'rails', 'sols', 'arbres', 'monuments')}, 'bassin': b, 'bords': {c['id']: terrain.bord_de_cale(c, b) for c in d['cales']},
    'quai': terrain.bord_de_cale({'de': d['cales'][0]['de'], 'a': d['cales'][1]['de']}, b)}))`);
    garonne = ville.bassin;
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
        // 3 % de marge : la porte de Bourgogne (#829) ajoute 0,27 Mo à Saint-Michel, où il ne restait que 50 Ko sous le quartier le plus lourd de Marseille
        assert.ok(ressources[q.modele].taille <= plusLourd('') * 1.03, `${q.nom} : ${ressources[q.modele].taille} octets`);
        assert.ok(ressources[q.allege].taille <= plusLourd('-allege'), `${q.nom} allégé : ${ressources[q.allege].taille} octets`);
    }
});

test('Bordeaux est proposée dans l’admin (#557), avec tous ses emplacements', () => {
    assert.equal(plan.enPreparation, undefined);
    const { properties } = lire('../public/navinum.json').configSchema.properties.destinations.items;
    assert.ok(properties.scene.enum.includes('bordeaux'));
    for (const e of plan.emplacements) assert.ok(properties.pnj.items.properties.emplacement.enum.includes(`bordeaux/${e.id}`), e.id);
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
    // Le point du bord (5) est relevé à celui de l'intérieur (6) : haut de quai régulier (#552)
    assert.deepEqual(r.berge, [6, 6, 6, 0, 0, 6, 6, 6, 0, 0]);
});

// ---------- reconstitution de 1880 (#552) ----------

const milieu = (poly) => [poly.reduce((t, p) => t + p[0], 0) / poly.length, poly.reduce((t, p) => t + p[1], 0) / poly.length];
const longueurDe = (ligne) => ligne.slice(1).reduce((t, p, i) => t + Math.hypot(p[0] - ligne[i][0], p[1] - ligne[i][1]), 0);
/** Point de la ligne à `s` m de son départ, et direction. */
const surLaLigne = (ligne, s) => {
    for (let i = 1; i < ligne.length; i++) {
        const [a, b] = [ligne[i - 1], ligne[i]];
        const lg = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (s <= lg) return { x: a[0] + ((b[0] - a[0]) * s) / lg, z: a[1] + ((b[1] - a[1]) * s) / lg, ux: (b[0] - a[0]) / lg, uz: (b[1] - a[1]) / lg };
        s -= lg;
    }
    return null;
};

test('1880.json de Bordeaux : ids uniques, raisons et sources ; ce qui n’est pas trouvé est marqué provisoire ; sources citées', () => {
    const licence = readFileSync(new URL('../LICENCE-GRAPHISMES.md', import.meta.url), 'utf8');
    const regles = ['rives', 'cales', 'relief', 'retirer', 'remplacer', 'tissus', 'sols', 'arbres', 'rails', 'abris', 'ponts', 'ajouter', 'monuments'].flatMap((k) => retouches[k]);
    // Un pont et le monument qui le dessine portent le même id : uniques dans leur section, et entre règles sans monument
    const autres = regles.filter((r) => !r.script);
    assert.equal(new Set(autres.map((r) => r.id)).size, autres.length);
    assert.equal(new Set(retouches.monuments.map((m) => m.id)).size, retouches.monuments.length);
    for (const r of regles) {
        assert.ok(r.raison?.length > 20, `${r.id} : raison manquante`);
        assert.ok(r.sources?.length, `${r.id} : sources manquantes`);
        for (const s of r.sources) assert.ok(retouches.sources[s], `${r.id} : source inconnue ${s}`);
        if (/non trouvé|plausible|supposé/i.test(r.raison)) assert.equal(r.provisoire ?? r.decor, true, `${r.id} : à marquer provisoire`);
    }
    for (const r of [...retouches.retirer, ...retouches.remplacer]) {
        assert.ok(r.zone || r.dans_bassin || r.pres_du_bassin || r.annee_min, `${r.id} : aucune condition`);
    }
    for (const s of Object.values(retouches.sources)) assert.ok(licence.includes(s.lien), `${s.lien} absent de LICENCE-GRAPHISMES.md`);
});

test('Chartrons : plus aucun volume des années 1990 au-dessus de 18 m derrière le quai (#552, relecture)', { skip: absent }, () => {
    const zone = retouches.remplacer.find((r) => r.id === 'ilot-recent-des-chartrons')?.zone;
    assert.ok(zone, 'règle de l’îlot récent');
    const { hauts, ramenes } = python(`sys.argv = ['x', 'bordeaux']
import terrain, retouches as r
d, _ = terrain.charger()
la = [b for b in d['batiments'] if r.dans(*r.centre(b['emprise']), json.loads('${JSON.stringify(zone)}'))]
print(json.dumps({'hauts': [b['hauteur'] for b in la if (b.get('hauteur') or 0) > 18], 'ramenes': sum(b.get('remplace') == 'ilot-recent-des-chartrons' for b in la)}))`);
    assert.deepEqual(hauts, []);
    assert.equal(ramenes, 8);
});

test('1880 : le quai vertical fait 906 m entre ses deux cales de 100 m ; 207 m aux Chartrons', { skip: absent }, () => {
    const mesurer = (de, a) => python(`sys.argv = ['x', 'bordeaux']
import terrain, retouches as r
d, _ = terrain.charger()
print(json.dumps(r.longueur(r.section(max(d['bassin'], key=len), json.loads('${JSON.stringify(de)}'), json.loads('${JSON.stringify(a)}'))[0])))`);
    const cale = (id) => retouches.cales.find((c) => c.id === id);
    const [douane, entrepot] = [cale('cale-de-la-douane'), cale('cale-de-l-entrepot')];
    assert.ok(Math.abs(mesurer(douane.de, entrepot.de) - 906) < 25, `${mesurer(douane.de, entrepot.de)} m`);
    for (const c of [douane, entrepot]) assert.ok(Math.abs(longueurDe(ville.bords[c.id]) - 100) < 8, `${c.id} : ${longueurDe(ville.bords[c.id])} m`);
    assert.ok(Math.abs(mesurer(entrepot.a, cale('berge-de-bacalan').de) - 207) < 25, `${mesurer(entrepot.a, cale('berge-de-bacalan').de)} m`);
});

test('1880 : ce qui est postérieur est ôté, le reste gardé ; aucun immeuble récent plus haut que ses voisins d’alors', { skip: absent }, () => {
    const present = (x, z) => ville.batiments.some((b) => dansPolygone(x, z, b.emprise));
    const brut = (x, z) => extrait.batiments.some((b) => dansPolygone(x, z, b.emprise));
    // Monument aux Girondins, pavillon de l'esplanade, pavillon des quais, hangar des Chartrons, îlot et jardin botanique de La Bastide
    for (const [x, z] of [[-447, -446], [-384, -318], [155, 292], [-30, -945], [590, -218], [485, -162], [735, -210],
        [111, 1217], [222, 1264], [162, 1252]]) { // halles des Capucins et leur annexe (#557)
        assert.ok(brut(x, z), `rien en ${x}, ${z} dans l'extrait`);
        assert.ok(!present(x, z), `encore un bâtiment en ${x}, ${z}`);
    }
    // Bourse, hôtel des Douanes, Grand-Théâtre, entrepôt, flèche et basilique Saint-Michel, gare d'Orléans, cathédrale
    for (const [x, z] of [[-105, -85], [-50, 75], [-350, -130], [-240, -790], [257, 784], [320, 780], [600, -60], [-660, 415]]) {
        assert.ok(present(x, z), `rien en ${x}, ${z}`);
    }
    for (const b of ville.batiments) assert.ok(!dansPolygone(...milieu(b.emprise), garonne), `bâtiment dans la Garonne en ${milieu(b.emprise)}`);
    const avant = new Map(extrait.batiments.map((b) => [JSON.stringify(b.emprise), b.hauteur]));
    const remplaces = ville.batiments.filter((b) => b.remplace);
    assert.ok(remplaces.length > 300);
    for (const b of remplaces) {
        assert.ok(b.hauteur < avant.get(JSON.stringify(b.emprise)));
        // Seule règle pour des volumes que l'IGN ne date pas : l'îlot récent des Chartrons, désigné par sa zone
        if (b.remplace === 'ilot-recent-des-chartrons') assert.ok(!b.annee);
        else assert.ok(b.annee > 1880);
    }
});

test('cales et berges : le sol descend doucement jusqu’à l’eau, on y marche, et le bord arrête toujours', { skip: absent }, () => {
    for (const cale of ville.cales) {
        const bord = ville.bords[cale.id].filter(([x, z]) => dansPolygone(x, z, decoupage.contour));
        let essais = 0;
        for (let s = 25; s < longueurDe(bord) - 25; s += 20) {
            const p = surLaLigne(bord, s);
            let n = { x: -p.uz, z: p.ux };
            if (dansPolygone(p.x + n.x * 4, p.z + n.z * 4, garonne)) n = { x: -n.x, z: -n.z };
            const [bas, haut] = [2, cale.recul + 12].map((d) => ({ x: p.x + n.x * d, z: p.z + n.z * d }));
            if (![bas, haut].every((q) => libre(q.x, q.z, RAYON, obstacles) && dansPolygone(q.x, q.z, decoupage.contour))) continue;
            essais += 1;
            assert.ok(sol(bas) >= 1.2 && sol(bas) < 2.4, `${cale.id} : ${sol(bas).toFixed(2)} m au bord en ${bas.x.toFixed(0)}, ${bas.z.toFixed(0)}`);
            assert.ok(sol(haut) > sol(bas) - 0.05, `${cale.id} : monte vers l'eau en ${bas.x.toFixed(0)}, ${bas.z.toFixed(0)}`);
            const arret = avancer(haut, { x: -n.x * 40, z: -n.z * 40 }, obstacles, limites);
            assert.ok(!dansPolygone(arret.x, arret.z, garonne), `${cale.id} : dans l'eau en ${arret.x.toFixed(0)}, ${arret.z.toFixed(0)}`);
        }
        assert.ok(essais >= 2, `${cale.id} : ${essais} essais`);
        // Dessin : la pente continue dans l'eau et finit dessous
        const alts = cale.profil.map((b) => b.altitude);
        assert.ok(alts[0] < 1.2 && alts.at(-1) < 0 && alts.every((a, i) => !i || a < alts[i - 1]), cale.id);
    }
    // Le quai vertical garde sa hauteur jusqu'au bord
    // et cette hauteur est régulière d'un bout à l'autre (le relief de l'IGN y mêle l'eau et la terre : il ondulait)
    for (let s = 30; s <= 870; s += 20) {
        const p = surLaLigne(ville.quai, s);
        const h = sol({ x: p.x - 3, z: p.z });
        assert.ok(h > 2.7 && h < 4.2, `quai vertical à ${h} m, à ${s} m de la cale de la Douane`);
    }
    // Aucun point à terre au niveau de l'eau : le sol y manquerait
    const [min, max] = [Math.min, Math.max].map((f) => [0, 1].map((k) => f(...decoupage.contour.map((p) => p[k]))));
    const trous = [];
    for (let x = min[0]; x < max[0]; x += 10) {
        for (let z = min[1]; z < max[1]; z += 10) {
            if (dansPolygone(x, z, decoupage.contour) && !dansPolygone(x, z, garonne) && sol({ x, z }) < 1.19) trous.push([x, z, sol({ x, z })]);
        }
    }
    assert.deepEqual(trous, []);
});

test('rails : hors des bâtiments et de l’eau, le tramway passe par ses quatre arrêts et ne gêne aucun emplacement', { skip: absent }, () => {
    for (const ligne of ville.rails) {
        for (let s = 0; s < longueurDe(ligne.trace); s += 3) {
            const { x, z, ux: tx, uz: tz } = surLaLigne(ligne.trace, s);
            const demi = (((ligne.voies ?? 1) - 1) / 2) * (ligne.entraxe ?? 0) + 1.6; // gabarit d'une voiture
            for (const v of [-demi, 0, demi]) {
                const [a, b] = [x - tz * v, z + tx * v];
                assert.ok(!dansPolygone(a, b, garonne), `${ligne.id} dans l'eau en ${a.toFixed(0)}, ${b.toFixed(0)}`);
                assert.ok(!dansPolygone(a, b, decoupage.contour) || !terrains.obstacles.some((o) => o.max[1] > 0.1
                    && a > o.min[0] && a < o.max[0] && b > o.min[2] && b < o.max[2]
                    && (!o.polygone || dansPolygone(a, b, o.polygone))), `${ligne.id} : obstacle en ${a.toFixed(0)}, ${b.toFixed(0)}`);
            }
        }
    }
    const { trace } = ville.rails.find((r) => r.id === 'tramway');
    const pres = (x, z) => Math.min(...Array.from({ length: Math.floor(longueurDe(trace) / 5) }, (_, k) => surLaLigne(trace, k * 5)).map((p) => Math.hypot(p.x - x, p.z - z)));
    // Quinconces, place de la Bourse, débouché du pont de pierre, Saint-Michel
    for (const [x, z, d] of [[-150, -470, 45], [-40, 0, 50], [pont.de[0], pont.de[1], 60], [360, 690, 60]]) assert.ok(pres(x, z) < d, `à ${pres(x, z).toFixed(0)} m de ${x}, ${z}`);
    for (const e of [plan.depart, plan.sortie, ...plan.emplacements]) assert.ok(libre(e.x, e.z, RAYON, obstacles), `${e.id ?? e.libelle ?? 'départ'} encombré`);
    // Un personnage ou un objet n'est jamais au passage de la voiture (#557)
    for (const e of plan.emplacements) assert.ok(projeterSurTrace(lireVehicule(plan).trace, e).ecart > 3, `${e.id} sur les rails`);
});

test('place de la Comédie (#809) : devant Madeleine, toute la façade du Grand-Théâtre tient dans l’écran, portrait compris, sans rien devant', { skip: absent }, () => {
    const madeleine = plan.emplacements.find((e) => e.id === 'place-de-la-comedie');
    const { emprise } = retouches.monuments.find((m) => m.id === 'grand-theatre').pieces.find((p) => p.id === 'degres');
    const [a1, a2] = [emprise[0], emprise[3]].map(([x, z]) => Math.atan2(x - madeleine.x, z - madeleine.z));
    const vers = { x: Math.sin((a1 + a2) / 2), z: Math.cos((a1 + a2) / 2) };
    // Le joueur 2 m devant elle, la caméra derrière lui : elle est entre lui et le théâtre
    const joueur = { x: madeleine.x - vers.x * 2, z: madeleine.z - vers.z * 2 };
    const oeil = { x: joueur.x - vers.x * RECUL_JOUEUR, z: joueur.z - vers.z * RECUL_JOUEUR };
    for (const p of [joueur, oeil]) assert.ok(libre(p.x, p.z, RAYON, obstacles), 'pas la place de se tenir devant elle');
    const cotes = [emprise[0], emprise[3]].map(([x, z]) => Math.atan2((x - oeil.x) * vers.z - (z - oeil.z) * vers.x, (x - oeil.x) * vers.x + (z - oeil.z) * vers.z));
    const demiPortrait = Math.atan(Math.tan(0.9 / 2) * (375 / 812)); // champ vertical du jeu, téléphone debout
    for (const a of cotes) assert.ok(Math.abs(a) < demiPortrait, `bord de la façade à ${(a * 180 / Math.PI).toFixed(1)}°, écran à ${(demiPortrait * 180 / Math.PI).toFixed(1)}°`);
    const murs = indexer(terrains.obstacles.filter((o) => o.max[1] - o.min[1] > 3));
    for (let i = 0; i <= 8; i += 1) {
        const bout = { x: emprise[0][0] + ((emprise[3][0] - emprise[0][0]) * i) / 8, z: emprise[0][1] + ((emprise[3][1] - emprise[0][1]) * i) / 8 };
        const court = { x: bout.x - vers.x * 2, z: bout.z - vers.z * 2 };
        for (let t = 0; t <= 1; t += 1 / 200) {
            const p = { x: oeil.x + (court.x - oeil.x) * t, z: oeil.z + (court.z - oeil.z) * t };
            assert.ok(libre(p.x, p.z, 0.05, murs), `façade cachée en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
        }
    }
});

test('tramway : sur les rails de 1880.json, quatre arrêts, deux en Découverte ; la voiture ne touche rien, on monte et on descend à pied', { skip: absent }, () => {
    const ligne = lireVehicule(plan);
    assert.deepEqual(plan.vehicule.trace, retouches.rails.find((r) => r.id === 'tramway').trace);
    assert.deepEqual(ligne.embarcaderes.map((e) => e.id), ['quinconces', 'bourse', 'pont-de-pierre', 'saint-michel']);
    assert.deepEqual(lireVehicule(plan, { niveau: 'decouverte' }).embarcaderes.map((e) => [e.id, quartierDe(plan.quartiers, e.arrivee)]),
        [['quinconces', 'q1'], ['bourse', 'q1']], 'en Découverte : les arrêts du cœur du port');
    const { demi, emprise } = GABARITS.voiture.aTerre;
    for (const [de, a] of [['quinconces', 'saint-michel'], ['saint-michel', 'quinconces']]) {
        const tr = traversee(ligne, de, a);
        for (let s = 0; s <= tr.duree; s += 0.2) {
            const b = positionBateau(tr, s);
            for (const cote of [-emprise.demiLargeur, 0, emprise.demiLargeur]) {
                for (let avant = emprise.arriere; avant <= emprise.avant; avant += 0.7) {
                    const p = aBord(b, { cote, avant });
                    assert.ok(libre(p.x, p.z, 0.1, obstacles), `la voiture touche un obstacle en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
                }
            }
            const { pente } = assiette(b, (x, z) => sol({ x, z }), demi);
            assert.ok(Math.abs(pente) < 0.2, `pente de ${pente.toFixed(2)} en ${b.x.toFixed(0)}, ${b.z.toFixed(0)}`);
        }
    }
    // À l'arrêt, dans un sens ou dans l'autre, la voiture est un obstacle : le cocher et le voyageur qui descend sont à côté
    for (const [i, e] of ligne.embarcaderes.entries()) {
        const voisin = ligne.embarcaderes[i === 0 ? 1 : i - 1];
        const { angle } = traversee(ligne, e.id, voisin.id);
        for (const cap of [angle, angle + Math.PI]) {
            const arretee = indexer([...obstacles, toitDuBateau({ ...e.bateau, angle: cap }, emprise)]);
            assert.ok(libre(e.passeur.x, e.passeur.z, RAYON, arretee), `cocher de ${e.nom}`);
            assert.ok(libre(e.arrivee.x, e.arrivee.z, RAYON, arretee), `descente à ${e.nom}`);
        }
    }
});

test('retouches : section d’un bord, rive redessinée, hauteur des voisins, année, cale et pont de décor', { skip: absent }, () => {
    const r = python(`import retouches as r, terrain as t
carre = [[0, 0], [100, 0], [100, 100], [0, 100]]
ans = [dict(emprise=[[x, 0], [x + 4, 0], [x + 4, 4], [x, 4]], hauteur=h, annee=a) for x, h, a in ((0, 8, 1800), (10, 10, 1850), (20, 9, 1870), (30, 30, 1990), (40, 5, 1990), (500, 30, 1990), (50, 40, None))]
regle = dict(id='x', annee_min=1881, voisins=60)
eau = [[45, -100], [200, -100], [200, 200], [45, 200]]
relief = dict(x0=0, z0=0, pas=10, nx=6, nz=6, altitudes=[4] * 36)
cale = dict(id='c', de=[45, 0], a=[45, 60], recul=20)
print(json.dumps({
    'section': r.section(carre, (50, -5), (105, 50)),
    'envers': r.section(carre, (105, 50), (50, -5))[0],
    'meme': r.section(carre, (20, -5), (60, -5))[0],
    'meme_envers': r.section(carre, (60, -5), (20, -5))[0],
    'rive': r.rives_1880(carre, [dict(trace=[[100, 20], [80, 50], [100, 80]])]),
    'rive_envers': sorted(r.rives_1880(carre, [dict(trace=[[100, 80], [80, 50], [100, 20]])])),
    'remplace': [b['hauteur'] for b in r.remplacer(ans, regle, None)[0]],
    'nombre': r.remplacer(ans, regle, None)[1],
    'pente': t.poser_cales(relief, [cale], eau)['altitudes'][12:18],
    'intact': relief['altitudes'] == [4] * 36,
    'creux': t.prolonger_berges(dict(relief, nx=3, nz=1, altitudes=[0.6, 3, 0]), eau)['altitudes'],
}))`);
    assert.deepEqual(r.section[0], [[50, 0], [100, 0], [100, 50]]);
    assert.deepEqual(r.section[1], [[100, 50], [100, 100], [0, 100], [0, 0], [50, 0]]);
    assert.deepEqual(r.envers, [[100, 50], [100, 0], [50, 0]]);
    assert.deepEqual(r.meme, [[20, 0], [60, 0]]);
    assert.deepEqual(r.meme_envers, [[60, 0], [20, 0]]);
    const attendu = [[0, 0], [0, 100], [80, 50], [100, 0], [100, 20], [100, 80], [100, 100]];
    const trier = (l) => l.map((p) => p.map(Math.round)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    assert.deepEqual(trier(r.rive), attendu);
    assert.deepEqual(trier(r.rive_envers), attendu);
    // Médiane des voisins d'avant 1881 (8, 9, 10) ; ni les bas, ni les isolés, ni ceux sans année
    assert.deepEqual(r.remplace, [8, 10, 9, 9, 5, 30, 40]);
    assert.equal(r.nombre, 1);
    // À 45 m du départ, l'eau : 4 m à 25 m d'elle, 3,3 à 15 m, 1,9 à 5 m, 1,2 sur l'eau
    assert.deepEqual(r.pente, [4, 4, 4, 3.3, 1.9, 1.2]);
    assert.equal(r.intact, true);
    assert.equal(r.creux[0], 1.2, 'un sol trop bas est relevé dans la grille, comme il est affiché');
    // Le pont de décor ne relève pas le sol et n'a pas de parapet : on ne marche que sur le pont de pierre
    assert.deepEqual(ville.ponts.map((p) => p.id), ['pont-de-pierre']);
    assert.deepEqual(ville.ponts_decor.map((p) => p.id), ['passerelle']);
});

test('navires à quai (bateaux.json) : dans l’eau, au large des cales, sans se toucher', () => {
    const { amarres, voiliers, barques } = lire('../outils/ign/bordeaux/bateaux.json');
    assert.ok(amarres.length >= 12);
    const coins = ([x, z, cap, lo, la]) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => [
        x + (Math.sin(cap) * u * lo + Math.cos(cap) * v * la) / 2, z + (Math.cos(cap) * u * lo - Math.sin(cap) * v * la) / 2]);
    const dedans = (p, b) => dansPolygone(p[0], p[1], coins(b));
    for (const b of [...amarres, ...voiliers]) for (const [x, z] of coins(b)) assert.ok(dansPolygone(x, z, garonne), `à terre en ${x.toFixed(0)}, ${z.toFixed(0)}`);
    const tous = [...amarres, ...voiliers, ...barques];
    for (const a of amarres) for (const b of tous) if (a !== b) {
        assert.ok(!coins(a).some((p) => dedans(p, b)) && !coins(b).some((p) => dedans(p, a)), `collision en ${a[0]}, ${a[1]}`);
    }
});

// ---------- monuments faits à la main (#553, #554) ----------

const monument = (id) => retouches.monuments.find((m) => m.id === id);
const aire = (e) => Math.abs(e.reduce((t, [x, z], i) => t + x * e[(i + 1) % e.length][1] - e[(i + 1) % e.length][0] * z, 0)) / 2;

test('monuments de 1880 : à la place des bâtiments de l’IGN, sans en chevaucher un seul ; chaque pièce est un obstacle', { skip: absent }, () => {
    const pieces = ville.batiments.filter((b) => b.monument);
    for (const m of retouches.monuments) {
        const ids = m.pieces.map((p) => p.id);
        assert.equal(new Set(ids).size, ids.length, `${m.id} : pièces en double`);
        assert.deepEqual(pieces.filter((b) => b.monument === m.id).map((b) => b.piece).sort(), [...ids].sort(), m.id);
    }
    // Aucun bâtiment gardé sous un monument : pas de façade de l'IGN qui perce la pierre
    const gardes = ville.batiments.filter((b) => !b.monument && b.emprise.length > 2);
    for (const p of pieces) {
        const [xs, zs] = [0, 1].map((k) => p.emprise.map((c) => c[k]));
        const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
        for (const b of gardes) {
            const [bx, bz] = [0, 1].map((k) => b.emprise.map((c) => c[k]));
            if (Math.max(...bx) < x0 || Math.min(...bx) > x1 || Math.max(...bz) < z0 || Math.min(...bz) > z1) continue;
            let commun = 0;
            for (let x = x0; x < x1; x += 0.5) for (let z = z0; z < z1; z += 0.5) {
                if (dansPolygone(x, z, p.emprise) && dansPolygone(x, z, b.emprise)) commun += 0.25;
            }
            assert.ok(commun <= 1, `${p.monument}/${p.piece} : ${commun} m² sur un bâtiment gardé en ${b.emprise[0]}`);
        }
    }
    // Un point du mur arrête : façade de la Bourse, péristyle du théâtre, colonnes, octroi (on ne les traverse pas)
    for (const p of pieces) {
        const c = [0, 1].map((k) => p.emprise.reduce((t, q) => t + q[k], 0) / p.emprise.length);
        if (aire(p.emprise) > 10 && dansPolygone(c[0], c[1], p.emprise)) {
            assert.ok(!libre(c[0], c[1], RAYON, obstacles), `${p.monument}/${p.piece} se traverse`);
        }
    }
});

test('porte Cailhau : on passe dessous à pied, entre ses deux corps ; place de la Bourse et esplanade restent ouvertes', { skip: absent }, () => {
    const { centre: [cx, cz], axe: [ax, az] } = monument('porte-cailhau').repere;
    const n = Math.hypot(ax, az);
    // De la place du Palais au quai : perpendiculaire à l'axe des tours
    const [dx, dz] = [az / n, -ax / n];
    const [ville_, quai] = [-14, 14].map((t) => ({ x: cx + dx * t, z: cz + dz * t }));
    for (const [de, a] of [[ville_, quai], [quai, ville_]]) {
        const arrivee = avancer(de, { x: a.x - de.x, z: a.z - de.z }, obstacles, limites);
        assert.ok(Math.hypot(arrivee.x - a.x, arrivee.z - a.z) < 1.5, `arrêté en ${arrivee.x.toFixed(1)}, ${arrivee.z.toFixed(1)}`);
    }
    // Du quai (départ du jeu) au pied de la façade de la Bourse, du théâtre et entre les colonnes rostrales
    const depart = { x: 0, z: 0 };
    for (const [nom, x, z] of [['place de la Bourse', -90, 0], ['colonnes rostrales', -152, -483], ['théâtre', -404, -124]]) {
        assert.ok(libre(x, z, RAYON, obstacles), `${nom} : point occupé`);
        assert.ok(chemin(depart, { x, z }, { obstacles, limites, portee: PORTEE }), `${nom} : aucun chemin`);
    }
});

/** Dessine les monuments sans Blender : un atelier qui compte les faces par matière et relève les boîtes. */
const atelier = `import villes
villes.choisir('bordeaux')
import collections, importlib, math, terrain
sys.path.insert(0, ${JSON.stringify(new URL('../outils/blender/monuments/', import.meta.url).pathname)})
import ordonnance as o
d, _ = terrain.charger()
appels = collections.Counter()
for nom in ('colonne', 'statue'):
    def compter(*a, _f=getattr(o, nom), _n=nom, **k):
        appels[_n] += 1
        return _f(*a, **k)
    setattr(o, nom, compter)
class Atelier:
    def __init__(s, m, detail):
        s.monument, s.detail, s.terrain, s.relief = m, detail, terrain, d['relief']
        s.pont = next((p for p in d['ponts'] if p['id'] == m.get('pont')), None)
        s.triangles, s.matieres, s.pts, s.fautes = 0, set(), [], 0
    def rgb(s, h, f=1):
        return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)) + (1,)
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
        sol = min(a.sol(x, z) for x, z in pieces)
        loin = max(min(math.hypot(x - u, z - v) for u, v in pieces) for x, _, z in a.pts)
        res[m['id'] + ('' if detail else '-allege')] = dict(triangles=a.triangles, fautes=a.fautes, appels=dict(appels),
            inconnues=sorted(a.matieres - set(script.TEXTURES) - {'couleurs', 'paves'}), haut=max(p[1] for p in a.pts) - sol, loin=loin)
`;

test('monuments dessinés : faces valides, textures déclarées, hauteurs relevées, douze colonnes et douze statues, budget', { skip: absent }, () => {
    const r = python(`${atelier}print(json.dumps(res))`);
    assert.equal(Object.keys(r).length, 2 * retouches.monuments.length);
    let total = 0;
    for (const [id, m] of Object.entries(r)) {
        assert.equal(m.fautes, 0, `${id} : faces invalides`);
        assert.deepEqual(m.inconnues, [], `${id} : matière absente de TEXTURES`);
        if (id.endsWith('-allege')) assert.ok(m.triangles < 3000, `${id} : ${m.triangles} triangles`);
        else {
            assert.ok(m.triangles < 25000, `${id} : ${m.triangles} triangles`);
            total += m.triangles;
        }
        if (!id.startsWith('pont-de-pierre')) assert.ok(m.loin < 45, `${id} : un sommet à ${m.loin.toFixed(0)} m de son emprise`);
    }
    assert.ok(total < 105000, `${total} triangles pour les onze monuments`);
    const proche = (id, haut, ecart) => assert.ok(Math.abs(r[id].haut - haut) <= ecart, `${id} : ${r[id].haut.toFixed(1)} m de haut`);
    proche('colonnes-rostrales', 21, 1);
    proche('porte-cailhau', 36, 1.5); // 35 m, plus les épis
    proche('porte-de-bourgogne', 19.4, 0.3); // 19,3 m (IGN)
    assert.ok(Math.abs(r['porte-de-bourgogne'].haut - r['porte-de-bourgogne-allege'].haut) < 0.05, 'même silhouette de loin');
    assert.equal(r['porte-de-bourgogne'].appels.colonne, 4, 'deux paires de colonnes, côté fleuve');
    assert.deepEqual(r['grand-theatre'].appels, { colonne: 12, statue: 12 });
    assert.equal(r['colonnes-rostrales'].appels.statue, 2, 'Commerce et Navigation');
    // #554 : hauteurs publiées, au-dessus du sol le plus bas de l'emprise (dénivelé d'une place : 1 m au plus)
    proche('grosse-cloche', 40.4, 1);
    proche('fleche-saint-michel', 115, 1);
    proche('tour-pey-berland', 66.3, 1);
    proche('cathedrale-saint-andre', 81.4, 1);
    assert.ok(r['gare-d-orleans'].haut < 21, `gare : ${r['gare-d-orleans'].haut} m`);
    assert.equal(r['fleche-saint-michel'].appels.statue, 6, 'les six prélats des contreforts');
    assert.equal(r['tour-pey-berland'].appels.statue, 1, 'Notre-Dame d’Aquitaine');
});

test('Grosse Cloche : on passe dessous à pied, entre ses deux tours, dans les deux sens', { skip: absent }, () => {
    const { centre: [cx, cz], axe: [ax, az] } = monument('grosse-cloche').repere;
    const n = Math.hypot(ax, az);
    const [dx, dz] = [-az / n, ax / n]; // de la rue Saint-James au cours des Fossés
    const [nord, sud] = [-10, 12].map((t) => ({ x: cx + dx * t, z: cz + dz * t }));
    for (const [de, a] of [[nord, sud], [sud, nord]]) {
        const arrivee = avancer(de, { x: a.x - de.x, z: a.z - de.z }, obstacles, limites);
        assert.ok(Math.hypot(arrivee.x - a.x, arrivee.z - a.z) < 1.5, `arrêté en ${arrivee.x.toFixed(1)}, ${arrivee.z.toFixed(1)}`);
    }
});

test('porte de Bourgogne : plus d’immeuble à sa place, on traverse l’arche à pied dans les deux sens, la voûte n’arrête que la caméra (#829)', { skip: absent }, () => {
    assert.ok(extrait.batiments.some((b) => b.nature === 'Arc de triomphe'));
    assert.ok(!ville.batiments.some((b) => b.nature === 'Arc de triomphe'), 'l’IGN la donne encore en bâtiment ordinaire');
    const m = monument('porte-de-bourgogne');
    for (const s of m.sources) assert.ok(retouches.sources[s], s);
    const { centre: [cx, cz], axe: [ax, az] } = m.repere;
    const n = Math.hypot(ax, az);
    const [tx, tz] = [ax / n, az / n]; // le long de la façade ; (tz, -tx) : vers le fleuve
    const lieu = (u, v) => ({ x: cx + tx * u + tz * v, z: cz + tz * u - tx * v });
    for (const u of [-2.2, 0, 2.2]) for (const [de, a] of [[lieu(u, -12), lieu(u, 12)], [lieu(u, 12), lieu(u, -12)]]) {
        const arrivee = avancer(de, { x: a.x - de.x, z: a.z - de.z }, obstacles, limites);
        assert.ok(Math.hypot(arrivee.x - a.x, arrivee.z - a.z) < 0.5, `file ${u} : arrêté en ${arrivee.x.toFixed(1)}, ${arrivee.z.toFixed(1)}`);
    }
    // Pied des piles : on s'arrête contre la pierre, colonnes comprises, et l'on passe aussi de chaque côté de la porte
    for (const u of [-8, -5.7, -3.6, 3.6, 5.7, 8]) for (const v of [-2.9, 0, 3.2]) {
        const { x, z } = lieu(u, v);
        assert.ok(!libre(x, z, RAYON, obstacles), `pile traversée en ${u}, ${v}`);
    }
    for (const u of [-5.7, 5.7]) for (const v of [-4, 4.3]) assert.ok(libre(...Object.values(lieu(u, v)), RAYON, obstacles), `mur invisible en ${u}, ${v}`);
    for (const u of [-11, 11]) for (let v = -6; v <= 6; v += 0.5) assert.ok(libre(...Object.values(lieu(u, v)), RAYON, obstacles), `rue bouchée en ${u}, ${v}`);
    for (const p of [lieu(0, 0), lieu(0, -12)]) assert.ok(chemin({ x: 0, z: 0 }, p, { obstacles, limites, portee: PORTEE }), 'aucun chemin depuis le départ');

    const voutes = terrains.obstacles.filter((o) => o.nom.startsWith('voute') && Math.hypot(o.polygone[0][0] - cx, o.polygone[0][1] - cz) < 6);
    assert.equal(voutes.length, m.voutes.length);
    assert.ok(voutes.every((o) => o.min[1] > 8), 'bien plus haut qu’une tête');
    const sol = (x, z) => hauteurSol(terrains.relief, x, z);
    const { x, z } = lieu(0, 0);
    const oeil = { x, y: sol(x, z) + 1.4, z };
    const arret = (y, h) => Math.min(...obstaclesPourCamera(voutes, sol).map((o) => distanceObstacle(oeil, { x: h * tz, y, z: -h * tx }, o, 30)));
    assert.ok(arret(1, 0) > 8.5 && arret(1, 0) < 10, `à la verticale, la clé de voûte est à ${arret(1, 0)} m`);
    assert.equal(arret(Math.sin(0.24), Math.cos(0.24)), Infinity, 'la vue derrière le joueur reste libre');
});

test('monuments de #554 : on arrive à pied de la place voisine jusqu’à leur pied, dehors', { skip: absent }, () => {
    const lieu = (id) => plan.lieux.find((l) => l.id === id);
    for (const [de, nom, x, z] of [['saint-michel', 'arche de la flèche', 249, 776], ['saint-andre', 'portail nord', -674.6, 384],
        ['saint-andre', 'pied de la tour Pey-Berland', -585, 412], ['gare-d-orleans', 'portique de la gare', 554, -20], ['grosse-cloche', 'sous la Grosse Cloche', -170, 663]]) {
        assert.ok(libre(x, z, RAYON, obstacles), `${nom} : point occupé`);
        assert.ok(chemin(lieu(de), { x, z }, { obstacles, limites, portee: PORTEE }), `${nom} : aucun chemin`);
    }
});

test('silhouettes : flèche, tour et cathédrale vues de loin, dans le modèle lointain publié ; aucun nom de monument dans le moteur', () => {
    const vues = retouches.monuments.filter((m) => m.silhouette).map((m) => m.id);
    assert.deepEqual(vues, ['fleche-saint-michel', 'tour-pey-berland', 'cathedrale-saint-andre']);
    assert.equal(plan.lointain, 'modeles/bordeaux-lointain.glb');
    assert.ok(ressources[plan.lointain], 'ressource non publiée');
    assert.ok(ressources[plan.lointain].taille < 200000, `${ressources[plan.lointain].taille} octets`);
    for (const id of vues) assert.equal(monumentDeSilhouette(`lointain-${id}-couleurs`), id);
});

test('pont de pierre dessiné : dix-sept arches sous le tablier, deux pavillons d’octroi, le dessin simple s’efface', { skip: absent }, () => {
    assert.equal(pont.arches, 17);
    assert.equal(pont.monument, 'pont-de-pierre');
    assert.equal(monument(pont.monument).pont, pont.id, 'le pont et son monument se nomment l’un l’autre');
    assert.ok(ville.ponts[0].monument && ville.monuments.find((m) => m.id === 'pont-de-pierre').reparti, 'options passées à Blender');
    // Clés de voûte : sous l'arche l'intrados est haut, sur la pile il n'y a pas de vide
    const vides = python(`${atelier}
m = next(m for m in d['monuments'] if m['id'] == 'pont-de-pierre')
a = Atelier(m, True)
hauts = []
import pont_de_pierre as pp
def ajouter(matiere, couleur, sommets, faces, uvs=None):
    if matiere == 'brique' and couleur == a.rgb(pp.SOMBRE):  # sous-face des arches
        hauts.append((sum((p[0] - a.pont['de'][0]) * ux + (p[2] - a.pont['de'][1]) * uz for p in sommets) / len(sommets), max(p[1] for p in sommets)))
a.ajouter = ajouter
ux, uz = terrain.repere_pont(a.pont)[2:4]
pp.construire(a)
print(json.dumps(sorted(hauts)))`);
    // Une arche : l'intrados monte puis redescend ; on compte les sommets
    let arches = 0;
    let monte = false;
    for (let i = 1; i < vides.length; i++) {
        if (vides[i][1] > vides[i - 1][1] + 1e-6) monte = true;
        else if (monte && vides[i][1] < vides[i - 1][1] - 1e-6) {
            arches++;
            monte = false;
        }
    }
    assert.equal(arches, 17);
    for (const p of monument('pont-de-pierre').pieces) {
        for (const [x, z] of p.emprise) assert.ok(!dansPolygone(x, z, garonne), `${p.id} dans l'eau`);
    }
});

/* ---- Carte, plaques, voyage rapide et quartiers à ouvrir (#556) ---- */

const { plaques } = lire('../src/scenes/bordeaux/plaques.json');
const missions = [{ id: 'm1', titre: 'Première' }, { id: 'm2', titre: 'Deuxième' }, { id: 'm3', titre: 'Troisième' }];
const quartiers = lireQuartiers(plan);
const fermesApres = (n) => quartiersFermes(quartiers, { missions, reussies: missions.slice(0, n).map((m) => m.id), depart: plan.depart });

test('Bordeaux, carte : aux limites de la scène, image déclarée, source citée ; lieux uniques, dans leur quartier, le départ découvert', () => {
    const carte = lireCarte(plan);
    for (const k of ['minX', 'maxX', 'minZ', 'maxZ']) assert.equal(carte[k], limites[k]);
    assert.match(carte.source, /IGN.*Etalab/);
    assert.ok(ressources[carte.image], 'image déclarée dans le manifeste');
    const lieux = lireLieux(plan);
    assert.equal(lieux.length, plan.lieux.length);
    assert.ok(lieux.length <= MAX_LIEUX);
    const nommes = lieuxDeLaCarte(plan, lireVehicule(plan));
    assert.equal(nommes.length, plan.lieux.length + plan.reperes.length + 4, 'aucun identifiant en double');
    for (const l of nommes) {
        assert.ok(l.x > limites.minX && l.x < limites.maxX && l.z > limites.minZ && l.z < limites.maxZ, l.nom);
    }
    assert.deepEqual([...new Set(lieux.map((l) => quartierDe(quartiers, l)))].sort(), ['q1', 'q2', 'q3', 'q4', 'q5']);
    assert.deepEqual(lieuxDecouverts(lieux, plan.depart), ['bourse']);
    for (const [i, a] of lieux.entries()) for (const b of lieux.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 2 * RAYON_DECOUVERTE, `${a.nom} et ${b.nom}`);
});

test('Bordeaux, voyage rapide : chaque lieu est libre et à terre, hors des rails', { skip: absent }, () => {
    const rails = lireVehicule(plan).trace;
    for (const l of plan.lieux) {
        assert.ok(libre(l.x, l.z, 1, obstacles), `${l.nom} encombré`);
        assert.ok(dansPolygone(l.x, l.z, decoupage.contour) && !dansPolygone(l.x, l.z, garonne), l.nom);
        assert.ok(projeterSurTrace(rails, l).ecart > 3, `${l.nom} sur les rails`);
    }
});

test('Bordeaux, quartiers : les Chartrons ouverts dès l’arrivée (#745), Saint-Michel, La Bastide et Saint-André ensemble après deux missions', () => {
    assert.deepEqual(fermesApres(0).map((f) => [f.id, f.mission.id]), [['q3', 'm2'], ['q4', 'm2'], ['q5', 'm2']]);
    assert.deepEqual(fermesApres(1).map((f) => f.id), ['q3', 'q4', 'q5']);
    assert.deepEqual(fermesApres(2), []);
    // Voyage rapide : même découvert, un lieu d'un quartier fermé reste refusé
    const permis = (n) => destinationsRapides({
        lieux: lireLieux(plan), quartiers, fermes: fermesApres(n), decouverts: plan.lieux.map((l) => l.id), position: plan.depart,
    }).filter(voyageRapidePermis).map((l) => quartierDe(quartiers, l));
    assert.deepEqual([...new Set(permis(0))].sort(), ['q1', 'q2']);
    assert.deepEqual([...new Set(permis(1))].sort(), ['q1', 'q2']);
    assert.equal(permis(2).length, plan.lieux.length - 1);
    // Carte : seuls les lieux des quartiers ouverts sont nommés, le nom d'un quartier fermé s'écrit à leur place
    const nommes = (n) => lieuxANommer(lieuxDeLaCarte(plan), fermesApres(n).map((f) => quartiers.find((q) => q.id === f.id)));
    assert.ok(nommes(0).length > 0 && nommes(0).every((l) => ['q1', 'q2'].includes(quartierDe(quartiers, l))));
    assert.equal(nommes(2).length, plan.lieux.length + plan.reperes.length);
    // Tramway : ses arrêts du sud ne s'atteignent qu'une fois Saint-Michel ouvert
    const ligne = lireVehicule(plan);
    const atteints = (n) => destinationsDepuis(ligne, 'bourse', { quartiers, fermes: fermesApres(n) }).filter((d) => !d.ferme).length;
    assert.deepEqual([atteints(0), atteints(1), atteints(2)], [1, 1, 3]);
});

test('Bordeaux, marché des Capucins : place ouverte, huit étals légers le long d’une allée où l’on marche (#557)', { skip: absent }, () => {
    const etals = lire('../outils/ign/bordeaux/marche.json').filter((o) => o.nom.startsWith('capucins-etal-'));
    assert.equal(etals.length, 8);
    for (const e of etals) assert.ok(!libre((e.min[0] + e.max[0]) / 2, (e.min[2] + e.max[2]) / 2, RAYON, obstacles), `${e.nom} se traverse`);
    // D'un bout à l'autre de l'allée, puis jusqu'au fond de la place, sans détour
    const [a, b] = [{ x: 103.6, z: 1197.7 }, { x: 132.4, z: 1206.3 }];
    assert.ok(ligneLibre([a.x, a.z], [b.x, b.z], obstacles, limites), 'allée fermée');
    assert.ok(chemin(plan.lieux.find((l) => l.id === 'capucins'), { x: 110, z: 1235 }, { obstacles, limites, portee: PORTEE }), 'place fermée');
});

test('Bordeaux, tentes et baraques des quais : à leur place, solides, hors des rails et loin de ce qui se visite ; on en fait le tour (#584)', { skip: absent }, () => {
    const poses = lire('../outils/ign/bordeaux/marche.json');
    const rails = lireVehicule(plan).trace;
    const points = [plan.depart, plan.sortie, ...plan.emplacements, ...plan.lieux, ...lireVehicule(plan).embarcaderes.flatMap((e) => [e.passeur, e.arrivee])];
    assert.ok(retouches.abris.length >= 3 && retouches.abris.length <= 4);
    for (const a of retouches.abris) {
        const pose = poses.find((o) => o.nom === a.id);
        assert.ok(pose?.polygone, `${a.id} : relancez outils/blender/bordeaux.py`);
        const [demiLong, demiLarge] = a.taille.map((t) => t / 2);
        const [c, s] = [Math.cos(a.angle), Math.sin(a.angle)];
        const autour = (u, v) => ({ x: a.x + u * c + v * s, z: a.z - u * s + v * c });
        for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            const p = autour(u * demiLong, v * demiLarge);
            assert.ok(pose.polygone.some(([x, z]) => Math.hypot(x - p.x, z - p.z) < 0.05), `${a.id} : marche.json n'est plus à jour`);
            assert.ok(!dansPolygone(p.x, p.z, garonne), `${a.id} dans l'eau`);
            assert.ok(projeterSurTrace(rails, p).ecart > 4, `${a.id} sur les rails`);
        }
        assert.ok(!libre(a.x, a.z, RAYON, obstacles), `${a.id} se traverse`);
        const loin = (p) => {
            const [dx, dz] = [p.x - a.x, p.z - a.z];
            return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - demiLong), Math.max(0, Math.abs(dx * s + dz * c) - demiLarge));
        };
        for (const p of points) assert.ok(loin(p) >= 5, `${a.id} à ${loin(p).toFixed(1)} m de ${p.id ?? p.nom ?? 'départ ou sortie'}`);
        // Aucun autre objet posé dedans ou contre (barriques, réverbères, grues, poteaux)
        for (const o of poses) {
            if (o !== pose) assert.ok(loin({ x: (o.min[0] + o.max[0]) / 2, z: (o.min[2] + o.max[2]) / 2 }) > 0.5, `${o.nom} dans ${a.id}`);
        }
        // Le tour à pied, au ras des toiles
        const tour = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([u, v]) => autour(u * (demiLong + 1.2), v * (demiLarge + 1.2)));
        for (let i = 1; i < tour.length; i++) {
            assert.ok(chemin(tour[i - 1], tour[i], { obstacles, limites, portee: PORTEE }), `${a.id} : on ne passe pas autour`);
        }
    }
});

test('Bordeaux, contenu à venir (#557) : chaque emplacement prévu est dans son quartier ; en Découverte, le cœur du port et les Chartrons (#745)', () => {
    const prevus = {
        q1: ['quinconces', 'place-de-la-comedie', 'quai-amont', 'billet-quinconces', 'arret-de-la-bourse', 'quai-de-la-douane', 'devant-la-douane'],
        q2: ['quai-des-chartrons', 'tonnellerie', 'quai-du-merrain', 'devant-la-tonnellerie'],
        q3: ['pres-du-pont', 'marche-des-capucins', 'etal-de-louise', 'grosse-cloche'],
        q5: ['pied-de-la-tour'],
    };
    for (const [q, ids] of Object.entries(prevus)) {
        for (const id of ids) assert.equal(quartierDe(quartiers, plan.emplacements.find((e) => e.id === id)), q, id);
    }
    const decouverte = planDuNiveau(plan, 'decouverte');
    assert.deepEqual(decouverte.quartiers.map((q) => q.id), ['q1', 'q2']);
    assert.ok([...prevus.q1, ...prevus.q2].every((id) => decouverte.emplacements.some((e) => e.id === id)));
    assert.ok([...prevus.q3, ...prevus.q5].every((id) => !decouverte.emplacements.some((e) => e.id === id)));
    assert.deepEqual(planDuNiveau(plan, 'explorateur').quartiers.length, 5);
});

test('Bordeaux, ligne sur la carte : du premier au dernier arrêt desservi ; en Découverte, deux arrêts seulement', () => {
    const ligne = lireVehicule(plan);
    const trait = traitDeLigne(ligne);
    const pres = (p, e) => assert.ok(Math.hypot(p.x - e.bateau.x, p.z - e.bateau.z) < 1, e.id);
    pres(trait[0], ligne.embarcaderes[0]);
    pres(trait.at(-1), ligne.embarcaderes[3]);
    const courte = lireVehicule(plan, { niveau: 'decouverte' });
    const traitCourt = traitDeLigne(courte);
    assert.ok(traitCourt.length < trait.length);
    pres(traitCourt.at(-1), courte.embarcaderes[1]);
    assert.deepEqual(lieuxDeLaCarte(plan, courte).filter((l) => l.type === 'arret').map((l) => l.id), ['arret:quinconces', 'arret:bourse']);
    // Sans ligne, ou avec un ferry (deux quais, sans tracé) : ni trait ni arrêt
    const marseille = lire('../src/scenes/marseille/plan.json');
    for (const sans of [null, lireVehicule(marseille)]) assert.deepEqual(traitDeLigne(sans), []);
    assert.deepEqual(lieuxDeLaCarte(marseille, lireVehicule(marseille)), lieuxDeLaCarte(marseille));
});

test('Bordeaux, rues de 1880 : chaque rue renommée a sa source, chaque voie d’aujourd’hui est classée une seule fois', () => {
    const { noms, absentes, provisoire } = retouches.rues;
    assert.equal(provisoire, true, 'à valider par le porteur du projet');
    const liste = (r) => [r.aujourdhui].flat();
    const simple = (s) => s.normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase();
    const sansNom = noms.filter((r) => r.nom === null);
    assert.equal(sansNom.length, 28, 'voies au nom sans doute postérieur à 1880 (#584)');
    for (const r of sansNom) assert.match(r.raison, /ancien nom non trouvé/, liste(r).join());
    assert.ok(!noms.some((r) => r.nom && /sans doute donné après 1880/.test(r.raison ?? '')), 'nom trop récent gardé');
    for (const r of noms.filter((n) => n.nom)) {
        for (const s of r.sources ?? []) assert.ok(retouches.sources[s], `${r.nom} : source inconnue ${s}`);
        if (!liste(r).some((n) => simple(n) === simple(r.nom))) {
            assert.ok(r.sources?.length && r.raison, `${r.nom} : rue renommée sans source ou sans raison`);
        }
    }
    for (const a of absentes) assert.ok(a.raison, `${liste(a)} : raison manquante`);
    const classees = [...noms, ...absentes].flatMap(liste);
    assert.equal(new Set(classees).size, classees.length, 'une voie classée deux fois');
    const { voies } = lire('../outils/ign/bordeaux/voies.json');
    assert.deepEqual(voies.map((v) => v.nom).filter((n) => !classees.includes(n)), [], 'voies oubliées');
    assert.deepEqual(classees.filter((n) => !voies.some((v) => v.nom === n)), [], 'voies inconnues');
});

test('Bordeaux, plaques : les noms de 1880, jamais ceux qui les ont remplacés ; écrites par carte.py, à terre et hors des rails', { skip: absent }, () => {
    const lus = new Set(plaques.flatMap((p) => p.noms));
    for (const nom of ['Quai de Bourgogne', 'Cours des Fossés', 'Place du Pont', 'Cours du Jardin-Public']) assert.ok(lus.has(nom), nom);
    for (const nom of lus) {
        assert.ok(retouches.rues.noms.some((r) => r.nom === nom), nom);
        assert.doesNotMatch(nom, /Victor.Hugo|Stalingrad|Jaur[èe]s|Verdun|Bir.Hakeim|Joffre|Jullian|Quai Richelieu/);
    }
    // Voies laissées sans nom (#584) : aucune plaque, mais toujours tracées sur la carte
    const simple = (s) => s.normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase();
    const tus = new Set(retouches.rues.noms.filter((r) => r.nom === null).map((r) => simple(r.aujourdhui)));
    for (const nom of lus) assert.ok(nom && !tus.has(simple(nom)), `plaque au nom trop récent : ${nom}`);
    const tracees = python(`import villes
villes.choisir('bordeaux')
import terrain
d, _ = terrain.charger()
print(json.dumps([r['aujourdhui'][0] for r in d['rues'] if r['nom'] is None and r['lignes']]))`);
    assert.equal(tracees.length, tus.size, 'voie sans nom absente de la carte');
    const [tram] = retouches.rails.filter((r) => r.ligne);
    const trace = { points: tram.trace.map(([x, z]) => ({ x, z })), cumuls: lireVehicule(plan).trace.cumuls };
    for (const p of plaques) {
        assert.ok(p.noms.length >= 2);
        assert.ok(dansPolygone(p.x, p.z, decoupage.contour), `${p.noms} hors de la scène`);
        assert.ok(projeterSurTrace(trace, p).ecart >= 1.9, `${p.noms} sur les rails`);
    }
    const refaites = python(`import villes
villes.choisir('bordeaux')
import carte, terrain
d, _ = terrain.charger()
print(json.dumps(carte.hors_des_rails(carte.visibles(carte.carrefours(d['rues']), d), d['rails'])))`);
    assert.deepEqual(refaites, plaques, 'plaques.json à refaire : python3 outils/ign/carte.py bordeaux');
});

/*
 * Vie de la ville (#558) : passants, fiacres, charrettes et bateaux sur les vrais terrains.
 */
const vie = lireVie(plan);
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

test('Bordeaux, vie de la ville : tout ce que le plan déclare est lu, dans chaque quartier ; costumes connus', () => {
    for (const cle of ['trajets', 'circuits', 'amarres', 'vapeurs', 'mouettes']) assert.equal(vie[cle].length, plan.vie[cle].length, cle);
    assert.deepEqual(new Set(vie.circuits.map((c) => c.forme)), new Set(['fiacre', 'charrette', 'gabare', 'voilier']));
    for (const q of plan.quartiers) assert.ok(vie.trajets.some((t) => quartierDe(plan.quartiers, t.points[0]) === q.id), `personne dans ${q.nom}`);
    const ligne = lireVehicule(plan);
    assert.equal(ligne.voyageurs.length, plan.vehicule.voyageurs.length);
    assert.ok(ligne.voyageurs.length >= 4 && ligne.voyageurs.length <= GABARITS.voiture.banquettes.length);
    for (const v of ligne.voyageurs) assert.match(APPARENCES[v]?.libelle ?? '', /^1880/, `${v} n'est pas en costume de 1880`);
    // Navires du lanceur : leurs noms sont ceux des nœuds des modèles
    const lanceur = readFileSync(new URL('../outils/blender/bordeaux.py', import.meta.url), 'utf8');
    for (const a of vie.amarres) assert.ok(lanceur.includes(`ajouter('${a.nom}'`), `aucun navire « ${a.nom} »`);
});

test('Bordeaux, passants : trajets libres d’obstacles, hors des rails et des circuits ; au départ, la rue est vivante sur téléphone', { skip: absent }, () => {
    const rails = lireVehicule(plan).trace;
    for (const t of vie.trajets) {
        for (let i = 1; i < t.points.length; i++) assert.ok(ligneLibre(t.points[i - 1], t.points[i], obstacles, limites), `${t.id}, segment ${i}`);
        for (let s = 0; s < t.longueur; s += 1) {
            const p = positionPassant({ depart: s, vitesse: 1 }, t, 0);
            assert.ok(projeterSurTrace(rails, p).ecart > 2, `${t.id} sur les rails en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
            assert.equal(surUnCircuit(p, 1.2)?.id, undefined, `${t.id} sur un circuit en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
        }
    }
    const gens = habitants(vie.trajets, vie.ecart);
    for (const secondes of [0, 60, 600]) {
        const pres = gens.map((p) => positionPassant(p, vie.trajets[p.trajet], secondes)).filter((p) => Math.hypot(p.x - plan.depart.x, p.z - plan.depart.z) < 130);
        assert.ok(pres.length >= FOULE.basse.passants, `${pres.length} passants à moins de 130 m du départ`);
    }
});

test('Bordeaux, fiacres et charrettes : aucun obstacle sur leur tour, pente douce, ni rails, ni arrêt, ni emplacement, ni lieu', { skip: absent }, () => {
    const rails = lireVehicule(plan).trace;
    for (const t of tours) {
        for (const p of t.points) {
            assert.ok(libre(p.x, p.z, 0.1, obstacles), `${t.id} touche un obstacle en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
            assert.ok(projeterSurTrace(rails, p).ecart > GABARITS.voiture.aTerre.emprise.demiLargeur + 0.5, `${t.id} sur les rails en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
        }
    }
    for (const c of vie.circuits.filter((x) => !FORMES_CIRCUIT[x.forme].surEau)) {
        for (let s = 0; s < c.boucle.longueur; s += 1) {
            const p = positionCircuit({ depart: s }, c, 0);
            assert.ok(Math.abs(assiette(p, (x, z) => sol({ x, z }), FORMES_CIRCUIT[c.forme].demi).pente) < 0.26, `${c.id} : pente en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
        }
    }
    for (const e of [plan.depart, plan.sortie, ...plan.emplacements, ...plan.lieux, ...plan.vehicule.arrets.flatMap((a) => [a.passeur, a.arrivee])]) {
        assert.equal(surUnCircuit(e, 1.2)?.id, undefined, `un circuit passe sur ${e.id ?? e.libelle ?? 'un arrêt'}`);
    }
});

test('Bordeaux, bateaux : en route ou amarrés, dans l’eau, au large des autres navires', { skip: absent }, () => {
    const coques = [...Object.values(lire('../outils/ign/bordeaux/bateaux.json')).flat(), ...vie.vapeurs.map((v) => [v.x, v.z, v.angle, 38, 7])];
    const dansLEau = (p, nom) => assert.ok(sol(p) <= NIVEAU_MER && dansPolygone(p.x, p.z, garonne), `${nom} à terre en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
    for (const c of vie.circuits.filter((x) => FORMES_CIRCUIT[x.forme].surEau)) {
        for (let s = 0; s < c.boucle.longueur; s += 2) {
            for (const p of pointsDeLEmprise(positionCircuit({ depart: s }, c, 0), FORMES_CIRCUIT[c.forme].emprise, 2.5)) {
                dansLEau(p, c.id);
                for (const b of coques) assert.ok(distanceCoque(p, b) > 3, `${c.id} contre un navire en ${b[0]}, ${b[1]}`);
            }
        }
    }
    const fixes = coques.slice(0, -vie.vapeurs.length);
    for (const v of vie.vapeurs) {
        for (const p of pointsDeLEmprise(v, { demiLargeur: 3.5, arriere: -19, avant: 19 }, 2)) {
            dansLEau(p, 'vapeur');
            for (const b of fixes) assert.ok(distanceCoque(p, b) > 3, `vapeur contre un navire en ${b[0]}, ${b[1]}`);
        }
    }
    // Deux circuits ne se croisent pas : leurs véhicules ne se rencontreraient jamais de la même façon
    const points = vie.circuits.map((c) => Array.from({ length: Math.floor(c.boucle.longueur / 4) }, (_, k) => positionCircuit({ depart: 4 * k }, c, 0)));
    for (let i = 0; i < points.length; i++) {
        for (let j = i + 1; j < points.length; j++) {
            assert.ok(points[i].every((p) => points[j].every((q) => Math.hypot(p.x - q.x, p.z - q.z) > 14)), `${vie.circuits[i].id} croise ${vie.circuits[j].id}`);
        }
    }
    assert.ok(vehiculesDesCircuits(vie.circuits).length > FOULE.haute.circuits, 'plus de véhicules dans la ville qu’on n’en montre');
});
