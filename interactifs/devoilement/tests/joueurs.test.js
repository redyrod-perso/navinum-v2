// Repères des joueurs (#333) : initiales sans doublon, parts de la jauge commune.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initiales, partsDevoilees } from '../src/logique/joueurs.js';

test('initiales : première lettre en majuscule, accents et emoji gardés, doublons numérotés', () => {
    assert.deepEqual(initiales(['léa', 'Pinceau']), ['L', 'P']);
    assert.deepEqual(initiales(['  émile', '« Zoé »', '42 Tom']), ['É', 'Z', '4']);
    assert.deepEqual(initiales(['🦊 Renard', '']), ['🦊', '?']);
    assert.deepEqual(initiales(['Marie', 'Mineur 2', 'Paul']), ['M1', 'M2', 'P'], 'même initiale : le rang la distingue');
});

test('parts de la jauge : surface de chaque joueur en pourcentage de l’intérieur', () => {
    const etat = { grille: { interieur: 200 }, joueurs: [{ rang: 0, surface: 50 }, { rang: 1, surface: 0 }, { rang: 2, surface: 30 }] };
    assert.deepEqual(partsDevoilees(etat), [{ joueur: 0, pourcentage: 25 }, { joueur: 1, pourcentage: 0 }, { joueur: 2, pourcentage: 15 }]);
});
