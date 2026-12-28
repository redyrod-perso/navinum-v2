/*
 * Grande scène « La Rochelle vers 1880 » (#717, #718) : port vide à marée basse à côté de bassins pleins, vase, horizon sur la mer ;
 * ville de 1880 (Gabut entamé, canal Maubec, remparts au loin, bâti récent ôté ou abaissé). Les
 * terrains sont écrits ici par Python à partir de l'extrait versionné (sans Blender ni ressources hors Git), puis on y marche
 * comme dans le jeu.
 */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { distanceObstacle, obstaclesPourCamera } from '../src/logique/camera.js';
import { MAX_LIEUX } from '../src/logique/carnet.js';
import { RAYON_DECOUVERTE, destinationsRapides, lieuxDeLaCarte, lieuxDecouverts, lireCarte, lireLieux, voyageRapidePermis } from '../src/logique/carte.js';
import { RAYON, libre, obstaclesAuSol } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { quartiersHorsNiveau } from '../src/logique/niveaux.js';
import { PORTEE } from '../src/logique/proximite.js';
import { lireQuartiers, quartierDe, quartiersFermes } from '../src/logique/quartiers.js';
import { dansPolygone, fusionnerReliefs, hauteurSol, lireTerrain } from '../src/logique/terrain.js';
import { chemin } from '../src/logique/trajet.js';
import { FORMES_CIRCUIT, FOULE, OBJETS_POSTE, POSTE, habitants, lireVie, positionCircuit, positionPassant } from '../src/logique/vie.js';
import { APPARENCES } from '../src/logique/voyage.js';

const lire = (chemin_) => JSON.parse(readFileSync(new URL(chemin_, import.meta.url), 'utf8'));
const plan = lire('../src/scenes/la-rochelle/plan.json');
const decoupage = lire('../outils/ign/la-rochelle/quartiers.json');
const retouches = lire('../outils/ign/la-rochelle/1880.json');
const ressources = lire('../public/navinum.json').configSchema['x-navinum'].ressources;
const ign = new URL('../outils/ign/', import.meta.url).pathname;
const python = (script) => JSON.parse(execFileSync('python3', ['-c', `import json, sys\nsys.path.insert(0, ${JSON.stringify(ign)})\n${script}`], { encoding: 'utf8', maxBuffer: 1e8 }));

let absent = false;
let ville = null;
let terrains = null;
const dossier = mkdtempSync(path.join(tmpdir(), 'la-rochelle-'));
after(() => rmSync(dossier, { recursive: true, force: true }));
try {
    execFileSync('python3', ['--version']);
} catch {
    absent = 'python3 absent';
}
if (!absent) {
    ville = python(`import villes
villes.choisir('la-rochelle')
import retouches, terrain
d, q = terrain.charger()
terrain.ecrire_terrains(d, q, ${JSON.stringify(dossier)})
b = max(d['bassin'], key=len)
print(json.dumps({'bassin': b, 'rives': retouches.aretes(b), 'batiments': d['batiments'], 'monuments': d['monuments']}))`);
    const lus = plan.quartiers.map((q) => lireTerrain(readFileSync(path.join(dossier, path.basename(q.terrain)))));
    terrains = { relief: fusionnerReliefs(lus.map((t) => t.relief)), obstacles: lus.flatMap((t) => t.obstacles) };
}
const obstacles = terrains ? indexer(obstaclesAuSol([...terrains.obstacles, { nom: 'mer', mer: terrains.relief }])) : [];
const { limites, depart } = plan;
const dansLaMer = (x, z) => dansPolygone(x, z, ville.bassin);
const dansUneNappe = (x, z) => retouches.nappes.some((n) => dansPolygone(x, z, n.contour));

/** Partout où l'on va depuis le départ, de proche en proche (pas de 1 m) : 'x,z' → vrai. */
let atteints = null;
function promenade() {
    if (atteints) return atteints;
    atteints = new Set([`${depart.x},${depart.z}`]);
    const pile = [[depart.x, depart.z]];
    while (pile.length) {
        const [x, z] = pile.pop();
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const [a, b] = [x + dx, z + dz];
            const cle = `${a},${b}`;
            if (atteints.has(cle) || a < limites.minX + 1 || a > limites.maxX - 1 || b < limites.minZ + 1 || b > limites.maxZ - 1) continue;
            if (![0.25, 0.5, 0.75, 1].every((t) => libre(x + dx * t, z + dz * t, RAYON, obstacles))) continue;
            atteints.add(cle);
            pile.push([a, b]);
        }
    }
    return atteints;
}

test('La Rochelle : le plan a les quartiers de quartiers.json, publiés, au plus 11,67 Mo chacun ; proposée dans l\'admin (#724)', () => {
    assert.deepEqual(plan.quartiers.map(({ id, nom, polygone }) => ({ id, nom, polygone })),
        decoupage.quartiers.map(({ id, nom, polygone }) => ({ id, nom, polygone })));
    for (const q of plan.quartiers) {
        for (const r of [q.modele, q.allege, q.terrain]) assert.ok(ressources[r], `${r} non déclarée`);
        assert.ok(ressources[q.modele].taille <= 11.67e6, `${q.nom} : ${ressources[q.modele].taille} octets`);
    }
    assert.equal(plan.enPreparation, undefined);
});

test('deux hauteurs d\'eau : les bassins sont pleins, 1 à 3 m sous leur quai, bien au-dessus de la vase', { skip: absent }, () => {
    const vase = Math.max(...retouches.vases.map((v) => v.bord));
    for (const nappe of retouches.nappes) {
        assert.ok(nappe.hauteur > vase + 3, nappe.nom);
        for (const [x, z] of nappe.contour) {
            if (!dansPolygone(x, z, decoupage.contour)) continue;
            const creux = hauteurSol(terrains.relief, x, z) - nappe.hauteur;
            assert.ok(creux > 1 && creux < 3.5, `${nappe.nom}, ${x}, ${z} : ${creux.toFixed(1)} m`);
        }
        assert.ok(!nappe.contour.some(([x, z]) => dansLaMer(x, z)), `${nappe.nom} touche la mer`);
    }
});

test('on fait le tour du port sans jamais marcher sur la vase ni sur l\'eau', { skip: absent }, () => {
    for (const cle of promenade()) {
        const [x, z] = cle.split(',').map(Number);
        assert.ok(!dansLaMer(x, z), `sur la vase en ${cle}`);
        assert.ok(!dansUneNappe(x, z), `sur un bassin en ${cle}`);
    }
    // Le tour : quai Duperré, cours Richard, chantier de construction, quai Valin, passage de l'écluse, pied de Saint-Nicolas, Gabut
    for (const [x, z] of [[20, 36], [-45, 170], [-150, 330], [240, 90], [146, 194], [45, 280], [220, 300], [320, 200], [-15, -70], [160, -185]]) {
        const proche = [...promenade()].some((c) => { const [a, b] = c.split(',').map(Number); return Math.hypot(a - x, b - z) < 6; });
        assert.ok(proche, `${x}, ${z} : on n'y va pas`);
    }
});

