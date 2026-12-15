// Repères du journal temps réel (#440), avec un journal simulé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reperer, repereQuestion, repereReponse } from '../src/logique/reperes.js';

const journalSimule = () => {
    const notes = [];
    return { notes, api: { tempsReel: { journal: { noter: (evenement, donnees) => { notes.push([evenement, donnees]); return true; } } } } };
};

test('repères : question affichée et réponse, sans texte ni nom', () => {
    const { notes, api } = journalSimule();
    assert.equal(repereQuestion(api, { index: 0, total: 10, temps: 20 }), true);
    repereReponse(api, { index: 0, juste: false, temps: 7 });
    assert.deepEqual(notes, [
        ['question.debut', { question: 1, total: 10, temps: 20 }],
        ['question.reponse', { question: 1, juste: false, temps: 7 }],
    ]);
});

test('repères : sans journal (bac à sable), rien n\'est noté et rien ne casse', () => {
    assert.equal(reperer({}, 'question.debut', {}), false);
    assert.equal(reperer(null, 'question.debut', {}), false);
});
