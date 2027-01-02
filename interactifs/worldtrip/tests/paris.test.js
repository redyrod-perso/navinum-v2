/*
 * Grande scène « Paris, juillet 1880 » (#749, #750) : la Seine et ses deux bras, quais hauts et quais bas, quatre quartiers dont un à 4 km de
 * l'origine, trajets des trois niveaux prévus. Les terrains sont écrits ici par Python à partir de l'extrait versionné (sans Blender ni
 * ressources hors Git), puis on y marche comme dans le jeu.
 */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { terrainDeMarche, trajetsDesNiveaux } from '../outils/ign/trajets.mjs';
import { FORMES_CIRCUIT, lireVie } from '../src/logique/vie.js';
import { RECUL_JOUEUR, directionRecul, obstaclesPourCamera, reculLibre, visee } from '../src/logique/camera.js';
import { RAYON, VITESSE_COURSE, ecartAngle, libre } from '../src/logique/deplacement.js';
import { suiviDirection } from '../src/logique/direction.js';
import { cercleDuTour } from '../src/logique/drone.js';
import { GABARITS, aBord, lireVehicule, positionBateau, traversee, traverseePermise } from '../src/logique/ferry.js';
import { indexer } from '../src/logique/grille.js';
import { lireCarte, lireLieux, lieuxDeLaCarte } from '../src/logique/carte.js';
import { planDuNiveau } from '../src/logique/niveaux.js';
import { choisirPlace } from '../src/logique/photo.js';
import { angleVers, distance } from '../src/logique/proximite.js';
import { dansPolygone, hauteurSol, lireTerrain } from '../src/logique/terrain.js';
import { quartierDe } from '../src/logique/quartiers.js';
import { ligneLibre } from '../src/logique/trajet.js';
import { promenade as suivreLaFleche } from './aide-guidage.js';
import { lieuDePhoto } from './aide-terrains.js';

const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, import.meta.url), 'utf8'));
const plan = lire('../src/scenes/paris/plan.json');
const decoupage = lire('../outils/ign/paris/quartiers.json');
const retouches = lire('../outils/ign/paris/1880.json');
const niveaux = lire('../outils/ign/paris/niveaux.json');
const ressources = lire('../public/navinum.json').configSchema['x-navinum'].ressources;
const PHOTOGRAPHE = lire('../src/photographe1880.json');
const lieuPhoto = lieuDePhoto(plan);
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
print(json.dumps({'bassin': b, 'batiments': d['batiments'], 'decor': d['decor'], 'ponts': d['ponts'], 'loin': d['ponts_decor'],
    'tabliers': [[terrain.point_pont(p, t, v)[:2] for t, v in ((-2, -p['largeur'] / 2 - 1), (terrain.repere_pont(p)[4] + 2, -p['largeur'] / 2 - 1),
        (terrain.repere_pont(p)[4] + 2, p['largeur'] / 2 + 1), (-2, p['largeur'] / 2 + 1))] for p in d['ponts'] + d['ports']]
    + [[terrain.point_pont(p, *s)[:2] for s in terrain.contour_refuge(p, t, c, p['refuges']['rayon'])] for p in d['ponts'] if 'refuges' in p for t in p['refuges']['t'] for c in (-1, 1)]}))`);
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
const champ = { x: -4048, z: -679 };

test('Paris : les quartiers de quartiers.json, publiés, au plus 11,67 Mo chacun ; ville proposée dans l\'admin', () => {
    assert.deepEqual(plan.quartiers.map(({ id, nom, polygone }) => ({ id, nom, polygone })),
        decoupage.quartiers.map(({ id, nom, polygone }) => ({ id, nom, polygone })));
    for (const q of plan.quartiers) {
        for (const r of [q.modele, q.allege, q.terrain]) assert.ok(ressources[r], `${r} non déclarée`);
        assert.ok(ressources[q.modele].taille <= 11.67e6, `${q.nom} : ${ressources[q.modele].taille} octets`);
    }
    assert.equal(plan.enPreparation, undefined);
    assert.ok(lire('../public/navinum.json').configSchema.properties.destinations.items.properties.scene.enum.includes('paris'));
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
    const obstacles = lire('../outils/ign/paris/marche.json');
    const mobilier = obstacles.map((o) => o.polygone).filter(Boolean);
    const poteaux = obstacles.map((o) => o.cercle).filter(Boolean); // arbres et becs de gaz
    for (let x = limites.minX; x < limites.maxX; x += 7) for (let z = limites.minZ; z < limites.maxZ; z += 7) {
        if (!dansPolygone(x, z, decoupage.contour) || dansPolygone(x, z, ville.bassin) || libre(x, z, RAYON, terrain.obstacles)) continue;
        assert.ok(ville.batiments.some((b) => dansPolygone(x, z, b.emprise)) || bords.some((b) => distance(x, z, b) < 1.6)
            || poteaux.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + RAYON + 0.05)
            || mobilier.some((o) => dansPolygone(x, z, o) || cotes(o).some((c) => distance(x, z, c) < RAYON + 0.05)), `arrêté par rien en ${x}, ${z}`);
    }
});

const centreDe = (e) => [e.reduce((s, p) => s + p[0], 0) / e.length, e.reduce((s, p) => s + p[1], 0) / e.length];

test('la ville de 1880 (#751) : ni édicule, ni immeuble récent plus haut que ses voisins', { skip: absent }, () => {
    for (const b of [...ville.batiments, ...ville.decor]) {
        const [x, z] = centreDe(b.emprise);
        assert.ok(b.hauteur > 0 || b.nature, `édicule en ${x}, ${z}`);
        if (b.remplace) assert.ok(b.hauteur <= 26, `${b.hauteur} m en ${x}, ${z}`);
        assert.ok(!(b.annee >= 1915 && b.hauteur <= 8), `bâtiment récent en ${x}, ${z}`);
    }
    assert.ok([...ville.batiments, ...ville.decor].filter((b) => b.remplace).length >= 40);
    const commerce = Math.max(...ville.batiments.filter((b) => dansPolygone(-157, -260, b.emprise)).map((b) => b.hauteur));
    assert.equal(commerce, 36, 'le dôme du tribunal de commerce (1865) reste');
});

test('les ponts de 1880 : arches, matière, et décor où l\'on ne va pas', { skip: absent }, () => {
    const pont = (id) => [...ville.ponts, ...ville.loin].find((p) => p.id === id);
    for (const [id, arches, style] of [['pont-notre-dame', 5, 'pierre'], ['pont-au-double', 1, 'pierre'], ['pont-d-arcole', 1, 'fer'],
        ['pont-des-arts', 8, 'fer'], ['pont-du-carrousel', 3, 'fer'], ['pont-neuf-nord', 7, 'pierre'], ['pont-neuf-sud', 5, 'pierre'], ['pont-au-change', 3, 'pierre']]) {
        assert.deepEqual([pont(id)?.arches, pont(id)?.style], [arches, style], id);
    }
    for (const p of ville.loin) {
        const [x, z] = [(p.de[0] + p.a[0]) / 2, (p.de[1] + p.a[1]) / 2];
        assert.ok(dansPolygone(x, z, ville.bassin), `${p.id} : pas au-dessus de la Seine`);
        for (const [a, b] of [p.de, p.a]) assert.ok(!dansPolygone(a, b, ville.bassin) || retouches.terres.some((t) => dansPolygone(a, b, t.contour)), `${p.id} : bout dans l'eau en ${a}, ${b}`);
    }
    // Rien n'est écrit sans source, et ce qui est dessiné sans preuve le dit
    for (const p of retouches.ponts) assert.ok(p.provisoire && p.sources.length && /plausible|à confirmer/.test(p.raison), p.id);
});