test('aucun mur invisible : à terre, seuls arrêtent un bâtiment, le bord d\'une eau et la limite de la ville', { skip: absent }, () => {
    const bords = [...ville.rives, ...retouches.nappes.flatMap((n) => n.contour.map((a, k) => [a, n.contour[(k + 1) % n.contour.length]])),
        ...decoupage.contour.map((a, k) => [a, decoupage.contour[(k + 1) % decoupage.contour.length]]),
        ...ville.batiments.flatMap((b) => b.emprise.map((a, k) => [a, b.emprise[(k + 1) % b.emprise.length]]))];
    const distance = (x, z, [[ax, az], [bx, bz]]) => {
        const l2 = (bx - ax) ** 2 + (bz - az) ** 2;
        const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2)) : 0;
        return Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az));
    };
    const mobilier = lire('../outils/ign/la-rochelle/marche.json');
    const troncs = mobilier.filter((o) => o.cercle).map((o) => o.cercle);
    const objets = mobilier.filter((o) => o.polygone).map((o) => o.polygone.map((a, k) => [a, o.polygone[(k + 1) % o.polygone.length]]));
    for (let x = -300; x < 380; x += 5) for (let z = 0; z < 400; z += 5) {
        if (!dansPolygone(x, z, decoupage.contour) || dansLaMer(x, z) || dansUneNappe(x, z)) continue;
        if (libre(x, z, RAYON, obstacles)) continue;
        assert.ok(ville.batiments.some((b) => dansPolygone(x, z, b.emprise)) || bords.some((b) => distance(x, z, b) < 1)
            || troncs.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + RAYON)
            || objets.some((o) => dansPolygone(x, z, o.map(([a]) => a)) || o.some((cote) => distance(x, z, cote) < RAYON + 0.05)), `arrêté par rien en ${x}, ${z}`);
    }
});

test('chaque emplacement est à terre, atteint à pied depuis le départ', { skip: absent }, () => {
    for (const p of [...plan.emplacements, plan.sortie]) {
        assert.ok(libre(p.x, p.z, RAYON, obstacles), `${p.id ?? 'sortie'} : gêné`);
        // Le bassin est de l'autre côté du port : le tour à pied, plus long que le détour permis à chemin()
        assert.ok(promenade().has(`${p.x},${p.z}`), `${p.id ?? 'sortie'} : on n'y arrive pas à pied`);
    }
});

test('depuis le départ, aucun arbre du cours Richard devant la tour Saint-Nicolas (#724)', { skip: absent }, () => {
    const [xt, zt] = [27, 260];
    const arbres = lire('../outils/ign/la-rochelle/marche.json').filter((o) => /^arbre-cours-richard/.test(o.nom)).map((o) => o.cercle);
    assert.ok(arbres.length > 15, `${arbres.length} arbres`);
    const lg = Math.hypot(xt - depart.x, zt - depart.z);
    for (const { x, z } of arbres) {
        const long = ((x - depart.x) * (xt - depart.x) + (z - depart.z) * (zt - depart.z)) / lg;
        const ecart = Math.abs((x - depart.x) * (zt - depart.z) - (z - depart.z) * (xt - depart.x)) / lg;
        assert.ok(long < 0 || ecart > 3 + 12 * (long / lg), `arbre en ${x}, ${z}`);
    }
});

test('horizon : l\'eau et les terres vont plus loin que la brume (1 800 m), dans toutes les directions', { skip: absent }, () => {
    const eau = decoupage.quartiers[0].eau;
    const [alentours] = retouches.terres;
    const brume = Math.max(...Object.values(plan.brume).map(([, fin]) => fin));
    for (const [x, z] of [[depart.x, depart.z], [-300, 400], [27, 262], [340, 390], [0, -400]]) {
        for (let a = 0; a < 2 * Math.PI; a += 0.05) for (let d = 25; d < brume; d += 25) {
            const [px, pz] = [x + Math.sin(a) * d, z + Math.cos(a) * d];
            assert.ok([decoupage.contour, alentours.contour, eau, ...retouches.nappes.map((n) => n.contour)].some((p) => dansPolygone(px, pz, p)),
                `trou en ${px.toFixed(0)}, ${pz.toFixed(0)}`);
        }
    }
});

test('sans nappe, le relief et les obstacles d\'une ville ne changent pas (#717)', { skip: absent }, () => {
    const r = python(`import villes
villes.choisir('bordeaux')
import terrain
b = [[50, 50], [150, 50], [150, 150], [50, 150]]
relief = {'x0': 0, 'z0': 0, 'pas': 10, 'nx': 41, 'nz': 21, 'altitudes': [5.0] * 861}
nappe = {'contour': [[250, 50], [350, 50], [350, 150], [250, 150]], 'hauteur': 3}
def tout(nappes):
    r = terrain.prolonger_berges(relief, b, [n['contour'] for n in nappes])
    return r['altitudes'], [o for _, o in terrain.obstacles_quais({'relief': r, 'bassin': [b], **({'nappes': nappes} if nappes else {})})]
sans, avec = tout([]), tout([nappe])
print(json.dumps({'sans': sans, 'avec': avec}))`);
    const [relief, quais] = r.sans;
    const [reliefAvec, quaisAvec] = r.avec;
    assert.equal(quais.length, 4);
    assert.deepEqual(quaisAvec.slice(0, 4), quais, 'le bord de la mer reste le même');
    assert.equal(quaisAvec.length, 8);
    const en = (a, x, z) => a[(z / 10) * 41 + x / 10];
    assert.deepEqual([en(relief, 100, 100), en(relief, 300, 100)], [0, 5]);
    assert.deepEqual([en(reliefAvec, 100, 100), en(reliefAvec, 300, 100)], [0, 0], 'au milieu de la nappe : de l\'eau, comme la mer');
    assert.ok(reliefAvec.every((h, k) => h === relief[k] || (k % 41) * 10 >= 250), 'ailleurs, rien ne bouge');
});

// ---------- la ville de 1880 (#718) ----------

const atteint = (x, z, rayon = 3) => [...promenade()].some((c) => { const [a, b] = c.split(',').map(Number); return Math.hypot(a - x, b - z) < rayon; });

