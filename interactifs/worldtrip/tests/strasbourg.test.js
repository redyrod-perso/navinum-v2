/*
 * Grande scène « Strasbourg, mai 1880 » (#885) : l'Ill à deux hauteurs, ses quatre bras, l'écluse et les chutes des moulins, les ponts, le relief autour de
 * la ville, trajets des trois niveaux prévus. Les terrains sont écrits ici par Python à partir de l'extrait versionné (sans Blender ni ressources
 * hors Git), puis on y marche comme dans le jeu. Et l'option générique `chutes` de la chaîne des villes.
 */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { lirePlan, terrainDeMarche, trajetsDesNiveaux } from '../outils/ign/trajets.mjs';
import { directionRecul, obstaclesPourCamera, reculLibre, visee } from '../src/logique/camera.js';
import { RAYON, libre } from '../src/logique/deplacement.js';
import { cercleDuTour } from '../src/logique/drone.js';
import { indexer } from '../src/logique/grille.js';
import { passagesVers } from '../src/logique/quartiers.js';
import { dansPolygone, hauteurSol, lireTerrain } from '../src/logique/terrain.js';

const lire = (chemin_) => JSON.parse(readFileSync(new URL(chemin_, import.meta.url), 'utf8'));
const plan = lirePlan('strasbourg');
const decoupage = lire('../outils/ign/strasbourg/quartiers.json');
const retouches = lire('../outils/ign/strasbourg/1880.json');
const niveaux = lire('../outils/ign/strasbourg/niveaux.json');
const paysage = lire('../outils/ign/strasbourg/paysage.json');
const schema = lire('../public/navinum.json').configSchema;
const ign = new URL('../outils/ign/', import.meta.url).pathname;
const entete = `import json, sys\nsys.path.insert(0, ${JSON.stringify(ign)})\n`;
const python = (script) => JSON.parse(execFileSync('python3', ['-c', entete + script], { encoding: 'utf8', maxBuffer: 1e8 }));

let absent = false;
let ville = null;
let octets = null;
let terrain = null;
const dossier = mkdtempSync(path.join(tmpdir(), 'strasbourg-'));
after(() => rmSync(dossier, { recursive: true, force: true }));
try {
    execFileSync('python3', ['--version']);
} catch {
    absent = 'python3 absent';
}
if (!absent) {
    ville = python(`import villes
villes.choisir('strasbourg')
import terrain
d, q = terrain.charger()
terrain.ecrire_terrains(d, q, ${JSON.stringify(dossier)})
print(json.dumps({'bassin': max(d['bassin'], key=len), 'nappes': d['nappes'], 'batiments': d['batiments'],
    'quais': [o['polygone'] for _, o in terrain.obstacles_quais(d)],
    'tabliers': [[terrain.point_pont(p, t, v)[:2] for t, v in ((-2, -p['largeur'] / 2 - 1), (terrain.repere_pont(p)[4] + 2, -p['largeur'] / 2 - 1),
        (terrain.repere_pont(p)[4] + 2, p['largeur'] / 2 + 1), (-2, p['largeur'] / 2 + 1))] for p in d['ponts']]}))`);
    octets = plan.quartiers.map((q) => readFileSync(path.join(dossier, path.basename(q.terrain))));
    terrain = terrainDeMarche(plan, octets);
}
const { limites, depart } = plan;
const sol = (x, z) => hauteurSol(terrain.relief, x, z);
const eaux = () => [ville.bassin, ...ville.nappes.map((n) => n.contour)];
const surLEau = (x, z) => eaux().some((e) => dansPolygone(x, z, e));
const surTablier = (x, z) => ville.tabliers.some((t) => dansPolygone(x, z, t));
const cotes = (p) => p.map((a, k) => [a, p[(k + 1) % p.length]]);
const distance = (x, z, [[ax, az], [bx, bz]]) => {
    const l2 = (bx - ax) ** 2 + (bz - az) ** 2;
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2)) : 0;
    return Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az));
};
const auBord = ([x, z], eau) => Math.min(...cotes(eau).map((c) => distance(x, z, c)));
const nappe = (id) => ville.nappes.find((n) => n.id === id);

/** Partout où l'on va à pied depuis le premier départ, de proche en proche (pas de 1 m, possible dans les deux sens : on en revient toujours). */
let promenade_ = null;
function promenade() {
    if (promenade_) return promenade_;
    const vus = new Set([`${depart.x},${depart.z}`]);
    const pile = [[depart.x, depart.z]];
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
    promenade_ = vus;
    return vus;
}
const pres = (x, z, r = 3) => {
    for (let a = Math.floor(x - r); a <= x + r; a += 1) for (let b = Math.floor(z - r); b <= z + r; b += 1) if (promenade().has(`${a},${b}`)) return true;
    return false;
};

