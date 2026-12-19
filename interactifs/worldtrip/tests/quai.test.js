/*
 * Marché du quai des Belges et mobilier de rue (#491) : les obstacles écrits par outils/blender/marseille.py
 * (outils/ign/marche.json, versionné) laissent libres les points du plan ; sur les vrais terrains (ressources hors Git,
 * tests sautés s'ils sont absents), on circule entre les étals sans rester bloqué : aucune poche fermée sur le quai,
 * l'allée et les traverses se parcourent à pied.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RAYON, libre, obstaclesAuSol, pasPersonnage } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { PORTEE } from '../src/logique/proximite.js';
import { dansPolygone, hauteurSol, NIVEAU_MER } from '../src/logique/terrain.js';
import { chemin, commandeVers, ligneLibre, nouveauTrajet, suivreTrajet } from '../src/logique/trajet.js';
import { lireVie } from '../src/logique/vie.js';
import { terrainsDe } from './aide-terrains.js';

const plan = JSON.parse(readFileSync(new URL('../src/scenes/marseille/plan.json', import.meta.url)));
const marche = JSON.parse(readFileSync(new URL('../outils/ign/marche.json', import.meta.url)));
// Bassin portuaire (eau visible) : derrière le bord du quai (#514), le relief au pas de 10 m reste « marchable » par endroits
const bassin = JSON.parse(readFileSync(new URL('../outils/ign/vieux-port.json', import.meta.url))).bassin
    .reduce((a, b) => (b.length > a.length ? b : a));
const plaques = JSON.parse(readFileSync(new URL('../src/scenes/marseille/plaques.json', import.meta.url))).plaques;
const terrains = terrainsDe(plan);
const absent = !terrains && 'ressources/terrains absent (blender -b -P outils/blender/marseille.py)';

/** Points du plan où l'on pose quelqu'un : emplacements, lieux du voyage rapide, départ, sortie, quais du ferry-boat. */
const pointsDuPlan = [
    ...plan.emplacements.map((e) => ({ ...e, nom: e.id })),
    ...plan.lieux.map((l) => ({ ...l, nom: `lieu ${l.id}` })),
    { ...plan.depart, nom: 'départ' },
    { ...plan.sortie, nom: 'sortie' },
    ...plan.ferry.embarcaderes.flatMap((f, i) => [{ ...f.passeur, nom: `passeur ${i}` }, { ...f.arrivee, nom: `arrivée ${i}` }]),
];

test('quai des Belges : étals, criée, piles, tonneaux, charrettes, réverbères, bornes et poteaux des plaques notés comme obstacles', () => {
    const sortes = (prefixe) => marche.filter((o) => o.nom.startsWith(prefixe)).length;
    assert.ok(sortes('etal-') >= 25, `${sortes('etal-')} étals`);
    for (const p of ['criee-', 'pile-', 'tonneau-', 'charrette-', 'reverbere-', 'borne-']) assert.ok(sortes(p) > 0, p);
    // Un poteau sous la plaque affichée par le jeu (#492), sauf au carrefour d'un lieu du voyage rapide
    assert.ok(sortes('plaque-') >= plaques.length - plan.lieux.length && sortes('plaque-') <= plaques.length);
    for (const o of marche.filter((x) => x.nom.startsWith('plaque-'))) {
        const k = Number(o.nom.slice(7));
        assert.deepEqual([o.cercle.x, o.cercle.z], [plaques[k].x, plaques[k].z]);
    }
    assert.equal(new Set(marche.map((o) => o.nom)).size, marche.length, 'noms uniques');
    for (const o of marche) {
        assert.ok(o.min[0] < o.max[0] && o.min[2] < o.max[2] && o.max[1] > 0, o.nom);
        assert.ok(o.min[1] < 1.8, `${o.nom} n'arrête pas le personnage`);
    }
});

test('quai des Belges : le mobilier laisse libres les points du plan et les trajets des passants', () => {
    const obstacles = indexer(marche);
    for (const p of pointsDuPlan) {
        assert.ok(libre(p.x, p.z, RAYON + 0.5, obstacles), `${p.nom} (${p.x}, ${p.z}) encombré`);
    }
    for (const tr of lireVie(plan).trajets) {
        for (let i = 1; i < tr.points.length; i++) {
            assert.ok(ligneLibre(tr.points[i - 1], tr.points[i], obstacles, plan.limites), `passants ${tr.id}, segment ${i}`);
        }
    }
});

/* ---- Sur les vrais terrains ---- */

const tous = terrains ? obstaclesAuSol([...terrains.obstacles, { nom: 'mer', mer: terrains.relief }]) : [];
const obstacles = indexer(tous);

/** Marche image par image de `depart` à `cible` (chemin(), suivreTrajet(), pasPersonnage()) : 'arrivé' ou 'coincé'. */
function marcher(depart, cible) {
    const etapes = chemin(depart, cible, { obstacles, limites: plan.limites, portee: PORTEE });
    if (!etapes) return { fin: 'sans chemin', position: depart };
    const trajet = nouveauTrajet(etapes, 0);
    let etat = { ...depart, angle: 0 };
    for (let image = 1; image < 30 * 120; image++) {
        const suite = suivreTrajet(trajet, etat, (image * 1000) / 30);
        if (!suite.etape) return { fin: suite.fin ? 'arrivé' : 'coincé', position: etat };
        etat = pasPersonnage(etat, commandeVers(etat, suite.etape), { lacet: 0, course: false, dt: 1 / 30, obstacles, limites: plan.limites });
    }
    return { fin: 'trop long', position: etat };
}

