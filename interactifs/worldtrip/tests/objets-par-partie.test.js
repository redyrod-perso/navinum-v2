/*
 * Objets par partie (#840) : à plusieurs, seuls comptent les objets et les lieux de la partie ; ceux d'avant restent dans le carnet personnel,
 * qui reçoit aussi ce que la partie apporte. Rechargement, deuxième partie et retour au jeu seul.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    TAILLE_MEMOIRE, compteObjets, decouvertsDe, decouvrir, lireMemoire, memoireAEcrire, possede, ramassesDe, recusDe, reunir, villeNeuve,
} from '../src/logique/carnet.js';
import { carnetQuiCompte, ramasserIci, recevoirIci, voirEnPartie } from '../src/logique/carnet-partie.js';
import { RienAEcrire } from '../src/logique/equipe.js';
import { dejaFaitPour } from '../src/logique/objectif.js';
import { missionAuPoint, marquesDeMission, reponsesDeLEtape, suiviDesOffres, tailleJson, trouvaillesDuJoueur } from '../src/logique/missions.js';
import { signalesTrouves } from '../src/logique/objet-signale.js';
import { avecTrouvailles } from '../src/logique/trouvailles.js';

const objet = (id, x) => ({ id, type: 'objet', x, z: 0, donnees: { nom: id } });
const jules = { id: 'jules', type: 'pnj', x: 0, z: 0, donnees: { nom: 'Jules' } };
const ville = {
    rang: 0, titre: 'Ville', scene: { id: 'ville', lieux: [{ id: 'tour', nom: 'La tour' }, { id: 'pont', nom: 'Le pont' }] },
    points: [jules, objet('billet', 40), objet('ancre', -80), objet('caillou', 41)],
    missions: [{
        id: 'm', titre: 'M', pnj: 'jules', signalerObjet: true, etapes: [
            { type: 'collecte', point: 'jules', consigne: 'Trouve', ouChercher: { id: 'billet', x: 40, z: 0 }, choix: [], reactions: {} },
            { type: 'quiz', point: 'jules', consigne: 'Va voir', aVoir: { id: 'tour', nom: 'La tour', x: 9, z: 9 }, choix: [] },
        ],
    }],
};
const voyage = [ville];
const BILLET = '0/ville/billet';
const ANCRE = '0/ville/ancre';
/** Un joueur qui a trouvé seul le billet et vu la tour. */
const seul = () => ({ carnet: { lieux: ['0/ville'], objets: [BILLET], decouverts: ['0/tour'] }, carnetPartie: null });
const enCours = (etape) => ({ reussies: [], enCours: { id: 'm', etape, essais: [] } });
const relu = (etat) => lireMemoire(memoireAEcrire({ options: {}, destination: 0, missions: null, voyage, ...etat }), voyage);

test('objet trouvé seul, puis partie en équipe : dans la scène, pas au compteur, rien à écrire pour l’équipe', () => {
    const ici = carnetQuiCompte(seul(), 'g1');
    assert.deepEqual([ramassesDe(ici, ville), recusDe(ici, ville), compteObjets(ici, ville)], [[], [], '0/3']);
    assert.equal(possede(ici, BILLET), false);
    assert.deepEqual(signalesTrouves(ville, suiviDesOffres({ reussies: [], enCours: null }, []), ramassesDe(ici, ville)), []);
    const trouve = trouvaillesDuJoueur(ville, enCours(0), ramassesDe(ici, ville), decouvertsDe(ici, ville));
    assert.deepEqual(trouve, { objets: [], lieu: false });
    assert.throws(() => avecTrouvailles({}, { rang: 1, etape: 0, moi: 'Tom', ou: '0/ville', ...trouve }), RienAEcrire);
    // Seul : rien ne change, c'est le même carnet
    const etat = seul();
    assert.equal(carnetQuiCompte(etat, null), etat.carnet);
});

