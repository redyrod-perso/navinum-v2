/*
 * Voyage à plusieurs, partie 2/2 (#406) : missions de l'équipe (épreuve partagée de la partie de voyage), « prêts »
 * pour la destination suivante, proposition de mission au leader, consignes du HUD.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
    DELAI_FORCER, RienAEcrire, VOYAGE, avecProposition, compteDesPrets, consignesDeLEquipe, departSiTousPrets, finManquee,
    lireVoyageCommun, marquerPret, missionDuGroupe, nomsPresents, partirEnsemble, propositionALEquipe, sansProposition, texteDesPrets,
} from '../src/logique/equipe.js';
import { cleEpreuve, texteDeLaReponse } from '../src/logique/missions.js';
import { lireVoyage } from '../src/logique/voyage.js';

const dossier = new URL('../src/scenes/', import.meta.url);
const SCENES = Object.fromEntries(readdirSync(dossier, { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => [d.name, JSON.parse(readFileSync(new URL(`${d.name}/plan.json`, dossier)))]));

const quiz = { type: 'quiz', consigne: 'Réponds', texte: 'Pourquoi ?', choix: [{ texte: 'A' }, { texte: 'B' }, { texte: 'C' }] };
const collecte = { type: 'collecte', consigne: 'Rapporte les citrons', texte: 'Il me faut des citrons.' };
const voyage = lireVoyage({ destinations: [{
    scene: 'marche',
    pnj: [{ emplacement: 'marche/etal-poissons', nom: 'Rosa' }],
    objets: [{ emplacement: 'marche/devant-citrons', nom: 'Citrons', forme: 'cagette' }],
    missions: [{ id: 'sardines', pnj: 'marche/etal-poissons', titre: 'Les sardines', introduction: 'Aide-moi !', etapes: [quiz, quiz, collecte] }],
}, { scene: 'village' }] }, SCENES, { parDefaut: 'marche' });
const sardines = voyage[0].missions[0];

/** État de la partie de voyage avec l'épreuve de la mission. */
const partie = (epreuve) => ({ variante: VOYAGE, etape: 'en_cours', epreuve: { cle: cleEpreuve(sardines), rang: 2, ...epreuve } });

test('mission de l’équipe : lue dans l’épreuve partagée de la partie de voyage (clé), étape = première pas réglée', () => {
    assert.equal(missionDuGroupe(voyage, { variante: VOYAGE, etape: 'en_cours' }), null, 'exploration sans mission');
    assert.equal(missionDuGroupe(voyage, { ...partie({}), variante: 'sardines' }), null, 'partie solo : pas celle du groupe');
    assert.equal(missionDuGroupe(voyage, partie({ cle: '/destinations/0/missions/2/etapes' })), null, 'plus dans la configuration');

    const m = missionDuGroupe(voyage, partie({
        resolus: [
            { index: 0, joueur: 'Léa', revele: { solution: ['2'], explication: 'Parce que.' } },
            { index: 2, joueur: 'Tom', revele: { solution: ['marche/devant-citrons'] } },
            { index: 9, joueur: 'Zoé', revele: {} }, // hors des étapes : ignoré
            { index: 'x' },
        ],
        indices: { 1: [{ texte: 'Pense au sel.', joueur: 'Tom', a: 1 }, { texte: 'Le port.', joueur: 'Léa', a: 2 }], 0: [{ texte: 'Vague.' }] },
    }));
    assert.equal(m.mission.id, 'sardines');
    assert.equal(m.rang, 2);
    assert.equal(m.etape, 1, 'l’étape 1 n’est pas réglée (la 3 l’est : elle ne compte pas avant)');
    assert.equal(m.fini, false);
    assert.deepEqual(m.indices, ['Pense au sel.', 'Le port.'], 'indices de l’étape en cours, communs à l’équipe');
    assert.deepEqual(m.indicesPar, [{ texte: 'Pense au sel.', joueur: 'Tom', reste: null }, { texte: 'Le port.', joueur: 'Léa', reste: null }], 'avec qui les a demandés (#530)');
    assert.equal(m.n, 3, 'indices demandés par l’équipe pour la mission');
    assert.deepEqual(m.explications, ['Parce que.']);
    assert.deepEqual(m.resolus.get(0), { joueur: 'Léa', solution: ['2'], explication: 'Parce que.', passee: false });
    assert.equal(m.resolus.has(9), false);
});

