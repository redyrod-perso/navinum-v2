// Repères du journal temps réel (#440), avec un journal simulé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reperer, reperesEtat, repereTache } from '../src/reseau/reperes.js';

const journalSimule = () => {
    const notes = [];
    return { notes, api: { tempsReel: { journal: { noter: (evenement, donnees) => { notes.push([evenement, donnees]); return true; } } } } };
};

test('repères : tâche de l\'arbitre, entrepôt annoncé (délai mesuré), vote et fin, sans nom', () => {
    const { notes, api } = journalSimule();
    repereTache(api, { tache: 'depart', entrepot: null });
    const depart = { entrepot: 0, debut: 10_000, fin: false, vote: null, score: 0 };
    assert.equal(reperesEtat(api, null, depart, 7_000), 1);
    assert.equal(reperesEtat(api, depart, { ...depart, caisses: [] }, 8_000), 0, 'même entrepôt : rien de nouveau');
    const vote = { ...depart, vote: { a: 5, par: 'Tom', issue: 'refuse', non: 'Léa' } };
    reperesEtat(api, depart, vote, 12_000);
    reperesEtat(api, vote, { ...vote, entrepot: 2, debut: 30_000, fin: true, score: 9 }, 31_500);
    assert.deepEqual(notes, [
        ['arbitre.tache', { tache: 'depart', entrepot: null }],
        ['entrepot.annonce-recue', { entrepot: 0, dans: 3000 }],
        ['vote.issue', { issue: 'refuse' }],
        ['entrepot.annonce-recue', { entrepot: 2, dans: -1500 }],
        ['partie.fin-recue', { entrepot: 2, score: 9 }],
    ]);
    assert.ok(!JSON.stringify(notes).includes('Tom'), 'aucun nom');
});

test('repères : sans journal (bac à sable), rien n\'est noté et rien ne casse', () => {
    assert.equal(reperer({}, 'arbitre.tache', {}), false);
    assert.equal(reperesEtat({}, null, null, 0), 0);
});
