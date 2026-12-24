/*
 * Rejouer avec d'autres (#503) : fin d'un voyage fait seul, missions à refaire avec l'équipe, plusieurs parties de suite
 * dans la même page. L'affichage et la partie à deux se vérifient au navigateur (tests/parties/specs/worldtrip.spec.js).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RienAEcrire, lireVoyageCommun, missionLancee, missionsDeLEquipe } from '../src/logique/equipe.js';
import { marquesDeMission, missionAuPoint, missionRefaite, suiviDesOffres, voyageFini } from '../src/logique/missions.js';

const source = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const mission = (id, pnj) => ({ id, pnj, etapes: [{ point: pnj }] });
const marche = { missions: [mission('sardines', 'rosa')] };
const port = { missions: [mission('patente', 'medecin'), mission('passeur', 'marius')] };
const suivi = (...ids) => ({ reussies: ids.map((id) => ({ id, i: 0, e: [], x: 45 })), enCours: null });

test('voyage fini : toutes les missions de la dernière destination, plus rien en cours', () => {
    assert.equal(voyageFini([port], 0, suivi('patente')), false);
    assert.equal(voyageFini([port], 0, suivi('patente', 'passeur')), true);
    assert.equal(voyageFini([port], 0, { ...suivi('patente', 'passeur'), enCours: { id: 'autre' } }), false);
    assert.equal(voyageFini([marche, port], 0, suivi('sardines')), false, 'il reste une destination');
    assert.equal(voyageFini([marche, port], 1, suivi('patente', 'passeur')), true, 'on ne revient pas sur une destination quittée');
    assert.equal(voyageFini([{ missions: [] }], 0, suivi()), false, 'sans mission, pas de fin');
});

test('à plusieurs, les missions réussies seul se refont ; celles déjà faites par l’équipe, non', () => {
    const moi = suivi('patente', 'passeur');
    const medecin = { type: 'pnj', id: 'medecin' };
    assert.equal(missionAuPoint(port, medecin, suiviDesOffres(moi)), null, 'seul : rien à refaire');
    assert.equal(missionAuPoint(port, medecin, suiviDesOffres(moi, [])).offre.id, 'patente');
    assert.equal(missionAuPoint(port, medecin, suiviDesOffres(moi, ['patente'])), null);
    assert.deepEqual([...marquesDeMission(port, suiviDesOffres(moi, ['patente'])).offres], ['marius']);
    assert.equal(suiviDesOffres({ ...moi, enCours: { id: 'passeur' } }, []).enCours.id, 'passeur', 'la mission en cours reste');
});

test('refaite avec l’équipe : le carnet garde la première réussite', () => {
    const moi = { ...suivi('patente'), enCours: { id: 'patente', n: 3, e: [] } };
    assert.deepEqual(missionRefaite(moi), suivi('patente'));
});

test('missions faites par l’équipe : la finie est écrite quand la suivante est lancée', () => {
    const apres = missionLancee({ destination: 0, faites: ['a'], proposition: { mission: 'c', par: 'Tom' } }, 'b');
    assert.deepEqual(apres, { destination: 0, faites: ['a', 'b'] });
    assert.deepEqual(missionLancee({ proposition: { mission: 'c', par: 'Tom' } }), {});
    assert.throws(() => missionLancee({ faites: ['b'] }, 'b'), RienAEcrire);
    assert.throws(() => missionLancee(null), RienAEcrire);
    assert.deepEqual(lireVoyageCommun({ faites: ['a', 'a', '../x', 3] }, 1).faites, ['a']);
    const commun = lireVoyageCommun({ faites: ['a'] }, 1);
    assert.deepEqual(missionsDeLEquipe(commun, { fini: true, mission: { id: 'b' } }), ['a', 'b']);
    assert.deepEqual(missionsDeLEquipe(commun, { fini: false, mission: { id: 'b' } }), ['a']);
});

test('deux parties de suite dans la même page : rien de la première ne reste (épreuves au rang 1)', () => {
    const finir = source('groupe.js').match(/function finirGroupe\([\s\S]*?\n\}/)?.[0] ?? '';
    for (const champ of ['finies.clear()', 'suivies.clear()', 'commun = lireVoyageCommun(null, 1)', 'brut = null', 'sansIndice = null']) {
        assert.ok(finir.includes(`groupe.${champ}`), champ);
    }
});

test('?nvouverte= sans joueur : connexion demandée, comme avec un lien d’invitation ; jamais de panneau en mode borne', () => {
    assert.match(source('main.js'), /!jeu\.joueur && \(api\.multijoueur\.codeInvitation\(\) \|\| api\.multijoueur\.idPartieOuverte\(\)\)/);
    assert.match(source('main.js'), /const finAProposer = \(\) => !enGroupe\(\) && jeu\.garde && !etatLocal\.config\.modeBorne/);
});