test('mission en équipe : ni l’objet ni le monument d’avant la partie ne règlent l’étape ; y aller pendant la partie, si', () => {
    let etat = seul();
    const marques = (etape) => {
        const ici = carnetQuiCompte(etat, 'g1');
        return marquesDeMission(ville, enCours(etape), ramassesDe(ici, ville), decouvertsDe(ici, ville));
    };
    assert.equal(marques(0).recherche.lieu.id, 'billet');
    assert.deepEqual(reponsesDeLEtape(ville.missions[0].etapes[0], ville, ramassesDe(carnetQuiCompte(etat, 'g1'), ville)), []);
    assert.equal(marques(1).voir.id, 'tour');
    const ici = carnetQuiCompte(etat, 'g1');
    assert.deepEqual(dejaFaitPour(ville, ville.missions[0], { ramasses: ramassesDe(ici, ville), decouverts: decouvertsDe(ici, ville) }).filter(Boolean), []);
    etat = { ...etat, ...ramasserIci(etat, 'g1', ville, 'billet', voyage) };
    etat = { ...etat, ...voirEnPartie(etat, 'g1', ville, ['tour'], voyage) };
    assert.equal(marques(0).cible, 'jules');
    assert.equal(marques(1).cible, 'jules');
    assert.equal(missionAuPoint(ville, jules, enCours(1), ['billet']).etape, 1);
});

test('trouvé en équipe : dans les deux carnets, sans doublon, ramassé ou reçu', () => {
    let etat = seul();
    etat = { ...etat, ...ramasserIci(etat, 'g1', ville, 'billet', voyage) };
    etat = { ...etat, ...recevoirIci(etat, 'g1', { cles: [BILLET, ANCRE] }, voyage) };
    assert.deepEqual([etat.carnet.objets, etat.carnet.recus], [[BILLET], [ANCRE]]);
    assert.deepEqual([etat.carnetPartie.objets, etat.carnetPartie.recus], [[BILLET], [ANCRE]]);
    assert.equal(compteObjets(carnetQuiCompte(etat, 'g1'), ville), '2/3');
    const encore = recevoirIci(etat, 'g1', { cles: [BILLET, ANCRE] }, voyage);
    assert.ok(encore.carnet === etat.carnet && encore.carnetPartie === etat.carnetPartie, 'rien de nouveau : rien à enregistrer');
    // Reçu alors que je l'avais trouvé seul : encore dans la scène de la partie, mon carnet n'y perd rien
    const recu = recevoirIci(seul(), 'g1', { cles: [BILLET] }, voyage);
    assert.deepEqual([recu.carnet.objets, recu.carnet.recus, recu.carnetPartie.recus], [[BILLET], undefined, [BILLET]]);
    // Seul : le carnet personnel, et aucun carnet de partie
    const a = ramasserIci({ ...seul(), carnetPartie: null }, null, ville, 'ancre', voyage);
    assert.deepEqual([a.carnet.objets, a.carnetPartie], [[BILLET, ANCRE], null]);
});

test('objet refusé : il ressort des deux carnets, sauf s’il était dans le mien avant la partie', () => {
    let etat = { carnet: { lieux: [], objets: [], decouverts: [] }, carnetPartie: null };
    etat = recevoirIci(etat, 'g1', { cles: [ANCRE] }, voyage);
    etat = recevoirIci(etat, 'g1', { cles: [], retires: [ANCRE] }, voyage);
    assert.deepEqual([etat.carnet.recus, etat.carnetPartie.recus], [undefined, undefined]);
    // Reçu dans une partie d'avant
    let autre = recevoirIci({ ...etat, carnetPartie: null }, 'g0', { cles: [ANCRE] }, voyage);
    autre = recevoirIci(autre, 'g1', { cles: [ANCRE] }, voyage);
    autre = relu(autre);
    autre = recevoirIci(autre, 'g1', { cles: [], retires: [ANCRE] }, voyage);
    assert.deepEqual([autre.carnet.recus, autre.carnetPartie.recus], [[ANCRE], undefined]);
});

test('rechargement ou absence : la partie est retrouvée, promenade comprise ; une autre partie repart de zéro ; seul, tout est là', () => {
    let etat = seul();
    etat = { ...etat, ...ramasserIci(etat, 'g1', ville, 'ancre', voyage) };
    etat = { ...etat, ...voirEnPartie(etat, 'g1', ville, ['pont'], voyage) };
    etat = { ...etat, carnet: decouvrir(etat.carnet, ville, ['pont'], voyage) };
    etat = relu(etat);
    const ici = carnetQuiCompte(etat, 'g1');
    assert.deepEqual([ramassesDe(ici, ville), decouvertsDe(ici, ville)], [['ancre'], ['pont']]);
    assert.deepEqual(ramassesDe(carnetQuiCompte(etat, null), ville), ['billet', 'ancre']);
    // Absent, il a joué seul entre-temps : la partie n'en sait rien
    etat = relu({ ...etat, ...ramasserIci(etat, null, ville, 'caillou', voyage) });
    assert.deepEqual(ramassesDe(carnetQuiCompte(etat, 'g1'), ville), ['ancre']);
    assert.deepEqual(ramassesDe(carnetQuiCompte(etat, 'g2'), ville), [], 'deuxième partie');
    etat = { ...etat, ...ramasserIci(etat, 'g2', ville, 'billet', voyage) };
    assert.deepEqual([etat.carnetPartie.groupe, etat.carnetPartie.objets, etat.carnetPartie.decouverts], ['g2', [BILLET], []]);
    assert.deepEqual(etat.carnet.objets.length, 3);
});