test('mini-jeu passé (#850) : l’étape est réglée pour l’équipe, notée passée ; réussie par un autre, la réussite l’emporte', () => {
    const passes = [{ index: 0, joueur: 'Tom', revele: { solution: ['mini-jeu'], explication: 'Les cintres.' } }];
    const m = missionDuGroupe(voyage, partie({ resolus: [], passes }));
    assert.equal(m.etape, 1);
    assert.deepEqual(m.resolus.get(0), { joueur: 'Tom', solution: ['mini-jeu'], explication: 'Les cintres.', passee: true });
    assert.deepEqual(m.explications, ['Les cintres.']);
    const deux = missionDuGroupe(voyage, partie({ resolus: [{ index: 0, joueur: 'Léa', revele: {} }], passes }));
    assert.deepEqual([deux.resolus.get(0).joueur, deux.resolus.get(0).passee], ['Léa', false]);
    const toutes = [1, 2].map((index) => ({ index, joueur: 'Léa', revele: {} }));
    assert.equal(missionDuGroupe(voyage, partie({ resolus: toutes, passes })).fini, true);
});

test('mission de l’équipe finie : épreuve close (fin), ou toutes les étapes réglées', () => {
    const toutes = [0, 1, 2].map((index) => ({ index, joueur: 'Léa', revele: { solution: ['1'] } }));
    assert.equal(missionDuGroupe(voyage, partie({ resolus: toutes })).fini, true);
    assert.equal(missionDuGroupe(voyage, partie({ resolus: [], fin: 123 })).fini, true);
});

test('réponse de l’équipe : texte du choix révélé, ou nom de l’objet donné ; rien si elle ne correspond pas', () => {
    assert.equal(texteDeLaReponse(sardines.etapes[0], ['2'], voyage[0]), 'B');
    assert.equal(texteDeLaReponse(sardines.etapes[0], ['9', '3'], voyage[0]), 'C');
    assert.equal(texteDeLaReponse(sardines.etapes[2], ['marche/devant-citrons'], voyage[0]), 'Citrons');
    assert.equal(texteDeLaReponse(sardines.etapes[2], ['village/devant-citrons'], voyage[0]), '');
    assert.equal(texteDeLaReponse(sardines.etapes[0], [], voyage[0]), '');
});

test('« prêts » : chacun se dit prêt, le dernier présent fait partir l’équipe (même écriture), rien deux fois', () => {
    const base = { destination: 0, avatars: {}, proposition: { mission: 'sardines', par: 'Tom' } };
    const presents = ['Léa', 'Tom', 'Zoé'];
    const un = marquerPret(base, { depuis: 0, moi: 'Léa', presents, nombreDestinations: 2, maintenant: 1000 });
    assert.deepEqual(un.prets, { depuis: 0, noms: ['Léa'], a: 1000 });
    assert.throws(() => marquerPret(un, { depuis: 0, moi: 'Léa', presents, nombreDestinations: 2, maintenant: 2000 }), RienAEcrire);
    const deux = marquerPret(un, { depuis: 0, moi: 'Tom', presents, nombreDestinations: 2, maintenant: 5000 });
    assert.deepEqual(deux.prets, { depuis: 0, noms: ['Léa', 'Tom'], a: 1000 }, 'le départ reste daté du premier « prêt »');
    const trois = marquerPret(deux, { depuis: 0, moi: 'Zoé', presents, nombreDestinations: 2, maintenant: 6000 });
    assert.equal(trois.destination, 1, 'tous prêts : l’équipe part');
    assert.equal(trois.prets, undefined, 'les « prêts » valaient pour la destination quittée');
    assert.equal(trois.proposition, undefined);
    assert.deepEqual(trois.avatars, {});
    // Déjà parti (un autre a écrit avant), dernière destination
    assert.throws(() => marquerPret(trois, { depuis: 0, moi: 'Tom', presents, nombreDestinations: 2, maintenant: 7000 }), RienAEcrire);
    assert.throws(() => marquerPret({ destination: 1 }, { depuis: 1, moi: 'Tom', presents, nombreDestinations: 2, maintenant: 0 }), RienAEcrire);
    // Seul présent : part aussitôt
    assert.equal(marquerPret(null, { depuis: 0, moi: 'Léa', presents: ['Léa'], nombreDestinations: 2, maintenant: 0 }).destination, 1);
});

