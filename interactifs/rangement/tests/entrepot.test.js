// Verdict, erreurs, annulations, vote, caisses coincées et temps (section 3) ; suite des entrepôts. Logique pure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    alerte, annuler, aPasser, coincees, creerEntrepot, creerPartie, ecoule, entrepotSuivant, finDEntrepot, issueDuVote,
    jouer, juger, proposer, range, recommencer, restant, tirerPlan, verdictLocal, voter,
} from '../src/logique/entrepot.js';
import { miroir } from '../src/logique/plan.js';

const bas = (lignes) => [...Array(11 - lignes.length).fill('........'), ...lignes];
/** Deux caisses sur un plancher, deux zones au sol, sous les bords (éléments 40 et 41, étiquettes inde et chine). */
const PLAN = bas(['.c.d.c..', '.######.', '........', 'z......z', 'XXXXXXXX']);
const TABLE = { 40: 'inde', 41: 'chine' };
const entrepot = (options = {}) => creerEntrepot({ plan: PLAN, elements: [40, 41], etiquettes: ['inde', 'chine'], ...options });
const caisse = (e, id) => { const c = e.monde.caisses.find(k => k.id === id); return [c.x, c.y]; };
const suite = (e, ...sens) => sens.reduce((r, s) => jouer(r.entrepot, 0, s), { entrepot: e });

test('une caisse immobilisée dans une zone est à juger ; juste : fixée, l\'entrepôt est rangé quand toutes le sont', () => {
    const r = suite(entrepot(), 'gauche', 'gauche');
    assert.deepEqual(r.aJuger, [{ caisse: 0, element: 40, etiquette: 'inde' }]);
    assert.equal(verdictLocal(TABLE, 40, 'inde'), true);
    const fixee = juger(r.entrepot, 0, true);
    assert.equal(fixee.monde.caisses[0].fixee, true);
    assert.equal(fixee.erreurs, 0);
    assert.equal(range(fixee), false);
    assert.equal(range({ ...fixee, monde: { ...fixee.monde, caisses: fixee.monde.caisses.map(c => ({ ...c, fixee: true })) } }), true);
    // Une chute qui traverse une zone ne compte pas : seule l'immobilisation
    assert.deepEqual(suite(entrepot(), 'gauche').aJuger, []);
});

test('verdict faux : « ce n\'est pas sa place », une erreur, la caisse retourne à son départ', () => {
    const fausse = creerEntrepot({ plan: PLAN, elements: [41, 40], etiquettes: ['inde', 'chine'] });
    const r = suite(fausse, 'gauche', 'gauche');
    assert.equal(verdictLocal(TABLE, r.aJuger[0].element, r.aJuger[0].etiquette), false);
    const e = juger(r.entrepot, 0, false);
    assert.equal(e.erreurs, 1);
    assert.deepEqual(caisse(e, 0), [1, 6]);
    assert.equal(e.monde.caisses[0].fixee, false);
    assert.deepEqual(e.historique, [], 'un verdict ne s\'annule pas');
    assert.equal(verdictLocal(TABLE, 40, null), false, 'hors zone : jamais juste');
});

test('verdict faux, départ occupé : la case de repos libre la plus proche d\'où une zone libre reste atteignable', () => {
    // La caisse 1 a été poussée sur le départ de la caisse 0 : la 0 se replace à côté
    const plan = bas(['.cc.d...', '.######.', '........', 'z.......', 'XXXXXXXX']);
    let e = creerEntrepot({ plan, elements: [1, 2] });
    e = { ...e, monde: { ...e.monde, caisses: [{ ...e.monde.caisses[0], x: 0, y: 9 }, { ...e.monde.caisses[1], x: 1, y: 6 }] } };
    e = juger(e, 0, false);
    // (1, 5) sur la caisse 1 et (2, 6) sont plus proches, mais des impasses : la caisse n'y atteindrait plus la zone
    assert.deepEqual(caisse(e, 0), [1, 9], 'case la plus proche d\'où la zone libre reste atteignable');
    assert.equal(e.erreurs, 1);
});

test('annuler : 3 par entrepôt, défait le dernier mouvement de caisse (poussée + chute), pas les pas ni les verdicts', () => {
    let e = entrepot();
    assert.equal(annuler(e), null, 'rien à annuler');
    e = suite(e, 'gauche', 'gauche').entrepot;
    assert.deepEqual(caisse(e, 0), [0, 9]);
    const annule = annuler(e);
    assert.deepEqual(caisse(annule, 0), [1, 6], 'poussée et chute défaites');
    assert.equal(annule.annulations, 2);
    // Le docker avait pris la place de la caisse : il est posé sur la case libre la plus proche (sur la caisse)
    assert.deepEqual(annule.monde.dockers[0], { id: 0, x: 1, y: 5 }, 'le docker ne revient pas en arrière');
    assert.equal(annuler(juger(e, 0, true)), null, 'un verdict ne s\'annule pas');

    // Docker dans la case où la caisse revient : posé sur la case libre la plus proche
    const sur = { ...annule, monde: { ...e.monde, dockers: [{ id: 0, x: 1, y: 6 }] } };
    const pose = annuler({ ...sur, historique: e.historique });
    assert.deepEqual(caisse(pose, 0), [1, 6]);
    assert.notDeepEqual([pose.monde.dockers[0].x, pose.monde.dockers[0].y], [1, 6]);

    // Plus d'annulation
    assert.equal(annuler({ ...e, annulations: 0 }), null);
});

