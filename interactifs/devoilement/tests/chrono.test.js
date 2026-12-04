// Compte à rebours du quiz du cartel (#253) : la pause fige le temps restant, la reprise repart de là.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creerChrono } from '../src/logique/chrono.js';

function horlogeSimulee() {
    let t = 1000;
    const h = () => t;
    h.avancer = (ms) => { t += ms; };
    return h;
}

test('le temps s\'écoule à l\'heure de l\'horloge, sans passer sous zéro', () => {
    const h = horlogeSimulee();
    const c = creerChrono(30, h);
    assert.equal(c.restant(), 30);
    h.avancer(12_500);
    assert.equal(c.restant(), 17.5);
    h.avancer(60_000);
    assert.equal(c.restant(), 0);
});

test('la pause fige le temps restant, la reprise repart de là', () => {
    const h = horlogeSimulee();
    const c = creerChrono(30, h);
    h.avancer(10_000);
    c.pause();
    assert.equal(c.enPause(), true);
    h.avancer(120_000); // deux minutes de pause
    assert.equal(c.restant(), 20, 'figé pendant la pause');
    c.reprendre();
    assert.equal(c.enPause(), false);
    assert.equal(c.restant(), 20, 'identique à la reprise');
    h.avancer(5_000);
    assert.equal(c.restant(), 15);
});

test('pauses répétées et appels en double sans effet', () => {
    const h = horlogeSimulee();
    const c = creerChrono(30, h);
    for (let i = 0; i < 3; i += 1) {
        h.avancer(2_000);
        c.pause();
        c.pause(); // déjà en pause : ne compte rien de plus
        h.avancer(50_000);
        c.reprendre();
        c.reprendre(); // déjà repris : ne remet pas le départ à zéro
    }
    assert.equal(c.restant(), 24);
    c.reprendre();
    h.avancer(1_000);
    assert.equal(c.restant(), 23);
});