test('« prêts » : un joueur parti ne retient pas l’équipe (l’arbitre la fait partir)', () => {
    const commun = { destination: 0, prets: { depuis: 0, noms: ['Léa', 'Tom'], a: 0 } };
    assert.throws(() => departSiTousPrets(commun, { depuis: 0, presents: ['Léa', 'Tom', 'Zoé'], nombreDestinations: 2 }), RienAEcrire);
    assert.equal(departSiTousPrets(commun, { depuis: 0, presents: ['Léa', 'Tom'], nombreDestinations: 2 }).destination, 1);
    assert.throws(() => departSiTousPrets({ destination: 0 }, { depuis: 0, presents: ['Léa'], nombreDestinations: 2 }), RienAEcrire);
});

test('« prêts » relus sans confiance : autre destination, noms invalides ou en double, sans date', () => {
    assert.equal(lireVoyageCommun({ destination: 1, prets: { depuis: 0, noms: ['Léa'], a: 1 } }, 2).prets, null);
    assert.equal(lireVoyageCommun({ prets: { depuis: 0, noms: ['Léa'] } }, 2).prets, null);
    assert.deepEqual(lireVoyageCommun({ prets: { depuis: 0, noms: ['Léa', 'Léa', 3, '', 'x'.repeat(80)], a: 5 } }, 2).prets,
        { depuis: 0, noms: ['Léa'], a: 5 });
    assert.equal(lireVoyageCommun({ proposition: { mission: '../x', par: 'Tom' } }, 2).proposition, null);
    assert.equal(lireVoyageCommun({ proposition: { mission: 'sardines', par: '' } }, 2).proposition, null);
    assert.deepEqual(lireVoyageCommun({ proposition: { mission: 'sardines', par: 'Tom', autre: 1 } }, 2).proposition, { mission: 'sardines', par: 'Tom' });
});

test('compteur « 2/3 prêts » : les présents seulement ; le leader peut forcer après le délai', () => {
    const membres = [
        { nom: 'Léa', moi: true, leader: true, statut: 'present' },
        { nom: 'Tom', moi: false, leader: false, statut: 'present' },
        { nom: 'Zoé', moi: false, leader: false, statut: 'parti' },
    ];
    assert.deepEqual(nomsPresents(membres), ['Léa', 'Tom']);
    assert.equal(compteDesPrets({ prets: null }, membres, 0), null);
    const commun = { prets: { depuis: 0, noms: ['Tom', 'Zoé'], a: 1000 } };
    const avant = compteDesPrets(commun, membres, 1000 + DELAI_FORCER - 1);
    assert.deepEqual(avant, { prets: 1, total: 2, moiPret: false, forcer: false, attente: 1 });
    assert.equal(texteDesPrets(avant), '1/2 prêt');
    assert.equal(texteDesPrets({ prets: 2, total: 3 }), '2/3 prêts');
    assert.equal(compteDesPrets(commun, membres, 1000 + DELAI_FORCER).forcer, true);
    const tom = membres.map((m) => ({ ...m, moi: m.nom === 'Tom' }));
    assert.equal(compteDesPrets(commun, tom, 1000 + DELAI_FORCER).forcer, false, 'seul le leader force');
    assert.equal(compteDesPrets(commun, tom, 0).moiPret, true);
});

test('proposition de mission : écrite une fois, retirée au lancement', () => {
    const p = avecProposition({ destination: 0 }, 'sardines', 'Tom');
    assert.deepEqual(p, { destination: 0, proposition: { mission: 'sardines', par: 'Tom' } });
    assert.throws(() => avecProposition(p, 'sardines', 'Léa'), RienAEcrire);
    assert.deepEqual(sansProposition(p), { destination: 0 });
    assert.throws(() => sansProposition({ destination: 0 }), RienAEcrire);
    assert.equal(partirEnsemble(p, 0, 2).proposition, undefined);
});

