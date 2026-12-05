// Logique du quiz (#234) : configuration, questions, minuteur, verdict, scores, clavier. Sans React ni navigateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entierBorne, epreuveDuTheme, libelleTheme, normaliserConfig, questionsDuTheme, themesProposes } from '../src/logique/config.js';
import {
    aDesGains, annonceQuestion, annonceVerdict, apresVerdict, bonneReponseRevelee, estLeader, etatReponse, joueursAffiches,
    lettreReponse, minuteurActif, minuteurUrgent, progression, reponseDeLaTouche, tempsDeReponse, texteMinuteur, xpGagnes,
} from '../src/logique/partie.js';

const q = (question, reponses = ['a', 'b', 'c', 'd']) => ({ question, reponses });
const BRUTE = {
    tempsParQuestion: '15',
    nbQuestions: 2,
    themes: [
        { id: 'histoire', libelle: 'Histoire', questions: [q('Q1'), q('incomplète', ['a', 'b']), q('Q3'), q('Q4')] },
        { id: 'vide', questions: [q('trois réponses', ['a', 'b', 'c'])] },
        null,
        { id: 'sciences', questions: [q('S1')] },
    ],
};

test('normaliserConfig : bornes, défauts, thèmes et questions valides seulement', () => {
    const c = normaliserConfig(BRUTE);
    assert.equal(c.tempsParQuestion, 15);
    assert.equal(c.nbQuestions, 2);
    assert.equal(c.joueursMax, 8, 'défaut');
    assert.equal(c.modeBorne, false);
    assert.equal(c.bandeau, true);
    assert.deepEqual(c.themes.map((t) => [t.id, t.rang, t.libelle]), [['histoire', 0, 'Histoire'], ['sciences', 3, 'sciences']],
        'thème sans question valide retiré ; rang = position dans la configuration ; libellé = id à défaut');
    assert.deepEqual(c.themes[0].questions.map((x) => [x.question, x.rang]), [['Q1', 0], ['Q3', 2], ['Q4', 3]]);
    assert.equal(normaliserConfig({ tempsParQuestion: 999, nbQuestions: 0, joueursMax: 'beaucoup' }).tempsParQuestion, 300);
    assert.equal(normaliserConfig({ nbQuestions: 0 }).nbQuestions, 1);
    assert.deepEqual(normaliserConfig(null).themes, []);
    assert.equal(entierBorne('abc', 7, 0, 10), 7);
});

test('questions d’une partie : les premières du thème, avec leur rang pour le serveur', () => {
    const c = normaliserConfig(BRUTE);
    assert.deepEqual(questionsDuTheme(c, 'histoire'), [
        { id: 0, question: 'Q1', answers: ['a', 'b', 'c', 'd'] },
        { id: 2, question: 'Q3', answers: ['a', 'b', 'c', 'd'] },
    ]);
    assert.equal(questionsDuTheme(c, 'inconnu'), null);
    assert.deepEqual(epreuveDuTheme(c, 'sciences'), { epreuve: '/themes/3/questions' });
    assert.deepEqual(epreuveDuTheme(c, 'inconnu'), {});
    assert.deepEqual(themesProposes(c), [{ id: 'histoire', libelle: 'Histoire' }, { id: 'sciences', libelle: 'sciences' }]);
    assert.equal(libelleTheme(themesProposes(c), 'histoire'), 'Histoire');
    assert.equal(libelleTheme([], 'x'), 'x');
    assert.equal(libelleTheme([], null), '');
});