test('Strasbourg : les quartiers de quartiers.json, publiés, au plus 5 Mo en détail et 2,5 Mo en allégé ; en préparation, jamais proposée dans l\'admin', () => {
    assert.deepEqual(plan.quartiers.map(({ id, nom, polygone }) => ({ id, nom, polygone })),
        decoupage.quartiers.map(({ id, nom, polygone }) => ({ id, nom, polygone })));
    const { ressources } = schema['x-navinum'];
    for (const q of plan.quartiers) {
        for (const r of [q.modele, q.allege, q.terrain]) assert.ok(ressources[r], `${r} non déclarée`);
        assert.ok(ressources[q.modele].taille <= 5e6, `${q.nom} : ${ressources[q.modele].taille} octets`);
        assert.ok(ressources[q.allege].taille <= 2.5e6, `${q.nom}, allégé : ${ressources[q.allege].taille} octets`);
    }
    assert.equal(plan.enPreparation, true);
    assert.ok(!schema.properties.destinations.items.properties.scene.enum.includes('strasbourg'));
});

test('deux plans d\'eau : 137,55 m en amont, 136,1 m en aval ; quatre bras en haut, et l\'eau basse après les moulins', { skip: absent }, () => {
    const aval = python(`import villes\nprint(json.dumps(villes.VILLES['strasbourg']['niveau_eau']))`);
    assert.equal(aval, 136.1);
    for (const n of retouches.nappes) assert.ok(Math.abs(aval + n.hauteur - 137.55) < 1e-6, n.id);
    const bras = { 'canal de navigation': [-720, 52], 'canal Spitz': [-700, 95], 'canal Düntz': [-700, 142], 'canal Zorn': [-700, 195] };
    for (const [nom, p] of Object.entries(bras)) {
        assert.ok(dansPolygone(...p, nappe('amont').contour), nom);
        assert.ok(!dansPolygone(...p, ville.bassin), nom);
    }
    // Entre deux bras, de la terre ; le sas et l'eau qui longe le quai nord, sous les portes et le déversoir, sont à la hauteur d'aval
    for (const p of [[-720, 78], [-700, 120], [-700, 165]]) assert.ok(!surLEau(...p), `${p} : une île`);
    for (const p of [[-590, 107], [-580, 104], [-590, 140], [-200, 340]]) {
        assert.ok(dansPolygone(...p, ville.bassin) && !dansPolygone(...p, nappe('amont').contour), `${p} : eau d'aval`);
    }
    // Le fossé des tanneurs est comblé : sa rue est à sec sur toute sa longueur
    const rue = lire('../outils/ign/strasbourg/voies.json').voies.find((v) => v.nom === 'Rue du Fossé des Tanneurs');
    assert.ok(rue);
    for (const [x, z] of rue.lignes.flat()) assert.ok(!surLEau(x, z), `fossé en eau en ${x}, ${z}`);
});

test('chaque chute est au bord des deux eaux (ou sort d\'un mur) ; aucun mur de quai en travers des portes et du déversoir', { skip: absent }, () => {
    assert.deepEqual(retouches.chutes.map((c) => c.forme), ['portes', 'deversoir', 'vanne', 'vanne', 'vanne']);
    for (const c of retouches.chutes) {
        assert.ok(c.raison && c.provisoire && c.sources.every((s) => retouches.sources[s]), c.id);
        const milieu = [(c.de[0] + c.a[0]) / 2, (c.de[1] + c.a[1]) / 2];
        for (const p of [c.de, milieu, c.a]) assert.ok(auBord(p, ville.bassin) < 0.1, `${c.id} : loin de l'eau d'aval`);
        const ouverte = c.forme !== 'vanne';
        assert.equal(auBord(milieu, nappe(c.nappe).contour) < 0.1, ouverte, c.id);
        if (ouverte) assert.ok(!ville.quais.some((q) => dansPolygone(...milieu, q)), `${c.id} : un mur de quai en travers`);
    }
});