test('le Gabut : plus aucune maison d\'aujourd\'hui ; on passe par les brèches du rempart, pas à travers le mur', { skip: absent }, () => {
    const zone = retouches.retirer.find((r) => r.id === 'quartier-du-gabut').zone;
    for (const b of ville.batiments) {
        const [x, z] = [0, 1].map((i) => b.emprise.reduce((s, p) => s + p[i], 0) / b.emprise.length);
        assert.ok(b.retouche || !dansPolygone(x, z, zone), `bâtiment d'aujourd'hui en ${x.toFixed(0)}, ${z.toFixed(0)}`);
    }
    // De chaque côté du mur et dans une brèche, on se promène ; sur le mur, jamais
    for (const [x, z] of [[104, 268], [146, 268], [180, 262], [180, 275], [218, 280], [218, 300]]) assert.ok(atteint(x, z), `${x}, ${z} : on n'y va pas`);
    const rempart = retouches.monuments.find((m) => m.id === 'rempart-du-gabut');
    for (const { id, ligne } of rempart.murs) {
        for (const [k, a] of ligne.slice(0, -1).entries()) {
            const b = ligne[k + 1];
            const [x, z] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
            assert.ok(!libre(x, z, RAYON, obstacles), `${id} : on traverse le mur en ${x}, ${z}`);
        }
    }
});

test('le canal Maubec est ouvert : on longe ses deux quais, on en fait le tour par le port, on ne le traverse pas', { skip: absent }, () => {
    const canal = retouches.nappes.find((n) => n.id === 'canal-maubec');
    assert.ok(canal.contour.some(([x]) => x > 385), 'le canal continue au-delà de la scène');
    assert.ok(!atteint(320, -66, 6), 'on marche sur le canal');
    for (const [x, z] of [[310, -85], [310, -40], [250, 10]]) assert.ok(atteint(x, z, 6), `${x}, ${z} : on n'y va pas`);
    // Aucune fente dans les bords, d'un quai à l'autre, tant qu'on ne va pas à la tête du canal (x < 262)
    const versLautreQuai = (minX) => chemin({ x: 310, z: -85 }, { x: 310, z: -40 }, { obstacles, limites: { ...limites, minX }, portee: PORTEE });
    assert.equal(versLautreQuai(262), null, 'on traverse le canal');
});

test('aucun immeuble d\'aujourd\'hui ne dépasse la ville de 1880, daté ou non par l\'IGN', { skip: absent }, () => {
    const anciens = ville.batiments.filter((b) => b.annee && b.annee < 1881 && b.hauteur).map((b) => b.hauteur);
    const plafond = Math.max(...anciens);
    const gardes = retouches.remplacer[0].garder;
    for (const b of ville.batiments) {
        if (b.monument || b.retouche || gardes.natures.includes(b.nature) || gardes.points.some(([x, z]) => dansPolygone(x, z, b.emprise))) continue;
        assert.ok(!(b.hauteur > plafond), `${b.hauteur} m en ${b.emprise[0]}`);
        assert.ok(b.annee < 1881 || !(b.hauteur > 16), `${b.hauteur} m, ${b.annee ?? 'sans année'}, en ${b.emprise[0]}`);
    }
});

test('rails des bassins : voie libre, sur la terre', { skip: absent }, () => {
    for (const { id, trace } of retouches.rails) {
        for (const [k, a] of trace.slice(0, -1).entries()) {
            const b = trace[k + 1];
            const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2);
            for (let i = 0; i <= n; i++) {
                const [x, z] = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n];
                if (z < 398) assert.ok(libre(x, z, 1.6, obstacles), `${id} : gêné en ${x.toFixed(0)}, ${z.toFixed(0)}`);
            }
        }
    }
});

test('remparts et fossés : hors de la zone où l\'on marche ; chaque retouche a sa raison et des sources connues', () => {
    for (const t of retouches.terres.filter((x) => /^(rempart|fosse)/.test(x.id))) {
        assert.ok(!t.contour.some(([x, z]) => dansPolygone(x, z, decoupage.contour)), `${t.id} entre dans la ville`);
    }
    for (const cle of ['rives', 'nappes', 'vases', 'terres', 'relief', 'retirer', 'remplacer', 'ajouter', 'monuments', 'sols', 'arbres', 'rails']) {
        for (const r of retouches[cle]) {
            assert.ok(r.raison, `${cle} ${r.id} : sans raison`);
            assert.ok(r.sources.length && r.sources.every((s) => retouches.sources[s]), `${cle} ${r.id} : source inconnue`);
        }
    }
});

/** Dessine les monuments sans Blender, détaillés et allégés : triangles, matières, étendue, couleur moyenne des murs. */
const dessinMonuments = `import villes
villes.choisir('la-rochelle')
import importlib, math, terrain
sys.path.insert(0, ${JSON.stringify(new URL('../outils/blender/monuments/', import.meta.url).pathname)})
import pierre_usee as pu
d, _ = terrain.charger()
rangs = []
def compter(murs, y, *a, _f=pu.consoles, **k):
    n = _f(murs, y, *a, **k)
    rangs.append([n, sum(murs.u[i + 1] - murs.u[i] for i in murs.visibles) / 1.05])
    return n
pu.consoles = compter
class Atelier:
    def __init__(s, m, detail):
        s.monument, s.detail, s.triangles, s.matieres, s.pts, s.fautes = m, detail, 0, set(), [], 0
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
            s.fautes += isinstance(couleur, list) and (len(couleur) != len(face) or any(not 0 <= v <= 1 for c in couleur for v in c))
            s.fautes += matiere != 'couleurs' and s.detail and (not uvs or len(uvs[k]) != len(face))
res = {}
for m in d['monuments']:
    script = importlib.import_module(m['script'])
    for detail in (True, False):
        a = Atelier(m, detail)
        script.construire(a)
        b = [[min(p[i] for p in a.pts), max(p[i] for p in a.pts)] for i in range(3)]
        res[m['id'] + ('' if detail else '-allege')] = dict(triangles=a.triangles, fautes=a.fautes, boite=b, sol=a.sol(24, 262),
            inconnues=sorted(a.matieres - set(script.TEXTURES) - {'couleurs'}), hors=[p for p in a.pts if a.monument['id'] == 'tour-saint-nicolas' and a.sol(24, 262) < p[1] < a.sol(24, 262) + 1.5
                and not any(terrain.dans(x, z, b['emprise']) for b in d['batiments'] if b.get('monument') == m['id'] for x in (p[0] - .3, p[0] + .3) for z in (p[2] - .3, p[2] + .3))][:3])
b = next(m for m in d['monuments'] if m['id'] == 'hotel-de-la-bourse')
class Mince(Atelier):
    def ajouter(s, matiere, couleur, sommets, faces, uvs=None):
        s.pts += [[sommets[i] for i in f] for f in faces]
v = b['voutes'][0]['emprise']
bouts = [((v[i][0] + v[j][0]) / 2, (v[i][1] + v[j][1]) / 2) for i, j in ((0, 3), (1, 2))]
def coupe(face, x, z, y):
    xs, ys, zs = zip(*face)
    return min(xs) < x < max(xs) and min(ys) < y < max(ys) and min(zs) - .3 < z < max(zs) + .3 and max(zs) - min(zs) < 2 and max(ys) - min(ys) > 1
res['murs'] = []
for detail in (True, False):
    a = Mince(b, detail)
    importlib.import_module(b['script']).construire(a)
    res['murs'] += [[detail, x, z] for x, z in bouts for f in a.pts if coupe(f, x, z, a.sol(x, z) + 1.4)]
res['rangs'] = rangs
print(json.dumps(res))`;
let dessines = null;
const monumentsDessines = () => (dessines ??= python(dessinMonuments));

