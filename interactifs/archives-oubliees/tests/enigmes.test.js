// Logique des énigmes (#262) : lecture de la configuration, statuts, réponses par type, indices. Sans DOM ni Phaser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    debriefing, enigmesDe, libelleStatut, lireEnigmes, nouveautes, progression, requisManquants, statut,
} from '../src/enigmes/mission.js';
import {
    caseDe, deplacer, encoderReponse, lettreColonne, messageVerification, nomCase, ordreInitial,
} from '../src/enigmes/reponses.js';
import { enigmeDuPointeur, indicesEquipe, indicesPour, mesIndices } from '../src/enigmes/indices.js';

// Configuration publique (celle que reçoit le navigateur) : sans solution, indices, explication ni anecdote
const CONFIG = {
    enigmes: [
        { id: 'registre', objet: 'pupitre', type: 'code', titre: 'Le registre', enonce: 'Quelle année ?' },
        { id: 'supports', objet: 'pupitre', type: 'ordre', titre: 'Les supports', enonce: 'Classez.', choix: ['Papier', 'Argile', 'Parchemin', 'Papyrus'], requiert: ['registre'] },
        { id: 'urss', objet: 'globe', type: 'choix', titre: 'Le globe', enonce: 'Quand ?', choix: ['1989', '1991'] },
        { objet: 'globe', type: 'zone', titre: 'Sans image' },                                   // écartée : rien à toucher
        { id: 'ciel', objet: 'globe', type: 'zone', titre: 'La Polaire', enonce: 'Touchez.', image: 'graphismes/enigme-ciel.png', colonnes: 99 },
        { id: 'sceaux', objet: 'vitrine', type: 'association', titre: 'Les marques', enonce: 'Reliez.', choix: ['Sceau', 'Filigrane'], associes: ['Image', 'Cire'], ensemble: true, requiert: ['registre', 'urss', 'inconnue'] },
        { id: 'x', objet: 'vitrine', type: 'devinette', titre: 'Type inconnu' },               // écartée
        null,
    ],
};
const ENIGMES = lireEnigmes(CONFIG);
const parId = (id) => ENIGMES.find((e) => e.id === id);

test('lecture : énigmes jouables seulement, rang = position dans la configuration (celui du serveur), valeurs bornées', () => {
    assert.deepEqual(ENIGMES.map((e) => [e.id, e.rang]), [['registre', 0], ['supports', 1], ['urss', 2], ['ciel', 4], ['sceaux', 5]]);
    assert.equal(parId('ciel').colonnes, 12, 'colonnes bornées');
    assert.equal(parId('ciel').lignes, 5, 'lignes par défaut');
    assert.equal(parId('sceaux').ensemble, true);
    assert.deepEqual(lireEnigmes({}), []);
    assert.deepEqual(lireEnigmes({ enigmes: 'non' }), []);
    assert.deepEqual(enigmesDe(ENIGMES, 'globe').map((e) => e.id), ['urss', 'ciel']);
});

test('statuts : hors épreuve, ouverte, fermée (dépendance), résolue ; énigmes requises manquantes', () => {
    assert.equal(statut(parId('registre'), null), 'hors');
    const epreuve = { resolus: [{ index: 0, joueur: 'Bob', a: 1, revele: { explication: 'Gutenberg', anecdote: '49 exemplaires' } }], verrouilles: [5] };
    assert.equal(statut(parId('registre'), epreuve), 'resolue');
    assert.equal(statut(parId('supports'), epreuve), 'ouverte');
    assert.equal(statut(parId('sceaux'), epreuve), 'verrouillee');
    assert.deepEqual(requisManquants(parId('sceaux'), ENIGMES, epreuve), ['Le globe'], 'résolue et inconnue ignorées');
    assert.deepEqual(progression(ENIGMES, epreuve), { resolues: 1, total: 5 });
    assert.deepEqual(debriefing(parId('registre'), epreuve), { joueur: 'Bob', explication: 'Gutenberg', anecdote: '49 exemplaires' });
    assert.equal(debriefing(parId('urss'), epreuve), null);
    assert.equal(libelleStatut('verrouillee'), 'fermée');
});

test('nouveautés : énigmes résolues (et par qui), énigmes qui s’ouvrent', () => {
    const avant = { resolus: [{ index: 0, joueur: 'Bob' }], verrouilles: [5] };
    const apres = { resolus: [{ index: 0, joueur: 'Bob' }, { index: 2, joueur: 'Alice' }], verrouilles: [] };
    const n = nouveautes(avant, apres, ENIGMES);
    assert.deepEqual(n.resolues.map((r) => [r.enigme.id, r.joueur]), [['urss', 'Alice']]);
    assert.deepEqual(n.ouvertes.map((e) => e.id), ['sceaux']);
    assert.deepEqual(nouveautes(null, apres, ENIGMES).ouvertes, [], 'premier état : rien d’annoncé comme « ouvert »');
});

