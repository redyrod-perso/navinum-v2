import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    DISTANCE_MAX, DISTANCE_MIN, MARGE, RECUL_MIN, TANGAGE_MAX, TANGAGE_MIN, cameraDepart, directionRecul, distanceBoite,
    lisserRecul, orbiter, placerCamera, reculLibre, visee, zoomer,
} from '../src/logique/camera.js';

const plan = JSON.parse(readFileSync(new URL('../src/scenes/marche/plan.json', import.meta.url)));
const proche = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);

test('la caméra se place derrière le personnage, au-dessus de ses épaules', () => {
    const cam = cameraDepart(Math.PI); // regarde vers -z
    const { position, cible } = placerCamera({ x: 0, z: 10 }, cam, 5);
    assert.ok(position.z > 10, 'derrière (au sud)');
    assert.ok(position.y > cible.y, 'au-dessus');
    proche(Math.hypot(position.x - cible.x, position.y - cible.y, position.z - cible.z), 5);
});

test('orbiter : glisser à droite regarde à droite, tangage et zoom bornés, axe inversable', () => {
    const cam = cameraDepart(Math.PI);
    const droite = orbiter(cam, 100, 0);
    // Regarder vers le nord puis tourner à droite : la caméra regarde un peu vers l'est (+x)
    assert.ok(Math.sin(droite.lacet) > 0);
    assert.equal(orbiter(cam, 0, 10000).tangage, TANGAGE_MAX);
    assert.equal(orbiter(cam, 0, -10000).tangage, TANGAGE_MIN);
    assert.ok(orbiter(cam, 0, 50, { inverser: true }).tangage < cam.tangage);
    assert.equal(zoomer(cam, 100).distance, DISTANCE_MAX);
    assert.equal(zoomer(cam, 0.01).distance, DISTANCE_MIN);
});

test('distance jusqu’à une boîte : devant, à côté, derrière, depuis l’intérieur', () => {
    const boite = { min: [2, 0, -1], max: [3, 2, 1] };
    proche(distanceBoite({ x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, boite), 2);
    assert.equal(distanceBoite({ x: 0, y: 1, z: 5 }, { x: 1, y: 0, z: 0 }, boite), Infinity);
    assert.equal(distanceBoite({ x: 0, y: 1, z: 0 }, { x: -1, y: 0, z: 0 }, boite), Infinity);
    assert.equal(distanceBoite({ x: 2.5, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, boite), Infinity);
});

test('la caméra ne passe jamais derrière un mur', () => {
    // Personnage dos à la façade ouest (x = -15), caméra qui regarde vers l'est : elle reculerait dans le mur
    const perso = { x: -13, z: 5 };
    const cam = { lacet: Math.PI / 2, tangage: 0.1, distance: 6 };
    const depart = visee(perso);
    const recul = reculLibre(depart, directionRecul(cam), cam.distance, plan.obstacles);
    const { position } = placerCamera(perso, cam, recul);
    assert.ok(position.x > -15 + MARGE / 2, `caméra en x=${position.x}`);
    assert.ok(recul < cam.distance);
    // Sans mur derrière, le recul voulu est gardé
    const libre = reculLibre(visee({ x: 0, z: 8 }), directionRecul({ lacet: Math.PI, tangage: 0.35, distance: 5 }), 5, plan.obstacles);
    proche(libre, 5);
});

test('collé au mur, la caméra garde un recul minimal ; au-dessus du parapet bas, elle passe', () => {
    const perso = { x: -14.6, z: 5 };
    const recul = reculLibre(visee(perso), directionRecul({ lacet: Math.PI / 2, tangage: 0.1 }), 6, plan.obstacles);
    assert.equal(recul, RECUL_MIN);
    // Face au nord près du parapet (hauteur 0,9) : la caméra est au-dessus, rien ne la raccourcit
    const parapet = reculLibre(visee({ x: 0, z: 14 }), directionRecul({ lacet: Math.PI, tangage: 0.35 }), 5, plan.obstacles);
    proche(parapet, 5);
});

test('le recul se raccourcit d’un coup et revient en douceur (aussitôt si mouvements réduits)', () => {
    assert.equal(lisserRecul(5, 2, 0.016), 2);
    const retour = lisserRecul(2, 5, 0.1);
    assert.ok(retour > 2 && retour < 5);
    assert.equal(lisserRecul(2, 5, 0.1, { reduit: true }), 5);
});
