/*
 * Monuments lointains (#490) : homothétie de centre la caméra (même direction, même taille apparente, sous la distance
 * d'affichage) et éclat de la statue dorée.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { FONDU_PIED, PORTEE, RELAIS, eclat, homothetie, monumentDeSilhouette, opacitePied, silhouette } from '../src/logique/lointain.js';

const image = ({ k, position }, p) => ({ x: position.x + k * p.x, y: position.y + k * p.y, z: position.z + k * p.z });
const direction = (c, p) => {
    const d = Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z);
    return [(p.x - c.x) / d, (p.y - c.y) / d, (p.z - c.z) / d];
};

test('lointain : le centre du modèle est ramené à PORTEE de la distance d’affichage, dans la même direction', () => {
    const camera = { x: 6, y: 4, z: 0 };       // quai des Belges
    const centre = { x: -247, y: 185, z: 1239 }; // Notre-Dame-de-la-Garde
    const h = homothetie(camera, centre, 480);
    const c = image(h, centre);
    assert.ok(Math.abs(Math.hypot(c.x - camera.x, c.y - camera.y, c.z - camera.z) - PORTEE * 480) < 1e-6);
    direction(camera, c).forEach((v, i) => assert.ok(Math.abs(v - direction(camera, centre)[i]) < 1e-9));
});

test('lointain : la taille apparente ne change pas (angle entre deux points du modèle vu de la caméra)', () => {
    const camera = { x: -300, y: 6, z: -120 };
    const pied = { x: -264, y: 198, z: 1239 };
    const tete = { x: -264, y: 221, z: 1239 }; // la statue, 23 m plus haut
    const h = homothetie(camera, { x: -247, y: 185, z: 1239 }, 240);
    const angle = (a, b) => Math.acos(direction(camera, a).reduce((s, v, i) => s + v * direction(camera, b)[i], 0));
    assert.ok(h.k < 0.25);
    assert.ok(Math.abs(angle(pied, tete) - angle(image(h, pied), image(h, tete))) < 1e-9);
});

test('lointain : déjà assez près, le modèle reste en place (k = 1)', () => {
    const h = homothetie({ x: 0, y: 0, z: 0 }, { x: 0, y: 10, z: 100 }, 480);
    assert.equal(h.k, 1);
    assert.deepEqual(h.position, { x: 0, y: 0, z: 0 });
    assert.equal(homothetie({ x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 3 }, 480).k, 1);
});

test('lointain : le pied de la colline s’efface dans l’horizon, le reste est opaque (#593)', () => {
    const pied = 35; // Notre-Dame-de-la-Garde : le modèle de la colline s'arrête à 35 m d'altitude
    assert.equal(opacitePied(pied, pied), 0);
    assert.equal(opacitePied(pied - 5, pied), 0);
    assert.equal(opacitePied(pied + FONDU_PIED / 2, pied), 0.5);
    for (const y of [pied + FONDU_PIED, 150, 221]) assert.equal(opacitePied(y, pied), 1, `${y} m`);
    // La première couronne au-dessus du pied (70 m) est opaque : seul le bas de la pente est fondu
    assert.ok(pied + FONDU_PIED <= 70);
});

test('lointain : la statue brille par éclats, jamais sans les effets', () => {
    const valeurs = Array.from({ length: 400 }, (_, i) => eclat(i * 25));
    assert.ok(Math.min(...valeurs) >= 1 && Math.max(...valeurs) <= 1.8);
    assert.ok(Math.max(...valeurs) > 1.6, 'un reflet passe en 10 s');
    assert.ok(valeurs.filter((v) => v > 1.2).length < valeurs.length / 4, 'reflet bref');
    assert.ok(Array.from({ length: 100 }, (_, i) => eclat(i * 97, false)).every((v) => v === 1));
});

test('lointain : la scène de Marseille déclare son modèle lointain, publié avec les ressources', () => {
    const plan = JSON.parse(readFileSync(new URL('../src/scenes/marseille/plan.json', import.meta.url), 'utf8'));
    const manifeste = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url), 'utf8'));
    assert.equal(plan.lointain, 'modeles/marseille-lointain.glb');
    assert.ok(manifeste.configSchema['x-navinum'].ressources[plan.lointain], 'ressource non publiée');
});

test('silhouette : cachée quand le vrai monument se voit, montrée à la distance du relais quand il se perd dans la brume', () => {
    const centre = { x: 0, y: 60, z: 0 };
    const brume = { debut: 200, fin: 480 };
    const portee = { proche: 0.1, distance: 480 };
    const relais = brume.debut + RELAIS * (brume.fin - brume.debut);
    const de = (d) => silhouette({ x: d, y: 5, z: 0 }, centre, brume, portee);
    for (const d of [0, 100, relais - 1]) assert.equal(de(d).visible, false, `${d} m`);
    for (const d of [relais + 1, 480, 1500]) {
        const camera = { x: d, y: 5, z: 0 };
        const s = de(d);
        assert.equal(s.visible, true, `${d} m`);
        const c = image(s, centre);
        const vu = Math.hypot(c.x - camera.x, c.y - camera.y, c.z - camera.z);
        // Aussi voilée que le vrai monument au relais (4 % près : elle passe devant lui), dans la même direction
        assert.ok(vu <= relais + 1e-9 && vu > 0.96 * relais, `${d} m : à ${vu}`);
        direction(camera, c).forEach((v, i) => assert.ok(Math.abs(v - direction(camera, centre)[i]) < 1e-9));
    }
    // La brume recule avec la caméra (vue de dessus) : le relais aussi
    assert.equal(silhouette({ x: 400, y: 5, z: 0 }, centre, { debut: 500, fin: 780 }, { proche: 0.1, distance: 780 }).visible, false);
});

test('silhouette : dessinée derrière les maisons qui cachent le monument, devant ce monument, jamais au-delà de la vue', () => {
    const centre = { x: 0, y: 5, z: 0 };
    const portee = { proche: 0.1, distance: 480 };
    const profondeur = (m) => (480 / 479.9) * (1 - 0.1 / m);
    for (const d of [275, 350, 480, 1500]) {
        const s = silhouette({ x: d, y: 5, z: 0 }, centre, { debut: 200, fin: 480 }, portee);
        const ecrite = s.recul + (1 - s.recul) * profondeur(s.k * d);
        assert.ok(ecrite >= profondeur(Math.min(0.96 * d, 430)) && ecrite < profondeur(Math.min(d, 480)) && ecrite < 1, `${d} m`);
    }
});

test('silhouette : reconnue au nom de son objet ; un monument hors de la ville n’en est pas une', () => {
    assert.equal(monumentDeSilhouette('lointain-grande-tour-couleurs'), 'grande-tour');
    for (const nom of ['lointain-couleurs', 'lointain-or', 'q1-0-0-couleurs', '', undefined]) assert.equal(monumentDeSilhouette(nom), null, nom);
});
