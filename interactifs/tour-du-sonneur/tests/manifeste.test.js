// Manifeste : ses valeurs par défaut, ses décors et ses bornes sont ceux du mini-jeu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DECORS } from '../../mini-jeux/src/tour-du-sonneur/parcours.js';
import { DEFAUTS, ETAGES_MAX, normaliser } from '../../mini-jeux/src/tour-du-sonneur/reglages.js';

const { configSchema: { properties } } = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url), 'utf8'));

test('valeurs par défaut du manifeste : celles du mini-jeu', () => {
    const defauts = Object.fromEntries(Object.entries(properties).map(([nom, p]) => [nom, p.default]));
    assert.deepEqual(normaliser({ ...defauts, titre: DEFAUTS.titre }), DEFAUTS);
});

test('décors et bornes du manifeste : acceptés tels quels par le mini-jeu', () => {
    const { etages, duree } = properties;
    const champs = etages.items.properties;
    assert.deepEqual(champs.decor.enum, DECORS);
    assert.equal(etages.maxItems, ETAGES_MAX);
    for (const borne of ['minimum', 'maximum']) {
        const etage = { decor: DECORS[1], nom: 'x', annonce: '', pigeons: champs.pigeons[borne], gouttes: champs.gouttes[borne], planches: false };
        const { duree: rendue, etages: [rendu] } = normaliser({ duree: duree[borne], etages: [etage] });
        assert.deepEqual([rendue, rendu], [duree[borne], etage]);
    }
});