test('Notre-Dame (#752) : 28 rois en rang, 96 m sous le coq, version allégée de même étendue, chaque pied de mur arrête le personnage', { skip: absent }, () => {
    const r = python(`sys.path.insert(0, ${JSON.stringify(ign.replace(/ign\/$/, 'blender/monuments/'))})
import math, villes
villes.choisir('paris')
import terrain, notre_dame
d, _ = terrain.charger()
m = next(m for m in d['monuments'] if m['id'] == 'notre-dame')
emprises = [b['emprise'] for b in d['batiments'] if b.get('monument') == m['id']]
rois = []
vraie = notre_dame.Plan.statue
def compter(c, u, v, y, haut, du, dv, couleur=None, roi=False, cotes=4):
    if roi:
        rois.append([v, y, haut])
    return vraie(c, u, v, y, haut, du, dv, couleur, roi, cotes)
notre_dame.Plan.statue = compter
class Atelier:
    def __init__(s, detail):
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
            s.fautes += isinstance(couleur, list) and (len(couleur) != len(sommets) or any(not 0 <= v <= 1 for c in couleur for v in c))
            s.fautes += matiere != 'couleurs' and s.detail and (not uvs or len(uvs[k]) != len(face))
res = {}
for nom, detail in (('pres', True), ('loin', False)):
    a = Atelier(detail)
    notre_dame.construire(a)
    sol = a.sol(24, 14)
    proche = lambda x, z: any(terrain.dans(x + i, z + j, e) for e in emprises for i in (-.4, 0, .4) for j in (-.4, 0, .4))
    res[nom] = dict(triangles=a.triangles, fautes=a.fautes, inconnues=sorted(a.matieres - set(notre_dame.TEXTURES) - {'couleurs'}), sol=sol,
        boite=[[min(p[i] for p in a.pts), max(p[i] for p in a.pts)] for i in range(3)], hors=[p for p in a.pts if p[1] < sol + 1.6 and not proche(p[0], p[2])][:3])
print(json.dumps(dict(res, rois=rois)))`);
    assert.equal(r.rois.length, 28, 'une question de mission demande de regarder les 28 rois');
    const places = r.rois.map(([v]) => v).sort((a, b) => a - b);
    for (let k = 1; k < 28; k += 1) assert.ok(Math.abs(places[k] - places[k - 1] - (places[27] - places[0]) / 27) < 0.01, 'écarts égaux');
    for (const [, y, haut] of r.rois) assert.ok(y > 16 && y + haut < 21.4 && haut > 3, `roi de ${haut} m à ${y} m`);
    for (const [nom, plafond] of [['pres', 20000], ['loin', 1500]]) {
        assert.equal(r[nom].fautes, 0, nom);
        assert.deepEqual(r[nom].inconnues, [], nom);
        assert.ok(r[nom].triangles < plafond, `${nom} : ${r[nom].triangles} triangles`);
        assert.deepEqual(r[nom].hors, [], `${nom} : pied de mur hors des obstacles, on marcherait dedans`);
    }
    assert.ok(Math.abs(r.pres.boite[1][1] - r.pres.sol - 96) < 1, `${r.pres.boite[1][1] - r.pres.sol} m`);
    r.pres.boite.forEach((bornes, axe) => bornes.forEach((v, k) => assert.ok(Math.abs(v - r.loin.boite[axe][k]) < 0.6, `axe ${axe} : ${v} puis ${r.loin.boite[axe][k]}`)));
    assert.equal(plan.lointain, 'modeles/paris-lointain.glb');
});

test('Palais, Sainte-Chapelle, tour de l\'Horloge, Henri IV (#753) : hauteurs publiées, matières connues, version allégée de même étendue, pieds de mur dans les obstacles', { skip: absent }, () => {
    const r = python(`sys.path.insert(0, ${JSON.stringify(ign.replace(/ign\/$/, 'blender/monuments/'))})
import importlib, math, villes
villes.choisir('paris')
import terrain
d, _ = terrain.charger()
res = {}
for ident in ('palais-de-justice', 'sainte-chapelle', 'tour-de-l-horloge', 'henri-iv'):
    m = next(m for m in d['monuments'] if m['id'] == ident)
    script = importlib.import_module(m['script'])
    emprises = [b['emprise'] for b in d['batiments'] if b.get('monument')]
    proche = lambda x, z: any(terrain.dans(x + i, z + j, e) for e in emprises for i in (-.9, 0, .9) for j in (-.9, 0, .9))
    for detail in (True, False):
        a = type('Atelier', (), {})()
        a.monument, a.detail, a.pts, a.matieres, a.triangles, a.fautes = m, detail, [], set(), 0, 0
        a.rgb = lambda h, f=1: tuple(min(1, int(h[i:i + 2], 16) / 255 * f) for i in (1, 3, 5)) + (1,)
        a.sol = lambda x, z: max(terrain.altitude(d['relief'], x, z), 1.2)
        def ajouter(matiere, couleur, sommets, faces, uvs=None):
            a.matieres.add(matiere)
            a.pts += sommets
            for k, face in enumerate(faces):
                a.triangles += len(face) - 2
                a.fautes += max(face) >= len(sommets) or any(not math.isfinite(v) for p in sommets for v in p)
                a.fautes += isinstance(couleur, list) and (len(couleur) != len(sommets) or any(not 0 <= v <= 1 for c in couleur for v in c))
                a.fautes += matiere != 'couleurs' and detail and (not uvs or len(uvs[k]) != len(face))
        a.ajouter = ajouter
        script.construire(a)
        c = m['repere']['centre'] if 'repere' in m else m['pieces'][0]['emprise'][1]
        res[ident + (' pres' if detail else ' loin')] = dict(triangles=a.triangles, fautes=a.fautes, inconnues=sorted(a.matieres - set(script.TEXTURES) - {'couleurs'}),
            haut=max(p[1] for p in a.pts) - a.sol(*c), boite=[[min(p[i] for p in a.pts), max(p[i] for p in a.pts)] for i in range(3)],
            hors=[p for p in a.pts if a.sol(p[0], p[2]) - .3 < p[1] < a.sol(p[0], p[2]) + 1.6 and not proche(p[0], p[2])][:3])
print(json.dumps(res))`);
    for (const [id, haut, pres, loin] of [['palais-de-justice', null, 20000, 3000], ['sainte-chapelle', 75.75, 9000, 1000], ['tour-de-l-horloge', 47, 3500, 300], ['henri-iv', null, 3500, 1200]]) {
        for (const [suite, plafond] of [['pres', pres], ['loin', loin]]) {
            const m = r[`${id} ${suite}`];
            assert.equal(m.fautes, 0, `${id} ${suite}`);
            assert.deepEqual(m.inconnues, [], `${id} ${suite}`);
            assert.deepEqual(m.hors, [], `${id} ${suite} : pied de mur hors des obstacles`);
            assert.ok(m.triangles < plafond, `${id} ${suite} : ${m.triangles} triangles`);
            if (haut) assert.ok(Math.abs(m.haut - haut) < 1, `${id} ${suite} : ${m.haut} m`);
        }
        const [a, b] = [r[`${id} pres`].boite, r[`${id} loin`].boite];
        // En largeur, moulures et gargouilles en moins ; la hauteur, elle, se lit de loin
        for (const axe of [0, 2]) for (const k of [0, 1]) assert.ok(Math.abs(a[axe][k] - b[axe][k]) < 2.5, `${id}, axe ${axe} : ${a[axe][k]} puis ${b[axe][k]}`);
        assert.ok(a[1][1] - b[1][1] < 3, `${id} : ${a[1][1]} puis ${b[1][1]}`);
    }
});