test('mission proposée (#769) : au leader de décider, les autres savent qui l’on attend ; mission inconnue ou déjà en cours : rien', () => {
    const titre = (id) => (id === 'sardines' ? 'Les sardines' : null);
    const lea = [{ nom: 'Léa', moi: true, leader: true, statut: 'present' }, { nom: 'Tom', moi: false, leader: false, statut: 'present' }, { nom: 'Zoé', statut: 'parti' }];
    const tom = lea.map((m) => ({ ...m, moi: m.nom === 'Tom' }));
    const commun = lireVoyageCommun({ proposition: { mission: 'sardines', par: 'Tom' } }, 2);
    const proposition = (plus) => propositionALEquipe({ commun, membres: lea, mission: null, titre, ...plus });
    assert.deepEqual(proposition(), { mission: 'sardines', par: 'Tom', moi: false, lancer: true, leader: 'Léa', presents: 2 });
    assert.deepEqual(proposition({ membres: tom }), { mission: 'sardines', par: 'Tom', moi: true, lancer: false, leader: 'Léa', presents: 2 });
    assert.equal(proposition({ mission: { fini: false } }), null, 'une mission est déjà en cours');
    assert.equal(proposition({ mission: { fini: true } })?.mission, 'sardines');
    assert.equal(proposition({ commun: lireVoyageCommun({ proposition: { mission: 'autre', par: 'Tom' } }, 2) }), null);
    assert.equal(proposition({ commun: lireVoyageCommun({}, 2) }), null, 'refusée : plus de carte');
});

test('retour de veille (#769) : la fin d’une mission pas vue est retrouvée, une seule fois', () => {
    const avant = missionDuGroupe(voyage, partie({ resolus: [], rang: 1 }));
    const apres = { ...avant, rang: 2 };
    const manquee = finManquee(avant, apres, new Set());
    assert.deepEqual([manquee.mission.id, manquee.rang, manquee.fini, manquee.etape], [avant.mission.id, 1, true, avant.mission.etapes.length]);
    assert.equal(finManquee(avant, apres, new Set([1])), null, 'déjà traitée');
    assert.equal(finManquee({ ...avant, fini: true }, apres, new Set()), null);
    assert.equal(finManquee(avant, { ...avant, etape: 1 }, new Set()), null, 'même mission');
    assert.equal(finManquee(avant, null, new Set()), null, 'plus de mission');
    assert.equal(finManquee(null, apres, new Set()), null, 'page rechargée');
});

test('consignes du HUD : « prêts » (Je suis prêt, Partir maintenant)', () => {
    const lea = [{ nom: 'Léa', moi: true, leader: true, statut: 'present' }, { nom: 'Tom', moi: false, leader: false, statut: 'present' }];
    const tom = lea.map((m) => ({ ...m, moi: m.nom === 'Tom' }));
    const prets = lireVoyageCommun({ prets: { depuis: 0, noms: ['Tom'], a: 0 } }, 2);
    assert.deepEqual(consignesDeLEquipe({ commun: prets, membres: lea, mission: null, maintenant: 10000 }),
        [{ texte: 'Destination suivante : 1/2 prêt (pas toi) · départ forcé possible dans 20 s.', actions: ['pret'] }]);
    assert.deepEqual(consignesDeLEquipe({ commun: prets, membres: lea, mission: null, maintenant: DELAI_FORCER }),
        [{ texte: 'Destination suivante : 1/2 prêt (pas toi).', actions: ['pret', 'forcer'] }]);
    assert.deepEqual(consignesDeLEquipe({ commun: prets, membres: tom, mission: null, maintenant: DELAI_FORCER }),
        [{ texte: 'Destination suivante : 1/2 prêt.', actions: [] }]);
});

