import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    TOUCHE_PARLER, boutonParler, debutParole, dernierMessage, dureeLisible, libelleJoueur, libelleMoi,
    messageErreurVoix, phraseMessageMuet, phraseParole,
} from '../src/reseau/voix.js';
import { estToucheDeplacement } from '../../../assets/lib/navinum-api/src/modules/commandes/Commandes.js'; // commandes communes (#427)

const PRET = { disponible: true, raison: null, micro: false, enregistre: false, envoi: false, restant: null, parle: null };

test('voix (#293) : le bouton n’apparaît qu’en équipe, voix permise, jamais en entraînement', () => {
    assert.equal(boutonParler(PRET, { multi: true }).visible, true);
    assert.equal(boutonParler(PRET, { multi: false }).visible, false, 'jeu seul');
    assert.equal(boutonParler(PRET, { multi: true, entrainement: true }).visible, false, 'entraînement seul');
    for (const raison of ['desactive', 'seul', 'hors-partie', 'navigateur']) {
        assert.equal(boutonParler({ ...PRET, disponible: false, raison }, { multi: true }).visible, false, raison);
    }
    assert.equal(boutonParler(null, { multi: true }).visible, false, 'librairie sans api.voix : pas de bouton');
    // Enregistrement en cours alors que la partie s'arrête : le bouton reste le temps de relâcher
    assert.equal(boutonParler({ ...PRET, disponible: false, micro: true }, { multi: true }).visible, true);
});

test('voix (#293) : texte du bouton selon l’étape (temps restant arrondi au-dessus)', () => {
    assert.equal(boutonParler(PRET, { multi: true }).texte, 'Parler');
    assert.equal(boutonParler({ ...PRET, micro: true }, { multi: true }).texte, 'Micro…');
    assert.equal(boutonParler({ ...PRET, micro: true, enregistre: true, restant: 12_300 }, { multi: true }).texte, 'Relâcher pour envoyer · 13 s');
    assert.equal(boutonParler({ ...PRET, micro: true, enregistre: true, restant: 0 }, { multi: true }).texte, 'Relâcher pour envoyer · 0 s');
    assert.equal(boutonParler({ ...PRET, envoi: true }, { multi: true }).texte, 'Envoi…');
    assert.match(boutonParler(PRET, { multi: true }).titre, /touche V/);
});

test('voix (#293) : la touche pour parler ne gêne ni les déplacements, ni les signaux, ni les indices', () => {
    assert.equal(estToucheDeplacement(TOUCHE_PARLER), false);
    assert.ok(!['1', '2', '3', '4', 'i', 'enter', 'escape'].includes(TOUCHE_PARLER));
});

test('voix (#293) : qui parle, au-dessus du personnage et dans le journal', () => {
    assert.equal(libelleJoueur('Bob'), 'Bob');
    assert.equal(libelleJoueur('Bob', { parle: true }), '🔊 Bob');
    assert.equal(libelleJoueur('Bob', { present: false }), 'Bob (déconnecté)');
    assert.equal(libelleMoi('Léa'), 'Léa');
    assert.equal(libelleMoi('Léa', { enregistre: true }), '🎙 Léa');
    assert.equal(phraseParole('Bob'), 'Bob parle (message vocal).');
    assert.equal(phraseMessageMuet('Bob'), 'Bob a envoyé un message vocal (son coupé).');
    assert.equal(debutParole(null, 'Bob'), 'Bob');
    assert.equal(debutParole('Bob', 'Bob'), null, 'déjà annoncé');
    assert.equal(debutParole('Bob', null), null, 'fin du message');
    assert.equal(debutParole('Bob', 'Zoé'), 'Zoé', 'message suivant de la file');
});

test('voix (#293) : dernier message d’un coéquipier, à signaler ; erreurs claires', () => {
    const m = dernierMessage(null, { joueur: 'Bob', url: '/api/session/x/vocal/a.webm', duree: 4200, moi: false });
    assert.deepEqual(m, { joueur: 'Bob', url: '/api/session/x/vocal/a.webm', duree: 4200, signale: false });
    assert.equal(dernierMessage(m, { joueur: 'Léa', url: '/u', duree: 1000, moi: true }), m, 'ses propres messages ne se signalent pas');
    assert.equal(dernierMessage(m, { joueur: 3, url: '/u' }), m, 'message mal formé ignoré');
    assert.equal(dureeLisible(4200), '4 s');
    assert.equal(dureeLisible(300), '1 s');
    assert.equal(dureeLisible(null), '');
    assert.match(messageErreurVoix({ code: 'MICRO_INDISPONIBLE' }), /autorisez le micro.*continue sans/);
    assert.match(messageErreurVoix({ code: 'TROP_DE_REQUETES' }), /attendez/);
    assert.match(messageErreurVoix({ code: 'PARTIE_TERMINEE' }), /terminée/);
    assert.equal(messageErreurVoix({ code: 'X', message: 'Oups.' }), 'Message vocal non envoyé : Oups.');
});