test('monuments : faces valides, budget par monument détaillé, version allégée de même étendue (#719)', { skip: absent }, () => {
    const r = monumentsDessines();
    for (const m of retouches.monuments) for (const id of [m.id, `${m.id}-allege`]) {
        assert.equal(r[id].fautes, 0, `${id} : faces ou couleurs invalides`);
        assert.deepEqual(r[id].inconnues, [], `${id} : matière absente de TEXTURES`);
        assert.ok(r[id].triangles < (id.endsWith('-allege') ? 1500 : 12000), `${id} : ${r[id].triangles} triangles`);
    }
    for (const id of ['tour-saint-nicolas', 'tour-de-la-chaine', 'tour-de-la-lanterne', 'grosse-horloge', 'hotel-de-ville', 'hotel-fleuriau', 'hotel-de-la-bourse', 'temple', 'cathedrale']) { // les arcades, posées au pied des maisons, n'ont pas d'étendue à elles
        const loin = r[`${id}-allege`];
        r[id].boite.forEach((bornes, axe) => bornes.forEach((v, k) =>
            assert.ok(Math.abs(v - loin.boite[axe][k]) < 0.6, `${id}, axe ${axe} : ${v.toFixed(2)} puis ${loin.boite[axe][k].toFixed(2)}`)));
    }
    assert.deepEqual(r['tour-saint-nicolas'].hors, [], 'pied de la tour hors de ses obstacles : on marcherait dans le mur');
});

