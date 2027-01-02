// Manifeste : ses valeurs par défaut et ses bornes sont celles du mini-jeu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MECANISMES } from '../../mini-jeux/src/rouages/plan.js';
import { ARRIVEES, DEFAUTS, normaliser } from '../../mini-jeux/src/rouages/reglages.js';

const { configSchema: { properties } } = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url), 'utf8'));

test('valeurs par défaut du manifeste : celles du mini-jeu', () => {
    const defauts = Object.fromEntries(Object.entries(properties).map(([nom, p]) => [nom, p.default]));
    for (const cle of Object.keys(DEFAUTS)) if (cle !== 'titre') assert.deepEqual(defauts[cle], DEFAUTS[cle], cle);
    assert.deepEqual(normaliser({ ...defauts, titre: DEFAUTS.titre }), normaliser());
});

test('bornes du manifeste : acceptées telles quelles par le mini-jeu', () => {
    const { arrivee, combien, noms } = properties;
    assert.deepEqual([arrivee.enum, combien.minimum, combien.maximum, noms.maxItems], [ARRIVEES, 1, MECANISMES.length, MECANISMES.length]);
    for (const n of [combien.minimum, combien.maximum]) assert.equal(normaliser({ combien: n }).mecanismes.length, n);
});
