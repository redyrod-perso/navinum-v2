/*
 * Creux du relief d'aujourd'hui (#512, #522) : loin du bassin portuaire, des points de la grille RGE ALTI sont sous le
 * niveau de la mer (fouilles derrière la Bourse, abords du bassin de carénage…). Le modèle y montrait des trous d'eau
 * et le personnage y butait sur la « mer ». Les règles `relief` d'outils/ign/1880.json les relèvent au sol de 1880.
 * Sur les vrais terrains (ressources hors Git, tests sautés s'ils sont absents).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dansPolygone, NIVEAU_MER } from '../src/logique/terrain.js';
import { terrainsDe } from './aide-terrains.js';

const plan = JSON.parse(readFileSync(new URL('../src/scenes/marseille/plan.json', import.meta.url)));
const bassin = JSON.parse(readFileSync(new URL('../outils/ign/vieux-port.json', import.meta.url))).bassin
    .reduce((a, b) => (b.length > a.length ? b : a));
const terrains = terrainsDe(plan);
const absent = !terrains && 'ressources/terrains absent (python3 outils/ign/terrain.py)';

test('relief (terrains générés) : aucun creux sous le niveau de la mer hors du bassin, sauf au ras de l\'eau (#522)', { skip: absent }, () => {
    const { x0, z0, pas, nx, nz, altitudes } = terrains.relief;
    const point = (i, j) => [x0 + i * pas, z0 + j * pas];
    const dansLeBassin = (i, j) => dansPolygone(...point(i, j), bassin);
    const creux = [];
    for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
            if (altitudes[j * nx + i] > NIVEAU_MER || dansLeBassin(i, j)) continue;
            // Un point voisin dans le bassin : c'est le bord de l'eau (le mur du quai passe entre deux points de la grille)
            let auBord = false;
            for (let dj = -1; dj <= 1 && !auBord; dj++) {
                for (let di = -1; di <= 1 && !auBord; di++) {
                    const [a, b] = [i + di, j + dj];
                    auBord = a >= 0 && b >= 0 && a < nx && b < nz && dansLeBassin(a, b);
                }
            }
            if (!auBord) creux.push(`${point(i, j).map((v) => v.toFixed(0)).join(', ')} (${altitudes[j * nx + i]} m)`);
        }
    }
    assert.deepEqual(creux, [], `${creux.length} creux isolés : ${creux.slice(0, 10).join(' ; ')}`);
});
