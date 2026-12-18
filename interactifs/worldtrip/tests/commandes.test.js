import { test } from 'node:test';
import assert from 'node:assert/strict';
import { facteurMolette, facteurPincement, estToucheMaj, raccourciDe, SEUIL_COURSE_JOYSTICK } from '../src/logique/commandes.js';

// Déplacement (clavier, joystick) : commandes communes de la librairie (#427), testées avec elle
test('joystick commun poussé presque à fond : courir (seuil atteignable, intensité de 0 à 1)', () => {
    assert.ok(SEUIL_COURSE_JOYSTICK > 0.5 && SEUIL_COURSE_JOYSTICK < 1);
});

test('zoom : doigts écartés ou molette vers l’écran avancent la caméra', () => {
    assert.ok(facteurPincement(100, 200) < 1);
    assert.ok(facteurPincement(200, 100) > 1);
    assert.equal(facteurPincement(0, 100), 1);
    assert.ok(facteurMolette(-100) < 1 && facteurMolette(100) > 1);
    assert.equal(facteurMolette(10000), facteurMolette(200));
});

test('Maj gauche ou droite : courir ; les autres touches non', () => {
    assert.ok(estToucheMaj('ShiftLeft') && estToucheMaj('ShiftRight'));
    assert.ok(!estToucheMaj('KeyW') && !estToucheMaj('ControlLeft'));
});

test('raccourcis : E, J, Échap partout ; Entrée et Tab seulement quand aucun bouton n’a le focus', () => {
    const touche = (code, key, plus = {}) => ({ code, key, ...plus });
    assert.equal(raccourciDe(touche('KeyE', 'e'), false), 'interagir');
    assert.equal(raccourciDe(touche('KeyE', 'E', { shiftKey: true }), false), 'interagir');
    assert.equal(raccourciDe(touche('KeyJ', 'j'), false), 'carnet');
    assert.equal(raccourciDe(touche('KeyC', 'c'), false), 'compagnon'); // #484 : compagnon de voyage
    assert.equal(raccourciDe(touche('KeyM', 'm'), false), 'carte'); // #492 : carte agrandie
    assert.equal(raccourciDe(touche('Semicolon', 'm'), false), 'carte'); // M d'un clavier AZERTY
    assert.equal(raccourciDe(touche('Escape', 'Escape'), false), 'menu');
    assert.equal(raccourciDe(touche('Enter', 'Enter'), true), 'interagir');
    assert.equal(raccourciDe(touche('Enter', 'Enter'), false), null); // Entrée active le bouton qui a le focus
    assert.equal(raccourciDe(touche('Tab', 'Tab'), true), 'autour');
    assert.equal(raccourciDe(touche('Tab', 'Tab'), false), null); // Tab passe au bouton suivant
    assert.equal(raccourciDe(touche('Tab', 'Tab', { shiftKey: true }), true), null);
    assert.equal(raccourciDe(touche('KeyW', 'z'), true), null);
});
