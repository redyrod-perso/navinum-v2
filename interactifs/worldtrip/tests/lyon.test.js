/*
 * Grande scène « Lyon, décembre 1880 » (#859) : la Saône entre ses murs de quai, deux bas-ports, les ponts, le pied de Fourvière et le relief autour
 * de la ville, trajets des trois niveaux prévus. Les terrains sont écrits ici par Python à partir de l'extrait versionné (sans Blender ni
 * ressources hors Git), puis on y marche comme dans le jeu.
 */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { lirePlan, terrainDeMarche, trajetsDesNiveaux } from '../outils/ign/trajets.mjs';
import { directionRecul, obstaclesPourCamera, reculLibre, visee } from '../src/logique/camera.js';
import { dansCouloir } from '../src/logique/couloirs.js';
import { RAYON, libre } from '../src/logique/deplacement.js';
import { cercleDuTour } from '../src/logique/drone.js';
import { indexer } from '../src/logique/grille.js';
import { lireVehicule } from '../src/logique/ferry.js';
import { lireLueurs } from '../src/logique/lueurs.js';
import { FORMES_CIRCUIT, lireVie, positionCircuit } from '../src/logique/vie.js';
import { dansPolygone, hauteurSol, lireTerrain } from '../src/logique/terrain.js';
import { chemin } from '../src/logique/trajet.js';

const lire = (chemin_) => JSON.parse(readFileSync(new URL(chemin_, import.meta.url), 'utf8'));
const plan = lirePlan('lyon');
const decoupage = lire('../outils/ign/lyon/quartiers.json');
const retouches = lire('../outils/ign/lyon/1880.json');
const niveaux = lire('../outils/ign/lyon/niveaux.json');
const paysage = lire('../outils/ign/lyon/paysage.json');
const schema = lire('../public/navinum.json').configSchema;
const ign = new URL('../outils/ign/', import.meta.url).pathname;
const python = (script) => JSON.parse(execFileSync('python3', ['-c', `import json, sys\nsys.path.insert(0, ${JSON.stringify(ign)})\n${script}`], { encoding: 'utf8', maxBuffer: 1e8 }));

let absent = false;
let ville = null;
let octets = null;
let terrain = null;
const dossier = mkdtempSync(path.join(tmpdir(), 'lyon-'));
after(() => rmSync(dossier, { recursive: true, force: true }));
try {
    execFileSync('python3', ['--version']);
} catch {
    absent = 'python3 absent';
}
if (!absent) {
    ville = python(`import villes
villes.choisir('lyon')
import terrain
d, q = terrain.charger()
terrain.ecrire_terrains(d, q, ${JSON.stringify(dossier)})
print(json.dumps({'bassin': max(d['bassin'], key=len), 'batiments': d['batiments'], 'rues': d['rues'],
    'tabliers': [[terrain.point_pont(p, t, v)[:2] for t, v in ((-2, -p['largeur'] / 2 - 1), (terrain.repere_pont(p)[4] + 2, -p['largeur'] / 2 - 1),
        (terrain.repere_pont(p)[4] + 2, p['largeur'] / 2 + 1), (-2, p['largeur'] / 2 + 1))] for p in d['ponts'] + d['ports']]}))`);
    octets = plan.quartiers.map((q) => readFileSync(path.join(dossier, path.basename(q.terrain))));
    terrain = terrainDeMarche(plan, octets);
}
const { limites, depart } = plan;
const sol = (x, z) => hauteurSol(terrain.relief, x, z);
const surTablier = (x, z) => ville.tabliers.some((t) => dansPolygone(x, z, t));
const cotes = (p) => p.map((a, k) => [a, p[(k + 1) % p.length]]);
const distance = (x, z, [[ax, az], [bx, bz]]) => {
    const l2 = (bx - ax) ** 2 + (bz - az) ** 2;
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2)) : 0;
    return Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az));
};

/** Partout où l'on va à pied depuis le premier départ, de proche en proche (pas de 1 m). */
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

test('Lyon : les quartiers de quartiers.json, publiés, au plus 5 Mo en détail et 2,5 Mo en allégé ; proposée dans l\'admin (#868)', () => {
    assert.deepEqual(plan.quartiers.map(({ id, nom, polygone }) => ({ id, nom, polygone })),
        decoupage.quartiers.map(({ id, nom, polygone }) => ({ id, nom, polygone })));
    const { ressources } = schema['x-navinum'];
    for (const q of plan.quartiers) {
        for (const r of [q.modele, q.allege, q.terrain]) assert.ok(ressources[r], `${r} non déclarée`);
        assert.ok(ressources[q.modele].taille <= 5e6, `${q.nom} : ${ressources[q.modele].taille} octets`);
        assert.ok(ressources[q.allege].taille <= 2.5e6, `${q.nom}, allégé : ${ressources[q.allege].taille} octets`);
    }
    assert.equal(plan.enPreparation, undefined);
    assert.ok(schema.properties.destinations.items.properties.scene.enum.includes('lyon'));
});

