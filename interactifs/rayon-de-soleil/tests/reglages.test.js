// La page : adresse de l'image de la configuration, et manifeste d'accord avec les valeurs par défaut du mini-jeu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAUTS, FORMES, normaliser } from '../../mini-jeux/src/rayon-de-soleil/reglages.js';
import { reglagesDuJeu } from '../src/reglages.js';

const BASE = 'https://jeu.test/interactifs/x/index.html';
const { configSchema: { properties } } = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url), 'utf8'));

test('image : livrée avec le jeu ou de la médiathèque ; vide quand il n’y en a pas', () => {
    const image = (valeur) => reglagesDuJeu({ image: valeur, rayons: 4 }, BASE).image;
    assert.equal(image('images/a.png'), 'https://jeu.test/interactifs/x/images/a.png');
    assert.equal(image('https://navinum.test/medias/b.png'), 'https://navinum.test/medias/b.png');
    assert.equal(image(undefined), '');
    assert.deepEqual(normaliser(reglagesDuJeu({}, BASE)), normaliser());
});

test('manifeste : ses valeurs par défaut et ses formes sont celles du mini-jeu', () => {
    const defauts = Object.fromEntries(Object.entries(properties).map(([nom, p]) => [nom, p.default]));
    assert.deepEqual(normaliser({ ...defauts, titre: DEFAUTS.titre }), normaliser());
    assert.deepEqual(properties.forme.enum, FORMES);
});