test('consignes du HUD : indice de la mission de l’équipe, pour chacun, montré à tous avec qui l’a demandé (#530)', () => {
    const lea = [{ nom: 'Léa', moi: true, leader: true, statut: 'present' }, { nom: 'Tom', moi: false, leader: false, statut: 'present' }];
    const tom = lea.map((m) => ({ ...m, moi: m.nom === 'Tom' }));
    const commun = lireVoyageCommun({}, 2);
    const sans = missionDuGroupe(voyage, partie({ resolus: [] }));
    const offre = [{ texte: 'Besoin d’aide ? Un indice pour l’équipe\u00a0: −5 XP chacun.', actions: ['indice'], aide: true }];
    assert.deepEqual(consignesDeLEquipe({ commun, membres: tom, mission: sans, maintenant: 0 }), offre, 'pas seulement le leader');
    assert.deepEqual(consignesDeLEquipe({ commun, membres: lea, mission: sans, maintenant: 0 }), offre);

    const avec = missionDuGroupe(voyage, partie({ resolus: [], indices: { 0: [{ texte: 'Vague.', joueur: 'Tom', a: 1 }, { texte: 'Le sel.', joueur: 'Tom', a: 2 }] } }));
    assert.deepEqual(consignesDeLEquipe({ commun, membres: lea, mission: avec, maintenant: 0 }),
        [{ texte: 'Indice de Tom : Le sel.', actions: ['indice'], aide: true }], 'le dernier indice, chez Léa');
    assert.deepEqual(consignesDeLEquipe({ commun, membres: tom, mission: avec, maintenant: 0 }),
        [{ texte: 'Ton indice : Le sel.', actions: ['indice'], aide: true }], 'chez Tom, qui l’a demandé');
    assert.deepEqual(consignesDeLEquipe({ commun, membres: tom, mission: avec, maintenant: 0, sansIndice: true }),
        [{ texte: 'Ton indice : Le sel. (plus d’autre indice)', actions: [], aide: true }], 'plus d’indice : plus de bouton');
    assert.deepEqual(consignesDeLEquipe({ commun, membres: tom, mission: sans, maintenant: 0, sansIndice: true }),
        [{ texte: 'Pas d’indice pour cette étape.', actions: [], aide: true }]);

    const finie = missionDuGroupe(voyage, partie({ resolus: [], fin: 1 }));
    assert.deepEqual(consignesDeLEquipe({ commun, membres: lea, mission: finie, maintenant: 0 }), [], 'mission finie : rien');
    assert.deepEqual(consignesDeLEquipe({ commun, membres: lea, mission: null, maintenant: 0 }), [], 'pas de mission : rien');
});

test('consignes du HUD : le dernier indice pris par un coéquipier retire le bouton chez tous, sans attendre leur clic', () => {
    const lea = [{ nom: 'Léa', moi: true, leader: true, statut: 'present' }, { nom: 'Tom', moi: false, leader: false, statut: 'present' }];
    const tom = lea.map((m) => ({ ...m, moi: m.nom === 'Tom' }));
    const commun = lireVoyageCommun({}, 2);
    const encore = missionDuGroupe(voyage, partie({ resolus: [], indices: { 0: [{ texte: 'Vague.', joueur: 'Tom', a: 1, reste: 1 }] } }));
    assert.equal(encore.plusDIndice, false);
    assert.deepEqual(consignesDeLEquipe({ commun, membres: lea, mission: encore, maintenant: 0 }),
        [{ texte: 'Indice de Tom : Vague.', actions: ['indice'], aide: true }], 'il en reste : bouton gardé');

    const dernier = missionDuGroupe(voyage, partie({ resolus: [], indices: { 0: [{ texte: 'Vague.', joueur: 'Tom', a: 1, reste: 1 }, { texte: 'Le sel.', joueur: 'Tom', a: 2, reste: 0 }] } }));
    assert.equal(dernier.plusDIndice, true, 'reste 0 publié dans l’état de la partie');
    assert.deepEqual(consignesDeLEquipe({ commun, membres: lea, mission: dernier, maintenant: 0 }),
        [{ texte: 'Indice de Tom : Le sel. (plus d’autre indice)', actions: [], aide: true }], 'chez Léa, qui n’a rien cliqué');
    assert.deepEqual(consignesDeLEquipe({ commun, membres: tom, mission: dernier, maintenant: 0 }),
        [{ texte: 'Ton indice : Le sel. (plus d’autre indice)', actions: [], aide: true }], 'chez Tom aussi');

    const ancien = missionDuGroupe(voyage, partie({ resolus: [], indices: { 0: [{ texte: 'Vague.', joueur: 'Tom', a: 1 }] } }));
    assert.equal(ancien.plusDIndice, false, 'serveur sans reste : bouton gardé, le clic répond « Pas d’autre indice »');
});