test('on ne marche jamais sur la Saône ; on passe les deux ponts, pas au-delà de la barrière des passerelles, on descend aux deux bas-ports et on en remonte', { skip: absent }, () => {
    assert.ok(promenade().size > 100000, `${promenade().size} m² seulement`);
    for (const cle of promenade()) {
        const [x, z] = cle.split(',').map(Number);
        assert.ok(!dansPolygone(x, z, ville.bassin) || surTablier(x, z), `sur la Saône en ${cle}`);
    }
    for (const p of retouches.ponts) {
        const milieu = pres((p.de[0] + p.a[0]) / 2, (p.de[1] + p.a[1]) / 2);
        if (!p.ferme) {
            assert.equal(milieu, !p.decor, p.id);
            continue;
        }
        const lg = Math.hypot(p.a[0] - p.de[0], p.a[1] - p.de[1]);
        const au = (t) => [p.de[0] + ((p.a[0] - p.de[0]) * t) / lg, p.de[1] + ((p.a[1] - p.de[1]) * t) / lg];
        assert.ok(pres(...au(p.ferme - 3)), `${p.id} : on avance jusqu'à la barrière`);
        for (let t = p.ferme + 5; t < lg; t += 5) assert.ok(!pres(...au(t)), `${p.id} : on passe la barrière, à ${Math.round(t)} m`);
    }
    for (const p of retouches.ports) {
        const au = (t) => [p.de[0] + (p.a[0] - p.de[0]) * t, p.de[1] + (p.a[1] - p.de[1]) * t];
        assert.ok(pres(...au(0.9)), `${p.id} : bas du quai`);
        assert.ok(Math.abs(sol(...au(0.9)) - 1.8) < 0.01, p.id);
    }
    for (const e of [...plan.emplacements, ...plan.lieux, plan.sortie]) assert.ok(pres(e.x, e.z, 1.5), e.id ?? 'sortie');
});

test('les bas-ports du plan sont ceux du terrain, et leur haut est au niveau de la rue ; hauteurs et rives notées plausibles', { skip: absent }, () => {
    assert.deepEqual(plan.rampes, retouches.ports.map(({ de, a, largeur, profil }) => ({ de, a, largeur, profil })));
    for (const p of [...retouches.ports, ...retouches.rives, ...retouches.ponts]) assert.equal(p.provisoire, true, p.id);
    for (const p of retouches.ports) {
        const lg = Math.hypot(p.a[0] - p.de[0], p.a[1] - p.de[1]);
        const [ux, uz] = [(p.a[0] - p.de[0]) / lg, (p.a[1] - p.de[1]) / lg];
        const rue = [-1, 1].map((c) => [p.de[0] + ux * 3 - uz * c * (p.largeur / 2 + 2), p.de[1] + uz * 3 + ux * c * (p.largeur / 2 + 2)])
            .filter(([x, z]) => !dansPolygone(x, z, ville.bassin));
        assert.equal(rue.length, 1, p.id);
        assert.ok(Math.abs(sol(...rue[0]) - p.profil[0][1]) < 0.6, `${p.id} : marche de ${Math.abs(sol(...rue[0]) - p.profil[0][1]).toFixed(2)} m`);
    }
});