test('recommencer : tous les présents disent oui (le bot toujours), refusé au premier non, annulé après 20 s', () => {
    let e = proposer(entrepot(), 'Léa', 1000);
    assert.equal(issueDuVote(e, ['Léa', 'Sam'], 2000), 'en_cours');
    assert.equal(issueDuVote(e, ['Léa', 'Nellie'], 2000, ['Nellie']), 'accepte', 'le bot dit toujours oui');
    assert.equal(issueDuVote(voter(e, 'Sam', true), ['Léa', 'Sam'], 2000), 'accepte');
    assert.equal(issueDuVote(voter(e, 'Sam', false), ['Léa', 'Sam'], 2000), 'aucun', 'refusé au premier non');
    assert.equal(issueDuVote(e, ['Léa', 'Sam'], 21000), 'annule');
    assert.equal(proposer(e, 'Sam', 1500).vote.par, 'Léa', 'un vote à la fois');

    // Accepté : caisses non fixées au départ, annulations remises, caisses fixées gardées
    let jeu = suite(entrepot(), 'gauche', 'gauche').entrepot;
    jeu = juger(jeu, 0, true);
    jeu = suite(jeu, 'droite', 'droite', 'droite').entrepot;
    jeu = { ...jeu, annulations: 1 };
    const neuf = recommencer(jeu);
    assert.deepEqual(caisse(neuf, 0), [0, 9], 'fixée : reste');
    assert.deepEqual(caisse(neuf, 1), [5, 6], 'non fixée : à son départ');
    assert.equal(neuf.annulations, 3);
    assert.deepEqual(neuf.historique, []);
});

test('caisse coincée : elle ne peut plus atteindre aucune zone libre', () => {
    // Caisse 1 au sol contre le mur de droite : rien ne peut plus la pousser ; la caisse 0 peut encore tomber dans la zone
    const plan = bas(['.c.d....', '.######.', '........', 'z......c', 'XXXXXXXX']);
    const e = creerEntrepot({ plan, elements: [1, 2] });
    assert.deepEqual(coincees(e), [1]);
    // Zone prise par une caisse fixée : plus de zone libre pour la caisse 0
    const prise = { ...e, monde: { ...e.monde, caisses: [...e.monde.caisses, { id: 9, x: 0, y: 9, lourde: false, fixee: true, depart: { x: 0, y: 9 } }] } };
    assert.deepEqual(coincees(prise), [0, 1]);
});

test('temps : restant d\'après l\'heure du serveur, alerte dans les 30 dernières secondes, écoulé → caisses passées', () => {
    const e = entrepot({ debut: 10000, limite: 180 });
    assert.equal(restant(e, 10000), 180000);
    assert.equal(alerte(e, 10000 + 149999), false);
    assert.equal(alerte(e, 10000 + 150000), true);
    assert.equal(ecoule(e, 10000 + 179999), false);
    assert.equal(ecoule(e, 190000), true);
    assert.equal(restant(entrepot({ limite: 0 }), 999999), null, '0 : sans limite');
    assert.equal(ecoule(entrepot({ limite: 0 }), 999999), false);
    assert.deepEqual(aPasser(juger(suite(e, 'gauche', 'gauche').entrepot, 0, true)), [41], 'les caisses non fixées');
});

test('fin d\'un entrepôt : rangé ou temps écoulé → entrepôt suivant ; après le dernier, fin de partie', () => {
    let partie = creerPartie(['facile', 'moyen', 'difficile']);
    const e = entrepot({ debut: 0, limite: 60 });
    assert.equal(finDEntrepot(e, partie, 1000), null);
    const temps = finDEntrepot(e, partie, 60000);
    assert.equal(temps.cause, 'temps');
    assert.deepEqual(temps.passer, [40, 41]);
    assert.equal(temps.partie.entrepot, 1);
    const toutFixe = { ...e, monde: { ...e.monde, caisses: e.monde.caisses.map(c => ({ ...c, fixee: true })) } };
    assert.deepEqual(finDEntrepot(toutFixe, partie, 60000), { cause: 'range', passer: [], partie: { ...partie, entrepot: 1 } });
    partie = entrepotSuivant(entrepotSuivant(partie));
    assert.equal(partie.entrepot, 2);
    assert.equal(entrepotSuivant(partie).fin, true, 'dernier entrepôt réglé : fin de partie');
});

test('tirage d\'un plan selon la difficulté, retourné en miroir une fois sur deux', () => {
    const bibliotheque = [{ id: 'f1', difficulte: 'facile', plan: PLAN }, { id: 'm1', difficulte: 'moyen', plan: PLAN }];
    const suiteHasard = (...v) => () => v.shift();
    assert.deepEqual(tirerPlan(bibliotheque, 'facile', suiteHasard(0.1, 0.7)), { id: 'f1', miroir: false, plan: PLAN });
    assert.deepEqual(tirerPlan(bibliotheque, 'moyen', suiteHasard(0.1, 0.2)), { id: 'm1', miroir: true, plan: miroir(PLAN) });
    assert.equal(tirerPlan(bibliotheque, 'difficile'), null);
});
