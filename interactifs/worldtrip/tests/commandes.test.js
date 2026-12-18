import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allureDemandee, facteurMolette, facteurPincement, estToucheMaj, raccourciDe, SEUIL_COURSE_JOYSTICK } from '../src/logique/commandes.js';

// Déplacement (clavier, joystick) : commandes communes de la librairie (#427), testées avec elle.
// Joystick de la librairie : intensité = (d - 0,2 r) / (0,8 r) avec r = 0,8 du rayon ; bouton arrêté à 0,6 du rayon.
const intensiteAuBordDuBouton = Math.min(1, (0.6 - 0.2 * 0.8) / (0.8 * 0.8));

test('joystick : on court bouton poussé à son arrêt, sans sortir le doigt du joystick (#515)', () => {
    assert.ok(SEUIL_COURSE_JOYSTICK > 0.3 && SEUIL_COURSE_JOYSTICK < intensiteAuBordDuBouton);
});

test('clavier (intensité toujours 1) : on court seulement avec Maj (#515)', () => {
    const fleche = { x: 0, y: -1, intensite: 1 };
    assert.equal(allureDemandee(fleche, { maj: false }).course, false);
    assert.equal(allureDemandee(fleche, { maj: true }).course, true);
    assert.deepEqual(allureDemandee(fleche, { maj: true }).direction, fleche);
    assert.equal(allureDemandee({ x: 0, y: 0, intensite: 0 }, { maj: true }).course, false);
});

test('joystick : au-delà du seuil course à pleine vitesse, en deçà marche ramenée sur 0 à 1 (#515)', () => {
    const doigt = (intensite) => allureDemandee({ x: 1, y: 0, intensite }, { joystick: true });
    assert.deepEqual(doigt(intensiteAuBordDuBouton), { direction: { x: 1, y: 0, intensite: 1 }, course: true });
    assert.equal(doigt(SEUIL_COURSE_JOYSTICK).course, true);
    assert.equal(doigt(SEUIL_COURSE_JOYSTICK / 2).course, false);
    assert.equal(doigt(SEUIL_COURSE_JOYSTICK / 2).direction.intensite, 0.5);
    assert.ok(doigt(SEUIL_COURSE_JOYSTICK - 1e-6).direction.intensite > 0.99); // pleine marche juste avant de courir
    assert.equal(doigt(0).course, false);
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