test('aucun mur invisible : seuls arrêtent un bâtiment, le bord de l\'eau, un parapet et la limite de la ville', { skip: absent }, () => {
    const bords = [...cotes(ville.bassin), ...cotes(decoupage.contour), ...ville.batiments.flatMap((b) => cotes(b.emprise)), ...ville.tabliers.flatMap(cotes)];
    const marche = lire('../outils/ign/lyon/marche.json');
    const mobilier = marche.map((o) => o.polygone).filter(Boolean);
    const ronds = marche.map((o) => o.cercle).filter(Boolean); // becs de gaz, poteaux de plaques
    for (let x = limites.minX; x < limites.maxX; x += 5) for (let z = limites.minZ; z < limites.maxZ; z += 5) {
        if (!dansPolygone(x, z, decoupage.contour) || dansPolygone(x, z, ville.bassin) || libre(x, z, RAYON, terrain.obstacles)) continue;
        assert.ok(ville.batiments.some((b) => dansPolygone(x, z, b.emprise)) || bords.some((b) => distance(x, z, b) < 1.6)
            || ronds.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + RAYON + 0.05)
            || mobilier.some((o) => cotes(o).some((c) => distance(x, z, c) < RAYON + 0.05)), `arrêté par rien en ${x}, ${z}`);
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

test('trajets des trois niveaux : jamais plus de 100 m sur ses pas, rien des niveaux d\'avant, durées proches', { skip: absent }, () => {
    const res = trajetsDesNiveaux(niveaux, plan, terrain);
    assert.deepEqual(res.map((r) => r.id), ['decouverte', 'explorateur', 'troisieme']);
    for (const r of res) {
        assert.ok(r.retour <= 100, `${r.id} : retour de ${r.retour} m`);
        assert.ok(r.dejaAvant < 0.06, `${r.id} : ${r.dejaAvant}`);
        assert.ok(r.minutes >= 12 && r.minutes <= 18, `${r.id} : ${r.minutes.toFixed(1)} min`);
    }
    const minutes = res.map((r) => r.minutes);
    assert.ok(Math.max(...minutes) - Math.min(...minutes) < 3, minutes.join(' '));
});

test('chaque niveau se fait sans sortir des quartiers qu\'il ouvre', { skip: absent }, () => {
    for (const { id, points } of trajetsDesNiveaux(niveaux, plan, terrain)) {
        const ouverts = plan.quartiers.filter((q) => !q.niveaux || q.niveaux.includes(id));
        for (const p of points) {
            assert.ok(ouverts.some((q) => dansPolygone(p.x, p.z, q.polygone)), `${id} : quartier fermé en ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
        }
    }
});

test('longue allée : on la traverse de la rue Saint-Jean à la rue du Bœuf, bien plus court que par les rues, et la cour est sur le chemin', { skip: absent }, () => {
    const allee = retouches.passages.find((p) => p.id === 'longue-allee');
    const [de, a] = allee.entrees.map((id) => plan.emplacements.find((e) => e.id === id));
    const metres = (lim) => {
        const suite = [de, ...chemin(de, a, { obstacles: terrain.obstacles, limites: lim, portee: 2 })];
        return suite.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - suite[i].x, p.z - suite[i].z), 0);
    };
    assert.ok(metres(limites) < 95, `${metres(limites).toFixed(0)} m`);
    const cour = plan.emplacements.find((e) => e.id === 'cour-de-la-longue-allee');
    assert.ok(pres(cour.x, cour.z, 1.5));
    assert.ok(!dansCouloir(cour, plan.couloirs), 'à ciel ouvert');
});

test('trois départs dégagés, tour de drone compris ; ceux du plan sont ceux de niveaux.json', { skip: absent }, () => {
    const [un, ...autres] = niveaux.niveaux;
    assert.deepEqual(un.depart, depart);
    assert.deepEqual(plan.niveaux.map(({ id, depart: d }) => ({ id, depart: d })), autres.map(({ id, depart: d }) => ({ id, depart: d })));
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

test('paysage : plus loin que la brume dans toutes les directions, Fourvière domine le quai d\'une centaine de mètres', () => {
    const brume = Math.max(...Object.values(plan.brume).map(([, fin]) => fin));
    const [x1, z1] = [paysage.x0 + (paysage.nx - 1) * paysage.pas, paysage.z0 + (paysage.nz - 1) * paysage.pas];
    assert.equal(paysage.altitudes.length, paysage.nx * paysage.nz);
    for (const [x, z] of decoupage.contour) {
        assert.ok(x - paysage.x0 >= brume && x1 - x >= brume && z - paysage.z0 >= brume && z1 - z >= brume, `${x}, ${z}`);
    }
    const altitude = (x, z) => paysage.altitudes[Math.round((z - paysage.z0) / paysage.pas) * paysage.nx + Math.round((x - paysage.x0) / paysage.pas)];
    assert.ok(altitude(-379, -188) > 100 && altitude(-379, -188) < 140, `${altitude(-379, -188)}`);
    assert.ok(!dansPolygone(-379, -188, decoupage.contour), 'on n\'y monte pas');
    const eau = (x, z) => paysage.eaux.some((e) => dansPolygone(x, z, e));
    assert.ok([800, 850, 900, 950, 1000, 1050, 1100].some((x) => eau(x, -400)), 'le Rhône coule à l\'est de la ville');
    assert.ok(!decoupage.contour.some(([x, z]) => eau(x, z)), 'la Saône de la ville est celle de l\'extrait');
});

test('soleil de fin de matinée : possible à cette latitude un 8 décembre', () => {
    const { direction } = plan.ambiances[plan.ambiance].soleil;
    const lg = Math.hypot(...direction);
    const hauteur = Math.asin(-direction[1] / lg);
    const azimut = Math.atan2(-direction[0], direction[2]); // depuis le nord, vers l'est
    const latitude = (45.76 * Math.PI) / 180;
    const declinaison = Math.asin(Math.sin(latitude) * Math.sin(hauteur) + Math.cos(latitude) * Math.cos(hauteur) * Math.cos(azimut));
    assert.ok(Math.abs((declinaison * 180) / Math.PI + 22.7) < 2, `${(declinaison * 180) / Math.PI}`);
});

test('aucun immeuble plus récent que 1880 ne dépasse les maisons d\'alors ; monuments à venir en volume simple', { skip: absent }, () => {
    const regle = retouches.remplacer.find((r) => r.id === 'apres-1880');
    const garde = (b) => (regle.garder.natures ?? []).includes(b.nature) || regle.garder.points.some(([x, z]) => dansPolygone(x, z, b.emprise));
    const centre = (b) => b.emprise.reduce(([x, z], [a, c]) => [x + a / b.emprise.length, z + c / b.emprise.length], [0, 0]);
    const anciens = ville.batiments.filter((b) => b.annee && b.annee < regle.annee_min);
    const recents = ville.batiments.filter((b) => b.annee >= regle.annee_min && !garde(b));
    assert.ok(anciens.length > 300 && recents.length > 50, `${anciens.length} anciens, ${recents.length} récents`);
    for (const b of recents) {
        const [x, z] = centre(b);
        const voisins = anciens.filter((a) => Math.hypot(centre(a)[0] - x, centre(a)[1] - z) < regle.voisins + 20).map((a) => a.hauteur);
        if (voisins.length) assert.ok(b.hauteur <= Math.max(...voisins) + 0.1, `${b.hauteur} m en ${x.toFixed()}, ${z.toFixed()}`);
    }
    for (const a of retouches.aspects) {
        assert.ok(a.raison && a.sources.every((s) => retouches.sources[s]), a.id);
        for (const [x, z] of a.points) {
            const b = ville.batiments.find((v) => dansPolygone(x, z, v.emprise));
            assert.equal(b?.aspect, a.aspect, `${a.id} : ${x}, ${z}`);
        }
    }
});

test('ponts et passerelles de 1880 : une source chacun, un seul dessin marqué provisoire, des portées qui font toute la longueur', () => {
    assert.deepEqual(retouches.ponts.map((p) => p.id), ['pont-la-feuillee', 'pont-du-change', 'passerelle-du-palais', 'passerelle-saint-vincent']);
    for (const p of retouches.ponts) {
        assert.ok(p.raison && p.provisoire && p.sources.length && p.sources.every((s) => retouches.sources[s]), p.id);
        const longueur = Math.hypot(p.a[0] - p.de[0], p.a[1] - p.de[1]);
        assert.ok(Math.abs(p.profil.at(-1)[0] - longueur) < 1, `${p.id} : ${longueur}`);
        if (p.style === 'suspendu') assert.ok(p.portees.every((t) => t > 0) && p.fleche < 10, p.id);
    }
});

test('passages : une raison et l\'aveu du plausible, des entrées connues, dimensions d\'un vrai couloir', () => {
    assert.deepEqual(retouches.passages.map((p) => p.id), ['longue-allee', 'cour-de-la-galerie', 'passage-des-terreaux']);
    for (const p of retouches.passages) {
        assert.ok(p.raison && p.provisoire && p.sources.every((s) => retouches.sources[s]), p.id);
        assert.ok(p.entrees.every((id) => plan.emplacements.some((e) => e.id === id)), p.entrees.join());
        for (const c of p.couloirs) assert.ok(c.largeur >= 1.5 && c.largeur <= 2.4 && c.haut >= 2.5 && c.haut <= 3, `${p.id} : ${c.largeur} × ${c.haut} m`);
    }
});

test('galerie de la rue Juiverie : aucune maison ne cache une de ses trois arcades depuis la cour (#862, #864)', { skip: absent }, () => {
    const cour = plan.emplacements.find((e) => e.id === 'cour-de-la-galerie');
    const maisons = ville.batiments.filter((b) => !b.monument && b.emprise.length > 2);
    for (const z of [-526.3, -527.3, -528.3]) {
        for (let t = 0; t < 1; t += 0.02) {
            const [x, y] = [cour.x + (-24.1 - cour.x) * t, cour.z + (z - cour.z) * t];
            assert.ok(!maisons.some((b) => dansPolygone(x, y, b.emprise)), `cachée en ${x.toFixed(1)}, ${y.toFixed(1)}`);
        }
    }
});

test('rues de 1880 : chaque voie d\'aujourd\'hui classée ; une source ou l\'aveu du doute', { skip: absent }, () => {
    const { noms, absentes } = retouches.rues;
    const classees = [...noms.flatMap((n) => n.aujourdhui), ...absentes.map((a) => a.aujourdhui)];
    assert.equal(new Set(classees).size, classees.length, 'une voie classée deux fois');
    const connues = new Set(lire('../outils/ign/lyon/voies.json').voies.map((v) => v.nom));
    for (const n of classees) assert.ok(connues.has(n), `${n} : absente de voies.json`);
    for (const a of absentes) assert.ok(a.raison, a.aujourdhui);
    for (const n of noms) {
        const aujourdhui = [n.aujourdhui].flat();
        for (const s of n.sources ?? []) assert.ok(retouches.sources[s], `${n.nom} : ${s}`);
        if (n.raison) assert.ok(n.raison.length > 10, aujourdhui[0]);
    }
    const dans = (v) => v.lignes.flat().some(([x, z]) => dansPolygone(x, z, decoupage.contour));
    const oubliees = lire('../outils/ign/lyon/voies.json').voies.filter((v) => dans(v) && !classees.includes(v.nom)).map((v) => v.nom);
    assert.deepEqual(oubliees, []);
    const plaques = JSON.stringify(lire('../src/scenes/lyon/plaques.json'));
    for (const recent of ['Pradel', 'Juin', 'Neyret', 'Herriot', 'Blandan', 'Chenavard']) assert.ok(!plaques.includes(recent), recent);
});

/** Henri IV à cheval, sur la façade de l'hôtel de ville : une question demande qui il est. Vu de la place, il est entier, assez grand, et rien ne le cache. */
function cavalierVisible(marbre, version) {
    const bornes = [0, 1, 2].map((k) => [Math.min(...marbre.map((p) => p[k])), Math.max(...marbre.map((p) => p[k]))]);
    const [x, y, z] = bornes.map(([a, b]) => (a + b) / 2);
    const haut = bornes[1][1] - bornes[1][0];
    assert.ok(haut > 4 && haut < 8, `${version} : cavalier de ${haut} m`);
    const fontaine = retouches.monuments.find(({ id }) => id === 'fontaine-des-terreaux').repere.centre;
    for (const de of [plan.emplacements, plan.lieux].map((l) => l.find(({ id }) => id === 'place-des-terreaux'))) {
        const loin = Math.hypot(x - de.x, z - de.z);
        const points = (haut / loin) * (812 / 2 / Math.tan(0.45)); // téléphone debout, CHAMP de monde.js
        assert.ok(points > 44, `${version} : ${points.toFixed(0)} points à l'écran`);
        const yeux = sol(de.x, de.z) + 3;
        assert.ok(Math.atan((bornes[1][1] - yeux) / loin) < 0.7, 'on ne lève pas trop la tête');
        for (let d = 1; d < loin - 3; d += 0.5) {
            const p = [de.x + ((x - de.x) * d) / loin, de.z + ((z - de.z) * d) / loin];
            const rayon = yeux + ((y - haut / 2 - yeux) * d) / loin;
            const b = ville.batiments.find(({ emprise, monument }) => monument !== 'hotel-de-ville' && dansPolygone(...p, emprise));
            if (b && b.monument !== 'fontaine-des-terreaux') assert.ok(sol(...p) + b.hauteur < rayon, `caché par un bâtiment en ${p}`);
            if (Math.hypot(p[0] - fontaine[0], p[1] - fontaine[1]) < 3.5) assert.ok(sol(...fontaine) + 9 < rayon, 'caché par la fontaine');
        }
    }
}

test('monuments : 24 colonnes, cinq arcades, deux flèches différentes et un cavalier dans les deux versions, deux matières, dans leur emprise, sans une face fautive', { skip: absent }, () => {
    const r = python(`sys.path.insert(0, ${JSON.stringify(ign.replace(/ign\/$/, 'blender/monuments/'))})
import importlib, math, villes
villes.choisir('lyon')
import terrain
d, _ = terrain.charger()
res = {}
class Atelier:
    def rgb(s, h, k=1.0):
        return tuple(min(1.0, int(h[i:i + 2], 16) / 255 * k) for i in (1, 3, 5)) + (1.0,)
    def sol(s, x, z):
        return terrain.altitude(d['relief'], x, z)
    dessus_du_sol = sol
    def ajouter(s, matiere, couleur, sommets, faces, uvs=None):
        s.triangles += sum(len(x) - 2 for x in faces)
        s.matieres.add(matiere)
        s.pts += sommets
        teintes = couleur if isinstance(couleur[0], (tuple, list)) else [couleur] * len(sommets)
        if s.monument['id'] == 'hotel-de-ville':  # marbre du cavalier : seule teinte claire et presque blanche de la façade
            s.marbre += [p for t, p in zip(teintes, sommets) if t[0] > 0.4 and 0.88 < t[2] / t[0] < 1 and p[1] < 35]
        s.teintes += [(t[0] - t[2], matiere, p) for t, p in zip(teintes, sommets)]
        s.fautes += any(max(x) >= len(sommets) for x in faces) + (uvs is not None and [len(u) for u in uvs] != [len(x) for x in faces])
for m in d['monuments']:
    script = importlib.import_module(m['script'])
    emprises = [b['emprise'] for b in d['batiments'] if b.get('monument') == m['id']] + [v['emprise'] for v in m.get('voutes', [])]
    res[m['id']] = {'textures': list(script.TEXTURES)}
    for detail in (True,) if m.get('lointain') else (True, False):
        a = Atelier()
        a.relief = d['relief']
        a.monument, a.detail, a.triangles, a.matieres, a.pts, a.teintes, a.marbre, a.fautes, motifs = m, detail, 0, set(), [], [], [], 0, []
        nom = {'palais_des_colonnes': 'colonne', 'temple_du_change': 'etages', 'eglise_saint_nizier': 'octogone'}.get(m['script'])
        if nom:
            vrai = getattr(script, nom)
            setattr(script, nom, lambda *x: (motifs.append({'colonne': x[-1], 'octogone': x[1]}[nom] if nom != 'etages' else len(x[2])), vrai(*x))[1])
        script.construire(a)
        if nom:
            setattr(script, nom, vrai)
        sols = [m['repere'][k] for k in ('cour',) if k in m['repere']]
        if 'jardin' in m['repere']:  # cour fermée de tous côtés (coordonnées du monument) : personne n'y marche
            (cx, cz), (ux, uz) = m['repere']['centre'], m['repere']['axe']
            n = math.hypot(ux, uz)
            sols.append([(cx + (u * ux - v * uz) / n, cz + (u * uz + v * ux) / n) for u, v in m['repere']['jardin']])
        loin = 0 if m.get('lointain') else max(min(0 if terrain.dans(x, z, e) else terrain.distance_ligne((x, z), e + e[:1])[0] for e in emprises + sols) for x, _, z in a.pts)
        res[m['id']]['detaille' if detail else 'allege'] = {'triangles': a.triangles, 'matieres': sorted(a.matieres), 'fautes': a.fautes, 'loin': loin, 'motifs': motifs,
            'haut': max(p[1] for p in a.pts) - a.sol(*m['repere']['centre']),
            'marbre': a.marbre, 'dore': [p for _, matiere, p in a.teintes if matiere == 'or'], 'brique': [p for t, _, p in a.teintes if t > 0.26 and p[1] > 50 and m['id'] == 'saint-nizier']}
print(json.dumps(res))`);
    assert.deepEqual(Object.keys(r), ['cathedrale-saint-jean', 'fontaine-saint-jean', 'palais-de-justice', 'temple-du-change',
        'cour-de-la-galerie', 'saint-paul', 'gare-saint-paul', 'saint-nizier',
        'hotel-de-ville', 'fontaine-des-terreaux', 'palais-saint-pierre', 'statue-de-jacquard', 'gare-de-la-ficelle', 'fourviere']);
    const { fourviere, ...deLaVille } = r;
    for (const [id, m] of Object.entries(deLaVille)) {
        assert.deepEqual(m.textures, ['pierre-claire'], id);
        for (const [version, budget] of [['detaille', 12000], ['allege', 1500]]) {
            const v = m[version];
            assert.ok(v.triangles <= budget, `${id}, ${version} : ${v.triangles} triangles`);
            assert.equal(v.fautes, 0, id);
            assert.deepEqual(v.matieres, ['couleurs', 'pierre-claire'], id);
            assert.ok(v.loin < 2.2, `${id}, ${version} : déborde de ${v.loin.toFixed(1)} m de ce qui arrête le joueur`);
        }
        assert.ok(Math.abs(m.detaille.haut - m.allege.haut) < 3.1, `${id} : croix et fleurons seulement en plus`);
    }
    const ecarts = (places) => places.slice(1).map((v, i) => v - places[i]);
    for (const version of ['detaille', 'allege']) {
        const places = r['palais-de-justice'][version].motifs;
        assert.equal(places.length, 24, 'le joueur compte les colonnes');
        assert.ok(ecarts(places).every((e) => Math.abs(e - ecarts(places)[0]) < 1e-9 && e > 3), 'régulières');
        assert.deepEqual(r['temple-du-change'][version].motifs, [5, 2, 2], 'cinq arcades devant, deux sur chaque côté');
        // Saint-Nizier : la flèche de brique au nord, celle de pierre claire au sud (le nord est vers les z négatifs)
        const { brique, haut } = r['saint-nizier'][version];
        const axe = retouches.monuments.find(({ id }) => id === 'saint-nizier').repere.centre[1];
        assert.ok(brique.length > 8 && brique.every(([, , z]) => z < axe - 3), `brique au nord seulement : ${axe}, ${JSON.stringify(brique.filter((p) => p[2] >= axe - 3))}`);
        assert.ok(haut > 55 && haut < 60, `flèches : ${haut}`);
        cavalierVisible(r['hotel-de-ville'][version].marbre, version);
    }
    // La colline est un décor lointain : un seul modèle, sans texture, dont seule la statue brille, tout en haut
    assert.deepEqual(fourviere.textures, []);
    assert.deepEqual(fourviere.detaille.matieres, ['couleurs', 'or']);
    assert.equal(fourviere.detaille.fautes, 0);
    assert.ok(fourviere.detaille.triangles < 3500, fourviere.detaille.triangles);
    const statue = fourviere.detaille.dore.map(([, y]) => y - retouches.monuments.find(({ id }) => id === 'fourviere').lointain.sol);
    assert.ok(Math.min(...statue) > 42 && Math.max(...statue) < 50, 'statue sur son clocher');
});

test('monuments : sources connues, repérés plausibles, aucun bâtiment ordinaire ne reste dedans ; les 24 colonnes tiennent dans un téléphone tenu debout', { skip: absent }, () => {
    for (const m of retouches.monuments) {
        assert.equal(m.provisoire, true, m.id);
        for (const s of m.sources) assert.ok(retouches.sources[s], `${m.id} : ${s}`);
        const [cx, cz] = m.repere.centre;
        const [ax, az] = m.repere.axe;
        if (m.lointain) continue;
        if (m.repere.cour) { // cour à ciel ouvert : vide, plate, et ses dalles au ras du sol où l'on marche
            const hauteurs = m.repere.cour.map(([x, z]) => sol(x, z));
            assert.ok(Math.max(...hauteurs) - Math.min(...hauteurs) < 0.45, `${m.id} : cour en pente ${hauteurs}`);
        }
        for (const u of [3, 8]) assert.ok(!ville.batiments.some((b) => b.monument !== m.id && dansPolygone(cx + ax * u, cz + az * u, b.emprise)), m.id);
    }
    // Du bout de la passerelle, recul ordinaire de la caméra : champ vertical de 0,9 rad (CHAMP de monde.js), écran de 375 × 812
    const p = retouches.ponts.find(({ id }) => id === 'passerelle-du-palais');
    const lg = Math.hypot(p.a[0] - p.de[0], p.a[1] - p.de[1]);
    const t = p.ferme - 1.5 + 6;
    const oeil = [p.de[0] + ((p.a[0] - p.de[0]) * t) / lg, p.de[1] + ((p.a[1] - p.de[1]) * t) / lg];
    const { repere: { centre, axe } } = retouches.monuments.find(({ id }) => id === 'palais-de-justice');
    const n = Math.hypot(...axe);
    const [ux, uz] = axe.map((v) => v / n);
    const angles = [-37.2, 37.2].map((v) => Math.atan2(centre[1] + ux * v - oeil[1], centre[0] - uz * v - oeil[0]));
    const vu = Math.abs(Math.atan2(Math.sin(angles[0] - angles[1]), Math.cos(angles[0] - angles[1])));
    const champ = 2 * Math.atan(Math.tan(0.45) * (375 / 812));
    assert.ok(vu < champ, `${vu.toFixed(3)} rad pour un champ de ${champ.toFixed(3)}`);
});

test('du pont La Feuillée, la statue dorée de Fourvière dépasse les toits et le chevet en chantier', { skip: absent }, () => {
    const f = retouches.monuments.find(({ id }) => id === 'fourviere');
    assert.equal(plan.lointain, 'modeles/lyon-lointain.glb');
    assert.ok(!f.pieces?.length, 'on n\'y monte pas : rien à heurter');
    const [cx, cz] = f.repere.centre;
    const n = Math.hypot(...f.repere.axe);
    const [ux, uz] = f.repere.axe.map((v) => v / n);
    const place = (u, v) => [cx + ux * u - uz * v, cz + uz * u + ux * v];
    const [sx, sz] = place(22.5, 36.5); // CLOCHER de basilique_en_chantier.py
    const pont = retouches.ponts.find(({ id }) => id === 'pont-la-feuillee');
    const oeil = [0, 1].map((i) => pont.de[i] + (pont.a[i] - pont.de[i]) * 0.75);
    const yeux = 13;
    const loin = Math.hypot(sx - oeil[0], sz - oeil[1]);
    const pente = (f.lointain.sol + 42.8 + 2.8 - yeux) / loin; // mi-hauteur de la statue
    for (let d = 2; d < loin - 60; d += 1) {
        const x = oeil[0] + ((sx - oeil[0]) * d) / loin;
        const z = oeil[1] + ((sz - oeil[1]) * d) / loin;
        const b = ville.batiments.find(({ emprise }) => dansPolygone(x, z, emprise));
        if (b) assert.ok((sol(x, z) + b.hauteur - yeux) / d < pente, `caché par une maison en ${x.toFixed(0)}, ${z.toFixed(0)}`);
    }
    const chevet = Math.min(...[0, 1, 2, 3, 4, 5, 6].map((k) => { const p = place(64.5 + 10.5 * Math.sin((Math.PI * k) / 6), -10.5 * Math.cos((Math.PI * k) / 6)); return Math.hypot(p[0] - oeil[0], p[1] - oeil[1]); }));
    assert.ok((f.lointain.sol + 31 - yeux) / chevet < pente, 'chevet plus bas que la statue');
});

test('Terreaux, Sathonay et gare de la ficelle : chaque personnage est devant son monument, qu\'il montre ; arbres nus en décembre', { skip: absent }, () => {
    for (const [emplacement, monument, max] of [['place-des-terreaux', 'hotel-de-ville', 50], ['place-sathonay', 'statue-de-jacquard', 12], ['gare-de-la-ficelle', 'gare-de-la-ficelle', 15]]) {
        const e = plan.emplacements.find(({ id }) => id === emplacement);
        const [x, z] = retouches.monuments.find(({ id }) => id === monument).repere.centre;
        const loin = Math.hypot(x - e.x, z - e.z);
        assert.ok(loin < max, `${emplacement} : ${loin.toFixed(0)} m`);
        assert.ok(Math.sin(e.angle) * (x - e.x) + Math.cos(e.angle) * (z - e.z) > 0.8 * loin, `${emplacement} ne regarde pas ${monument}`);
    }
    const halle = retouches.monuments.find(({ id }) => id === 'gare-de-la-ficelle').pieces.find(({ id }) => id === 'halle').emprise;
    assert.ok(halle.every(([x, z]) => dansPolygone(x, z, decoupage.contour)), 'halle entière dans la ville');
    assert.ok(retouches.arbres.length > 0 && retouches.arbres.every(({ nu }) => nu), 'aucun feuillage un 8 décembre');
});

test('ficelle : au niveau 3 seulement, devant sa gare, à l\'écart du personnage de la mission (#866)', { skip: absent }, () => {
    for (const niveau of ['decouverte', 'explorateur']) assert.equal(lireVehicule(plan, { niveau }), null, niveau);
    const v = lireVehicule(plan, { niveau: 'troisieme' });
    assert.ok(v.allerRetour && v.son && v.lou.length === 3 && v.louRetour.length === 1);
    const [{ passeur, arrivee }] = v.embarcaderes;
    const anthelme = plan.emplacements.find(({ id }) => id === 'gare-de-la-ficelle');
    assert.ok(Math.hypot(anthelme.x - passeur.x, anthelme.z - passeur.z) > 6);
    for (const p of [passeur, arrivee]) assert.ok(libre(p.x, p.z, RAYON, terrain.obstacles), `${p.x}, ${p.z}`);
});

test('paysage : ce qui passe sous la ville ne perce jamais le sol, même bombé ; la limite ne bouge pas', { skip: absent }, () => {
    // mathutils n'existe que dans Blender : _enfouir() n'en a pas besoin
    const r = python(`sys.path.insert(0, ${JSON.stringify(new URL('../outils/blender/', import.meta.url).pathname)})
import types, villes
villes.choisir('lyon')
for nom in ('mathutils', 'mathutils.geometry'):
    sys.modules[nom] = types.ModuleType(nom)
sys.modules['mathutils'].Vector = sys.modules['mathutils.geometry'].delaunay_2d_cdt = None
import paysage
contour = [(0, 0), (40, 0), (40, 40), (0, 40)]
def sol(x, z):
    return 10 - ((x - 6) / 6) ** 2 * 2  # bombé
def creux(x, z):
    return 10 + ((x - 6) / 6) ** 2 * 2  # en cuvette : une face tendue entre ses bords passe au-dessus
res = []
for s in (sol, creux):
    xz = [(0, 0), (0, 40), (12, 12), (12, 28)]
    h = [s(*p) - (0.12 if p[0] == 0 else 0.7) for p in xz]
    avant = list(h)
    faces = [(0, 1, 2), (1, 3, 2)]
    def pire():
        return max(sum(k * h[i] for k, i in zip((a / 9, b / 9, (9 - a - b) / 9), f)) - s(*[sum(k * xz[i][m] for k, i in zip((a / 9, b / 9, (9 - a - b) / 9), f)) for m in (0, 1)])
                   for f in faces for a in range(10) for b in range(10 - a) if (a + b < 9 or f == faces[1]) and max(a, b) < 9 and not (f == faces[0] and a + b > 8))
    p0 = pire()
    paysage._enfouir(xz, h, faces, contour, s)
    res.append([p0, pire(), h[:2] == avant[:2]])
print(json.dumps(res))`);
    const [, creux] = r;
    assert.ok(creux[0] > 0.5, `le cas de départ perce bien le sol : ${creux[0]}`);
    for (const [, apres, fixe] of r) {
        assert.ok(apres < 0.25, `dépasse encore de ${apres} m`);
        assert.ok(fixe, 'la limite a bougé');
    }
});

test('8 décembre (#865) : des lumignons dans les trois quartiers, allumés là où finit chaque niveau, en face des rues ; étals et passants à terre', { skip: absent }, () => {
    const lueurs = lire('../src/scenes/lyon/lueurs.json');
    const { rangees, cheminees } = lireLueurs({ ...plan, lueurs }, sol);
    assert.ok(rangees.length > 5000 && cheminees.length > 50, `${rangees.length} rangées, ${cheminees.length} cheminées`);
    const vie = lireVie(plan);
    for (const q of plan.quartiers) {
        assert.ok(rangees.filter((r) => dansPolygone(r.x, r.z, q.polygone)).length > 500, q.nom);
        assert.ok(vie.trajets.filter((t) => dansPolygone(t.points[0].x, t.points[0].z, q.polygone)).length >= 5, `${q.nom} : passants`);
    }
    // Le dernier endroit de chaque niveau est éclairé, pas le départ du jeu
    const autour = (p, r) => rangees.filter((l) => Math.hypot(l.x - p.x, l.z - p.z) < r);
    for (const n of niveaux.niveaux) {
        const fin = plan.emplacements.find((e) => e.id === n.etapes.at(-1).vers);
        assert.ok(autour(fin, 35).filter((l) => l.allumee).length >= 15, `${n.id} : ${autour(fin, 35).filter((l) => l.allumee).length} rangées allumées`);
    }
    assert.ok(autour(depart, 60).every((l) => !l.allumee));
    // Un échantillon de fenêtres : jamais dans un bâtiment, à hauteur d'étage
    for (const r of rangees.slice(0, -14).filter((_, i) => i % 37 === 0)) {
        const [x, z] = [r.x + Math.sin(r.angle) * 0.5, r.z + Math.cos(r.angle) * 0.5];
        assert.ok(!ville.batiments.some((b) => dansPolygone(x, z, b.emprise)), `fenêtre tournée vers un mur en ${x}, ${z}`);
    }
    for (const { points } of vie.trajets) for (const p of points) assert.ok(!dansPolygone(p.x, p.z, ville.bassin) || surTablier(p.x, p.z), `${p.x}, ${p.z}`);
    for (const p of vie.postes) assert.ok(p.objets.every((o) => o.contenu === 'lumignon' && pres(o.x, o.z, 3)), p.id);
});

test('8 décembre (#865) : les vapeurs restent sur la Saône, loin des murs, des bas-ports et des piles des ponts', { skip: absent }, () => {
    const vapeurs = lireVie(plan).circuits.filter((c) => c.forme === 'vapeur');
    assert.equal(vapeurs.length, plan.vie.circuits.filter((c) => c.forme === 'vapeur').length);
    const { demiLargeur, arriere, avant } = FORMES_CIRCUIT.vapeur.emprise;
    const piles = retouches.ponts.flatMap((p) => {
        const lg = Math.hypot(p.a[0] - p.de[0], p.a[1] - p.de[1]);
        const larges = p.portees ?? Array(p.arches).fill(lg / p.arches);
        const total = larges.reduce((s, l) => s + l, 0);
        let s = 0;
        return larges.slice(0, -1).map((l) => { s += (l * lg) / total; return { x: p.de[0] + ((p.a[0] - p.de[0]) * s) / lg, z: p.de[1] + ((p.a[1] - p.de[1]) * s) / lg, id: p.id }; });
    });
    for (const c of vapeurs) for (let s = 0; s < c.boucle.longueur; s += 1) {
        const m = positionCircuit({ depart: s }, c, 0);
        const [u, v] = [Math.sin(m.angle), Math.cos(m.angle)];
        for (const [l, d] of [[avant, 0], [0, demiLargeur], [0, -demiLargeur], [arriere, demiLargeur], [arriere, -demiLargeur]]) {
            const [x, z] = [m.x + u * l + v * d, m.z + v * l - u * d];
            assert.ok(dansPolygone(x, z, ville.bassin) && cotes(ville.bassin).every((b) => distance(x, z, b) > 3), `${c.id} touche un mur en ${x.toFixed(0)}, ${z.toFixed(0)}`);
            for (const p of piles) assert.ok(Math.hypot(p.x - x, p.z - z) > 6, `${c.id} touche une pile de ${p.id} en ${x.toFixed(0)}, ${z.toFixed(0)}`);
            for (const { de, a, largeur } of plan.rampes) assert.ok(distance(x, z, [de, a]) > largeur / 2 + 2, `${c.id} touche un bas-port`);
        }
    }
});