test('tour Saint-Nicolas en 1880 : 37 m, sans créneaux, corbeaux en partie tombés, penchée vers l\'est, sans échafaudage (#719)', { skip: absent }, () => {
    const r = monumentsDessines();
    const [pied, sommet] = r['tour-saint-nicolas'].boite[1];
    assert.ok(sommet - 4.2 > 36 && sommet - 4.2 < 39, `${sommet} m au-dessus de la basse mer, mât compris`);
    assert.ok(pied < r['tour-saint-nicolas'].sol);
    // Dans l'ordre des monuments : corps, tour carrée, puis galerie de la Lanterne (#720)
    assert.equal(r.rangs.length, 3);
    for (const [entiers, places] of r.rangs.slice(0, 2)) assert.ok(entiers > places / 2 && entiers < places - 1, `${entiers} corbeaux entiers pour ${places.toFixed(0)} places`);
    const source = readFileSync(new URL('../outils/blender/monuments/tour_saint_nicolas.py', import.meta.url), 'utf8');
    assert.doesNotMatch(source, /f\.(creneaux|echafaudage)\(/);
    const devers = Number(source.match(/^DEVERS = ([\d.]+)/m)[1]);
    assert.ok(devers > 0.2 && devers < 0.4, 'plus de vingt centimètres, vers l\'est (x croissant)');
    const m = retouches.monuments.find((x) => x.id === 'tour-saint-nicolas');
    for (const s of m.sources) assert.ok(retouches.sources[s], s);
});

test('tours de la Chaîne et de la Lanterne en 1880 : sans toit ni créneaux, flèche haute et pointue, pas d\'arche entre les tours (#720)', { skip: absent }, () => {
    const r = monumentsDessines();
    const haut = (id) => r[id].boite[1][1] - r[id].sol;
    assert.ok(haut('tour-de-la-chaine') > 31 && haut('tour-de-la-chaine') < 34, `21 m et un mât de 11,5 m : ${haut('tour-de-la-chaine')}`);
    assert.ok(haut('tour-de-la-lanterne') > 54 && haut('tour-de-la-lanterne') < 57, `${haut('tour-de-la-lanterne')} m`);
    for (const nom of ['tour_de_la_chaine', 'tour_de_la_lanterne']) {
        const source = readFileSync(new URL(`../outils/blender/monuments/${nom}.py`, import.meta.url), 'utf8');
        assert.doesNotMatch(source, /(creneaux|echafaudage|toit_croupe|balustrade|galerie)\(a/, nom);
    }
    // L'entrée du port reste ouverte : rien de la Chaîne ne dépasse vers Saint-Nicolas
    assert.ok(r['tour-de-la-chaine'].boite[0][1] < -15 && r['tour-saint-nicolas'].boite[0][0] > 10);
    for (const m of retouches.monuments) for (const s of m.sources) assert.ok(retouches.sources[s], `${m.id} : ${s}`);
});

/** Voûtes des terrains posées sur celles d'un monument : même premier coin, au décimètre. */
const voutesDe = (m) => terrains.obstacles.filter((o) => o.nom.startsWith('voute')
    && m.voutes.some(({ emprise: [[x, z]] }) => Math.hypot(o.polygone[0][0] - x, o.polygone[0][1] - z) < 0.1));

test('Grosse Horloge : on passe sous l\'arche du port à la ville, la voûte n\'arrête que la caméra (#720)', { skip: absent }, () => {
    const m = retouches.monuments.find((x) => x.id === 'grosse-horloge');
    const [[cx, cz], [ax, az]] = [m.repere.centre, m.repere.axe];
    const lieu = (u, v) => [cx + ax * u - az * v, cz + az * u + ax * v];
    for (const u of [-2, 0, 2]) for (let v = -14; v <= 14; v += 0.25) if (u === 0 || Math.abs(v) < 6) assert.ok(libre(...lieu(u, v), RAYON, obstacles), `passage bouché en ${u}, ${v}`);
    for (const u of [-5, 5]) assert.ok(!libre(...lieu(u, 0), RAYON, obstacles), 'les piles arrêtent');
    const [ville_, port] = [lieu(0, -12), lieu(0, 12)].map((p) => p.map(Math.round));
    const vus = promenade();
    assert.ok(vus.has(port.join()) && vus.has(ville_.join()), 'les deux côtés se rejoignent à pied');

    const voutes = voutesDe(m);
    assert.equal(voutes.length, m.voutes.length);
    assert.ok(voutes.every((o) => o.min[1] > 2.5), 'plus haut qu\'une tête');
    const sol = (x, z) => hauteurSol(terrains.relief, x, z);
    const [x, z] = lieu(0, -1.7);
    const oeil = { x, y: sol(x, z) + 1.4, z };
    const arret = (y, h) => Math.min(...obstaclesPourCamera(voutes, sol).map((o) => distanceObstacle(oeil, { x: h * az, y, z: -h * ax }, o, 30)));
    assert.ok(arret(1, 0) > 4 && arret(1, 0) < 5.2, `à la verticale, la clé de voûte est à ${arret(1, 0)} m`);
    assert.equal(arret(Math.sin(0.24), Math.cos(0.24)), Infinity, 'la vue derrière le joueur reste libre');
});

const milieu = (pts) => [0, 1].map((i) => pts.reduce((t, p) => t + p[i], 0) / pts.length);
const trajetLibre = ([x0, z0], [x1, z1], quoi) => {
    const pas = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.25);
    for (let k = 0; k <= pas; k++) {
        const [x, z] = [x0 + (x1 - x0) * k / pas, z0 + (z1 - z0) * k / pas];
        assert.ok(libre(x, z, RAYON, obstacles), `${quoi} : bouché en ${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
};

test('hôtel de ville : on entre par la grande porte, on traverse la cour et on marche sous la galerie (#721)', { skip: absent }, () => {
    const m = retouches.monuments.find((x) => x.id === 'hotel-de-ville');
    const [porte, galerie] = m.voutes.map((v) => v.emprise);
    const [[ax, az], [bx, bz]] = m.repere.mur;
    const lg = Math.hypot(bx - ax, bz - az);
    const [nx, nz] = [(bz - az) / lg, -(bx - ax) / lg]; // du mur vers la cour
    const [px, pz] = milieu(porte);
    const [rue, cour] = [-6, 5].map((d) => [px + nx * d, pz + nz * d]);
    trajetLibre(rue, cour, 'porte');
    for (const d of [-5, 5]) assert.ok(!libre(px + (bx - ax) / lg * d, pz + (bz - az) / lg * d, RAYON, obstacles), 'le mur arrête de part et d\'autre');
    trajetLibre(milieu([galerie[0], galerie[3]].map((p, k) => p.map((v, i) => v + (galerie[k ? 2 : 1][i] - v) * 0.08))),
        milieu([galerie[1], galerie[2]].map((p, k) => p.map((v, i) => v + (galerie[k ? 3 : 0][i] - v) * 0.08))), 'galerie');
    const vus = promenade();
    for (const p of [rue, cour, milieu(galerie)]) assert.ok(vus.has(p.map(Math.round).join()), `${p} : hors d'atteinte à pied`);
    const voutes = voutesDe(m);
    assert.equal(voutes.length, m.voutes.length);
    assert.ok(voutes.every((o) => o.min[1] > 2.5), 'plus haut qu\'une tête');
});

test('Bourse : on marche sous les sept arcades (#721)', { skip: absent }, () => {
    const m = retouches.monuments.find((x) => x.id === 'hotel-de-la-bourse');
    const v = m.voutes[0].emprise;
    const bout = (p, q, r, s) => { const [a, b] = [milieu([p, q]), milieu([r, s])]; return a.map((c, i) => c + (b[i] - c) * 0.06); };
    trajetLibre(bout(v[0], v[3], v[1], v[2]), bout(v[1], v[2], v[0], v[3]), 'arcades');
    assert.ok(promenade().has(milieu(v).map(Math.round).join()), 'hors d\'atteinte à pied');
    assert.equal(voutesDe(m).length, 1);
});

test('monuments de la ville en 1880 : beffroi de 1878, cathédrale sans tours, Fleuriau sans rien qui annonce un musée (#721)', { skip: absent }, () => {
    const r = monumentsDessines();
    const haut = (id) => r[id].boite[1][1] - r[id].boite[1][0];
    assert.ok(haut('hotel-de-ville') > 34 && haut('hotel-de-ville') < 42, `beffroi : ${haut('hotel-de-ville')} m`);
    const lireScript = (nom) => readFileSync(new URL(`../outils/blender/monuments/${nom}.py`, import.meta.url), 'utf8');
    assert.match(lireScript('hotel_de_ville_renaissance'), /beffroi\(a/);
    assert.doesNotMatch(lireScript('hotel_de_ville_renaissance'), /(cadran|drapeau)\w*\(/);
    assert.doesNotMatch(lireScript('hotel_fleuriau'), /(enseigne|drapeau|banniere|ecriteau)\w*\(/);
    assert.doesNotMatch(lireScript('cathedrale_classique'), /def tours?\b/);
    // Porte close : on ne va pas dans la cour d'une maison habitée
    const fleuriau = retouches.monuments.find((x) => x.id === 'hotel-fleuriau');
    assert.ok(!promenade().has(fleuriau.repere.cour.map(Math.round).join()));
});

// ---------- arcades, carte, plaques et voyage rapide (#722) ----------

const galerie = (id) => ville.monuments.find((m) => m.id === id);

test('rue du Palais : on marche sous les arcades, sans sortir, de la rue Chef-de-Ville à la Bourse, sous elle, et au-delà', { skip: absent }, () => {
    const { maisons } = galerie('arcades-rue-du-palais');
    const bourse = retouches.monuments.find((m) => m.id === 'hotel-de-la-bourse').voutes[0].emprise;
    const vers = (p, q, t) => p.map((v, i) => v + (q[i] - v) * t);
    // Milieu du passage, entre les piliers (70 cm) et le mur du fond
    const axe = maisons.flatMap(({ face, fond }) => face.map((p, k) => vers(p, fond[k], 0.6)));
    axe.push(vers(bourse[0], bourse[3], 0.62), vers(bourse[1], bourse[2], 0.62));
    axe.sort((a, b) => b[1] - a[1]);
    assert.ok(axe[0][1] > -40 && axe.at(-1)[1] < -230, 'du carrefour du port à la rue Dupaty');
    axe.slice(1).forEach((p, k) => trajetLibre(axe[k], p, 'galerie'));
    const vus = promenade();
    assert.ok(axe.every(([x, z]) => vus.has(`${Math.round(x)},${Math.round(z)}`)), 'hors d\'atteinte à pied');
});

test('Bourse : aucun mur dessiné en travers de la galerie, à ses deux bouts', { skip: absent }, () => {
    assert.deepEqual(monumentsDessines().murs, []);
});

test('arcades : on entre par chaque arc, les piliers arrêtent, l\'étage est une voûte plus haute qu\'une tête', { skip: absent }, () => {
    const m = galerie('arcades-rue-du-palais');
    assert.ok(m.pieces.length > 50);
    for (const { emprise } of m.pieces) assert.ok(!libre(...milieu(emprise), RAYON, obstacles), `pilier en ${emprise[0]}`);
    let arcs = 0;
    for (const { face, fond } of m.maisons) for (let k = 0; k + 1 < face.length; k++) {
        const [p, q] = [face[k], face[k + 1]];
        const lg = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const n = Math.max(1, Math.round(lg / m.galerie.travee));
        const [nx, nz] = [-(q[1] - p[1]) / lg, (q[0] - p[0]) / lg];
        for (let i = 0; i < n; i++, arcs++) {
            const [x, z] = p.map((v, j) => v + (q[j] - v) * (i + 0.5) / n);
            trajetLibre([x + nx, z + nz], [x - nx * 1.7, z - nz * 1.7], 'arc');
        }
        const dedans = [0, 1].map((j) => (p[j] + q[j] + fond[k][j] + fond[k + 1][j]) / 4);
        const voute = voutesDe(m).find((o) => dansPolygone(...dedans, o.polygone));
        assert.ok(voute && voute.min[1] > 3 && voute.max[1] >= 8, `sans plafond en ${dedans}`);
    }
    assert.ok(arcs >= 45, `${arcs} arcs`);
});

test('autres rues à arcades : décor en creux, on n\'y entre pas, les maisons gardent leur emprise', { skip: absent }, () => {
    const creux = ville.monuments.filter((m) => m.galerie?.creux);
    assert.deepEqual(creux.map((m) => m.id), ['arcades-rue-du-palais-est', 'arcades-rue-chef-de-ville', 'arcades-rue-des-merciers']);
    for (const m of creux) {
        assert.ok(m.maisons.length > 10, m.id);
        assert.deepEqual([m.pieces, m.voutes], [[], []]);
        for (const { face, fond } of m.maisons) assert.ok(!libre(...milieu([face[0], face[1], fond[0], fond[1]]), RAYON, obstacles), `${m.id} en ${face[0]}`);
    }
});

test('galeries : une maison sans façade sur la rue, trop basse ou de l\'autre côté reste telle quelle ; rue inconnue refusée', { skip: absent }, () => {
    const r = python(`import galeries as g
voies = [{'nom': 'Rue A', 'lignes': [[[0, 0], [0, 40]]]}]
def maison(x, z, h=11, l=10):
    return {'emprise': [[x, z], [x + l, z], [x + l, z + 8], [x, z + 8]], 'hauteur': h}
regle = {'id': 'a', 'galerie': {'rue': 'Rue A', 'cotes': ['ouest'], 'profondeur': 3, 'travee': 3.5}}
cas = [maison(-15, 2), maison(5, 2), maison(-15, 12, 6), maison(-40, 22), maison(-7, 22, 11, 2)]
b, m = g.poser(cas, voies, regle)
try:
    g.poser(cas, voies, {'id': 'b', 'galerie': dict(regle['galerie'], rue='Rue B')}); refus = False
except ValueError:
    refus = True
print(json.dumps({'poses': [bool(x.get('galerie')) for x in b], 'm': m, 'sol': b[0]['galerie']['sol'], 'intactes': b[1:] == cas[1:], 'refus': refus}))`);
    assert.deepEqual(r.poses, [true, false, false, false, false]);
    assert.ok(r.intactes && r.refus);
    assert.equal(r.m.pieces.length, 3, 'deux arcs, trois piliers');
    assert.equal(Math.max(...r.sol.map(([x]) => x)), -8, 'rez-de-chaussée reculé de 3 m');
});

const quartiers = lireQuartiers(plan);

test('carte : aux limites de la scène, publiée, source citée ; au moins un lieu par quartier, le départ découvert', () => {
    const carte = lireCarte(plan);
    for (const k of ['minX', 'maxX', 'minZ', 'maxZ']) assert.equal(carte[k], limites[k]);
    assert.match(carte.source, /IGN.*Etalab/);
    assert.ok(ressources[carte.image], 'image déclarée dans le manifeste');
    const lieux = lireLieux(plan);
    assert.equal(lieux.length, plan.lieux.length);
    assert.ok(lieux.length <= MAX_LIEUX);
    assert.equal(lieuxDeLaCarte(plan).length, plan.lieux.length + plan.reperes.length, 'aucun identifiant en double');
    assert.deepEqual([...new Set(lieux.map((l) => quartierDe(quartiers, l)))].sort(), ['q1', 'q2']);
    assert.deepEqual(lieuxDecouverts(lieux, depart), ['quai-duperre'], 'la Grosse Horloge, monument, reste à découvrir');
    for (const [i, a] of lieux.entries()) for (const b of lieux.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 2 * RAYON_DECOUVERTE, `${a.nom} et ${b.nom}`);
});

test('voyage rapide : chaque lieu est libre, à terre, et on y va à pied depuis le départ', { skip: absent }, () => {
    for (const l of plan.lieux) {
        assert.ok(libre(l.x, l.z, 1, obstacles), `${l.nom} encombré`);
        assert.ok(dansPolygone(l.x, l.z, decoupage.contour) && !dansLaMer(l.x, l.z) && !dansUneNappe(l.x, l.z), l.nom);
        assert.ok(promenade().has(`${l.x},${l.z}`), `${l.nom} : on n'y arrive pas à pied`);
    }
});

test('« La ville » : absente du premier niveau, ouverte dès l\'arrivée au second, sans mission à faire', () => {
    const niveaux = [{ id: 'decouverte' }, { id: 'explorateur' }];
    assert.deepEqual(quartiersHorsNiveau(plan, 'decouverte', niveaux).map((q) => q.id), ['q2']);
    assert.deepEqual(quartiersHorsNiveau(plan, 'explorateur', niveaux), []);
    assert.deepEqual(quartiersFermes(quartiers, { missions: [{ id: 'm1' }, { id: 'm2' }], reussies: [], depart }), []);
    const permis = destinationsRapides({ lieux: lireLieux(plan), quartiers, fermes: [], decouverts: plan.lieux.map((l) => l.id), position: depart }).filter(voyageRapidePermis);
    assert.equal(permis.length, plan.lieux.length - 1);
});

// Pillow ne sert qu'à dessiner la carte : absent de la CI, comme numpy (tests/quantifier.test.js)
let sansPillow = absent;
try {
    if (!absent) execFileSync('python3', ['-c', 'import PIL'], { stdio: 'ignore' });
} catch {
    sansPillow = 'Pillow absent';
}
test('mini-carte : port vide et bassins pleins de couleurs bien différentes, comme le chenal et le quai', { skip: sansPillow }, () => {
    const r = python(`import villes
villes.choisir('la-rochelle')
import carte, os, tempfile, terrain
from PIL import Image
d, _ = terrain.charger()
with tempfile.TemporaryDirectory() as t:
    f = os.path.join(t, 'c.png')
    carte.dessiner(d, ${JSON.stringify(limites)}, f, 'PNG', 1, [])
    im = Image.open(f).convert('RGB')
    print(json.dumps([im.getpixel((x + 310, z + 440)) for x, z in [(60, 60), (230, 190), (200, 390), (330, -68), (80, 176), (10, 45)]]))`);
    const [vase, bassin, exterieur, canal, chenal, quai] = r;
    for (const eau of [exterieur, canal, chenal]) assert.deepEqual(eau, bassin);
    const ecart = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
    assert.ok(ecart(vase, bassin) > 60, `vase et eau : ${ecart(vase, bassin)}`);
    assert.ok(ecart(vase, quai) > 60, `vase et quai : ${ecart(vase, quai)}`);
});

test('rues de 1880 : chaque nom a ses sources, chaque voie d\'aujourd\'hui est classée une seule fois, aucun nom d\'après 1880', () => {
    const { noms, absentes, provisoire } = retouches.rues;
    assert.equal(provisoire, true, 'à valider par le musée');
    const liste = (r) => [r.aujourdhui].flat();
    const simple = (s) => s.normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase();
    for (const r of [...noms, ...absentes]) {
        assert.ok(r.sources.length && r.sources.every((s) => retouches.sources[s]), `${liste(r)[0]} : source`);
        if (r.nom && simple(r.nom) !== simple(liste(r)[0].replace(/^IMP /, 'Impasse '))) assert.ok(r.raison, `${r.nom} : sans raison`);
        if (!r.nom) assert.ok(r.raison, `${liste(r)[0]} : sans raison`);
    }
    const vues = [...noms, ...absentes].flatMap(liste);
    assert.equal(new Set(vues).size, vues.length, 'voie classée deux fois');
    assert.deepEqual(vues.sort(), lire('../outils/ign/la-rochelle/voies.json').voies.map((v) => v.nom).sort());
    assert.equal(noms.find((r) => r.aujourdhui === 'Cours des Dames').nom, 'Cours Richard');
    const { plaques } = lire('../src/scenes/la-rochelle/plaques.json');
    const poses = new Set(plaques.flatMap((p) => p.noms));
    assert.ok(plaques.length > 40 && poses.has('Cours Richard') && poses.has('Rue du Palais') && poses.has('Quai Duperré'));
    for (const nom of poses) assert.doesNotMatch(nom, /Dames$(?<!Rue des Dames)|Verdun|Foch|Vieljeux|Guiton|Simenon|Gabut|Thiers|Fromentin/, nom);
});

test('plaques : aucun poteau dans l\'eau, dans un mur ni sur un lieu du plan', { skip: absent }, () => {
    const { plaques } = lire('../src/scenes/la-rochelle/plaques.json');
    for (const p of plaques) {
        assert.ok(!dansLaMer(p.x, p.z) && !dansUneNappe(p.x, p.z), `${p.noms} dans l'eau`);
        assert.ok(!ville.batiments.some((b) => dansPolygone(p.x, p.z, b.emprise)), `${p.noms} dans un mur`);
        for (const l of [depart, plan.sortie, ...plan.lieux, ...plan.emplacements]) assert.ok(Math.hypot(l.x - p.x, l.z - p.z) > 1, `${p.noms} sur ${l.id ?? 'le départ'}`);
    }
    const refaites = python(`import villes
villes.choisir('la-rochelle')
import carte, terrain
d, _ = terrain.charger()
print(json.dumps(carte.hors_des_rails(carte.visibles(carte.carrefours(d['rues']), d), d['rails'])))`);
    assert.deepEqual(refaites, plaques, 'plaques.json à refaire : python3 outils/ign/carte.py la-rochelle');
});

// ---------- vie du port (#723) ----------

const vie = lireVie(plan);
const bateaux = lire('../outils/ign/la-rochelle/bateaux.json');
/** Points du bord et de l'axe d'un rectangle [x, z, cap, longueur, largeur], tous les mètres environ. */
function coque([x, z, cap, longueur, largeur]) {
    const pts = [];
    for (let u = -longueur / 2; u <= longueur / 2 + 0.01; u += longueur / Math.ceil(longueur)) for (const v of [-largeur / 2, 0, largeur / 2]) {
        pts.push([x + Math.sin(cap) * u + Math.cos(cap) * v, z + Math.cos(cap) * u - Math.sin(cap) * v]);
    }
    return pts;
}
const dansLaCoque = ([px, pz], [x, z, cap, longueur, largeur]) => {
    const [dx, dz] = [px - x, pz - z];
    return Math.abs(dx * Math.sin(cap) + dz * Math.cos(cap)) < longueur / 2 && Math.abs(dx * Math.cos(cap) - dz * Math.sin(cap)) < largeur / 2;
};
const VAPEURS = vie.vapeurs.map((v) => [v.x, v.z, v.angle, 38, 7]);

test('port à marée basse : beaucoup de bateaux couchés sur la vase, hors du chenal ; trois-mâts à flot dans les deux bassins ; personne ne se touche (#723)', { skip: absent }, () => {
    const echoues = [...bateaux.echoues, ...VAPEURS];
    assert.ok(bateaux.echoues.length >= 50, `${bateaux.echoues.length} bateaux : port triste`);
    const { chenal, largeur } = retouches.vases.find((v) => v.id === 'havre');
    const auChenal = ([x, z]) => Math.min(...chenal.slice(1).map((b, k) => {
        const a = chenal[k];
        const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2)));
        return Math.hypot(x - a[0] - t * (b[0] - a[0]), z - a[1] - t * (b[1] - a[1]));
    }));
    for (const b of echoues) for (const p of coque(b)) {
        assert.ok(dansLaMer(...p), `bateau à terre en ${p.map(Math.round)}`);
        assert.ok(auChenal(p) > largeur / 2, `bateau échoué dans le chenal en ${p.map(Math.round)}`);
    }
    for (const n of ['bassin-interieur', 'bassin-exterieur']) {
        const { contour } = retouches.nappes.find((x) => x.id === n);
        assert.ok(bateaux['trois-mats'].filter((b) => coque(b).every((p) => dansPolygone(...p, contour))).length >= 2, `${n} : pas de trois-mâts à flot`);
    }
    const tous = [...echoues, ...bateaux['trois-mats']];
    tous.forEach((a, i) => tous.forEach((b, j) => assert.ok(i === j || coque(a).every((p) => !dansLaCoque(p, b)), `bateaux ${i} et ${j} l'un dans l'autre`)));
    for (const v of vie.vapeurs) assert.ok(v.echoue && v.hauteur > 0, 'le vapeur flotterait sur la vase');
    const lanceur = readFileSync(new URL('../outils/blender/la-rochelle.py', import.meta.url), 'utf8');
    for (const a of vie.amarres) assert.ok(lanceur.includes(`lots.poser('${a.nom}'`), `aucun navire « ${a.nom} »`);
});

test('vie de la ville : tout est lu, en costume de 1880, dans chaque quartier ; le port est animé dès le départ, sur téléphone aussi (#723)', () => {
    for (const cle of ['trajets', 'circuits', 'amarres', 'vapeurs', 'mouettes', 'postes']) assert.equal(vie[cle].length, plan.vie[cle].length, cle);
    vie.postes.forEach((p, i) => assert.deepEqual([p.gens.length, p.objets.length], [plan.vie.postes[i].gens.length, plan.vie.postes[i].objets?.length ?? 0], p.id));
    for (const g of vie.postes.flatMap((p) => p.gens)) assert.match(APPARENCES[g.apparence].libelle, /^1880/);
    for (const q of plan.quartiers) assert.ok(vie.trajets.some((t) => quartierDe(plan.quartiers, t.points[0]) === q.id), `personne dans ${q.nom}`);
    const gens = habitants(vie.trajets, vie.ecart);
    for (const s of [0, 60, 600]) {
        const pres = gens.map((p) => positionPassant(p, vie.trajets[p.trajet], s)).filter((p) => Math.hypot(p.x - depart.x, p.z - depart.z) < 130);
        assert.ok(pres.length >= FOULE.basse.passants, `${pres.length} passants à moins de 130 m du départ`);
    }
});

test('passants, charrettes et groupes : sur un sol libre, hors des rails et des places utiles, sans se gêner (#723)', { skip: absent }, () => {
    const occupes = [...plan.lieux, ...plan.emplacements, plan.depart, plan.sortie];
    const auRail = ({ x, z }) => Math.min(...retouches.rails.map(({ trace: [a, b] }) => {
        const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2)));
        return Math.hypot(x - a[0] - t * (b[0] - a[0]), z - a[1] - t * (b[1] - a[1]));
    }));
    const roues = vie.circuits.flatMap((c) => {
        const { emprise } = FORMES_CIRCUIT[c.forme];
        const pts = [];
        for (let s = 0; s < c.boucle.longueur; s += 0.7) {
            const p = positionCircuit({ depart: s }, c, 0);
            for (let u = emprise.arriere; u <= emprise.avant; u += 0.75) for (const v of [-emprise.demiLargeur, 0, emprise.demiLargeur]) {
                pts.push({ id: c.id, x: p.x + Math.sin(p.angle) * u + Math.cos(p.angle) * v, z: p.z + Math.cos(p.angle) * u - Math.sin(p.angle) * v });
            }
        }
        return pts;
    });
    for (const p of roues) assert.ok(libre(p.x, p.z, 0.1, obstacles) && auRail(p) > 1, `${p.id} gêné en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
    const surLaRoute = (p, marge) => roues.find((r) => Math.hypot(r.x - p.x, r.z - p.z) < marge)?.id;
    const objets = vie.postes.flatMap((p) => [...p.gens.map((g) => ({ ...g, rayon: POSTE.rayon })), ...p.objets.map((o) => ({ ...o, rayon: OBJETS_POSTE[o.forme] }))]);
    for (const o of objets) {
        assert.ok(libre(o.x, o.z, o.rayon, obstacles), `groupe sur un obstacle en ${o.x}, ${o.z}`);
        assert.equal(surLaRoute(o, o.rayon + 0.5), undefined, `une charrette passe sur le groupe en ${o.x}, ${o.z}`);
        assert.ok(occupes.every((e) => Math.hypot(e.x - o.x, e.z - o.z) > 3), `groupe sur une place utile en ${o.x}, ${o.z}`);
        assert.ok(objets.every((a) => a === o || Math.hypot(a.x - o.x, a.z - o.z) > 0.7), `deux au même endroit en ${o.x}, ${o.z}`);
    }
    for (const e of occupes) assert.equal(surLaRoute(e, 1.2), undefined, `une charrette passe sur ${e.id ?? 'le départ'}`);
    for (const t of vie.trajets) for (let s = 0; s <= t.longueur; s += 0.5) {
        const p = positionPassant({ depart: s, vitesse: 1 }, t, 0);
        const ou = `${t.id} en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`;
        assert.ok(libre(p.x, p.z, 0.3, obstacles), `${ou} : obstacle`);
        assert.ok(auRail(p) > 2, `${ou} : sur les rails`);
        assert.equal(surLaRoute(p, 0.8), undefined, `${ou} : sur le tour d'une charrette`);
        assert.ok(objets.every((o) => Math.hypot(o.x - p.x, o.z - p.z) > o.rayon + 0.5), `${ou} : bouscule un groupe`);
    }
});

