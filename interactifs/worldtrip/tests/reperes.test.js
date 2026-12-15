// Repères du journal temps réel (#440), avec un journal simulé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reperer, repereFin, repereMission, repereReprise, repereVerdict } from '../src/logique/reperes.js';

const journalSimule = () => {
    const notes = [];
    return { notes, api: { tempsReel: { journal: { noter: (evenement, donnees) => { notes.push([evenement, donnees]); return true; } } } } };
};

test('repères : mission acceptée, verdict d\'étape, reprise et fin, sans nom ni réponse', () => {
    const { notes, api } = journalSimule();
    repereMission(api, { mission: 'epices' });
    repereVerdict(api, { etape: 2, juste: undefined });
    repereReprise(api, { etape: 'en_cours' });
    repereFin(api, { mission: 'epices' });
    assert.deepEqual(notes, [
        ['mission.debut', { mission: 'epices' }],
        ['mission.verdict', { etape: 2, juste: false }],
        ['mission.reprise', { etape: 'en_cours' }],
        ['mission.fin', { mission: 'epices' }],
    ]);
});

test('repères : sans journal (bac à sable), rien n\'est noté et rien ne casse', () => {
    assert.equal(reperer({}, 'mission.debut', {}), false);
});
