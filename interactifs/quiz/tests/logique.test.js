// Logique du quiz (#234) : configuration, questions, minuteur, verdict, scores, clavier. Sans React ni navigateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    cartelDe, entierBorne, epreuveDuTheme, libelleTheme, normaliserConfig, questionsDuTheme, surtitreCartel, themesProposes,
} from '../src/logique/config.js';
import {
    DELAI_ANECDOTE, DELAI_SUIVANTE, aDesGains, anecdoteRevelee, annonceQuestion, annonceVerdict, apresVerdict, bonneReponseRevelee, detailXp, dureeQuestion, secondesAvant, suiteEchec,
    classement, compteurArcade, delaiSuivante, estLeader, etatReponse, initiale, joueursAffiches, lettreReponse, minuteurActif, minuteurUrgent,
    ordinal, partRestante, progression, questionDeReprise, rangDe, unitePoints, reponseDeLaTouche, tempsDeReponse, tempsRestant, texteMinuteur, verdictAffiche, xpGagnes,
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
        { id: 0, question: 'Q1', answers: ['a', 'b', 'c', 'd'], cartel: null },
        { id: 2, question: 'Q3', answers: ['a', 'b', 'c', 'd'], cartel: null },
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
    assert.equal(annonceQuestion({ index: 1, total: 10, question: 'Capitale ?', tempsParQuestion: 20 }), 'Question 2 sur 10 : Capitale ? Tu as 20 secondes.');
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
    // Détail seulement si les XP viennent de plusieurs typologies (bonus « En équipe », #502)
    const joueur = [{ typologie: 'Joueur', points: 60 }, { typologie: 'Joueur', points: 20 }];
    assert.equal(detailXp({ xp: [...joueur, { typologie: 'En équipe', points: 20 }] }), 'Joueur 80, En équipe 20');
    assert.equal(detailXp({ xp: joueur }), null);
    assert.equal(detailXp({ xp: [...joueur, { typologie: 'En équipe', points: 0 }] }), null);
    assert.equal(detailXp(null), null);
    assert.ok(aDesGains({ xp: [], medailles: [{ libelle: 'M' }] }));
    assert.ok(!aDesGains({ xp: [], medailles: [] }));
    assert.ok(!aDesGains(null));
});

test('cartel (#234, partie 2) : œuvre, légende, lieu et image facultatifs ; surtitre', () => {
    assert.equal(cartelDe({ question: 'Q' }), null);
    assert.equal(cartelDe({ oeuvre: '  ', legende: 3 }), null);
    const cartel = cartelDe({ oeuvre: ' Impression, soleil levant ', legende: 'Claude Monet, 1872', image: 'https://m/x.jpg' });
    assert.deepEqual(cartel, { oeuvre: 'Impression, soleil levant', legende: 'Claude Monet, 1872', lieu: null, image: 'https://m/x.jpg' });
    const c = normaliserConfig({ themes: [{ id: 't', questions: [{ ...q('Q'), lieu: 'Salle 2', anecdote: 'jamais là' }] }] });
    assert.deepEqual(questionsDuTheme(c, 't')[0].cartel, { oeuvre: null, legende: null, lieu: 'Salle 2', image: null });
    assert.equal(surtitreCartel({ lieu: 'Salle 2' }, 'Impressionnistes'), 'Salle 2 · Impressionnistes');
    assert.equal(surtitreCartel(null, 'Histoire'), 'Histoire');
    assert.equal(surtitreCartel(null, ''), '');
});

test('anecdote révélée avec le verdict, délai de lecture, minuteur circulaire', () => {
    assert.equal(anecdoteRevelee({ juste: true, revele: { correcte: 1, anecdote: ' Le mot est resté. ' } }), 'Le mot est resté.');
    assert.equal(anecdoteRevelee({ juste: true, revele: { correcte: 1 } }), null);
    assert.equal(anecdoteRevelee({ juste: false, revele: { anecdote: '   ' } }), null);
    assert.equal(anecdoteRevelee({ juste: true, revele: null }), null);
    assert.equal(anecdoteRevelee(undefined), null);
    assert.equal(annonceVerdict({ choisie: 0, juste: true, bonne: 0, reponses: ['a'], anecdote: 'Le mot est resté.' }), 'Bonne réponse ! Le savais-tu ? Le mot est resté.');
    assert.equal(annonceVerdict({ choisie: null, juste: false, bonne: 1, reponses: ['a', 'b'], anecdote: 'X.' }), 'Temps écoulé. La bonne réponse était : b. Le savais-tu ? X.');
    assert.equal(delaiSuivante(null), DELAI_SUIVANTE);
    assert.equal(delaiSuivante('Le mot est resté.'), DELAI_ANECDOTE);
    assert.ok(DELAI_ANECDOTE > DELAI_SUIVANTE);
    assert.equal(partRestante(5, 20), 0.25);
    assert.equal(partRestante(-1, 20), 0);
    assert.equal(partRestante(30, 20), 1);
    assert.equal(partRestante(5, 0), 0);
});