test('réponses : code, choix (texte du choix), ordre et association (numéros), zone (case)', () => {
    assert.deepEqual(encoderReponse(parId('registre'), '  1455 '), { reponse: '1455' });
    assert.ok(encoderReponse(parId('registre'), '  ').erreur);
    assert.deepEqual(encoderReponse(parId('urss'), 1), { reponse: '1991' });
    assert.ok(encoderReponse(parId('urss'), 7).erreur);
    assert.deepEqual(encoderReponse(parId('supports'), [1, 3, 2, 0]), { reponse: '2,4,3,1' });
    assert.ok(encoderReponse(parId('supports'), [1, 1, 2, 0]).erreur, 'pas une permutation');
    assert.ok(encoderReponse(parId('supports'), [1, 2]).erreur);
    assert.deepEqual(encoderReponse(parId('sceaux'), [1, 0]), { reponse: '2,1' });
    assert.equal(encoderReponse(parId('sceaux'), [1, 1]).erreur, 'Chaque élément de droite ne sert qu’une fois.');
    assert.ok(encoderReponse(parId('sceaux'), [1, null]).erreur);
    assert.deepEqual(encoderReponse(parId('ciel'), { colonne: 5, ligne: 1 }), { reponse: 'F2' });
    assert.ok(encoderReponse(parId('ciel'), { colonne: 12, ligne: 1 }).erreur, 'hors de la grille');
    assert.ok(encoderReponse({ type: 'autre' }, 'x').erreur);
});

test('grille et ordre : noms des cases, case d’un point, déplacements', () => {
    assert.equal(lettreColonne(0), 'A');
    assert.equal(nomCase(7, 4), 'H5');
    assert.deepEqual(caseDe(0.69, 0.3, 8, 5), { colonne: 5, ligne: 1 });
    assert.deepEqual(caseDe(1, 1, 8, 5), { colonne: 7, ligne: 4 }, 'bord droit et bas : dernière case');
    assert.deepEqual(caseDe(-0.1, 0, 8, 5), { colonne: 0, ligne: 0 });
    assert.deepEqual(ordreInitial(3), [0, 1, 2]);
    assert.deepEqual(deplacer([0, 1, 2], 2, -1), [0, 2, 1]);
    assert.deepEqual(deplacer([0, 1, 2], 0, -1), [0, 1, 2], 'déjà en haut');
});

test('message après vérification : faux, juste, juste mais en attente d’un second joueur (équipe ou seul)', () => {
    assert.equal(messageVerification({ juste: false }).ton, 'erreur');
    assert.equal(messageVerification({ juste: true, attente: null }).ton, 'succes');
    const attente = { juste: true, attente: { prets: 1, requis: 2 } };
    assert.match(messageVerification(attente).texte, /coéquipier.*1 sur 2/);
    assert.match(messageVerification(attente, { seul: true }).texte, /seconde fois/);
    assert.equal(messageVerification({ juste: true, attente: { prets: 2, requis: 2 } }).ton, 'succes');
});

test('indices : ma part rattachée à son énigme, déjà partagée ou non ; indices de l’équipe dans l’ordre', () => {
    assert.equal(enigmeDuPointeur('/enigmes/5/indicesRepartis/0', ENIGMES).id, 'sceaux');
    assert.equal(enigmeDuPointeur('/autre/0', ENIGMES), null);
    const part = [
        { element: '/enigmes/5/indicesRepartis/1', valeur: 'La cire est rouge.' },
        { element: '/enigmes/0/indicesRepartis/0', valeur: 'Le XVe siècle.' },
        { element: '/enigmes/0/indicesRepartis/2', valeur: null },
    ];
    const partages = [{ element: '/enigmes/0/indicesRepartis/0', joueur: 'Moi', valeur: 'Le XVe siècle.', a: 30 }];
    assert.deepEqual(mesIndices(part, ENIGMES, partages).map((i) => [i.enigme.id, i.texte, i.partage]), [
        ['registre', 'Le XVe siècle.', true], ['sceaux', 'La cire est rouge.', false],
    ]);
    const etat = { partages, epreuve: { indices: { 0: [{ texte: 'Cherchez l’imprimerie.', joueur: 'Bob', a: 10 }] } } };
    assert.deepEqual(indicesEquipe(etat, ENIGMES).map((i) => [i.source, i.joueur, i.enigme.id]), [['indice', 'Bob', 'registre'], ['partage', 'Moi', 'registre']]);
    const pour = indicesPour(parId('registre'), part, etat, ENIGMES);
    assert.equal(pour.miens.length, 1);
    assert.equal(pour.equipe.length, 2);
    assert.deepEqual(indicesEquipe({}, ENIGMES), []);
});

