import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AMBIANCE_NEUTRE, choisirAmbiance, horizonTeinte, lireAmbiance } from '../src/logique/ambiance.js';
import { CRANS, DEBUT_BRUME, decalageBrume, reculMaximal, reculNet } from '../src/logique/qualite.js';

const marseille = JSON.parse(readFileSync(new URL('../src/scenes/marseille/plan.json', import.meta.url)));

test('ambiances de Marseille : trois, déclarées par la configuration, « apres-midi » par défaut', () => {
    assert.deepEqual(Object.keys(marseille.ambiances), ['apres-midi', 'midi', 'matin']);
    assert.equal(choisirAmbiance(marseille).nom, 'apres-midi');
    assert.equal(choisirAmbiance(marseille, 'matin').nom, 'matin');
    // `?ambiance=` inconnue : celle par défaut (pas d'erreur)
    assert.equal(choisirAmbiance(marseille, 'nuit').nom, 'apres-midi');
    assert.equal(choisirAmbiance(marseille, 'constructor').nom, 'apres-midi');
    // Chaque ambiance déclarée est complète telle quelle (aucune valeur ramenée aux bornes ni remplacée)
    for (const [nom, a] of Object.entries(marseille.ambiances)) {
        const lue = lireAmbiance(nom, a);
        assert.deepEqual(lue.tons, a.tons, nom);
        assert.deepEqual(lue.ciel, a.ciel, nom);
        assert.equal(lue.brume, a.brume, nom);
        assert.equal(lue.soleil.intensite, a.soleil.intensite, nom);
    }
});

test('scène sans ambiance : réglages d\'avant (neutre), même avec `?ambiance=`', () => {
    assert.deepEqual(choisirAmbiance({}), lireAmbiance('neutre'));
    assert.deepEqual(choisirAmbiance({ ambiances: {} }, 'matin'), lireAmbiance('neutre'));
    const n = lireAmbiance('neutre');
    assert.deepEqual(n.tons, AMBIANCE_NEUTRE.tons);
    assert.equal(n.soleil.intensite, 1.6);
    assert.equal(n.brume, 1);
});

test('configuration abîmée : valeurs bornées, manquantes complétées, soleil toujours au-dessus de l\'horizon', () => {
    const a = lireAmbiance('x', {
        soleil: { direction: [1, 0.5, 0], couleur: [2, 'rouge', 0.5], intensite: 99 },
        brume: 0.1, tons: { exposition: -1 }, ciel: { teinte: [1, 1] },
    });
    assert.ok(a.soleil.direction[1] < 0);
    assert.ok(Math.abs(Math.hypot(...a.soleil.direction) - 1) < 1e-9);
    assert.deepEqual(a.soleil.couleur, [1, AMBIANCE_NEUTRE.soleil.couleur[1], 0.5]);
    assert.equal(a.soleil.intensite, 4);
    assert.equal(a.brume, 0.5);
    assert.equal(a.tons.exposition, 0.3);
    assert.equal(a.tons.contraste, AMBIANCE_NEUTRE.tons.contraste);
    assert.deepEqual(a.ciel.teinte, [1, 1, 1]);
});

test('horizon : couleur du thème teintée par l\'ambiance (aucune couleur en dur), bornée à 1', () => {
    const matin = choisirAmbiance(marseille, 'matin');
    assert.deepEqual(horizonTeinte([0.5, 0.5, 0.5], lireAmbiance('neutre')), [0.5, 0.5, 0.5]);
    assert.deepEqual(horizonTeinte([1, 1, 1], choisirAmbiance(marseille)), [1, 1, 0.96]);
    assert.ok(horizonTeinte([0.6, 0.8, 0.9], matin)[2] > 0.9);
});

test('brume plus proche (matin) : le recul net raccourcit, la brume recule davantage, le personnage reste net (#525)', () => {
    const matin = choisirAmbiance(marseille, 'matin');
    for (const c of CRANS) {
        assert.ok(reculNet(c, 1, matin.brume) < reculNet(c, 1), c.nom);
        const max = reculMaximal(c);
        assert.ok(decalageBrume(max, c, 1, matin.brume) >= decalageBrume(max, c, 1), c.nom);
        const debut = c.distance * DEBUT_BRUME * matin.brume + decalageBrume(max, c, 1, matin.brume);
        assert.ok(max < debut, c.nom);
    }
});