test('matin rasant, réglé pour la ville : les façades du cours Richard, l\'est et le nord des tours au soleil ; un soleil qui existe à cette latitude (#723)', () => {
    assert.equal(plan.ambiance, 'matin-rasant');
    const [x, y, z] = plan.ambiances['matin-rasant'].soleil.direction;
    const n = Math.hypot(x, y, z);
    const eclaire = (nx, nz) => -(x * nx + z * nz) / n / Math.hypot(nx, nz);
    assert.ok(eclaire(100, 53) > 0.6, 'façades du cours Richard à l\'ombre');
    assert.ok(eclaire(1, 0) > 0.6 && eclaire(0, -1) > 0.1, 'tours à contre-jour depuis le quai Duperré');
    // Déclinaison du soleil pour cette hauteur et cette direction (x : est, z : sud), à 46,16° nord : au plus 23,44°
    const rad = Math.PI / 180;
    const declinaison = Math.asin(Math.sin(46.16 * rad) * (-y / n) + Math.cos(46.16 * rad) * (z / n)) / rad;
    assert.ok(Math.abs(declinaison) <= 23.44, `soleil impossible : ${declinaison.toFixed(1)}°`);
    assert.ok(x < 0, 'soleil du soir');
});

test('deux feux d\'alignement, à leur place du plan de 1873 : tours blanches, l\'une à pans, l\'autre ronde et plus basse (#723)', { skip: absent }, () => {
    const feux = ['feu-du-quai-valin', 'feu-du-gabut'].map((id) => retouches.monuments.find((m) => m.id === id));
    assert.ok(feux.every((f) => f.sources.includes('plan-1873')));
    assert.ok(feux[0].pieces[0].hauteur > feux[1].pieces[0].hauteur);
    for (const f of feux) {
        const e = f.pieces[0].emprise;
        const [x, z] = [0, 1].map((k) => e.reduce((s, p) => s + p[k], 0) / e.length);
        assert.ok(!libre(x, z, RAYON, obstacles) && !dansLaMer(x, z), `${f.id} : on le traverse`);
    }
});
