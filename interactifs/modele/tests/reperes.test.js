// Repères du journal temps réel (#440), avec un journal simulé. Un nouveau jeu garde ce test pour ses propres repères.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reperer, repereVerdict } from '../src/logique/reperes.js';

const journalSimule = () => {
    const notes = [];
    return { notes, api: { tempsReel: { journal: { noter: (evenement, donnees) => { notes.push([evenement, donnees]); return true; } } } } };
};

test('repères : verdict d\'une énigme, numérotée à partir de 1, sans la réponse saisie', () => {
    const { notes, api } = journalSimule();
    assert.equal(repereVerdict(api, { enigme: 0, juste: true }), true);
    assert.deepEqual(notes, [['enigme.verdict', { enigme: 1, juste: true }]]);
});

test('repères : sans journal (bac à sable), rien n\'est noté et rien ne casse', () => {
    assert.equal(reperer({}, 'enigme.verdict', {}), false);
    assert.equal(reperer(undefined, 'enigme.verdict', {}), false);
});