test('classement de fin : score décroissant, égalités au même rang, rang du joueur', () => {
    const joueurs = [{ name: 'Sam', score: 3 }, { name: 'Toi', score: 8 }, { name: 'Léa', score: 6 }, { name: 'Ana', score: 3 }];
    const liste = classement(joueurs);
    assert.deepEqual(liste.map((j) => `${j.rang}:${j.name}`), ['1:Toi', '2:Léa', '3:Ana', '3:Sam']);
    assert.equal(joueurs[0].name, 'Sam', 'la liste reçue n’est pas modifiée');
    assert.deepEqual(classement([{ name: 'A', score: 2 }, { name: 'B', score: 2 }]).map((j) => j.rang), [1, 1]);
    assert.deepEqual(classement(undefined), []);
    assert.deepEqual(rangDe(joueurs, 'Léa'), { rang: 2, sur: 4 });
    assert.equal(rangDe(joueurs, 'Inconnu'), null);
    assert.deepEqual([0, 1, 2].map(unitePoints), ['pt', 'pt', 'pts']);
    assert.equal(ordinal(1), '1er');
    assert.equal(ordinal(3), '3e');
    assert.equal(initiale(' léa'), 'L');
    assert.equal(initiale(''), '?');
});

test('compteur arcade (#427) : chiffres à largeur fixe, rang à plusieurs, phrase pour les lecteurs d’écran', () => {
    assert.deepEqual(compteurArcade({ score: 3, index: 3, total: 10 }), {
        score: '003', question: '04/10', rang: null, libelle: 'Score : 3 pts, question 4 sur 10',
    });
    const aPlusieurs = compteurArcade({ score: 1, index: 0, total: 5, rang: { rang: 2, sur: 12 } });
    assert.equal(aPlusieurs.question, '1/5');
    assert.equal(aPlusieurs.rang, '02/12');
    assert.equal(aPlusieurs.libelle, 'Score : 1 pt, question 1 sur 5, 2e sur 12');
    assert.equal(compteurArcade({ score: -2, index: 0, total: 3 }).score, '000');
});

test('verdict de la zone de retour : temps écoulé, juste, raté, en attente du serveur', () => {
    assert.deepEqual(verdictAffiche({ choisie: null, juste: null }), { classe: 'faux', titre: 'Temps écoulé' });
    assert.deepEqual(verdictAffiche({ choisie: 1, juste: true }), { classe: 'juste', titre: 'Bonne réponse ! + 1 pt' });
    assert.deepEqual(verdictAffiche({ choisie: 1, juste: false }), { classe: 'faux', titre: 'Raté' });
    assert.equal(verdictAffiche({ choisie: 2, juste: null }), null);
});

test('reprise après un rechargement (#505) : première question sans réponse, bornée au total', () => {
    assert.equal(questionDeReprise({ score: 0, erreurs: 0 }, 5), 0);
    assert.equal(questionDeReprise({ score: 2, erreurs: 1 }, 5), 3);
    assert.equal(questionDeReprise({ score: 3, erreurs: 2 }, 5), 5); // toutes répondues : fin à demander
    assert.equal(questionDeReprise({ score: 9, erreurs: 0 }, 5), 5);
    assert.equal(questionDeReprise(null, 5), 0);
    assert.equal(questionDeReprise({ score: -1, erreurs: 'x' }, 5), 0);
});

test('question reprise après un rechargement (#566) : temps restant, jamais plus que le temps de la question', () => {
    assert.equal(tempsRestant(20, 0), 20);
    assert.equal(tempsRestant(20, 10_000), 10);
    assert.equal(tempsRestant(20, 10_400), 10);
    assert.equal(tempsRestant(20, 19_999), 1);
    assert.equal(tempsRestant(20, 20_000), 0); // temps écoulé : question comptée sans réponse
    assert.equal(tempsRestant(20, 90_000), 0);
    assert.equal(tempsRestant(20, -500), 20);
    assert.equal(tempsRestant(20, undefined), 20);
    assert.equal(tempsRestant(0, 5_000), 0); // sans limite de temps
});

test('temps par question (#586) : celui du serveur, lu sur l’horloge', () => {
    assert.equal(dureeQuestion({ limite: 15 }, { tempsParQuestion: 20 }), 15, 'le serveur fait foi');
    assert.equal(dureeQuestion({ limite: null }, { tempsParQuestion: 20 }), 20);
    assert.equal(dureeQuestion(null, null), 0, 'pas de limite');
    assert.deepEqual([20_000, 19_001, 19_000, 1, 0, -5_000].map((ms) => secondesAvant(100_000 + ms, 100_000)), [20, 20, 19, 1, 0, 0]);
});

test('envoi d’une réponse qui échoue (#586) : trop tard = temps écoulé, réseau coupé = renvoi', () => {
    assert.deepEqual(['TEMPS_ECOULE', 'RESEAU', 'PARTIE_TERMINEE', 'SERVEUR', 'CONFLIT'].map(suiteEchec), ['temps-ecoule', 'renvoyer', 'fin', 'erreur', 'erreur']);
    assert.equal(suiteEchec('SESSION_INTROUVABLE'), 'fermee', 'partie fermée pendant une veille (#609) : dite par l’accueil');
    // Réponse arrivée trop tard : le quiz efface le choix, l'écran et l'annonce sont ceux du temps écoulé
    assert.deepEqual(verdictAffiche({ choisie: null, juste: false }), { classe: 'faux', titre: 'Temps écoulé' });
    assert.match(annonceVerdict({ choisie: null, juste: false, bonne: 1, reponses: ['a', 'b'] }), /^Temps écoulé\. La bonne réponse était : b\.$/);
});