test('rive droite et Hôtel-Dieu (#754) : hauteurs publiées, matières connues, version allégée de même étendue, pieds de mur dans les obstacles', { skip: absent }, () => {
    const r = python(`sys.path.insert(0, ${JSON.stringify(ign.replace(/ign\/$/, 'blender/monuments/'))})
import importlib, math, villes
villes.choisir('paris')
import terrain
d, _ = terrain.charger()
emprises = [b['emprise'] for b in d['batiments'] if b.get('monument')]
proche = lambda x, z: any(terrain.dans(x + i, z + j, e) for e in emprises for i in (-.9, 0, .9) for j in (-.9, 0, .9))
res = {}
for ident in ('hotel-de-ville', 'tour-saint-jacques', 'place-du-chatelet', 'hotel-dieu'):
    m = next(m for m in d['monuments'] if m['id'] == ident)
    script = importlib.import_module(m['script'])
    for detail in (True, False):
        a = type('Atelier', (), {})()
        a.monument, a.detail, a.pts, a.matieres, a.triangles, a.fautes = m, detail, [], set(), 0, 0
        a.rgb = lambda h, f=1: tuple(min(1, int(h[i:i + 2], 16) / 255 * f) for i in (1, 3, 5)) + (1,)
        a.sol = lambda x, z: max(terrain.altitude(d['relief'], x, z), 1.2)
        def ajouter(matiere, couleur, sommets, faces, uvs=None):
            a.matieres.add(matiere)
            a.pts += sommets
            for k, face in enumerate(faces):
                a.triangles += len(face) - 2
                a.fautes += max(face) >= len(sommets) or any(not math.isfinite(v) for p in sommets for v in p)
                a.fautes += isinstance(couleur, list) and (len(couleur) != len(sommets) or any(not 0 <= v <= 1 for c in couleur for v in c))
                a.fautes += matiere != 'couleurs' and detail and (not uvs or len(uvs[k]) != len(face))
        a.ajouter = ajouter
        script.construire(a)
        # Le sable et l'herbe du square (au plus 10 cm au-dessus du sol) se marchent
        res[ident + (' pres' if detail else ' loin')] = dict(triangles=a.triangles, fautes=a.fautes, inconnues=sorted(a.matieres - set(script.TEXTURES) - {'couleurs'}),
            haut=max(p[1] for p in a.pts) - a.sol(*m['repere']['centre']), boite=[[min(p[i] for p in a.pts), max(p[i] for p in a.pts)] for i in range(3)],
            hors=[p for p in a.pts if a.sol(p[0], p[2]) + .12 < p[1] < a.sol(p[0], p[2]) + 1.6 and not proche(p[0], p[2])][:3])
print(json.dumps(res))`);
    // Chantier : la charpente dépasse les pavillons (26,80 m) ; tour : balustrade à 54 m, puis la tourelle et saint Jacques (3,80 m)
    for (const [id, bas, haut, pres, loin] of [['hotel-de-ville', 38, 46, 13000, 4500], ['tour-saint-jacques', 62, 67, 7500, 700], ['place-du-chatelet', 30, 36, 13000, 3200], ['hotel-dieu', 23, 26, 16000, 4000]]) {
        for (const [suite, plafond] of [['pres', pres], ['loin', loin]]) {
            const m = r[`${id} ${suite}`];
            assert.equal(m.fautes, 0, `${id} ${suite}`);
            assert.deepEqual(m.inconnues, [], `${id} ${suite}`);
            assert.deepEqual(m.hors, [], `${id} ${suite} : pied de mur hors des obstacles`);
            assert.ok(m.triangles < plafond, `${id} ${suite} : ${m.triangles} triangles`);
            assert.ok(m.haut > bas && m.haut < haut, `${id} ${suite} : ${m.haut} m`);
        }
        const [a, b] = [r[`${id} pres`].boite, r[`${id} loin`].boite];
        for (const axe of [0, 1, 2]) for (const k of [0, 1]) assert.ok(Math.abs(a[axe][k] - b[axe][k]) < 3, `${id}, axe ${axe} : ${a[axe][k]} puis ${b[axe][k]}`);
    }
});

test('chantier de l\'Hôtel de Ville (#754) : on circule entre les blocs sans rester coincé, jamais sous les échafaudages', { skip: absent }, () => {
    const vus = promenade(ile);
    const blocs = lire('../outils/ign/paris/marche.json').filter((o) => /^blocs-/.test(o.nom));
    assert.ok(blocs.length >= 60, `${blocs.length} tas de blocs`);
    const { centre: [cx, cz], axe: [ax, az] } = retouches.monuments.find((m) => m.id === 'hotel-de-ville').repere;
    const lg = Math.hypot(ax, az);
    const [ux, uz] = [ax / lg, az / lg];
    const point = (u, v) => [cx + ux * u - uz * v, cz + uz * u + ux * v];
    // Toute la place : chaque endroit libre se rejoint à pied, aucune poche
    for (let u = -2; u <= 145; u += 1) for (let v = -40; v <= -7; v += 1) {
        const [x, z] = point(u, v).map(Math.round);
        if (libre(x, z, RAYON, terrain.obstacles)) assert.ok(vus.has(`${x},${z}`), `coincé en ${x}, ${z}`);
    }
    for (let u = 1; u < 142; u += 2) {
        const [x, z] = point(u, u > 40 && u < 103 ? -4.5 : -1.5);
        assert.ok(!pres(vus, x, z, 0.5), `sous l'échafaudage en ${x.toFixed(0)}, ${z.toFixed(0)}`);
    }
    // Assez large pour laisser passer la foule à venir : 1,40 m, 70 cm de chaque côté
    const coins = blocs.map((b) => b.polygone);
    const ecart = (p, q) => Math.min(...[[p, q], [q, p]].flatMap(([s, t]) => s.flatMap(([x, z]) => t.map((a, k) => {
        const b = t[(k + 1) % t.length];
        const f = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2)));
        return Math.hypot(x - a[0] - f * (b[0] - a[0]), z - a[1] - f * (b[1] - a[1]));
    }))));
    coins.forEach((p, i) => coins.slice(i + 1).forEach((q) => assert.ok(ecart(p, q) >= 1.4, `passage de ${ecart(p, q).toFixed(2)} m entre deux tas en ${p[0]}`)));
});

test('rive droite (#754) : le square s\'ouvre, la tour, la fontaine et l\'Hôtel-Dieu non ; les emplacements ont de la place', { skip: absent }, () => {
    const vus = promenade(ile);
    for (const [x, z] of [[-4, -497], [30, -520]]) assert.ok(pres(vus, x, z, 2), `square fermé en ${x}, ${z}`);
    for (const [x, z] of [[9.8, -511.8], [-112, -457], [-200, -490], [-55, -430], [-15, -140], [262, -340]]) assert.ok(!pres(vus, x, z, 1.5), `on marche dans un monument en ${x}, ${z}`);
    for (const id of ['hotel-de-ville', 'tour-saint-jacques', 'place-du-chatelet', 'place-du-chatelet-fontaine', 'quai-de-gesvres', 'hotel-dieu']) {
        const e = plan.emplacements.find((p) => p.id === id);
        assert.ok(pres(vus, e.x, e.z), id);
        assert.ok(libre(e.x, e.z, RAYON + 0.7, terrain.obstacles), `${id} : à l'étroit`);
    }
    // Monuments d'après 1880 absents : Nerval (1955) dans le square
    assert.ok(!ville.batiments.some((b) => !b.monument && dansPolygone(37, -487.6, b.emprise)));
});

test('Pont Neuf (#753) : une demi-lune sur chaque pile, on y entre ; statue contournée ; la cour du Mai s\'ouvre, les cours du palais non', { skip: absent }, () => {
    const vus = promenade(ile);
    for (const id of ['pont-neuf-nord', 'pont-neuf-sud']) {
        const pont = ville.ponts.find((p) => p.id === id);
        const lg = Math.hypot(pont.a[0] - pont.de[0], pont.a[1] - pont.de[1]);
        const [ux, uz] = [(pont.a[0] - pont.de[0]) / lg, (pont.a[1] - pont.de[1]) / lg];
        const point = (t, v) => [pont.de[0] + ux * t - uz * v, pont.de[1] + uz * t + ux * v];
        const eau = [];
        for (let t = 0; t <= lg; t += 0.5) if (dansPolygone(...point(t, 0), ville.bassin)) eau.push(t);
        const [debut, fin] = [eau[0], eau.at(-1)];
        assert.equal(pont.refuges.t.length, pont.arches - 1);
        pont.refuges.t.forEach((t, k) => {
            assert.ok(Math.abs(t - debut - ((fin - debut) * (k + 1)) / pont.arches) < 0.6, `${id} : demi-lune à ${t} m, pas sur sa pile`);
            for (const cote of [-1, 1]) {
                const [x, z] = point(t, cote * (pont.largeur / 2 + 1));
                if (t < pont.ferme) assert.ok(pres(vus, x, z, 1), `${id} : demi-lune ${k} fermée`);
                assert.ok(Math.abs(hauteurSol(terrain.relief, x, z) - hauteurSol(terrain.relief, ...point(t, 0))) < 0.5, `${id} : demi-lune ${k} pas de niveau`);
            }
        });
    }
    assert.ok(!pres(vus, -579.5, -419.7, 2), 'on marche dans le piédestal');
    assert.ok(pres(vus, -240, -240, 2), 'cour du Mai');
    for (const [x, z] of [[-330, -250], [-300, -300], [-260, -190], [-230, -282]]) assert.ok(!pres(vus, x, z, 3), `cour fermée atteinte en ${x}, ${z}`);
});