test('quai des Belges (terrains générés) : aucune poche fermée entre les étals, tout le quai rejoint la sortie', { skip: absent }, () => {
    // Cases de 0,5 m sur le quai, du bord de l'eau aux façades ; libres = le personnage y tient (ni obstacle ni mer, hors
    // du bassin)
    const [x0, x1, z0, z1, pas] = [-60, 5, -55, 50, 0.5];
    const nx = Math.round((x1 - x0) / pas) + 1;
    const nz = Math.round((z1 - z0) / pas) + 1;
    const ouvert = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
            const x = x0 + i * pas;
            const z = z0 + j * pas;
            ouvert[j * nx + i] = libre(x, z, RAYON, obstacles) && hauteurSol(terrains.relief, x, z) > NIVEAU_MER
                && !dansPolygone(x, z, bassin) ? 1 : 0;
        }
    }
    // Remplissage depuis la sortie (« Prendre le bateau ») ; une case du bord du rectangle compte comme reliée au reste
    const vu = new Uint8Array(nx * nz);
    const file = [];
    const depuis = Math.round((plan.sortie.z - z0) / pas) * nx + Math.round((plan.sortie.x - x0) / pas);
    assert.equal(ouvert[depuis], 1, 'sortie libre');
    vu[depuis] = 1;
    file.push(depuis);
    while (file.length) {
        const k = file.pop();
        const i = k % nx;
        const j = (k - i) / nx;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const a = i + di;
            const b = j + dj;
            if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
            const v = b * nx + a;
            if (ouvert[v] && !vu[v]) { vu[v] = 1; file.push(v); }
        }
    }
    // Garde-fou du remplissage : la sortie rejoint bien tout le quai (des milliers de cases)
    assert.ok(vu.reduce((n, v) => n + v, 0) > 10000);
    const poches = [];
    for (let k = 0; k < nx * nz; k++) {
        if (ouvert[k] && !vu[k]) poches.push(`${x0 + (k % nx) * pas}, ${z0 + Math.floor(k / nx) * pas}`);
    }
    assert.deepEqual(poches, [], `cases libres mais enfermées : ${poches.slice(0, 10).join(' ; ')}`);
});

test('quai des Belges (terrains générés) : on parcourt l\'allée des étals et les traverses à pied sans rester bloqué', { skip: absent }, () => {
    // Allée entre les deux rangées d'étals (8 et 13 m du bord de l'eau), d'un bout à l'autre ; traverses ; points du plan
    const allee = marche.filter((o) => o.nom.startsWith('etal-'));
    const zs = allee.map((o) => (o.min[2] + o.max[2]) / 2);
    const nord = allee[zs.indexOf(Math.min(...zs))];
    const sud = allee[zs.indexOf(Math.max(...zs))];
    const essais = [
        [{ x: nord.max[0] + 1.6, z: nord.min[2] - 2 }, { x: sud.max[0] + 1.6, z: sud.max[2] + 2 }],
        [plan.sortie, plan.depart],
        [plan.depart, plan.sortie],
        [plan.sortie, plan.emplacements.find((e) => e.id === 'marche-cote-nord')],
        [plan.sortie, plan.emplacements.find((e) => e.id === 'marche-cote-sud')],
        [plan.emplacements.find((e) => e.id === 'quai-poissonnieres'), plan.emplacements.find((e) => e.id === 'vers-rive-neuve')],
        [plan.emplacements.find((e) => e.id === 'milieu-du-quai'), plan.sortie],
    ];
    for (const [a, b] of essais) {
        const r = marcher({ x: a.x, z: a.z }, { x: b.x, z: b.z });
        assert.equal(r.fin, 'arrivé', `de ${a.x}, ${a.z} à ${b.x}, ${b.z} : ${r.fin} en ${r.position.x.toFixed(1)}, ${r.position.z.toFixed(1)}`);
    }
});

test('quai des Belges (terrains générés) : le nord du quai est à niveau, marchable, et le bassin reste de l\'eau (#512)', { skip: absent }, () => {
    // Creux du relief d'aujourd'hui (règle « relief » de outils/ign/1880.json) : le personnage y butait sur la « mer »
    const mer = { nom: 'mer', mer: terrains.relief };
    for (const [x0, x1, z0, z1] of [[-13, -5, -44, -38], [-13, -5, -74, -68]]) {
        for (let x = x0; x <= x1; x += 0.5) {
            for (let z = z0; z <= z1; z += 0.5) {
                assert.ok(hauteurSol(terrains.relief, x, z) > NIVEAU_MER, `${x}, ${z} pris pour de l'eau`);
                assert.ok(libre(x, z, RAYON, [mer]), `${x}, ${z} bloqué par la mer`);
            }
        }
    }
    // L'eau voisine (le bassin, devant le quai) reste bloquante
    for (const [x, z] of [[-60, -21], [-60, 0], [-70, -40], [-80, 20]]) {
        assert.ok(hauteurSol(terrains.relief, x, z) <= NIVEAU_MER, `${x}, ${z} : le bassin n'est plus de l'eau`);
        assert.ok(!libre(x, z, RAYON, [mer]), `${x}, ${z} : on marche sur l'eau`);
    }
});
