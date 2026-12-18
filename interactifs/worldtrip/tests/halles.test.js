/*
 * Halles de Noailles (#491, partie 2) : halle des Capucins (fruits, légumes, épices) et halles Delacroix (poissons),
 * dessinées par outils/blender/marseille.py (halles()). Leurs piliers, étals et mobilier sont notés dans
 * outils/ign/marche.json (versionné) ; les emplacements du plan sont dans les allées. Sur les vrais terrains (ressources
 * hors Git, tests sautés s'ils sont absents) : on entre dans chaque halle et on circule entre les étals sans rester
 * bloqué, aucune poche fermée sous la halle.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RAYON, libre, obstaclesAuSol, pasPersonnage } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { PORTEE } from '../src/logique/proximite.js';
import { dansPolygone } from '../src/logique/terrain.js';
import { chemin, commandeVers, nouveauTrajet, suivreTrajet } from '../src/logique/trajet.js';
import { terrainsDe } from './aide-terrains.js';

const plan = JSON.parse(readFileSync(new URL('../src/scenes/marseille/plan.json', import.meta.url)));
const marche = JSON.parse(readFileSync(new URL('../outils/ign/marche.json', import.meta.url)));
const terrains = terrainsDe(plan);
const absent = !terrains && 'ressources/terrains absent (blender -b -P outils/blender/marseille.py)';

const emplacement = (id) => plan.emplacements.find((e) => e.id === id);
const HALLES = [
    { id: 'capucins', halle: 'halle-des-capucins', etal: 'etal-des-capucins' },
    { id: 'delacroix', halle: 'halles-delacroix', etal: 'etal-delacroix' },
];

/** Obstacles de la halle `id` dans marche.json, par sorte (pilier, etal, reverbere, tonneau). */
const de = (id, sorte) => marche.filter((o) => o.nom.startsWith(`halle-${id}-${sorte}-`));

/** Boîte des piliers de la halle (son pourtour). */
function boite(id) {
    const p = de(id, 'pilier');
    return {
        x0: Math.min(...p.map((o) => o.cercle.x)), x1: Math.max(...p.map((o) => o.cercle.x)),
        z0: Math.min(...p.map((o) => o.cercle.z)), z1: Math.max(...p.map((o) => o.cercle.z)),
    };
}

test('halles de Noailles : piliers et étals notés comme obstacles, étals en polygones dans la halle', () => {
    for (const { id } of HALLES) {
        assert.ok(de(id, 'pilier').length >= 12, `${id} : piliers`);
        assert.ok(de(id, 'etal').length >= 6, `${id} : étals`);
        const b = boite(id);
        for (const o of de(id, 'etal')) {
            assert.equal(o.polygone.length, 4, o.nom);
            for (const [x, z] of o.polygone) {
                assert.ok(x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1, `${o.nom} hors de la halle`);
            }
        }
    }
    // Les étals du quai (« etal-… ») restent à part : l'allée du quai se mesure sans eux (tests/quai.test.js)
    assert.ok(marche.filter((o) => o.nom.startsWith('etal-')).every((o) => o.max[0] < 50));
});

test('halles de Noailles : les emplacements sont dans les allées, sous la halle, et libres', () => {
    const obstacles = indexer(marche);
    for (const { id, halle, etal } of HALLES) {
        const b = boite(id);
        for (const e of [emplacement(halle), emplacement(etal)]) {
            assert.ok(e.x > b.x0 && e.x < b.x1 && e.z > b.z0 && e.z < b.z1, `${e.id} hors de la halle ${id}`);
            assert.ok(libre(e.x, e.z, RAYON + 0.5, obstacles), `${e.id} encombré`);
        }
        // « devant un étal » : un étal à moins de 2,5 m
        const e = emplacement(etal);
        const proche = de(id, 'etal').some((o) => {
            const cx = o.polygone.reduce((s, p) => s + p[0], 0) / 4;
            const cz = o.polygone.reduce((s, p) => s + p[1], 0) / 4;
            return Math.hypot(cx - e.x, cz - e.z) < 2.5;
        });
        assert.ok(proche, `${e.id} n'est devant aucun étal`);
    }
});

/* ---- Sur les vrais terrains ---- */

const tous = terrains ? obstaclesAuSol([...terrains.obstacles, { nom: 'mer', mer: terrains.relief }]) : [];
const obstacles = indexer(tous);