test('parvis de 1880 (#752) : vide jusqu\'à la Seine au sud, sans statue de Charlemagne (1882) ni construction d\'aujourd\'hui sur le quai', { skip: absent }, () => {
    const parvis = [[-60, -20], [15, 14], [2, 44], [-20, 60], [-70, 28]];
    for (const b of ville.batiments) assert.ok(!dansPolygone(...centreDe(b.emprise), parvis), `bâtiment sur le parvis en ${centreDe(b.emprise)}`);
    assert.ok(!ville.batiments.some((b) => dansPolygone(64, 106, b.emprise)));
    assert.ok(!retouches.monuments.some((m) => /charlemagne/i.test(m.id)));
    const vus = promenade(ile);
    for (const id of ['parvis-marche', 'hotel-dieu', 'notre-dame', 'notre-dame-tour']) {
        const e = plan.emplacements.find((p) => p.id === id);
        assert.ok(pres(vus, e.x, e.z), id);
    }
    for (const m of retouches.monuments) for (const s of m.sources) assert.ok(retouches.sources[s], `${m.id} : ${s}`);
});

test('Tuileries (#755) : on arrive du ponton, Eugénie et les ruines à moins de 100 m ; ni les ruines, ni le Carrousel ne s\'atteignent', { skip: absent }, () => {
    const vus = promenade(tuileries);
    const place = (id) => plan.emplacements.find((e) => e.id === id);
    for (const id of ['ponton-tuileries', 'jardin-des-tuileries', 'ruines-des-tuileries']) assert.ok(pres(vus, place(id).x, place(id).z), id);
    assert.ok(distance(place('jardin-des-tuileries'), place('ruines-des-tuileries')) <= 100);
    const ruines = retouches.monuments.find((m) => m.id === 'ruines-des-tuileries');
    for (const p of ruines.pieces) assert.ok(!pres(vus, ...centreDe(p.emprise), 12), `${p.id} : on y entre`);
    const arc = retouches.monuments.find((m) => m.id === 'arc-du-carrousel');
    assert.ok(!pres(vus, ...arc.repere.centre, 20), 'le Carrousel est un décor');
    // Du jardin, rien d'autre que la palissade devant les ruines : le regard les voit entières
    const devant = obstaclesDuRegard(place('ruines-des-tuileries'), centreDe(ruines.pieces.find((p) => p.id === 'pavillon-de-l-horloge').emprise));
    assert.deepEqual(devant.filter((m) => m !== 'ruines-des-tuileries'), []);
});

/** Monuments ou bâtiments traversés par la ligne droite de `de` à (x, z). */
function obstaclesDuRegard(de, [x, z]) {
    const vus = new Set();
    for (let t = 0; t <= 1; t += 0.005) {
        const [a, b] = [de.x + (x - de.x) * t, de.z + (z - de.z) * t];
        for (const m of ville.batiments) if (m.hauteur > 5 && dansPolygone(a, b, m.emprise)) vus.add(m.monument ?? 'immeuble');
    }
    return [...vus];
}

test('ruines (#755) : murs percés à jour, de près comme de loin, sans toit ; hors de leur emprise, rien au sol', { skip: absent }, () => {
    const r = python(`sys.path.insert(0, ${JSON.stringify(ign.replace(/ign\/$/, 'blender/monuments/'))})
import importlib, villes
villes.choisir('paris')
import terrain
d, _ = terrain.charger()
res = {}
for nom in ('ruines-des-tuileries', 'palais-d-orsay', 'pavillon-de-flore', 'pavillon-de-marsan', 'arc-du-carrousel', 'jardin-des-tuileries'):
    m = next(m for m in d['monuments'] if m['id'] == nom)
    script = importlib.import_module(m['script'])
    for detail in (True, False):
        faces, fautes, matieres = [], 0, set()
        class Atelier:
            monument = m
            def rgb(s, h, f=1):
                return tuple(min(1, int(h[i:i + 2], 16) / 255 * f) for i in (1, 3, 5)) + (1,)
            def sol(s, x, z):
                return max(terrain.altitude(d['relief'], x, z), 1.2)
            def ajouter(s, matiere, couleur, sommets, fs, uvs=None):
                global fautes
                matieres.add(matiere)
                for k, f in enumerate(fs):
                    fautes += max(f) >= len(sommets) or (matiere != 'couleurs' and detail and (not uvs or len(uvs[k]) != len(f)))
                    faces.append([sommets[i] for i in f])
                if isinstance(couleur, list):
                    fautes += any(not 0 <= v <= 1 for c in couleur for v in c)
        Atelier.detail = detail
        script.construire(Atelier())
        # Rayons horizontaux à travers le bâtiment, à hauteur de chaque baie : part de ceux qu'aucune face n'arrête
        ouverts = total = 0
        if nom in ('ruines-des-tuileries', 'palais-d-orsay'):
            (cx, cz), (ux, uz) = m['repere']['centre'], m['repere']['axe']
            g = m['repere'].get('sol') or Atelier().sol(cx, cz)
            plans = [[((x - cx) * ux + (z - cz) * uz, y - g) for x, y, z in f] for f in faces]
            boites = [(min(u for u, _ in p), max(u for u, _ in p), min(y for _, y in p), max(y for _, y in p), p) for p in plans]
            for i in range(60):
                u = -42 + 84 * i / 59 + 0.013
                total += 1
                ouverts += not any(a < u < b and h0 < 12.05 < h1 and terrain.dans(u, 12.05, p) for a, b, h0, h1, p in boites)
        res[nom + ('' if detail else '-loin')] = dict(fautes=int(fautes), inconnues=sorted(matieres - set(script.TEXTURES) - {'couleurs'}),
            triangles=sum(len(f) - 2 for f in faces), ouverts=ouverts, haut=max(p[1] for f in faces for p in f))
print(json.dumps(res))`);
    for (const [nom, { fautes, inconnues }] of Object.entries(r)) assert.deepEqual([fautes, inconnues], [0, []], nom);
    for (const nom of ['ruines-des-tuileries', 'palais-d-orsay']) for (const loin of ['', '-loin']) assert.ok(r[nom + loin].ouverts >= 8, `${nom}${loin} : le ciel se voit au travers (${r[nom + loin].ouverts} rayons sur 60)`);
    for (const nom of ['ruines-des-tuileries', 'pavillon-de-flore', 'pavillon-de-marsan', 'arc-du-carrousel', 'jardin-des-tuileries']) {
        assert.ok(r[`${nom}-loin`].triangles < r[nom].triangles / 2.5, nom);
        assert.ok(Math.abs(r[`${nom}-loin`].haut - r[nom].haut) < 3, `${nom} : la version de loin a la même hauteur`);
    }
    // L'arche de la rive gauche du pont des Arts, plus large que les sept autres
    const arts = retouches.ponts.find((p) => p.id === 'pont-des-arts');
    assert.equal(arts.portees.length, arts.arches);
    assert.ok(arts.portees.slice(1).every((l) => l < arts.portees[0]));
});