test('mémoire : revérifiée, absente sans partie, bornée ; « Recommencer cette ville » l’efface ; deux lectures réunies', () => {
    assert.equal('partie' in memoireAEcrire({ ...seul(), options: {}, destination: 0, voyage }).villes.ville, false);
    assert.equal(villeNeuve({ options: {} }).carnetPartie, null);
    for (const partie of [null, 'x', [], {}, { groupe: 3 }, { groupe: '' }, { groupe: 'g'.repeat(200) }]) {
        assert.equal(lireMemoire({ version: 7, villes: { ville: { partie } } }, voyage).carnetPartie, null);
    }
    const lue = lireMemoire({ version: 7, villes: { ville: { partie: { groupe: 'g1', objets: [BILLET, '0/ville/x', 3], recus: [BILLET, ANCRE], decouverts: ['x'] } } } }, voyage);
    assert.deepEqual(lue.carnetPartie, { groupe: 'g1', objets: [BILLET], decouverts: [], recus: [ANCRE] });
    // Reconnecté en pleine partie : ce que dit l'onglet et ce que dit la mémoire
    const a = relu({ ...seul(), ...ramasserIci(seul(), 'g1', ville, 'ancre', voyage) });
    const b = relu({ ...seul(), ...ramasserIci(seul(), 'g1', ville, 'billet', voyage) });
    assert.deepEqual(reunir(a, b, voyage).carnetPartie.objets, [BILLET, ANCRE]);
    const c = relu({ ...seul(), ...ramasserIci(seul(), 'g2', ville, 'caillou', voyage) });
    assert.equal(reunir(a, c, voyage).carnetPartie.groupe, 'g2', 'la visite est la plus récente');
    assert.equal(reunir(a, relu(seul()), voyage).carnetPartie.groupe, 'g1');
    // Trop de mémoire : la partie d'une ville qui n'est pas ouverte part la première, avant toute explication
    const reussies = [{ id: 'm', i: 0, e: ['é'.repeat(500)] }];
    const autresVilles = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`v${i}`, { missions: { reussies: [{ id: 'x', i: 0, e: ['é'.repeat(Math.floor((TAILLE_MEMOIRE - 3840) / 42))] }] }, ...(i ? {} : { partie: { groupe: 'g'.repeat(100), objets: Array(40).fill('0/v0/un-objet-au-nom-long') } }) }]));
    const ecrite = memoireAEcrire({ ...a, missions: { reussies, enCours: null }, voyage, options: {}, autresVilles });
    assert.ok(tailleJson(ecrite) <= TAILLE_MEMOIRE);
    assert.equal(ecrite.villes.v0.partie, undefined);
    assert.equal(ecrite.villes.v0.missions.reussies[0].e.length, 1);
    assert.equal(ecrite.villes.ville.partie.groupe, 'g1');
});

test('main.js : une seule source pour les objets qui comptent ; de retour seul, la scène suit le carnet personnel', () => {
    const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
    assert.doesNotMatch(main, /(ramassesDe|recusDe|objetsDe|compteObjets)\(jeu\.carnet\b/);
    assert.doesNotMatch(main, /jeu\.carnet\.(objets|recus)/);
    assert.match(main.match(/\n {4}fin: \(message\) => \{[\s\S]*?\n {4}\},/)[0], /retirerObjets\(ramassesDe\(carnetDuJeu\(\), ici\(\)\)\)/);
    assert.match(main.match(/\n {4}entrer: \(rang\) => \{[\s\S]*?\n {4}\},/)[0], /jeu\.objetsAvant = null/);
});