test('minuteur : actif seulement en partie, avec limite, avant la réponse ; alerte ; temps de réponse', () => {
    assert.ok(minuteurActif({ enCours: true, tempsParQuestion: 20, repondu: false, nbQuestions: 3 }));
    assert.ok(!minuteurActif({ enCours: true, tempsParQuestion: 0, repondu: false, nbQuestions: 3 }), 'pas de limite');
    assert.ok(!minuteurActif({ enCours: true, tempsParQuestion: 20, repondu: true, nbQuestions: 3 }));
    assert.ok(!minuteurActif({ enCours: true, tempsParQuestion: 20, repondu: false, nbQuestions: 0 }), 'questions pas encore chargées');
    assert.ok(!minuteurActif({ enCours: false, tempsParQuestion: 20, repondu: false, nbQuestions: 3 }));
    assert.equal(texteMinuteur(12), '⏱ 12 s');
    assert.equal(texteMinuteur(-1), '⏱ 0 s');
    assert.equal(texteMinuteur(0, { tempsEcoule: true }), '⏰ Temps écoulé !');
    assert.ok(minuteurUrgent(5) && !minuteurUrgent(6));
    assert.equal(tempsDeReponse(20, 14), 6);
    assert.equal(tempsDeReponse(0, 0), null);
});

test('verdict : bonne réponse révélée, état des boutons, suite, annonces', () => {
    assert.equal(bonneReponseRevelee({ juste: false, revele: { correcte: 2 } }), 2);
    assert.equal(bonneReponseRevelee({ juste: true }), null);
    assert.equal(bonneReponseRevelee({ revele: { correcte: '2' } }), null);

    const apres = { repondu: true, choisie: 1, bonne: 2 };
    assert.deepEqual([0, 1, 2, 3].map((i) => etatReponse(i, apres)), [null, 'incorrect', 'correct', null]);
    assert.deepEqual([0, 1].map((i) => etatReponse(i, { repondu: true, choisie: 1, bonne: null })), [null, null], 'rouge seulement une fois le verdict reçu');
    assert.equal(etatReponse(2, { repondu: false, choisie: null, bonne: 2 }), null);

    assert.equal(apresVerdict(0, 3), 'suivante');
    assert.equal(apresVerdict(2, 3), 'fin');

    const reponses = ['Paris', 'Lyon', 'Nantes', 'Lille'];
    assert.equal(annonceVerdict({ choisie: 0, juste: true, bonne: 0, reponses }), 'Bonne réponse !');
    assert.equal(annonceVerdict({ choisie: 1, juste: false, bonne: 0, reponses }), 'Mauvaise réponse. La bonne réponse était : Paris.');
    assert.equal(annonceVerdict({ choisie: null, juste: false, bonne: null, reponses }), 'Temps écoulé.');
    assert.equal(annonceQuestion({ index: 1, total: 10, question: 'Capitale ?', tempsParQuestion: 20 }), 'Question 2 sur 10 : Capitale ? Vous avez 20 secondes.');
    assert.equal(annonceQuestion({ index: 0, total: 1, question: 'Q', tempsParQuestion: 0 }), 'Question 1 sur 1 : Q');
});

test('clavier : 1 à 4 ou A à D choisissent une réponse', () => {
    assert.deepEqual(['1', '4', 'a', 'D', 'e', '5', 'Enter', '', null].map(reponseDeLaTouche), [0, 3, 0, 3, null, null, null, null, null]);
    assert.deepEqual([0, 3, 4].map(lettreReponse), ['A', 'D', '']);
});

test('scores : progression, joueurs, leader, gains', () => {
    assert.equal(progression(3, 4), 75);
    assert.equal(progression(5, 4), 100);
    assert.equal(progression(1, 0), 0);
    const etat = { joueurs: [{ nom: 'Ana', score: 2, leader: true }, { nom: 'Bob' }], presents: ['Ana'] };
    assert.deepEqual(joueursAffiches(etat), [
        { name: 'Ana', score: 2, isLeader: true, present: true },
        { name: 'Bob', score: 0, isLeader: false, present: false },
    ]);
    assert.ok(joueursAffiches({ joueurs: [{ nom: 'Bob' }], presents: [] })[0].present, 'présence inconnue : présent');
    assert.ok(estLeader(joueursAffiches(etat), 'Ana'));
    assert.ok(!estLeader(joueursAffiches(etat), 'Bob'));
    assert.equal(xpGagnes({ xp: [{ points: 10 }, { points: 5 }] }), 15);
    assert.ok(aDesGains({ xp: [], medailles: [{ libelle: 'M' }] }));
    assert.ok(!aDesGains({ xp: [], medailles: [] }));
    assert.ok(!aDesGains(null));
});
