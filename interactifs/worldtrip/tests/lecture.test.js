/*
 * Où en sont les coéquipiers sur l'écran de chargement (#581, src/logique/lecture.js) : signal relu sans confiance, ligne affichée.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encoderLecture, lireLecture, texteLecture } from '../src/logique/lecture.js';

const equipe = [{ nom: 'Léa', moi: true, statut: 'present' }, ...['Tom', 'Sam', 'Zoé'].map((nom) => ({ nom, moi: false, statut: 'present' }))];
const recu = (d) => lireLecture(encoderLecture(d));

test('signal : relu à l’identique ; données abîmées refusées', () => {
    assert.deepEqual(recu({ destination: 1, ecran: 2, total: 4 }), { destination: 1, ecran: 2, total: 4, entre: false });
    assert.deepEqual(recu({ destination: 0 }), { destination: 0, ecran: 0, total: 0, entre: false });
    for (const abime of [null, 'x', [], {}, { d: 0, e: 5, t: 4 }, { d: 0, e: -1, t: 4 }, { d: 0, e: 1.5, t: 4 }, { d: 0, e: '1', t: 4 }, { d: 0, e: 1, t: 1e9 }]) {
        assert.equal(lireLecture(abime), null);
    }
});

test('ligne de l’équipe : qui lit, qui a fini, qui est entré', () => {
    const lectures = new Map([
        ['Tom', recu({ destination: 0, ecran: 2, total: 4 })], ['Sam', recu({ destination: 0, ecran: 0, total: 4 })], ['Zoé', { destination: 0, entre: true }],
        ['Léa', recu({ destination: 0, ecran: 1, total: 4 })], ['Inconnu', { destination: 0, entre: true }],
    ]);
    assert.equal(texteLecture(equipe, lectures, 0), 'Tom lit l’écran 2 sur 4 · Tutoriel fini : Sam · Déjà sur place : Zoé');
    lectures.set('Tom', { destination: 0, entre: true });
    assert.equal(texteLecture(equipe, lectures, 0), 'Tutoriel fini : Sam · Déjà sur place : Tom, Zoé');
    const tous = new Map(['Tom', 'Sam', 'Zoé'].map((nom, i) => [nom, recu({ destination: 0, ecran: i + 1, total: 4 })]));
    assert.equal(texteLecture(equipe, tous, 0), 'Lisent le tutoriel : Tom, Sam, Zoé');
});

test('ligne de l’équipe : rien sur moi, un joueur parti, une autre destination, ou qui n’avait rien à lire', () => {
    const lectures = new Map([['Tom', recu({ destination: 1, ecran: 2, total: 4 })], ['Sam', recu({ destination: 0 })], ['Zoé', { destination: 0, entre: true }]]);
    const partie = equipe.map((m) => (m.nom === 'Zoé' ? { ...m, statut: 'parti' } : m));
    assert.equal(texteLecture(partie, lectures, 0), '');
    assert.equal(texteLecture(equipe, new Map(), 0), '');
});
