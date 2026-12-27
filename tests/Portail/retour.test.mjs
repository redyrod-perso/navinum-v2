// Retour d'une partie (#602) : partie notée dans l'onglet, gains en mots, médailles qui tombent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CHUTE, MEDAILLES_MAX, placerMedailles } from '../../assets/portail/chemin/dessin-medaille.js';
import { texteGains } from '../../assets/portail/progression.js';
import { jeuxOuverts, noterOuvert, noterPartie, partieAttendue, reprendrePartie, suivrePartie } from '../../assets/portail/retour.js';

function onglet(contenu = {}) {
    const cles = new Map(Object.entries(contenu));
    return { getItem: (cle) => cles.get(cle) ?? null, setItem: (cle, valeur) => cles.set(cle, valeur), removeItem: (cle) => cles.delete(cle) };
}

test('la partie lancée est rendue une seule fois, par la page où est son jeu', () => {
    const stockage = onglet();
    assert.equal(partieAttendue(stockage), false);
    assert.equal(reprendrePartie(() => true, null, stockage), null, 'aucune partie lancée');

    noterPartie('a', 'jeton', stockage);
    assert.equal(partieAttendue(stockage), true);
    assert.equal(reprendrePartie((etape) => etape === 'b', null, stockage), null, 'une autre exposition');
    assert.deepEqual(reprendrePartie((etape) => etape === 'a', null, stockage), { etape: 'a', lancement: 'jeton' }, 'elle restait notée');
    assert.equal(reprendrePartie(() => true, null, stockage), null, 'un rechargement ne la montre pas deux fois');
});

test('jeux ouverts par ce navigateur (#703) : gardés le temps d\'un lancement, 20 au plus', () => {
    const stockage = onglet({ 'navinum.portail.jeux-ouverts': JSON.stringify([{ repere: 'recent', le: Date.now() - 1000 }, { repere: 'vieux', le: Date.now() - 13 * 3600 * 1000 }, 'x']) });
    assert.deepEqual(jeuxOuverts(stockage), ['recent']);
    assert.doesNotMatch(stockage.getItem('navinum.portail.jeux-ouverts'), /vieux/, 'repère périmé effacé du navigateur');
    const perime = onglet({ 'navinum.portail.jeux-ouverts': JSON.stringify([{ repere: 'vieux', le: 0 }]) });
    assert.deepEqual(jeuxOuverts(perime), []);
    assert.equal(perime.getItem('navinum.portail.jeux-ouverts'), null);
    noterOuvert('neuf', stockage);
    noterOuvert('', stockage);
    assert.deepEqual(jeuxOuverts(stockage), ['neuf', 'recent']);
    for (let i = 0; i < 25; i++) noterOuvert(`r${i}`, stockage);
    assert.equal(jeuxOuverts(stockage).length, 20);
    assert.equal(jeuxOuverts(stockage)[0], 'r24');
    assert.deepEqual(jeuxOuverts(onglet({ 'navinum.portail.jeux-ouverts': '{' })), []);
    assert.deepEqual(jeuxOuverts(null), [], 'rangement refusé');
    noterOuvert('a', null);
});

test('jeu relancé après une connexion (#681) : la partie notée suit, seulement pour ce jeu', () => {
    const stockage = onglet();
    suivrePartie('a', 'neuf', stockage);
    assert.equal(partieAttendue(stockage), false, 'jeu ouvert sans passer par le portail');
    noterPartie('a', 'ancien', stockage);
    suivrePartie('b', 'neuf', stockage);
    suivrePartie(null, 'neuf', stockage);
    assert.equal(reprendrePartie(() => true, null, stockage).lancement, 'ancien');
    noterPartie('a', 'ancien', stockage);
    suivrePartie('a', 'neuf', stockage);
    assert.equal(reprendrePartie(() => true, null, stockage).lancement, 'neuf');
});

test('Précédent rouvre la présentation du jeu : c\'est bien un retour ; celle d\'un autre jeu, non', () => {
    const stockage = onglet();
    noterPartie('a', 'jeton', stockage);
    assert.equal(reprendrePartie(() => true, 'a', stockage)?.etape, 'a');
    noterPartie('a', 'jeton', stockage);
    assert.equal(reprendrePartie(() => true, 'b', stockage), null);
    assert.equal(partieAttendue(stockage), false, 'oubliée');
});

test('rangement illisible ou refusé : aucune erreur, aucune partie', () => {
    for (const contenu of ['', '{', 'null', '3', '{"etape":3}', '{"etape":"a"}']) {
        assert.equal(reprendrePartie(() => true, null, onglet({ 'navinum.portail.partie': contenu })), null, contenu);
    }
    noterPartie('a', 'jeton', null);
    assert.equal(partieAttendue(null), false);
    const stockage = onglet();
    noterPartie('a', null, stockage); // interactif externe, sans jeton lisible : on revient quand même devant lui
    assert.deepEqual(reprendrePartie(() => true, null, stockage), { etape: 'a', lancement: '' });
});

test('gains en mots : médaille, plusieurs médailles, XP seuls, rien', () => {
    const medailles = (...noms) => noms.map((libelle) => ({ libelle }));
    assert.deepEqual(texteGains({ xp: 60, medailles: medailles('Sans faute') }),
        { surtitre: 'Nouvelle médaille', titre: 'Sans faute', xp: '+60 XP', annonce: 'Nouvelle médaille : Sans faute. +60 XP' });
    assert.deepEqual(texteGains({ xp: 0, medailles: medailles('A', 'B') }),
        { surtitre: '2 nouvelles médailles', titre: 'A, B', xp: '', annonce: '2 nouvelles médailles : A, B' });
    assert.deepEqual(texteGains({ xp: 5, medailles: [] }), { surtitre: '', titre: '', xp: '+5 XP', annonce: '+5 XP' });
    for (const rien of [undefined, null, { xp: 0, medailles: [] }]) assert.equal(texteGains(rien), null);
});

test('les médailles tombent l\'une après l\'autre, puis restent dans l\'anneau, face au visiteur', () => {
    const [une] = placerMedailles(1, 0.2, 0);
    const [posee] = placerMedailles(1, CHUTE * 3, 0);
    assert.ok(une.y > posee.y + 0.5 && posee.y > 0, `${une.y} puis ${posee.y}`);
    assert.equal(posee.angle, 0);

    const [premiere, seconde] = placerMedailles(2, 0.3, 0);
    assert.ok(premiere.opacite === 1 && seconde.opacite === 0, 'la seconde attend');
    for (let nombre = 1; nombre <= 5; nombre++) {
        const places = placerMedailles(nombre, Infinity, 0); // mouvement réduit : posées tout de suite
        assert.equal(places.length, Math.min(nombre, MEDAILLES_MAX));
        for (const { x, y, rayon, angle, opacite } of places) {
            assert.ok(Math.abs(x) + rayon <= 1, 'dans l\'anneau');
            assert.deepEqual([angle, opacite, Number.isFinite(y)], [0, 1, true]);
        }
        places.slice(1).forEach((place, i) => assert.ok(place.x - places[i].x >= 2 * place.rayon, 'sans se recouvrir'));
    }
    assert.deepEqual(placerMedailles(0, 1, 0), []);
});
