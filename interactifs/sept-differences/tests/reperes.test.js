// Repères du journal temps réel (#440), avec un journal simulé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reperer, repereClic, repereTrouvees } from '../src/logique/reperes.js';

const journalSimule = () => {
    const notes = [];
    return { notes, api: { tempsReel: { journal: { noter: (evenement, donnees) => { notes.push([evenement, donnees]); return true; } } } } };
};

test('repères : verdict du clic et trouvailles reçues, sans position ni nom', () => {
    const { notes, api } = journalSimule();
    repereClic(api, { type: 'trouve', index: 4 });
    repereClic(api, { type: 'rate', index: null });
    assert.equal(repereTrouvees(api, { avant: 2, apres: 2, total: 7 }), false, 'rien de nouveau : rien de noté');
    repereTrouvees(api, { avant: 2, apres: 3, total: 7 });
    assert.deepEqual(notes, [
        ['clic.verdict', { type: 'trouve', difference: 4 }],
        ['clic.verdict', { type: 'rate' }],
        ['differences.recues', { trouvees: 3, total: 7 }],
    ]);
});

test('repères : sans journal (bac à sable), rien n\'est noté et rien ne casse', () => {
    assert.equal(reperer({}, 'clic.verdict', {}), false);
});