// --- Mission (#263) ---------------------------------------------------------------------------------------------------
import { MISSION_DEFAUT, alerteEntre, bilan, formaterDuree, issueMission, lireMission } from '../src/enigmes/mission.js';

test('mission : titre, briefing et alertes (triées, invalides écartées), valeurs par défaut', () => {
    const m = lireMission({ mission: { titre: ' Mission X ', briefing: 'Entrez.', alertes: [
        { restant: 60, texte: 'Une minute !' }, { restant: 600, texte: 'Dix minutes.' }, { restant: 0, texte: 'non' }, { restant: 120 }, { restant: 1.5, texte: 'non' },
    ] } });
    assert.equal(m.titre, 'Mission X');
    assert.equal(m.briefing, 'Entrez.');
    assert.deepEqual(m.alertes.map((a) => a.restant), [600, 60]);
    const defaut = lireMission({});
    assert.equal(defaut.titre, 'La bibliothèque interdite');
    assert.deepEqual(defaut.alertes.map((a) => a.restant), [900, 600, 300]);
    assert.deepEqual(lireMission({ mission: { alertes: [] } }).alertes, [], 'liste vide : aucune alerte');
    assert.equal(MISSION_DEFAUT.alertes.length, 3);
});

test('mission : une alerte au passage de son seuil, une seule fois ; la plus proche de la fin si plusieurs', () => {
    const { alertes } = lireMission({});
    assert.equal(alerteEntre(alertes, 901, 900).restant, 900);
    assert.equal(alerteEntre(alertes, 900, 899), null, 'déjà passée');
    assert.equal(alerteEntre(alertes, Infinity, 650), null, 'reprise en cours de partie : pas d’alerte rattrapée au premier tic');
    assert.equal(alerteEntre(alertes, 950, 250).restant, 300, 'onglet en veille : la plus récente');
});

test('mission : bilan (résolues, indices, erreurs, durée, énigmes de chaque joueur)', () => {
    const e = {
        debut: 1000,
        joueurs: [{ nom: 'Alice', moi: true, indices: 2, erreurs: 1 }, { nom: 'Bob', indices: 1, erreurs: 3 }],
        epreuve: { fin: 1000 + 754_000, resolus: [{ index: 0, joueur: 'Bob' }, { index: 2, joueur: 'Alice' }] },
    };
    const b = bilan(e, ENIGMES);
    assert.deepEqual([b.resolues, b.total, b.indices, b.erreurs, b.duree], [2, 5, 3, 4, 754_000]);
    assert.deepEqual(b.parJoueur.map((j) => [j.nom, j.resolues]), [['Alice', ['Le globe']], ['Bob', ['Le registre']]]);
    assert.equal(formaterDuree(754_000), '12 min 34 s');
    assert.equal(bilan({}, ENIGMES).duree, null);
});

test('issue de la mission (#370) : coopératif selon le serveur, sinon tout résolu ; résumé d’équipe, d’entraînement, de course', () => {
    const un = { resolus: [{ index: 0, joueur: 'Bob', a: 1 }], verrouilles: [] };
    assert.deepEqual(issueMission({ epreuve: { ...un, mode: 'cooperatif', resultat: 'perdu' } }, ENIGMES, { seul: false }),
        { gagne: false, titre: 'Temps écoulé', resume: 'Équipe : 1 énigme résolue sur 5.' });
    assert.equal(issueMission({ epreuve: { ...un, mode: 'cooperatif', resultat: 'gagne' } }, ENIGMES, { seul: false }).titre, 'Mission accomplie !');
    assert.equal(issueMission({ epreuve: null }, ENIGMES, { seul: true }).resume, 'Entraînement : 0 énigme résolue sur 5.');
    const tout = { resolus: ENIGMES.map((e) => ({ index: e.rang, joueur: 'Bob', a: 1 })), verrouilles: [] };
    assert.equal(issueMission({ epreuve: tout }, ENIGMES, { seul: true }).gagne, true, 'hors coopératif : tout résolu');
    const course = { ...un, mode: 'course' };
    assert.equal(issueMission({ epreuve: course, gagnant: 'Moi', moi: 'Moi' }, ENIGMES, { seul: false }).resume, 'Vous gagnez la course aux énigmes.');
    assert.equal(issueMission({ epreuve: course, gagnant: 'Bob', moi: 'Moi' }, ENIGMES, { seul: false }).resume, 'Bob gagne la course aux énigmes.');
    assert.equal(issueMission({ epreuve: course, gagnant: null, moi: 'Moi' }, ENIGMES, { seul: false }).resume, 'Égalité : pas de gagnant.');
    assert.equal(issueMission({ epreuve: course }, ENIGMES, { seul: true }).resume, 'Entraînement : 1 énigme résolue sur 5.', 'course seul : entraînement');
});
