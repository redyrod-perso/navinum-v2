/*
 * Carnet de l'équipe (#770) : un objet de mission trouvé par un joueur entre dans le carnet de tous, avec son nom, pour toute la partie ; il
 * reste à ramasser dans la scène des autres, sans doublon. Bonus du premier qui trouve : compté une fois dans les XP du voyage.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compteObjets, lireMemoire, memoireAEcrire, ramasser, ramassesDe, recevoir, recusDe, reunir } from '../src/logique/carnet.js';
import { suiteApresEtape } from '../src/logique/conversation.js';
import { RienAEcrire } from '../src/logique/equipe.js';
import { bonusGagne, lireSuivi, marquesDeMission, reunirSuivis, suiviAEcrire, xpDuVoyage } from '../src/logique/missions.js';
import { TROUVES_MAX, avecTrouvailles, dejaDansLeCarnet, lireTrouvailles, lireTrouves, mentionDe, nouvelleTrouvaille } from '../src/logique/trouvailles.js';

const objet = (id, x) => ({ id, type: 'objet', x, z: 0, donnees: { nom: id } });
const jules = { id: 'jules', type: 'pnj', x: 0, z: 0, donnees: { nom: 'Jules' } };
const chercher = (x) => ({ type: 'collecte', point: 'jules', consigne: 'Trouve', ouChercher: { id: `la-${x}`, x, z: 0 }, choix: [], reactions: {} });
const ville = {
    rang: 0, titre: 'Ville', scene: { id: 'ville', lieux: [] }, points: [jules, objet('billet', 40), objet('caillou', 41), objet('ancre', -80)],
    missions: [{ id: 'm', titre: 'M', pnj: 'jules', etapes: [chercher(40), chercher(-80), chercher(40)] }],
};
const voyage = [ville];
const VIDE = { lieux: [], objets: [], decouverts: [] };
const OU = '0/ville';
const BILLET = '0/ville/billet';
const etape = (n, rang = 1) => ({ rang, etape: n, ou: OU });
const suivi = (n) => ({ reussies: [], enCours: { id: 'm', etape: n, essais: [] } });
const recu = (cles, carnet = VIDE, retires = []) => recevoir(carnet, { cles, retires }, voyage);

test('l’objet trouvé par Léa garde son nom aux étapes et aux missions suivantes, le premier qui l’écrit l’emporte', () => {
    let brut = avecTrouvailles({ destination: 0 }, { ...etape(0), moi: 'Léa', objets: ['billet'] });
    assert.deepEqual(lireTrouves(brut), { [BILLET]: 'Léa' });
    assert.throws(() => avecTrouvailles(brut, { ...etape(0), moi: 'Tom', objets: ['billet'] }), RienAEcrire, 'Tom, au même instant');
    brut = avecTrouvailles(brut, { ...etape(1), moi: 'Tom', objets: ['ancre'] });
    assert.deepEqual(lireTrouves(brut), { [BILLET]: 'Léa', '0/ville/ancre': 'Tom' });
    // Étape suivante au même endroit, puis autre mission : le billet est déjà dans tous les carnets, ni écriture ni annonce
    assert.throws(() => avecTrouvailles(brut, { ...etape(2), moi: 'Tom', objets: ['billet'] }), RienAEcrire);
    const lieu = avecTrouvailles(brut, { ...etape(0, 2), moi: 'Tom', objets: ['billet'], lieu: true });
    assert.equal(lireTrouves(lieu)[BILLET], 'Léa');
    assert.equal(nouvelleTrouvaille(lireTrouvailles(brut, etape(0, 2)), lireTrouvailles(lieu, etape(0, 2)), 'Zoé').type, 'lieu', 'le billet n’est pas redit');
});

test('objet refusé à l’étape où il a été trouvé : il ressort des carnets ; un objet d’une étape d’avant y reste', () => {
    let brut = avecTrouvailles({}, { ...etape(0), moi: 'Léa', objets: ['caillou', 'billet'] });
    brut = avecTrouvailles(brut, { ...etape(0), moi: 'Tom', refuses: ['caillou'] });
    assert.deepEqual(lireTrouves(brut), { [BILLET]: 'Léa' });
    brut = avecTrouvailles(brut, { ...etape(1), moi: 'Tom', refuses: ['billet'] });
    assert.deepEqual(lireTrouves(brut), { [BILLET]: 'Léa' });
    const avant = recu(['0/ville/caillou', BILLET]);
    assert.deepEqual(recu([BILLET], avant, ['0/ville/caillou']).recus, [BILLET]);
});

test('état partagé abîmé ou trop plein : relu sans confiance, borné', () => {
    for (const trouves of [null, 'x', ['a'], { constructor: 'Léa', '0/ville': 'Léa', '0/ville/../x': 'Léa', [BILLET]: 3, '0/ville/a': '' }]) assert.deepEqual(lireTrouves({ trouves }), {});
    const plein = { trouves: Object.fromEntries(Array.from({ length: TROUVES_MAX }, (_, i) => [`0/ville/o${i}`, 'Léa'])) };
    const apres = avecTrouvailles(plein, { ...etape(0), moi: 'Tom', objets: ['billet'] });
    assert.equal(Object.keys(lireTrouves(apres)).length, TROUVES_MAX);
    assert.deepEqual(lireTrouvailles(apres, etape(0)).objets, [{ id: 'billet', par: 'Tom' }], 'la mission avance quand même');
});

test('reçu : dans le carnet et le compte, encore dans la scène ; ramassé ensuite, ni doublon ni compte en plus', () => {
    const carnet = recu([BILLET, '0/ville/inconnu', '3/ailleurs/x']);
    assert.deepEqual([carnet.objets, carnet.recus], [[], [BILLET]]);
    assert.equal(recu([BILLET], carnet), carnet, 'rien de nouveau : rien à enregistrer');
    assert.equal(compteObjets(carnet, ville), '1/3');
    assert.deepEqual([ramassesDe(carnet, ville), recusDe(carnet, ville)], [[], ['billet']]);
    const pris = ramasser(carnet, ville, 'billet', voyage);
    assert.deepEqual([pris.objets, pris.recus, compteObjets(pris, ville)], [[BILLET], undefined, '1/3']);
    assert.equal(recu([BILLET], pris), pris, 'il ne revient pas');
});

test('mémoire : un objet reçu survit au rechargement, sans le nom du coéquipier ; deux voyages réunis ne le comptent qu’une fois', () => {
    const etat = { carnet: recu([BILLET]), destination: 0, options: {}, missions: { reussies: [], enCours: null }, voyage };
    const ecrite = memoireAEcrire(etat);
    assert.ok(!JSON.stringify(ecrite).includes('Léa'));
    const lu = lireMemoire(ecrite, voyage);
    assert.deepEqual(lu.carnet, etat.carnet);
    const visite = lireMemoire(memoireAEcrire({ ...etat, carnet: ramasser(VIDE, ville, 'billet', voyage) }), voyage);
    assert.equal(reunir(lu, visite, voyage).carnet.recus, undefined);
    assert.deepEqual(reunir(lu, visite, voyage).carnet.objets, [BILLET]);
    const { recus, objets } = reunir(lireMemoire(ecrite, []), lireMemoire(memoireAEcrire({ ...etat, carnet: VIDE }), []), []).autresVilles.ville.carnet;
    assert.deepEqual([recus, objets], [[BILLET], []], 'ville qui n’est pas ouverte');
    assert.equal('recus' in memoireAEcrire({ ...etat, carnet: VIDE }).villes.ville.carnet, false);
});

test('l’objet reçu compte pour les étapes suivantes, même quand le verdict arrive avant l’état de la partie', () => {
    const recus = { objets: [{ id: 'billet', par: '' }], lieu: null, refuses: [] };
    assert.equal(marquesDeMission(ville, suivi(2), [], [], recus).cible, 'jules');
    const [mission] = ville.missions;
    assert.equal(suiteApresEtape(ville, jules, { mission, rang: 1 }, suivi(1), { recus }).type, 'etape');
    assert.equal(suiteApresEtape(ville, jules, { mission, rang: 1 }, suivi(1), { equipe: recus }).type, 'bouger', 'une trouvaille de l’étape finie ne vaut pas');
});

test('textes : qui l’a trouvé, avec son nom, « toi », ou l’équipe d’une partie d’avant', () => {
    assert.equal(mentionDe('Léa', { moi: 'Tom', recu: true }), 'Trouvé par Léa');
    assert.equal(mentionDe('Tom', { moi: 'Tom' }), 'Trouvé par toi');
    assert.equal(mentionDe(undefined, { recu: true }), 'Trouvé par ton équipe');
    assert.equal(mentionDe(undefined, { moi: 'Tom' }), null, 'ramassé en se promenant, ou seul');
    assert.equal(dejaDansLeCarnet('Léa'), 'C’est déjà dans ton carnet : Léa l’a trouvé.');
    assert.equal(dejaDansLeCarnet(undefined), 'C’est déjà dans ton carnet : ton équipe l’a trouvé.');
});

test('bonus : dans les XP du voyage et la mémoire ; sans lui, le suivi ne change pas', () => {
    const s = bonusGagne(bonusGagne({ reussies: [{ id: 'm', i: 0, e: [], x: 60 }], enCours: null }, 5), 5);
    assert.equal(xpDuVoyage(s), 70);
    assert.equal(xpDuVoyage(lireSuivi(suiviAEcrire(s), voyage)), 70);
    // Même voyage des deux côtés (invité revenu de sa connexion) : le bonus n'est pas compté deux fois
    assert.equal(reunirSuivis(s, structuredClone(s)).bonus, 10);
    assert.equal(reunirSuivis({ reussies: [] }, { reussies: [], bonus: 5 }).bonus, 5);
    for (const bonus of [undefined, 0, -5, 'x', 1e9]) assert.equal('bonus' in lireSuivi({ reussies: [], bonus }, voyage), false);
});