test('Champ-de-Mars (#758) : sable vide de la Seine à l\'École militaire, jardin fermé de chaque côté, Trocadéro en décor de l\'autre rive', { skip: absent }, () => {
    const vus = promenade(champ);
    const place = (id) => plan.emplacements.find((e) => e.id === id);
    const monument = (id) => retouches.monuments.find((m) => m.id === id);
    const dans = ({ repere: { centre: [cx, cz], axe: [ux, uz] } }) => (u, v) => [cx + ux * u - uz * v, cz + uz * u + ux * v];
    // Léon à quelques pas du ponton et de la vue sur le palais
    for (const [a, b] of [['ponton-champ-de-mars', 'champ-de-mars'], ['champ-de-mars', 'champ-de-mars-trocadero']]) assert.ok(distance(place(a), place(b)) < 80, `${a}, ${b}`);
    // Le passage de sable, puis la place jusqu'à l'École : on y va tout droit, et on n'entre ni dans le jardin, ni dans l'École
    const jardin = dans(monument('jardin-du-champ-de-mars'));
    const ecole = dans(monument('ecole-militaire'));
    for (let u = 0; u <= 1000; u += 20) assert.ok(pres(vus, ...jardin(u, 0)), `la place est coupée à ${u} m`);
    for (const v of [-190, -120, -60, 60, 120, 190]) assert.ok(!pres(vus, ...jardin(75, v)), `on entre dans le jardin, ${v} m`);
    for (const p of monument('ecole-militaire').pieces) assert.ok(!pres(vus, ...centreDe(p.emprise), 0.5), `${p.id} : on y entre`);
    assert.ok(pres(vus, ...ecole(-6, 0)), 'on s\'approche de la façade');
    // Vide : aucun bâtiment entre le jardin et l'École
    for (const b of ville.batiments) {
        const [x, z] = centreDe(b.emprise);
        const [dx, dz] = [x - jardin(0, 0)[0], z - jardin(0, 0)[1]];
        const [ux, uz] = monument('jardin-du-champ-de-mars').repere.axe;
        const [u, v] = [dx * ux + dz * uz, dz * ux - dx * uz];
        assert.ok(!(u > 130 && u < 1030 && Math.abs(v) < 230), `bâtiment sur la place en ${x.toFixed(0)}, ${z.toFixed(0)}`);
    }
    // Rien entre Léon et le palais
    const palais = monument('palais-du-trocadero');
    for (const id of ['champ-de-mars', 'champ-de-mars-trocadero']) assert.deepEqual(obstaclesDuRegard(place(id), palais.repere.centre), [], id);
    assert.ok(!palais.pieces && !palais.murs, 'un décor : aucun obstacle');
    // Ce qui n'est pas sûr est dit
    for (const id of ['palais-du-trocadero', 'ecole-militaire', 'jardin-du-champ-de-mars']) assert.ok(monument(id).provisoire && /plausible/.test(monument(id).raison), id);
    assert.match(monument('jardin-du-champ-de-mars').raison, /date d'ouverture est inconnue/);
});

test('Trocadéro, École militaire, jardin (#758) : tours de 82,50 m, une seule matière, budget de triangles, hors de l\'eau', { skip: absent }, () => {
    const r = python(`sys.path.insert(0, ${JSON.stringify(ign.replace(/ign\/$/, 'blender/monuments/'))})
import importlib, math, villes
villes.choisir('paris')
import terrain
d, _ = terrain.charger()
bassin = max(d['bassin'], key=len)
res = {}
for ident in ('palais-du-trocadero', 'ecole-militaire', 'jardin-du-champ-de-mars'):
    m = next(m for m in d['monuments'] if m['id'] == ident)
    script = importlib.import_module(m['script'])
    for detail in (True, False):
        a = type('Atelier', (), {})()
        a.monument, a.detail, a.pts, a.matieres, a.triangles, a.fautes, a.cle = m, detail, [], set(), 0, 0, None
        a.rgb = lambda h, f=1: tuple(min(1, int(h[i:i + 2], 16) / 255 * f) for i in (1, 3, 5)) + (1,)
        a.sol = lambda x, z: max(terrain.altitude(d['relief'], x, z), 1.2)
        def ajouter(matiere, couleur, sommets, faces, uvs=None):
            a.matieres.add(matiere)
            a.pts += sommets
            for face in faces:
                a.triangles += len(face) - 2
                a.fautes += max(face) >= len(sommets) or any(not math.isfinite(v) for p in sommets for v in p)
        a.ajouter = ajouter
        script.construire(a)
        res[ident + (' pres' if detail else ' loin')] = dict(triangles=a.triangles, fautes=a.fautes, matieres=sorted(a.matieres), cle=a.cle, haut=max(p[1] for p in a.pts),
            sol=a.sol(*m['repere']['centre']), eau=[p for p in a.pts if p[1] > 8.2 and terrain.dans(p[0], p[2], bassin)][:3])
res['sol'] = importlib.import_module('palais_du_trocadero').SOL
print(json.dumps(res))`);
    for (const [id, pres, loin] of [['palais-du-trocadero', 22000, 22000], ['ecole-militaire', 9000, 2500], ['jardin-du-champ-de-mars', 22000, 5500]]) {
        for (const [suite, plafond] of [['pres', pres], ['loin', loin]]) {
            const m = r[`${id} ${suite}`];
            assert.equal(m.fautes, 0, `${id} ${suite}`);
            assert.deepEqual(m.matieres, ['couleurs'], `${id} ${suite}`);
            assert.deepEqual(m.eau, [], `${id} ${suite} : au-dessus de la Seine`);
            assert.ok(m.triangles < plafond, `${id} ${suite} : ${m.triangles} triangles`);
        }
    }
    assert.ok(Math.abs(r['palais-du-trocadero loin'].haut - r.sol - 82.5) < 0.1, 'tours de 82,50 m');
    assert.match(r['palais-du-trocadero loin'].cle, /-loin$/, 'rangé avec le décor : dessiné de loin, sans ombre cuite');
    const dome = r['ecole-militaire pres'].haut - r['ecole-militaire pres'].sol;
    assert.ok(dome > 29 && dome < 33, `dôme de l'École à ${dome} m`);
});

test('immeubles_zinc.py : les bandes de la façade se suivent, un étage de plus ou de moins', { skip: absent }, () => {
    const r = python(`sys.path.insert(0, ${JSON.stringify(ign.replace(/ign\/$/, 'blender/'))})
sys.path.insert(0, ${JSON.stringify(ign.replace(/ign\/$/, 'blender/monuments/'))})
import immeubles_zinc as i
print(json.dumps({'bandes': {h: i.bandes(h) for h in (3, 8, 14, 20, 23, 36)}, 'haut': i.NIVEAUX[-1],
    'replie': [i.se_replie(p) for p in ([[0, 0], [0, 9], [9, 9], [9, 0]], [[0, 0], [9, 0], [9, 9], [0, 9]], [[0, 0], [9, 9], [0, 9], [9, 0]])]}))`);
    for (const [h, b] of Object.entries(r.bandes)) {
        assert.equal(b[0][0], 0);
        assert.ok(b.every(([v0, v1]) => v1 > v0 && v1 <= r.haut + 1e-9), h);
        const somme = b.reduce((s, [v0, v1]) => s + v1 - v0, 0);
        assert.ok(h < 5 || Math.abs(somme / h - 1) < 0.2, `${h} m : motif de ${somme.toFixed(1)} m, étiré`);
    }
    assert.ok(r.bandes[23].length > r.bandes[20].length);
    assert.deepEqual(r.replie, [false, true, true]);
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

test('le vrai chemin (#779) sur les trajets prévus : on arrive en suivant la flèche, sans « on s\'éloigne » ni demi-tour', { skip: absent }, () => {
    for (const { id, depart: d, etapes } of niveaux.niveaux) {
        let de = d;
        for (const { vers, bateau } of etapes) {
            const cible = { type: 'pnj', ...plan.emplacements.find((e) => e.id === vers) };
            const quoi = `${id} : vers ${vers} depuis ${de.x}, ${de.z}`;
            if (bateau) { de = cible; continue; }
            const suivi = suiviDirection();
            let vu = false;
            const { dites, p } = suivreLaFleche({
                depart: { x: de.x, z: de.z }, cible, obstacles: terrain.obstacles, lim: limites, duree: 600000,
                image({ t, guide, p: position }) {
                    if (!vu && guide.etapes.length) {
                        vu = true;
                        assert.ok(ligneLibre(position, guide.prochain, terrain.obstacles, limites, -0.1), `à travers un mur, ${quoi}`);
                    }
                    const angle = angleVers(position, guide.prochain);
                    const c = suivi.pas({ maintenant: t, libre: true, position, vitesse: VITESSE_COURSE, angle, lacet: angle, guide });
                    assert.notEqual(c?.type, 'demi-tour', quoi);
                },
            });
            assert.ok(!dites.some((x) => x.situation === 'detour'), quoi);
            assert.ok(distance(p, cible) <= 2.5, `${quoi} : reste ${distance(p, cible).toFixed(1)} m`);
            de = p;
        }
    }
});

test('le plan suit niveaux.json : départ, quartiers ouverts et bateau de chaque niveau (#760)', () => {
    const attendus = { decouverte: [['q1'], false], explorateur: [['q1', 'q2'], false], troisieme: [['q1', 'q2', 'q3', 'q4'], true] };
    assert.deepEqual(niveaux.niveaux.map((n) => n.id), Object.keys(attendus));
    for (const { id, depart: d } of niveaux.niveaux) {
        const reduit = planDuNiveau(plan, id);
        assert.deepEqual(reduit.depart, d, id);
        assert.deepEqual([reduit.quartiers.map((q) => q.id), Boolean(lireVehicule(reduit, { niveau: id }))], attendus[id], id);
        assert.ok(reduit.quartiers.some((q) => q.id === quartierDe(plan.quartiers, d)), `${id} : départ dans un quartier fermé`);
    }
    assert.equal(new Set(niveaux.niveaux.map((n) => planDuNiveau(plan, n.id).texte)).size, 3, 'la phrase d\'arrivée dit le bon endroit');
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

test('aucun personnage les pieds dans le sol : pas d\'emplacement dans une case dont les deux diagonales se valent (relecture de #750)', { skip: absent }, () => {
    // Le modèle coupe chaque case du relief par sa diagonale la plus courte ; à égalité, le jeu et Blender peuvent choisir chacun la leur
    const r = terrain.relief;
    for (const { id, x, z } of [...plan.emplacements, ...plan.lieux, ...niveaux.niveaux.map((n) => ({ id: `départ ${n.id}`, ...n.depart }))]) {
        const [fi, fj] = [(x - r.x0) / r.pas, (z - r.z0) / r.pas];
        const [i, j] = [Math.floor(fi), Math.floor(fj)];
        const [a, b, c, d] = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]].map(([k, l]) => r.altitudes[l * r.nx + k]);
        if (Math.min(a, b, c, d) < 1.2 || Math.round(10 * Math.abs(a - d)) !== Math.round(10 * Math.abs(b - c))) continue;
        const [u, v] = [fi - i, fj - j];
        const ecart = Math.abs(a - b - c + d) * (Math.min(u, v) - Math.max(0, u + v - 1));
        assert.ok(ecart < 0.1, `${id} : ${Math.round(ecart * 100)} cm`);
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

/* ---------- bateau, carte, plaques et voyage rapide (#756) ---------- */

const ligne = lireVehicule(plan);

test('bateau : quatre arrêts dans l\'ordre du fleuve, un par quai bas ; durées de niveaux.json', { skip: absent }, () => {
    assert.deepEqual(ligne.embarcaderes.map((e) => e.id), ['cite', 'hotel-de-ville', 'tuileries', 'champ-de-mars']);
    assert.equal(ligne.forme, 'vapeur');
    for (const e of ligne.embarcaderes) {
        assert.ok(libre(e.passeur.x, e.passeur.z, RAYON, terrain.obstacles) && libre(e.arrivee.x, e.arrivee.z, 0.7, terrain.obstacles), `${e.id} : à l'étroit`);
        assert.ok(Math.abs(hauteurSol(terrain.relief, e.passeur.x, e.passeur.z) - 1.8) < 0.05, `${e.id} : sur le quai bas`);
        const pas = distance(e.passeur, e.bateau);
        assert.ok(pas > GABARITS.vapeur.emprise.demiLargeur + 1 && pas < 6, `${e.id} : bateau à ${pas.toFixed(1)} m`);
        assert.ok(plan.emplacements.every((p) => distance(p, e.passeur) > 2), `${e.id} : sur un emplacement`);
    }
    const troisieme = niveaux.niveaux.at(-1);
    let de = 'hotel-de-ville';
    assert.ok(distance(troisieme.depart, ligne.embarcaderes[1].passeur) < 12, 'le bateau attend au départ du niveau (premierArret())');
    for (const { vers, bateau } of troisieme.etapes.filter((e) => e.bateau)) {
        const a = vers.replace('ponton-', '');
        assert.ok(Math.abs(traversee(ligne, de, a).duree - bateau) < 1, `${de} → ${a}`);
        assert.ok(traverseePermise(ligne, de, { quartiers: plan.quartiers, fermes: [], vers: a }).permis);
        de = a;
    }
});

test('bateau : sa coque reste dans l\'eau, loin des quais bas et des piles, d\'un bout à l\'autre', { skip: absent }, () => {
    const { emprise } = GABARITS.vapeur;
    const repere = (p, [x, z]) => {
        const lg = Math.hypot(p.a[0] - p.de[0], p.a[1] - p.de[1]);
        const [ux, uz] = [(p.a[0] - p.de[0]) / lg, (p.a[1] - p.de[1]) / lg];
        return { t: (x - p.de[0]) * ux + (z - p.de[1]) * uz, v: -(x - p.de[0]) * uz + (z - p.de[1]) * ux, lg, point: (t, v) => [p.de[0] + ux * t - uz * v, p.de[1] + uz * t + ux * v] };
    };
    // Piles : entre deux arches égales, ou de `portees` (les mêmes que celles du modèle)
    const piles = [...ville.ponts, ...ville.loin].filter((p) => p.arches).map((p) => {
        const { lg, point } = repere(p, p.de);
        const eau = Array.from({ length: Math.floor(lg * 2) + 1 }, (_, k) => k / 2).filter((t) => dansPolygone(...point(t, 0), ville.bassin));
        const parts = p.portees ?? Array(p.arches).fill(1);
        const total = parts.reduce((a, b) => a + b);
        const bords = parts.map((_, k) => eau[0] + ((eau.at(-1) - eau[0]) * parts.slice(0, k).reduce((a, b) => a + b, 0)) / total).slice(1);
        return { p, bords, demi: (p.pile ?? 3) / 2 };
    });
    const passes = new Set();
    for (const [de, a] of [['cite', 'champ-de-mars']]) {
        const tr = traversee(ligne, de, a);
        for (let t = 0; t <= tr.duree; t += 0.05) {
            const b = positionBateau(tr, t);
            for (const avant of [emprise.arriere, -5, 0, 5, emprise.avant]) for (const s of [-1, 1]) {
                const q = aBord(b, { cote: s * emprise.demiLargeur * (Math.abs(avant) === 10 ? 0.55 : 1), avant });
                const c = [q.x, q.z];
                assert.ok(dansPolygone(...c, ville.bassin), `à terre en ${c}`);
                for (const port of retouches.ports) {
                    const r = repere(port, c);
                    assert.ok(r.t < 0 || r.t > r.lg || Math.abs(r.v) > port.largeur / 2, `sur ${port.id} en ${c}`);
                }
                for (const { p, bords, demi } of piles) {
                    const r = repere(p, c);
                    if (r.t < 0 || r.t > r.lg || Math.abs(r.v) > p.largeur / 2 + 3) continue;
                    passes.add(p.id);
                    assert.ok(bords.every((x) => Math.abs(r.t - x) > demi + 1.5), `pile de ${p.id} en ${c}`);
                }
            }
        }
    }
    assert.deepEqual([...passes].sort(), retouches.ponts.filter((p) => p.dessous).map((p) => p.id).sort(), 'les ponts où il passe ont leur dessous (caméra)');
});

test('ponts où passe le bateau : ouverts dessous pour la caméra, toujours fermés par leurs parapets pour un piéton', { skip: absent }, () => {
    const lus = octets.flatMap((o) => lireTerrain(o).obstacles);
    const [suspendus, parapets] = [lus.filter((o) => o.suspendu), lus.filter((o) => o.bas !== undefined)];
    assert.ok(suspendus.length > 50 && parapets.length > 20);
    assert.ok(suspendus.every((o) => o.min[1] >= 2), 'au-dessus des têtes : jamais un mur');
    assert.ok(parapets.every((o) => o.min[1] === -1000 && o.bas > 6));
    const camera = obstaclesPourCamera([...suspendus, ...parapets], () => 9);
    suspendus.forEach((o, k) => assert.deepEqual(camera[k], o, 'altitude absolue : pas relevée du sol'));
    parapets.forEach((o, k) => assert.equal(camera[suspendus.length + k].min[1], o.bas));
});

test('carte : aux limites de la scène, publiée, source citée ; voyage rapide : un lieu par quartier au moins, tous libres et à terre', { skip: absent }, () => {
    const carte = lireCarte(plan);
    for (const k of ['minX', 'maxX', 'minZ', 'maxZ']) assert.equal(carte[k], limites[k]);
    assert.match(carte.source, /IGN.*Etalab/);
    assert.ok(ressources[carte.image], 'image déclarée dans le manifeste');
    const lieux = lireLieux(plan);
    assert.equal(lieux.length, plan.lieux.length);
    assert.equal(lieuxDeLaCarte(plan, ligne).length, plan.lieux.length + 4, 'aucun identifiant en double');
    assert.deepEqual([...new Set(lieux.map((l) => quartierDe(plan.quartiers, l)))].sort(), ['q1', 'q2', 'q3', 'q4']);
    for (const l of lieux) assert.ok(libre(l.x, l.z, 1, terrain.obstacles) && !surLEau(l.x, l.z), l.nom);
});

test('rues de 1880 : chaque voie d\'aujourd\'hui classée, une source par nom, une raison par nom changé ou laissé vide', () => {
    const { noms, absentes, provisoire } = retouches.rues;
    assert.equal(provisoire, false, 'relus le 31/12/2026 (#759)');
    assert.doesNotMatch(readFileSync(new URL('../src/scenes/paris/plaques.json', import.meta.url), 'utf8'), /provisoire/);
    const liste = (r) => [r.aujourdhui].flat();
    const simple = (s) => s.normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase();
    for (const r of noms) {
        for (const s of r.sources ?? []) assert.ok(retouches.sources[s], `${r.nom} : ${s}`);
        if (r.nom) assert.ok(r.sources?.length, `${r.nom} : sans source`);
        const abrege = liste(r)[0].replace(/^QU /, 'Quai ').replace(/^R /, 'Rue ');
        if (!r.nom || simple(r.nom) !== simple(abrege)) assert.ok(r.raison, `${liste(r)[0]} : sans raison`);
    }
    for (const a of absentes) assert.ok(a.raison, a.aujourdhui);
    // Une voie coupée en deux noms (`zone`) est citée deux fois
    const entieres = [...noms.filter((r) => !r.zone), ...absentes].flatMap(liste);
    const coupees = new Set(noms.filter((r) => r.zone).flatMap(liste));
    assert.equal(new Set(entieres).size, entieres.length, 'voie classée deux fois');
    assert.deepEqual([...entieres, ...coupees].sort(), lire('../outils/ign/paris/voies.json').voies.map((v) => v.nom).sort());
});

test('plaques : les noms de 1880, écrites par carte.py ; aucun poteau dans l\'eau, un mur ou sur un lieu du plan', { skip: absent }, () => {
    const { plaques } = lire('../src/scenes/paris/plaques.json');
    const poses = new Set(plaques.flatMap((p) => p.noms));
    for (const nom of ['Avenue de Constantine', 'Quai de la Cité', 'Quai aux Fleurs', 'Boulevard du Palais']) assert.ok(poses.has(nom), nom);
    for (const nom of poses) assert.doesNotMatch(nom, /Lutèce|Corse|Mitterrand|Césaire|Chirac|Branly|Joffre|Lemonnier|Colonne|Jean-Paul|Libération|Grimaud|Christo/, nom);
    for (const p of plaques) {
        assert.ok(!surLEau(p.x, p.z), `${p.noms} dans l'eau`);
        assert.ok(!ville.batiments.some((b) => dansPolygone(p.x, p.z, b.emprise)), `${p.noms} dans un mur`);
        for (const l of [...niveaux.niveaux.map((n) => n.depart), plan.sortie, ...plan.lieux, ...plan.emplacements, ...ligne.embarcaderes.map((e) => e.passeur)]) assert.ok(distance(l, p) > 1, `${p.noms} sur ${l.id ?? 'un départ'}`);
    }
    const refaites = python(`import villes
villes.choisir('paris')
import carte, terrain
d, _ = terrain.charger()
print(json.dumps(carte.visibles(carte.carrefours(d['rues']), d)))`);
    assert.deepEqual(plaques.map(({ x, z, noms }) => ({ x, z, noms })), refaites.map(({ x, z, noms }) => ({ x, z, noms })));
});

test('veille de la fête (#757) : drapeaux sur l\'île surtout, aucun aux Tuileries ni au Champ-de-Mars ; mâts, caisses et fontaines là où l\'on passe', { skip: absent }, () => {
    const fete = python(`import ast
arbre = ast.parse(open(${JSON.stringify(`${ign}../blender/paris.py`)}, encoding='utf8').read())
print(json.dumps(next(ast.literal_eval(n.value) for n in arbre.body if isinstance(n, ast.Assign) and getattr(n.targets[0], 'id', None) == 'FETE')))`);
    const part = Object.fromEntries(fete.facades);
    assert.deepEqual(Object.keys(part), ['q1', 'q2']);
    assert.ok(part.q1 > 2 * part.q2 && part.q1 < 1, 'l\'île surtout, et tout le monde ne pavoise pas');
    const poses = lire('../outils/ign/paris/marche.json').filter((o) => /^(mat|livres|fontaine)-/.test(o.nom));
    const nombre = (nom) => poses.filter((o) => o.nom.startsWith(nom)).length;
    assert.ok(nombre('mat-') >= 10 && nombre('livres-') >= 10 && nombre('fontaine-') === fete.fontaines.length, `${nombre('mat-')} mâts, ${nombre('livres-')} caisses, ${nombre('fontaine-')} fontaines`);
    const vus = promenade(ile);
    for (const o of poses) {
        const [x, z] = [(o.min[0] + o.max[0]) / 2, (o.min[2] + o.max[2]) / 2];
        assert.ok(x > -760, `${o.nom} : rien aux Tuileries`);
        assert.ok(pres(vus, x, z, 2.5), `${o.nom} : hors d'atteinte`);
    }
    // Bateaux-lavoirs : dans l'eau, loin de la route du bateau
    for (const [[ax, az], [bx, bz], t] of fete.lavoirs) {
        const lg = Math.hypot(bx - ax, bz - az);
        const [ux, uz] = [(bx - ax) / lg, (bz - az) / lg];
        for (const [long, large] of [[0, 4], [13, 1.5], [-13, 1.5], [13, 6.5], [-13, 6.5]]) {
            const [x, z] = [ax + (bx - ax) * t + ux * long + uz * large, az + (bz - az) * t + uz * long - ux * large];
            assert.ok(surLEau(x, z), `bateau-lavoir à terre ou sous un pont en ${x.toFixed(0)}, ${z.toFixed(0)}`);
            assert.ok(plan.vehicule.trace.every(([a, b]) => Math.hypot(a - x, b - z) > 12), 'bateau-lavoir sur la route du bateau');
        }
    }
});

test('drapeaux du modèle (#757) : des centaines sur l\'île, moins sur la rive droite, aucun ailleurs', { skip: !existsSync(new URL('../ressources/modeles/paris-q1.glb', import.meta.url)) && 'modèles non construits' }, () => {
    const drapeaux = ['q1', 'q2', 'q3', 'q4'].map((q) => {
        const b = readFileSync(new URL(`../ressources/modeles/paris-${q}.glb`, import.meta.url));
        return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))).nodes.filter((n) => /-(drapeau|mat-pavoise)-/.test(n.name)).length;
    });
    assert.ok(drapeaux[0] > 200 && drapeaux[1] > 20 && drapeaux[1] < drapeaux[0] / 2, drapeaux.join(', '));
    assert.deepEqual(drapeaux.slice(2), [0, 0]);
});

test('vie de la ville (#757) : passants dans les quatre quartiers, omnibus à trois chevaux, tout à terre ; ni tour Eiffel ni Sacré-Cœur', { skip: absent }, () => {
    const vie = lireVie(plan);
    assert.equal(vie.trajets.length, plan.vie.trajets.length);
    assert.equal(vie.circuits.length, plan.vie.circuits.length);
    assert.ok(vie.circuits.some((c) => c.forme === 'omnibus'));
    const quartiers = new Set(vie.trajets.map((t) => quartierDe(plan.quartiers, t.points[0])));
    assert.equal(quartiers.size, 4);
    for (const { points } of vie.trajets) for (const p of points) assert.ok(!surLEau(p.x, p.z), `${p.x}, ${p.z}`);
    for (const c of vie.circuits) for (const p of c.boucle.points) assert.ok(!FORMES_CIRCUIT[c.forme].surEau && !surLEau(p.x, p.z), c.id);
    // Ni l'une ni l'autre n'existe en 1880
    for (const m of [...retouches.monuments, ...retouches.ajouter]) assert.doesNotMatch(`${m.id} ${m.nom} ${m.script}`, /eiffel|sacr[ée].c(œ|oe)ur/i);
});

test('Panthéon et Invalides (#836) : 83 et 107 m, à leur place de l\'IGN, hors de ce qu\'on visite, budgets ; esplanade ouverte du bateau à la façade', { skip: absent }, () => {
    const monument = (id) => retouches.monuments.find((m) => m.id === id);
    const r = python(`sys.path.insert(0, ${JSON.stringify(ign.replace(/ign\/$/, 'blender/monuments/'))})
import importlib, math, villes
villes.choisir('paris')
import terrain
d, _ = terrain.charger()
bassin = max(d['bassin'], key=len)
res = {}
for ident in ('pantheon', 'hotel-des-invalides'):
    m = next(m for m in d['monuments'] if m['id'] == ident)
    script = importlib.import_module(m['script'])
    for nom, detail, cle in (('pres', True, None), ('allege', False, None), ('silhouette', False, 'lointain-' + ident)):
        a = type('Atelier', (), {})()
        a.monument, a.detail, a.cle, a.reparti, a.pts, a.matieres, a.triangles, a.fautes = m, detail, cle, True, [], set(), 0, 0
        a.rgb = lambda h, f=1: tuple(min(1, int(h[i:i + 2], 16) / 255 * f) for i in (1, 3, 5)) + (1,)
        a.sol = lambda x, z: 9
        def ajouter(matiere, couleur, sommets, faces, uvs=None):
            a.matieres.add(matiere)
            a.pts += sommets
            for face in faces:
                a.triangles += len(face) - 2
                a.fautes += max(face) >= len(sommets) or any(not math.isfinite(v) for p in sommets for v in p)
        a.ajouter = ajouter
        script.construire(a)
        sommet = max(a.pts, key=lambda p: p[1])
        res[ident + ' ' + nom] = dict(triangles=a.triangles, fautes=a.fautes, matieres=sorted(a.matieres), cle=a.cle, haut=sommet[1] - script.SOL, axe=[sommet[0], sommet[2]],
            eau=any(terrain.dans(p[0], p[2], bassin) for p in a.pts), dedans=any(terrain.dans(p[0], p[2], d['contour']) for p in a.pts))
print(json.dumps(res))`);
    // Coupoles : longitude et latitude de l'IGN, ramenées au repère de la ville
    const lieux = { pantheon: [83, 2.34614, 48.84619, 5000], 'hotel-des-invalides': [107, 2.31254, 48.85503, 11500] };
    for (const [id, [haut, lon, lat, plafond]] of Object.entries(lieux)) {
        const m = monument(id);
        assert.ok(m.silhouette && m.provisoire && /plausible/.test(m.raison) && !m.pieces && !m.murs, `${id} : décor, sans obstacle`);
        for (const s of m.sources) assert.ok(retouches.sources[s], `${id} : ${s}`);
        const place = { x: (lon - 2.3488) * 73190, z: -(lat - 48.8534) * 111200 };
        for (const [suite, max] of [['pres', plafond], ['allege', plafond], ['silhouette', 2000]]) {
            const v = r[`${id} ${suite}`];
            assert.equal(v.fautes, 0, `${id} ${suite}`);
            assert.deepEqual(v.matieres, ['couleurs']);
            assert.ok(Math.abs(v.haut - haut) < 0.1, `${id} ${suite} : ${v.haut} m`);
            assert.ok(distance({ x: v.axe[0], z: v.axe[1] }, place) < 3, `${id} ${suite} : loin de sa place`);
            assert.ok(!v.eau && !v.dedans, `${id} ${suite} : dans la Seine ou dans la ville visitée`);
            assert.ok(v.triangles < max, `${id} ${suite} : ${v.triangles} triangles`);
            assert.match(v.cle, suite === 'silhouette' ? /^lointain-/ : /-loin$/);
        }
        assert.equal(r[`${id} pres`].triangles, r[`${id} allege`].triangles, 'rien ne change quand le détail arrive');
    }
    // La façade des Invalides regarde la Seine, le portique du Panthéon le couchant
    const [ux, uz] = monument('hotel-des-invalides').repere.axe;
    assert.ok(ux > 0.99 && Math.abs(uz) < 0.1);
    assert.ok(monument('pantheon').repere.axe[0] > 0.9);
    // Du bateau, dans l'axe de l'esplanade, rien devant la façade ; et aucun îlot tiré au sort sur les deux monuments
    const { trace } = plan.vehicule;
    const passages = trace.slice(1).flatMap(([x, z], k) => Array.from({ length: 10 }, (_, i) => [trace[k][0] + ((x - trace[k][0]) * i) / 10, trace[k][1] + ((z - trace[k][1]) * i) / 10]));
    const [cx, cz] = monument('hotel-des-invalides').repere.centre;
    const facade = [cx + uz * 227, cz - ux * 227];
    const enFace = passages.filter(([x, z]) => Math.abs((x - cx) * ux + (z - cz) * uz) < 60);
    assert.ok(enFace.length > 0, 'le bateau passe devant l\'esplanade');
    for (const [x, z] of enFace) {
        assert.ok(Math.hypot(x - facade[0], z - facade[1]) < 800);
        for (let t = 0.1; t < 1; t += 0.01) {
            const [a, b] = [x + (facade[0] - x) * t, z + (facade[1] - z) * t];
            assert.ok(!ville.batiments.some((m) => m.hauteur > 5 && dansPolygone(a, b, m.emprise)), 'un immeuble devant la façade');
            if (t > 0.15) assert.ok(retouches.horizon.vides.some((v) => dansPolygone(a, b, v)), `îlot possible devant la façade, à ${t.toFixed(2)}`);
        }
    }
    for (const id of Object.keys(lieux)) assert.ok(retouches.horizon.vides.some((v) => dansPolygone(...monument(id).repere.centre, v)), id);
});

test('silhouettes du modèle lointain (#836) : le Panthéon et les Invalides y sont, dessinés au-delà d\'un kilomètre', { skip: !existsSync(new URL('../ressources/modeles/paris-lointain.glb', import.meta.url)) && 'modèles non construits' }, () => {
    const b = readFileSync(new URL('../ressources/modeles/paris-lointain.glb', import.meta.url));
    const noms = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))).nodes.map((n) => n.name);
    for (const id of ['pantheon', 'hotel-des-invalides']) assert.ok(noms.some((n) => n.startsWith(`lointain-${id}-`)), id);
});

