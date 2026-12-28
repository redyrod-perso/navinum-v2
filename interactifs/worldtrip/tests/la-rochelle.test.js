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
import { RAYON, libre, obstaclesAuSol } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { PORTEE } from '../src/logique/proximite.js';
import { dansPolygone, fusionnerReliefs, hauteurSol, lireTerrain } from '../src/logique/terrain.js';
import { chemin } from '../src/logique/trajet.js';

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
print(json.dumps({'bassin': b, 'rives': retouches.aretes(b), 'batiments': d['batiments']}))`);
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

test('La Rochelle : le plan a les quartiers de quartiers.json, publiés, au plus 11,67 Mo chacun ; en préparation', () => {
    assert.deepEqual(plan.quartiers.map(({ id, nom, polygone }) => ({ id, nom, polygone })),
        decoupage.quartiers.map(({ id, nom, polygone }) => ({ id, nom, polygone })));
    for (const q of plan.quartiers) {
        for (const r of [q.modele, q.allege, q.terrain]) assert.ok(ressources[r], `${r} non déclarée`);
        assert.ok(ressources[q.modele].taille <= 11.67e6, `${q.nom} : ${ressources[q.modele].taille} octets`);
    }
    assert.equal(plan.enPreparation, true);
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
    const troncs = lire('../outils/ign/la-rochelle/marche.json').filter((o) => o.nom.startsWith('arbre-')).map((o) => o.cercle);
    for (let x = -300; x < 380; x += 5) for (let z = 0; z < 400; z += 5) {
        if (!dansPolygone(x, z, decoupage.contour) || dansLaMer(x, z) || dansUneNappe(x, z)) continue;
        if (libre(x, z, RAYON, obstacles)) continue;
        assert.ok(ville.batiments.some((b) => dansPolygone(x, z, b.emprise)) || bords.some((b) => distance(x, z, b) < 1)
            || troncs.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + RAYON), `arrêté par rien en ${x}, ${z}`);
    }
});

test('chaque emplacement est à terre, atteint à pied depuis le départ', { skip: absent }, () => {
    for (const p of [...plan.emplacements, plan.sortie]) {
        assert.ok(libre(p.x, p.z, RAYON, obstacles), `${p.id ?? 'sortie'} : gêné`);
        assert.ok(chemin(depart, p, { obstacles, limites, portee: PORTEE }), `${p.id ?? 'sortie'} : aucun chemin`);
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
res['rangs'] = rangs
print(json.dumps(res))`;

test('monuments : faces valides, budget par monument détaillé, version allégée de même étendue (#719)', { skip: absent }, () => {
    const r = python(dessinMonuments);
    for (const m of retouches.monuments) for (const id of [m.id, `${m.id}-allege`]) {
        assert.equal(r[id].fautes, 0, `${id} : faces ou couleurs invalides`);
        assert.deepEqual(r[id].inconnues, [], `${id} : matière absente de TEXTURES`);
        assert.ok(r[id].triangles < (id.endsWith('-allege') ? 1500 : 12000), `${id} : ${r[id].triangles} triangles`);
    }
    for (const id of ['tour-saint-nicolas', 'tour-de-la-chaine', 'tour-de-la-lanterne', 'grosse-horloge', 'hotel-de-ville', 'hotel-fleuriau', 'hotel-de-la-bourse', 'temple', 'cathedrale']) {
        const loin = r[`${id}-allege`];
        r[id].boite.forEach((bornes, axe) => bornes.forEach((v, k) =>
            assert.ok(Math.abs(v - loin.boite[axe][k]) < 0.6, `${id}, axe ${axe} : ${v.toFixed(2)} puis ${loin.boite[axe][k].toFixed(2)}`)));
    }
    assert.deepEqual(r['tour-saint-nicolas'].hors, [], 'pied de la tour hors de ses obstacles : on marcherait dans le mur');
});

test('tour Saint-Nicolas en 1880 : 37 m, sans créneaux, corbeaux en partie tombés, penchée vers l\'est, sans échafaudage (#719)', { skip: absent }, () => {
    const r = python(dessinMonuments);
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
    const r = python(dessinMonuments);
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

/** Voûtes des terrains à moins de 40 m du premier coin des voûtes d'un monument. */
const voutesDe = (m) => {
    const [x, z] = m.voutes[0].emprise[0];
    return terrains.obstacles.filter((o) => o.nom.startsWith('voute') && Math.hypot(o.min[0] - x, o.min[2] - z) < 40);
};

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
    const r = python(dessinMonuments);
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
