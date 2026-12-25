// Clavier à l'écran d'un écran du musée (#5) : node --test tests/Portail/clavier.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX, PAGES, ajouter, effacer, valide } from '../../assets/portail/clavier.js';

const taper = (texte, depart = '') => [...texte].reduce(ajouter, depart);

test('toutes les lettres, en AZERTY, les accents et les chiffres', () => {
    assert.equal([...PAGES.lettres.join('')].sort().join(''), 'abcdefghijklmnopqrstuvwxyz');
    assert.equal(PAGES.lettres[0], 'azertyuiop');
    for (const c of "0123456789éèêëàâçîïôùûüœ-'") assert.ok(PAGES.autres.join('').includes(c), c);
});

test('majuscule au début de chaque mot, accents compris', () => {
    assert.equal(taper('zoé'), 'Zoé');
    assert.equal(taper('élodie'), 'Élodie');
    assert.equal(taper('jean-luc le 2e'), 'Jean-Luc Le 2e');
});

test('espaces en trop refusés, longueur limitée', () => {
    assert.equal(taper('  a  b'), 'A B');
    assert.equal(taper('a'.repeat(30)).length, MAX);
});

test('effacer, et longueur minimale', () => {
    assert.equal(effacer('Zoé'), 'Zo');
    assert.equal(effacer(''), '');
    assert.deepEqual(['', 'Z', 'Z ', 'Zo'].map(valide), [false, false, false, true]);
});
