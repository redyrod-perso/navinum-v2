// Essai de rendu « musée » (#672, outils/musee) : tour de drone régulier, en boucle, sans saut ni bâtiment traversé.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { DUREE_TOUR, VUES, lacetDuTour, obstaclesDuTour, oeilDuTour } from '../outils/musee/vues.js';
import { obstaclesPourCamera } from '../src/logique/camera.js';
import { indexer } from '../src/logique/grille.js';
import { dansPolygone, fusionnerReliefs, hauteurSol, lireTerrain } from '../src/logique/terrain.js';

const plan = JSON.parse(readFileSync(new URL('../src/scenes/bordeaux/plan.json', import.meta.url)));
const fichier = (q) => new URL(`../ressources/${q.terrain}`, import.meta.url);
const absents = !plan.quartiers.every((q) => existsSync(fichier(q)));

test('le tour fait 360° et la fin rejoint le début', () => {
    const vue = VUES.bourse;
    const a = oeilDuTour(vue, { lacet: lacetDuTour(0) }).oeil;
    const b = oeilDuTour(vue, { lacet: lacetDuTour(DUREE_TOUR) }).oeil;
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 1e-6);
});

test('le monument au milieu du tour n’arrête pas la caméra, un mur au bord si', () => {
    const vue = VUES.quinconces;
    const { x, z } = vue.centre;
    const colonne = { min: [x + 8, 0, z - 2], max: [x + 12, 25, z + 2] };
    const mur = { min: [x + 30, 0, z - 20], max: [x + 34, 40, z + 20] };
    assert.deepEqual(obstaclesDuTour(vue, [colonne, mur]), [mur]);
    assert.ok(oeilDuTour(vue, { lacet: -Math.PI / 2 }, obstaclesDuTour(vue, [colonne, mur])).libre < 32);
});

test('Bordeaux : ni saut, ni bâtiment traversé, sur tout le tour', { skip: absents && 'ressources de Bordeaux absentes (hors Git)' }, () => {
    const terrains = plan.quartiers.map((q) => {
        const b = readFileSync(fichier(q));
        return lireTerrain(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    });
    const relief = fusionnerReliefs(terrains.map((t) => t.relief));
    const sol = (x, z) => hauteurSol(relief, x, z);
    const tous = obstaclesPourCamera(terrains.flatMap((t) => t.obstacles), sol, plan.toits);
    for (const [nom, vue] of Object.entries(VUES)) {
        const obstacles = indexer(obstaclesDuTour(vue, tous));
        for (let k = 0; k < 720; k++) {
            const { oeil, libre } = oeilDuTour(vue, { lacet: (k * Math.PI) / 360 }, obstacles);
            assert.equal(libre, vue.recul, `${nom}, ${k / 2}° : recul ${libre}`);
            assert.ok(oeil.y > sol(oeil.x, oeil.z) + 5, `${nom}, ${k / 2}° : trop bas`);
            const dedans = tous.find((o) => o.polygone && oeil.y < o.max[1] + 0.5 && oeil.y > o.min[1] && dansPolygone(oeil.x, oeil.z, o.polygone));
            assert.equal(dedans, undefined, `${nom}, ${k / 2}° : dans un bâtiment`);
        }
    }
});