test('départ du niveau 1 (#848) : Félix est à l\'écran dès la prise en main, en portrait comme en paysage, pas derrière le joueur', () => {
    const { depart } = plan;
    const felix = plan.emplacements.find((e) => e.id === 'pont-neuf');
    // La caméra regarde comme le joueur, derrière lui (cameraDepart())
    const oeil = { x: depart.x - Math.sin(depart.angle) * RECUL_JOUEUR, z: depart.z - Math.cos(depart.angle) * RECUL_JOUEUR };
    const ecart = Math.abs(ecartAngle(depart.angle, angleVers(oeil, felix)));
    assert.ok(ecart < Math.atan(Math.tan(0.45) * (390 / 844)) - 0.015, `à ${ecart.toFixed(2)} rad du milieu : hors de l'écran`);
    assert.ok(ecart > 0.1, 'caché par le joueur');
});

test('photo de fin du niveau 2 (#848) : près d\'Ernest, la tour Saint-Jacques est derrière le groupe et le photographe a sa place', { skip: lieuPhoto ? false : 'terrains absents (voir tests/terrains.test.js)' }, () => {
    const ernest = plan.emplacements.find((e) => e.id === 'place-du-chatelet');
    const fond = plan.photo.fonds['place-du-chatelet'];
    for (const n of [1, 2, 5, 8]) {
        const p = choisirPlace({ centre: ernest, n, photographe: PHOTOGRAPHE, fond, ...lieuPhoto });
        assert.ok(p?.chambre, `${n} : pas de photographe`);
        assert.ok(Math.abs(ecartAngle(angleVers(p.oeil, p.cible), angleVers(p.oeil, fond))) < 0.1, `${n} : la tour n'est pas derrière`);
        assert.ok(Math.hypot(p.x - ernest.x, p.z - ernest.z) < 15, `${n} : loin d'Ernest`);
    }
});