test('chutes, option générique : les deux bouts s\'ajoutent à la rive ; une chute loin de l\'eau arrête la construction', { skip: absent }, () => {
    const script = (de, a) => `${entete}import retouches
print(json.dumps(retouches.ouvrir([(0, 0), (20, 0), (20, 10), (0, 10)], {'id': 'essai', 'de': ${JSON.stringify(de)}, 'a': ${JSON.stringify(a)}})))`;
    const bord = spawnSync('python3', ['-c', script([5, 0], [9, 0.2])], { encoding: 'utf8' });
    assert.deepEqual(JSON.parse(bord.stdout), [[0, 0], [5, 0], [9, 0.2], [20, 0], [20, 10], [0, 10]]);
    const loin = spawnSync('python3', ['-c', script([5, 4], [9, 4])], { encoding: 'utf8' });
    assert.notEqual(loin.status, 0);
    assert.match(loin.stderr, /essai : \[5, 4\] n'est pas au bord de l'eau/);
    // Sans chute, rien ne change : les bords d'une nappe ordinaire gardent tous leur mur
    assert.equal(python('import terrain\nprint(json.dumps(terrain.sur_une_chute({}, (0, 0), (1, 0))))'), false);
});

test('on ne marche jamais sur l\'eau, ni en haut ni en bas ; on passe les onze ponts ; chaque lieu s\'atteint', { skip: absent }, () => {
    assert.ok(promenade().size > 150000, `${promenade().size} m² seulement`);
    for (const cle of promenade()) {
        const [x, z] = cle.split(',').map(Number);
        assert.ok(!surLEau(x, z) || surTablier(x, z), `sur l'eau en ${cle}`);
    }
    assert.equal(retouches.ponts.filter((p) => !p.decor).length, 11);
    for (const p of retouches.ponts) {
        assert.equal(pres((p.de[0] + p.a[0]) / 2, (p.de[1] + p.a[1]) / 2), !p.decor, p.id);
        assert.ok(p.raison && p.provisoire && p.sources.every((s) => retouches.sources[s]), p.id);
    }
    for (const e of [...plan.emplacements, ...plan.lieux, plan.sortie]) assert.ok(pres(e.x, e.z, 1.5), e.id ?? 'sortie');
});

test('aucun mur invisible : seuls arrêtent un bâtiment, le bord de l\'eau, un parapet et la limite de la ville', { skip: absent }, () => {
    const bords = [...eaux().flatMap(cotes), ...cotes(decoupage.contour), ...ville.batiments.flatMap((b) => cotes(b.emprise)), ...ville.tabliers.flatMap(cotes)];
    for (let x = limites.minX; x < limites.maxX; x += 5) for (let z = limites.minZ; z < limites.maxZ; z += 5) {
        if (!dansPolygone(x, z, decoupage.contour) || surLEau(x, z) || libre(x, z, RAYON, terrain.obstacles)) continue;
        assert.ok(ville.batiments.some((b) => dansPolygone(x, z, b.emprise)) || bords.some((b) => distance(x, z, b) < 1.6), `arrêté par rien en ${x}, ${z}`);
    }
});

test('les pentes se montent sans saccade : aucune marche de plus de 25 cm par demi-mètre sur les trajets', { skip: absent }, () => {
    for (const { id, points } of trajetsDesNiveaux(niveaux, plan, terrain)) {
        for (let i = 1; i < points.length; i += 1) {
            const [a, b] = [points[i - 1], points[i]];
            const lg = Math.hypot(b.x - a.x, b.z - a.z);
            if (lg > 4) continue; // début d'un autre tronçon
            const n = Math.max(1, Math.ceil(lg / 0.5));
            for (let k = 0; k < n; k += 1) {
                const [h0, h1] = [k, k + 1].map((m) => sol(a.x + ((b.x - a.x) * m) / n, a.z + ((b.z - a.z) * m) / n));
                assert.ok(Math.abs(h1 - h0) < 0.25, `${id} : ${Math.abs(h1 - h0).toFixed(2)} m en ${a.x.toFixed(0)}, ${a.z.toFixed(0)}`);
            }
        }
    }
});

test('trajets des trois niveaux : jamais plus de 100 m sur ses pas, rien des niveaux d\'avant, quartiers ouverts, durées proches', { skip: absent }, () => {
    const res = trajetsDesNiveaux(niveaux, plan, terrain);
    assert.deepEqual(res.map((r) => r.id), ['decouverte', 'explorateur', 'troisieme']);
    for (const r of res) {
        assert.ok(r.retour <= 100, `${r.id} : retour de ${r.retour} m`);
        assert.ok(r.dejaAvant < 0.06, `${r.id} : ${r.dejaAvant}`);
        assert.ok(r.minutes >= 12 && r.minutes <= 18, `${r.id} : ${r.minutes.toFixed(1)} min`);
        const ouverts = plan.quartiers.filter((q) => !q.niveaux || q.niveaux.includes(r.id));
        for (const p of r.points) assert.ok(ouverts.some((q) => dansPolygone(p.x, p.z, q.polygone)), `${r.id} : quartier fermé en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
    }
    const minutes = res.map((r) => r.minutes);
    assert.ok(Math.max(...minutes) - Math.min(...minutes) < 3, minutes.join(' '));
});

test('barrières des quartiers fermés : dans les rues et sur les ponts, jamais au milieu de la rivière', { skip: absent }, () => {
    for (const fermes of [['q2', 'q3'], ['q3']].map((l) => l.map((id) => ({ id })))) {
        for (const { id } of fermes) {
            const passages = passagesVers(plan.quartiers, id, fermes, terrain);
            for (const p of passages) assert.ok(!surLEau(p.x, p.z) || surTablier(p.x, p.z), `${id} : barrière sur l'eau en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
        }
    }
});

