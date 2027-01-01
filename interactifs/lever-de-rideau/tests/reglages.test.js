// La page : adresses des images de la configuration, et manifeste d'accord avec les valeurs par défaut du mini-jeu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAUTS, normaliser } from '../../mini-jeux/src/lever-de-rideau/reglages.js';
import { reglagesDuJeu } from '../src/reglages.js';

const BASE = 'https://jeu.test/interactifs/x/index.html';
const { configSchema: { properties } } = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url), 'utf8'));

test('images : livrées avec le jeu ou de la médiathèque ; vides quand il n’y en a pas', () => {
    const r = reglagesDuJeu({ duree: 30, artistes: [{ personnage: 'roi', image: 'images/a.png' }, { personnage: 'arlequin' }], pieges: [{ image: 'https://navinum.test/medias/b.png' }] }, BASE);
    assert.deepEqual(r.artistes.map((a) => a.image), ['https://jeu.test/interactifs/x/images/a.png', '']);
    assert.equal(r.pieges[0].image, 'https://navinum.test/medias/b.png');
    assert.deepEqual([r.duree, r.decor.image], [30, '']);
    assert.deepEqual(normaliser(reglagesDuJeu({}, BASE)), normaliser());
});

test('manifeste : ses valeurs par défaut sont celles du mini-jeu', () => {
    const defauts = Object.fromEntries(Object.entries(properties).map(([nom, p]) => [nom, p.default]));
    assert.deepEqual(normaliser({ ...defauts, titre: DEFAUTS.titre }), normaliser());
});
