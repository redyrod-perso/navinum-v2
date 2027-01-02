/* Le côté que dit Lou reste vrai tant que sa bulle est là (#828) : src/logique/bulle-cote.js. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coteContraire } from '../src/logique/bulle-cote.js';
import { coteDuBut, dureeBulle } from '../src/logique/compagnon.js';
import { ecartAngle, pasPersonnage, tournerVers } from '../src/logique/deplacement.js';
import { suiviChemin } from '../src/logique/guidage.js';
import { angleVers, distance } from '../src/logique/proximite.js';
import { ligneLibre } from '../src/logique/trajet.js';
import { lire, parcours } from './aide-parcours.js';
import { obstaclesDeLaVille } from './aide-temoins.js';
import { terrainsDe } from './aide-terrains.js';

const IMAGE = 1000 / 30;

test('contraire : l’autre côté, nettement ; ni la caméra qui finit de tourner, ni « juste ici »', () => {
    const vu = (cote, degres) => coteContraire(cote, { position: { x: 0, z: 0 }, lacet: 1, vers: { x: Math.sin(1 + (degres * Math.PI) / 180) * 9, z: Math.cos(1 + (degres * Math.PI) / 180) * 9 } });
    assert.deepEqual([60, 0, -15, -25, -90].map((a) => vu('à gauche', a)), [false, false, false, true, true]);
    assert.deepEqual([-60, 0, 15, 25, 90].map((a) => vu('à droite', a)), [false, false, false, true, true]);
    assert.deepEqual([0, 80, 170].map((a) => vu('devant nous', a)), [false, false, true]);
    assert.deepEqual([180, 100, 10].map((a) => vu('derrière nous', a)), [false, false, true]);
    assert.equal(vu('juste ici', 180), false);
});

/**
 * Lou dit le côté, puis le joueur part en courant et prend les virages de la flèche. Rend le temps (ms) où sa bulle, 5 s à l'écran, dit l'autre côté que la
 * flèche ; `efface` : elle disparaît dès qu'elle est fausse.
 */
function suivre({ de, cible, obstacles, limites, camera, efface }) {
    const chemin = suiviChemin();
    let guide = chemin.pas({ position: de, cible, obstacles, limites, maintenant: 0, calcul: Infinity });
    let j = { x: de.x, z: de.z, angle: angleVers(de, guide.prochain), vitesse: 0, allure: 'repos' };
    let lacet = j.angle + camera;
    const cache = (b) => !ligneLibre(j, b, obstacles, limites, -0.3);
    const { cote } = coteDuBut({ position: j, lacet, prochain: guide.prochain, but: cible, cache });
    let faux = 0;
    for (let t = 0; t < dureeBulle('Le chemin est à droite !'); t += IMAGE) {
        const vers = angleVers(j, guide.prochain);
        j = { ...j, ...pasPersonnage(j, { x: -Math.sin(vers), y: -Math.cos(vers), intensite: 1 }, { lacet: 0, course: true, dt: IMAGE / 1000, obstacles, limites }) };
        lacet = tournerVers(lacet, j.angle, IMAGE / 1000, 3);
        guide = chemin.pas({ position: j, cible, obstacles, limites, maintenant: t, calcul: Infinity });
        const vu = coteDuBut({ position: j, lacet, prochain: guide.prochain, but: cible, cache }).vers;
        if (efface && coteContraire(cote, { position: j, lacet, vers: vu })) break;
        const ecart = ecartAngle(lacet, angleVers(j, vu));
        if ((cote === 'à droite' && ecart > 0.5) || (cote === 'à gauche' && ecart < -0.5)) faux += IMAGE;
    }
    return { cote, faux };
}

const { d } = parcours.find((p) => p.d.scene.id === 'bordeaux' && p.niveau === 'explorateur' && !p.equipe);
const terrains = terrainsDe(d.plan);
test('de la Grosse Cloche au pont de pierre, le trajet du porteur : « à droite » restait affiché au virage suivant, à gauche ; plus maintenant', { skip: !terrains && 'terrains absents (voir tests/terrains.test.js)' }, () => {
    const obstacles = obstaclesDeLaVille(d.plan, terrains)([]);
    const lieu = (id) => d.plan.lieux.find((l) => l.id === id);
    const base = { cible: { id: 'pont', x: lieu('pont-de-pierre').x, z: lieu('pont-de-pierre').z }, obstacles, limites: d.plan.limites };
    const [avant, apres] = [false, true].map((efface) => {
        const essais = [];
        for (let camera = -2; camera <= 2; camera += 0.4) for (const [dx, dz] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
            const de = { x: lieu('grosse-cloche').x + dx, z: lieu('grosse-cloche').z + dz };
            essais.push(suivre({ ...base, de, camera, efface }));
        }
        return essais.filter((e) => e.faux > 200);
    });
    assert.ok(avant.length > 0, 'le défaut se reproduit');
    assert.deepEqual(apres, []);
});

test('branchement : la bulle s’efface dans le jeu, pour chaque phrase qui dit un côté', () => {
    const main = lire('../src/main.js');
    assert.match(main, /else if \(bulleDepassee\(\)\) jeu\.ecran\.bulle\.cacher\(\);/);
    for (const appel of [...main.matchAll(/(?:direCompagnon|annoncerCompagnon)\([^;]*cote[^;]*;/g)].map((m) => m[0]).filter((a) => !a.startsWith('direCompagnon(situation, valeurs'))) assert.match(appel, /montre: /, appel);
});