test('trois départs dégagés, tour de drone compris ; ceux du plan sont ceux de niveaux.json', { skip: absent }, () => {
    const [un, ...autres] = niveaux.niveaux;
    assert.deepEqual(un.depart, depart);
    assert.deepEqual(plan.niveaux.map(({ id, depart: d }) => ({ id, depart: d })), autres.map(({ id, depart: d }) => ({ id, depart: d })));
    const obstacles = indexer(obstaclesPourCamera(octets.flatMap((o) => lireTerrain(o).obstacles), sol));
    for (const { id, depart: d } of niveaux.niveaux) {
        assert.ok(libre(d.x, d.z, 1.2, terrain.obstacles), `${id} : gêné`);
        const joueur = { ...d, y: sol(d.x, d.z) };
        const cercle = cercleDuTour(joueur, obstacles, { sol });
        assert.ok(cercle.distance >= 7, `${id} : ${JSON.stringify(cercle)}`);
        for (let a = 0; a < 2 * Math.PI; a += 0.05) {
            const dir = directionRecul({ lacet: d.angle + a, tangage: cercle.tangage });
            assert.ok(reculLibre(visee(joueur), dir, cercle.distance, obstacles) > cercle.distance - 0.6, `${id} : mur à ${a.toFixed(2)} rad`);
        }
    }
});

test('paysage : la plaine va plus loin que la brume dans toutes les directions', () => {
    const brume = Math.max(...Object.values(plan.brume).map(([, fin]) => fin));
    const [x1, z1] = [paysage.x0 + (paysage.nx - 1) * paysage.pas, paysage.z0 + (paysage.nz - 1) * paysage.pas];
    assert.equal(paysage.altitudes.length, paysage.nx * paysage.nz);
    for (const [x, z] of decoupage.contour) {
        assert.ok(x - paysage.x0 >= brume && x1 - x >= brume && z - paysage.z0 >= brume && z1 - z >= brume, `${x}, ${z}`);
    }
});

test('soleil de fin de matinée : possible à cette latitude en mai', () => {
    const { direction } = plan.ambiances[plan.ambiance].soleil;
    const hauteur = Math.asin(-direction[1] / Math.hypot(...direction));
    const azimut = Math.atan2(-direction[0], direction[2]); // depuis le nord, vers l'est
    const latitude = (48.58 * Math.PI) / 180;
    const declinaison = (Math.asin(Math.sin(latitude) * Math.sin(hauteur) + Math.cos(latitude) * Math.cos(hauteur) * Math.cos(azimut)) * 180) / Math.PI;
    assert.ok(declinaison > 15 && declinaison < 22, `${declinaison}`); // du 1er au 31 mai
});

// ---------- la ville de 1880 (#886) ----------

test('retraits et ajouts datés : plus d\'église de 1882 ni de 1905, la maison de la Craie face à l\'écluse, rien de récent sur les îles', { skip: absent }, () => {
    for (const cle of ['retirer', 'remplacer', 'aspects', 'ajouter', 'flottants', 'ponts']) {
        assert.ok(retouches[cle].length, cle);
        for (const r of retouches[cle]) assert.ok(r.raison && r.sources.every((s) => retouches.sources[s]), `${cle} : ${r.id}`);
    }
    const ici = (x, z) => ville.batiments.filter((b) => dansPolygone(x, z, b.emprise));
    assert.deepEqual(ici(-598, 38).map((b) => b.retouche), ['maison-de-la-craie']);
    assert.ok(!ville.batiments.some((b) => b.nature === 'Eglise' && dansPolygone(...b.emprise[0], [[-620, 10], [-570, 10], [-570, 60], [-620, 60]])));
    assert.deepEqual(ici(-553, 206).map((b) => b.retouche), ['ilot-du-pont-saint-martin']);
    assert.equal(ici(-838, 138).length + ici(-675, 100).length, 0);
    // Une rue d'au moins 3 m reste ouverte autour de la maison, et elle ne mord pas sur l'eau
    const craie = retouches.ajouter[0].emprise;
    for (const [x, z] of craie) assert.ok(!surLEau(x, z) && eaux().every((e) => auBord([x, z], e) > 3), `${x}, ${z}`);
    assert.ok(Math.max(...ville.batiments.filter((b) => b.remplace).map((b) => b.hauteur)) < 25);
});

