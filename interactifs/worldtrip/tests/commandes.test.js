import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    borneJoystick, directionClavier, directionJoystick, estToucheDeplacement, facteurMolette, facteurPincement,
} from '../src/logique/commandes.js';

test('clavier : ZQSD et WASD (mêmes codes physiques), flèches, diagonale normalisée, opposées annulées', () => {
    assert.ok(estToucheDeplacement('KeyW') && estToucheDeplacement('ArrowLeft'));
    assert.ok(!estToucheDeplacement('KeyE') && !estToucheDeplacement('ShiftLeft'));
    assert.deepEqual(directionClavier(new Set(['KeyW'])), { x: 0, y: -1, intensite: 1 });
    const diag = directionClavier(new Set(['KeyW', 'KeyD']));
    assert.ok(Math.abs(Math.hypot(diag.x, diag.y) - 1) < 1e-9);
    assert.deepEqual(directionClavier(new Set(['ArrowLeft', 'ArrowRight'])), { x: 0, y: 0, intensite: 0 });
    assert.deepEqual(directionClavier(new Set(['KeyE'])), { x: 0, y: 0, intensite: 0 });
});

test('joystick : zone morte, intensité progressive puis pleine, bouton gardé dans son cercle', () => {
    assert.equal(directionJoystick(3, 0, 50).intensite, 0);
    const moitie = directionJoystick(0, -30, 50);
    assert.equal(moitie.y, -1);
    assert.ok(moitie.intensite > 0.4 && moitie.intensite < 0.7);
    assert.equal(directionJoystick(200, 0, 50).intensite, 1);
    assert.deepEqual(borneJoystick(100, 0, 40), { x: 40, y: 0 });
    assert.deepEqual(borneJoystick(10, 0, 40), { x: 10, y: 0 });
});

test('zoom : doigts écartés ou molette vers l’écran avancent la caméra', () => {
    assert.ok(facteurPincement(100, 200) < 1);
    assert.ok(facteurPincement(200, 100) > 1);
    assert.equal(facteurPincement(0, 100), 1);
    assert.ok(facteurMolette(-100) < 1 && facteurMolette(100) > 1);
    assert.equal(facteurMolette(10000), facteurMolette(200));
});
