// Repères du journal temps réel (#440), avec un journal simulé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reperer, repereAttenteConjointe, repereNouveautes, repereSalle, repereVerdict } from '../src/reseau/reperes.js';

const journalSimule = () => {
    const notes = [];
    return { notes, api: { tempsReel: { journal: { noter: (evenement, donnees) => { notes.push([evenement, donnees]); return true; } } } } };
};

test('repères : salle, verdict, énigmes reçues et attente à deux, sans nom ni réponse', () => {
    const { notes, api } = journalSimule();
    repereSalle(api, { salle: 'observatoire', premiere: true });
    repereVerdict(api, { enigme: 2, ton: 'succes' });
    repereVerdict(api, { enigme: 3, code: 'VERROUILLE' });
    assert.equal(repereNouveautes(api, { resolues: [], ouvertes: [], moi: 'Léa' }), false, 'rien de nouveau : rien de noté');
    repereNouveautes(api, { resolues: [{ enigme: { rang: 2, titre: 'Le sceau' }, joueur: 'Tom' }], ouvertes: [{ rang: 4, titre: 'La carte' }], moi: 'Léa' });
    repereAttenteConjointe(api, { enigme: 5, prets: 1, requis: 2 });
    assert.deepEqual(notes, [
        ['salle.entree', { salle: 'observatoire', premiere: true }],
        ['enigme.verdict', { enigme: 2, ton: 'succes' }],
        ['enigme.verdict', { enigme: 3, code: 'VERROUILLE' }],
        ['enigmes.recues', { resolues: [{ enigme: 2, moi: false }], ouvertes: [4] }],
        ['enigme.attente-conjointe', { enigme: 5, prets: 1, requis: 2 }],
    ]);
    assert.ok(!JSON.stringify(notes).includes('Tom') && !JSON.stringify(notes).includes('sceau'), 'ni nom ni titre');
});

test('repères : sans journal (bac à sable), rien n\'est noté et rien ne casse', () => {
    assert.equal(reperer({}, 'salle.entree', {}), false);
});