test('pont-levis baissé et praticable, portique et bras dans la longueur du pont ; une seule arche au pont du Corbeau', { skip: absent }, () => {
    const pont = (id) => retouches.ponts.find((p) => p.id === id);
    const levis = pont('pont-du-faisan');
    const lg = Math.hypot(levis.a[0] - levis.de[0], levis.a[1] - levis.de[1]);
    assert.equal(levis.style, 'levis');
    assert.ok(levis.ferme === undefined && !levis.decor);
    assert.ok(levis.contrepoids < levis.portique && levis.portique + levis.volee < lg, 'bras hors du pont');
    assert.deepEqual([pont('pont-du-corbeau').style, pont('pont-du-corbeau').arches], ['fer', 1]);
    assert.ok(!retouches.ponts.some((p) => /matthis|abreuvoir/i.test(p.id)));
});

test('les bains flottent tout entiers sur l\'eau, loin des ponts', { skip: absent }, () => {
    for (const { id, x, z, angle, taille: [long, large] } of retouches.flottants) {
        const [s, c] = [Math.sin(angle), Math.cos(angle)];
        for (const u of [-0.5, -0.25, 0, 0.25, 0.5]) for (const w of [-0.5, 0, 0.5]) {
            const p = [x + s * u * long + c * w * large, z + c * u * long - s * w * large];
            assert.ok(surLEau(...p) && !surTablier(...p), `${id} : ${p.map(Math.round)}`);
        }
    }
});

test('grands combles : ailes sans perte ni recouvrement, murs montés jusqu\'au toit, une façade à bois sur deux', { skip: absent }, () => {
    const r = python(`sys.path[:0] = [${JSON.stringify(new URL('../outils/blender/', import.meta.url).pathname)}, ${JSON.stringify(new URL('../outils/blender/monuments/', import.meta.url).pathname)}]
import types, villes
villes.choisir('strasbourg')
import immeubles_combles as ic, immeubles_zinc as iz, terrain
L = [(0, 0), (0, 20), (8, 20), (8, 8), (24, 8), (24, 0)]
L = L if ic.aire(L) < 0 else L[::-1]
v = types.SimpleNamespace(VILLE=villes.courante())
ecarts, creux, styles = [], [], []
for b in terrain.charger()[0]['batiments']:
    p = iz.contour_simple(b['emprise'], 0.45) if len(b['emprise']) >= 3 else None
    if not p: continue
    ailes = ic.ailes(p)
    ecarts.append(abs(sum(ic.aire(a) for a in ailes) - ic.aire(p)))
    cx, cz = terrain.centre(p)
    styles.append(ic.sorte(v, int(abs(cx * 7.3 + cz * 3.1))))
    for a in ailes:
        c = ic.comble(a, lambda p, q: True, 1, 12)
        surfaces = sum(abs(ic.aire(q)) for s0, s1 in c.bandes() for q in [ic.couper(ic.couper(a, lambda p: c.s(p) - s0), lambda p: s1 - c.s(p))] if len(q) > 2)
        ecarts.append(abs(surfaces + ic.aire(a)))
        creux.append(min(c.h(p) for p in a))
print(json.dumps({'L': [round(-ic.aire(a)) for a in ic.ailes(L)], 'ecart': max(ecarts), 'creux': min(creux), 'bois': styles.count('bois') / len(styles)}))`);
    assert.equal(r.L.length, 2);
    assert.equal(r.L.reduce((a, b) => a + b), 288);
    assert.ok(r.ecart < 0.5, `un toit ne couvre pas sa maison : ${r.ecart} m²`);
    assert.ok(r.creux >= 0);
    assert.ok(r.bois > 0.42 && r.bois < 0.58, `${r.bois}`);
});

test('aucun nom de ville dans les scripts communs ajoutés', () => {
    for (const f of ['immeubles_combles.py', 'pont_levis.py']) {
        assert.doesNotMatch(readFileSync(new URL(`../outils/blender/${f}`, import.meta.url), 'utf8'), /strasbourg|lyon|paris/i, f);
    }
});