/** Marche image par image de `depart` à `cible` : 'arrivé', 'coincé', 'sans chemin' ou 'trop long'. */
function marcher(depart, cible) {
    const etapes = chemin(depart, cible, { obstacles, limites: plan.limites, portee: PORTEE });
    if (!etapes) return { fin: 'sans chemin', position: depart };
    const trajet = nouveauTrajet(etapes, 0);
    let etat = { ...depart, angle: 0 };
    for (let image = 1; image < 30 * 240; image++) {
        const suite = suivreTrajet(trajet, etat, (image * 1000) / 30);
        if (!suite.etape) return { fin: suite.fin ? 'arrivé' : 'coincé', position: etat };
        etat = pasPersonnage(etat, commandeVers(etat, suite.etape), { lacet: 0, course: false, dt: 1 / 30, obstacles, limites: plan.limites });
    }
    return { fin: 'trop long', position: etat };
}

test('halles de Noailles (terrains générés) : aucune bâtisse sous la halle, aucune poche fermée entre les étals', { skip: absent }, () => {
    for (const { id, halle } of HALLES) {
        const b = boite(id);
        // Aucun bâtiment de l'IGN sous les piliers (le bâtiment bas des halles Delacroix est retiré, 1880.json)
        for (const p of de(id, 'pilier')) {
            const dessous = terrains.obstacles.filter((o) => o.polygone && dansPolygone(p.cercle.x, p.cercle.z, o.polygone));
            assert.deepEqual(dessous.map((o) => o.nom), [], `${p.nom} dans un bâtiment`);
        }
        // Cases de 0,5 m sur la boîte de la halle et 4 m autour ; remplissage depuis l'emplacement « à la halle »
        const pas = 0.5;
        const [x0, z0] = [b.x0 - 4, b.z0 - 4];
        const nx = Math.round((b.x1 - b.x0 + 8) / pas) + 1;
        const nz = Math.round((b.z1 - b.z0 + 8) / pas) + 1;
        const ouvert = new Uint8Array(nx * nz);
        for (let j = 0; j < nz; j++) {
            for (let i = 0; i < nx; i++) ouvert[j * nx + i] = libre(x0 + i * pas, z0 + j * pas, RAYON, obstacles) ? 1 : 0;
        }
        const e = emplacement(halle);
        const depuis = Math.round((e.z - z0) / pas) * nx + Math.round((e.x - x0) / pas);
        assert.equal(ouvert[depuis], 1, `${halle} libre`);
        const vu = new Uint8Array(nx * nz);
        const file = [depuis];
        vu[depuis] = 1;
        while (file.length) {
            const k = file.pop();
            const i = k % nx;
            const j = (k - i) / nx;
            for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const a = i + di;
                const c = j + dj;
                if (a < 0 || c < 0 || a >= nx || c >= nz) continue;
                const v = c * nx + a;
                if (ouvert[v] && !vu[v]) { vu[v] = 1; file.push(v); }
            }
        }
        // Les cases libres sous la halle sont toutes reliées à l'allée ; le remplissage sort de la halle (entrées)
        const poches = [];
        let dehors = 0;
        for (let k = 0; k < nx * nz; k++) {
            const x = x0 + (k % nx) * pas;
            const z = z0 + Math.floor(k / nx) * pas;
            const dessous = x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
            if (dessous && ouvert[k] && !vu[k]) poches.push(`${x}, ${z}`);
            if (!dessous && vu[k]) dehors++;
        }
        assert.deepEqual(poches, [], `${id} : cases libres mais enfermées : ${poches.slice(0, 10).join(' ; ')}`);
        assert.ok(dehors > 100, `${id} : on ne sort pas de la halle`);
    }
});

test('halles de Noailles (terrains générés) : depuis le lieu « Noailles », on va à pied à chaque halle et devant un étal', { skip: absent }, () => {
    const noailles = plan.lieux.find((l) => l.id === 'noailles');
    const essais = [];
    for (const { halle, etal } of HALLES) {
        essais.push([noailles, emplacement(halle)], [emplacement(halle), emplacement(etal)], [emplacement(etal), noailles]);
    }
    essais.push([emplacement('halle-des-capucins'), emplacement('halles-delacroix')]);
    for (const [a, b] of essais) {
        const r = marcher({ x: a.x, z: a.z }, { x: b.x, z: b.z });
        assert.equal(r.fin, 'arrivé', `de ${a.x}, ${a.z} à ${b.x}, ${b.z} : ${r.fin} en ${r.position.x.toFixed(1)}, ${r.position.z.toFixed(1)}`);
    }
});
