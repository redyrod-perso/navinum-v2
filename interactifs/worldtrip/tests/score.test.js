import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gainsDuScore } from '../src/logique/score.js';

const etat = (objets, xp, monuments) => ({ objets: { faites: objets, total: 6 }, xp, monuments: { faites: monuments, total: 4 } });

test('capsule du HUD (#513) : rien au premier affichage ni sans changement', () => {
    assert.deepEqual(gainsDuScore(null, etat(2, 40, 1)), []);
    assert.deepEqual(gainsDuScore(etat(2, 40, 1), etat(2, 40, 1)), []);
});

test('capsule du HUD (#513) : « +1 » par compteur qui augmente, texte lu', () => {
    assert.deepEqual(gainsDuScore(etat(2, 40, 1), etat(3, 80, 1)), [
        { cle: 'objets', gain: 1, texte: '+1 objet : 3 sur 6' },
        { cle: 'xp', gain: 40, texte: '+40 XP : 80 au total' },
    ]);
    assert.deepEqual(gainsDuScore(etat(0, 0, 1), etat(0, 0, 3)), [{ cle: 'monuments', gain: 2, texte: '+2 monuments : 3 sur 4' }]);
});

test('capsule du HUD (#513) : une baisse ou un autre total (autre destination) ne compte pas', () => {
    assert.deepEqual(gainsDuScore(etat(3, 40, 1), etat(1, 40, 1)), []);
    assert.deepEqual(gainsDuScore(etat(1, 40, 1), { ...etat(2, 40, 1), objets: { faites: 2, total: 9 } }), []);
});
