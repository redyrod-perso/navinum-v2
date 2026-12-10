// Décisions de l'arbitre (#370) : tâche à faire, présents d'un vote, caisses restées sans verdict. Logique pure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orphelins, presentsDuVote, tacheDeLArbitre } from '../src/logique/arbitrage.js';
import { DUREE_VOTE } from '../src/logique/entrepot.js';
import { VERDICT_ORPHELIN } from '../src/logique/equipe.js';

/** Entrepôt ouvert à 1000, 60 s de temps limite, deux caisses dont une rangée. */
const ouvert = (champs = {}) => ({
    entrepot: 0, debut: 1000, fin: false, plans: [{ limite: 60 }], caisses: [{ fixee: true }, { fixee: false }], vote: null, ...champs,
});
const humains = { presents: ['Léa', 'Sam'], bots: [] };

test('tâche de l\'arbitre : départ, passer, rien avant l\'ouverture ni après la fin', () => {
    assert.equal(tacheDeLArbitre(null, { maintenant: 0 }), 'depart');
    assert.equal(tacheDeLArbitre(ouvert(), { maintenant: 2000, aPasser: [4] }), 'passer', 'passer avant tout le reste');
    assert.equal(tacheDeLArbitre(ouvert(), { maintenant: 2000, aPasser: [4], passerPermis: false, ...humains }), 'orphelins',
        'passer refusé il y a peu : on attend, le reste continue');
    assert.equal(tacheDeLArbitre(ouvert(), { maintenant: 999 }), null, 'entrepôt annoncé, pas encore ouvert');
    assert.equal(tacheDeLArbitre(ouvert({ fin: true }), { maintenant: 2000 }), null, 'partie finie');
    assert.equal(tacheDeLArbitre(ouvert({ fin: true }), { maintenant: 2000, aPasser: [4] }), 'passer', 'partie finie : objets encore à passer');
});

test('tâche de l\'arbitre : vote clos quand tous les humains présents ont dit oui, ou échu', () => {
    const vote = { par: 'Léa', a: 2000, oui: ['Léa'] };
    assert.equal(tacheDeLArbitre(ouvert({ vote }), { maintenant: 3000, ...humains }), 'orphelins', 'Sam n\'a pas répondu');
    assert.equal(tacheDeLArbitre(ouvert({ vote: { ...vote, oui: ['Léa', 'Sam'] } }), { maintenant: 3000, ...humains }), 'clore');
    assert.equal(tacheDeLArbitre(ouvert({ vote }), { maintenant: 2000 + DUREE_VOTE, ...humains }), 'clore', 'échu');
    assert.equal(tacheDeLArbitre(ouvert({ vote }), { maintenant: 3000, presents: ['Léa', 'Bot'], bots: ['Bot'] }), 'clore',
        'le bot n\'est pas attendu');
    assert.equal(tacheDeLArbitre(ouvert({ vote: { ...vote, issue: 'refuse' } }), { maintenant: 3000, ...humains }), 'orphelins',
        'vote déjà fini : rien à clore');
});

test('tâche de l\'arbitre : entrepôt fini quand tout est rangé ou le temps écoulé (sans limite, jamais)', () => {
    assert.equal(tacheDeLArbitre(ouvert({ caisses: [{ fixee: true }] }), { maintenant: 2000, ...humains }), 'finir');
    assert.equal(tacheDeLArbitre(ouvert(), { maintenant: 61000, ...humains }), 'finir', 'temps écoulé');
    assert.equal(tacheDeLArbitre(ouvert(), { maintenant: 60999, ...humains }), 'orphelins');
    assert.equal(tacheDeLArbitre(ouvert({ plans: [{ limite: 0 }] }), { maintenant: 10 ** 9, ...humains }), 'orphelins');
});

test('présents d\'un vote : humains présents (moi toujours), puis les bots', () => {
    const joueurs = [{ nom: 'Léa' }, { nom: 'Sam' }, { nom: 'Noé', parti: true }, { nom: 'Bot', bot: true }];
    assert.deepEqual(presentsDuVote(joueurs, ['Sam'], 'Léa'), { presents: ['Léa', 'Sam', 'Bot'], bots: ['Bot'] });
    assert.deepEqual(presentsDuVote(joueurs, [], null), { presents: ['Léa', 'Sam', 'Bot'], bots: ['Bot'] }, 'présence inconnue : pas partis');
});

test('caisses orphelines : jugées après VERDICT_ORPHELIN ms dans une zone, oubliées quand elles n\'attendent plus', () => {
    const a = { element: 3, x: 2, y: 9 };
    const b = { element: 5, x: 4, y: 9 };
    let r = orphelins([a], new Map(), { entrepot: 0, maintenant: 1000 });
    assert.deepEqual(r.orphelines, []);
    r = orphelins([a, b], r.attentes, { entrepot: 0, maintenant: 1000 + VERDICT_ORPHELIN });
    assert.deepEqual(r.orphelines, [a], 'b vient d\'arriver');
    assert.equal(r.attentes.size, 2);
    r = orphelins([b], r.attentes, { entrepot: 0, maintenant: 1000 + 2 * VERDICT_ORPHELIN });
    assert.deepEqual(r.orphelines, [b]);
    assert.deepEqual([...r.attentes.keys()], ['0:5:4,9'], 'a a eu son verdict : oubliée');
    r = orphelins([b], r.attentes, { entrepot: 1, maintenant: 1000 + 2 * VERDICT_ORPHELIN });
    assert.deepEqual(r.orphelines, [], 'autre entrepôt : nouvelle attente');
});
