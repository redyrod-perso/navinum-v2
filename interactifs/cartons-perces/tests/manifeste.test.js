// Manifeste : ses valeurs par défaut et ses bornes sont celles du mini-jeu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CASES, DEFAUTS, LIGNES, normaliser } from '../../mini-jeux/src/cartons-perces/reglages.js';
import { reglagesDuJeu } from '../src/reglages.js';

const { configSchema: { properties } } = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url), 'utf8'));

test('valeurs par défaut du manifeste : celles du mini-jeu', () => {
    const defauts = Object.fromEntries(Object.entries(properties).map(([nom, p]) => [nom, p.default]));
    assert.deepEqual(normaliser({ ...defauts, titre: DEFAUTS.titre }), DEFAUTS);
});

test('bornes du manifeste : acceptées telles quelles par le mini-jeu', () => {
    const { motif, oeilLigne, oeilCase } = properties;
    assert.deepEqual([motif.minItems, motif.maxItems, oeilLigne.maximum, oeilCase.maximum], [LIGNES.min, LIGNES.max, LIGNES.max, CASES]);
    assert.ok(DEFAUTS.motif.every((l) => new RegExp(motif.items.pattern).test(l)));
    for (const borne of ['minimum', 'maximum']) {
        for (const cle of ['rythme', 'part']) assert.equal(normaliser({ [cle]: properties[cle][borne] })[cle], properties[cle][borne], cle);
    }
});

test('images de fin : chemin du jeu ou de la médiathèque en adresse complète, vide sans image', () => {
    const r = reglagesDuJeu({ part: 70, imageFin: 'fiche/fin.webp' }, 'http://jeu.test/interactifs/x/');
    assert.deepEqual(r, { part: 70, imageFin: 'http://jeu.test/interactifs/x/fiche/fin.webp', imageFinClin: '' });
});
