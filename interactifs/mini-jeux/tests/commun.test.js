// Morceaux communs aux mini-jeux : cadence fixe, taille des pixels, essais avant de passer, entrées, contours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creerCadence } from '../src/commun/boucle.js';
import { echelleDe } from '../src/commun/cadre.js';
import { cerner } from '../src/commun/dessin.js';
import { desLAppui, ecouterEntrees } from '../src/commun/entrees.js';
import { compterEssais } from '../src/commun/essais.js';

test('cadence : même nombre de pas à 30, 60 et 144 images par seconde ; un long arrêt n’est pas rattrapé', () => {
    for (const images of [30, 60, 144]) {
        const avancer = creerCadence();
        let pas = 0;
        for (let i = 0; i < images * 10; i++) avancer(1 / images, () => { pas += 1; });
        assert.ok(Math.abs(pas - 600) <= 1, `${images} images : ${pas} pas`);
    }
    const avancer = creerCadence();
    assert.equal(avancer(5, () => {}), 6);
    assert.equal(avancer(0, () => {}), 0);
    let faits = 0;
    creerCadence()(0.1, () => { faits += 1; return faits < 2; });
    assert.equal(faits, 2, 'arrêt demandé');
});

test('échelle : scène assez grande partout, pixels entiers', () => {
    for (const [l, h, d] of [[375, 760, 3], [812, 323, 3], [640, 308, 2], [320, 500, 2], [1440, 840, 1], [430, 300, 1]]) {
        const k = echelleDe(l, h, d);
        assert.ok(k >= 1.5);
        assert.ok(Math.abs(k * d - Math.round(k * d)) < 1e-9, `${l} x ${h} : ${k}`);
    }
    assert.equal(echelleDe(1440, 840, 1), 4);
});

test('passer : proposé après deux échecs de suite, jamais sans l’option', () => {
    const essais = compterEssais(2);
    essais.noter(false);
    assert.equal(essais.peutPasser(), false);
    essais.noter(false);
    assert.equal(essais.peutPasser(), true);
    essais.noter(true);
    assert.equal(essais.peutPasser(), false);
    const jamais = compterEssais(0);
    for (let i = 0; i < 5; i++) jamais.noter(false);
    assert.equal(jamais.peutPasser(), false);
});

test('contour : un trait autour du dessin, le dessin inchangé', () => {
    assert.deepEqual(cerner(['y']), ['.n.', 'nyn', '.n.']);
});

test('entrées : un seul doigt suivi, touches, pause quand la page est quittée, rien après l’arrêt', () => {
    const page = Object.assign(new EventTarget(), { hidden: false });
    Object.assign(globalThis, { window: new EventTarget(), document: page });
    const zone = new EventTarget();
    let actif = true;
    let pauses = 0;
    const { etat, arreter } = ecouterEntrees(zone, { actif: () => actif, echelle: () => 2, surPause: () => { pauses += 1; } });
    const envoyer = (cible, type, donnees) => cible.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), donnees));
    envoyer(zone, 'pointerdown', { pointerId: 1, clientX: 100 });
    envoyer(zone, 'pointerdown', { pointerId: 2, clientX: 300 });
    envoyer(globalThis.window, 'pointermove', { pointerId: 2, clientX: 0 });
    envoyer(globalThis.window, 'pointermove', { pointerId: 1, clientX: 120 });
    assert.equal(etat.glisse, 10);
    envoyer(globalThis.window, 'pointerup', { pointerId: 1 });
    envoyer(globalThis.window, 'pointermove', { pointerId: 1, clientX: 500 });
    assert.equal(etat.glisse, 10);

    envoyer(globalThis.window, 'keydown', { key: 'Q' });
    assert.equal(etat.gauche, true);
    envoyer(globalThis.window, 'keyup', { key: 'q' });
    assert.equal(etat.gauche, false);
    envoyer(globalThis.window, 'keydown', { key: 'd', ctrlKey: true });
    assert.equal(etat.droite, false, 'raccourci du navigateur');
    envoyer(globalThis.window, 'keydown', { key: 'ArrowRight' });
    envoyer(globalThis.window, 'blur', {});
    assert.deepEqual([etat.droite, etat.glisse, pauses], [false, 0, 1]);
    envoyer(globalThis.window, 'keydown', { key: 'Escape' });
    assert.equal(pauses, 2);
    actif = false;
    envoyer(globalThis.window, 'keydown', { key: 'ArrowLeft' });
    assert.equal(etat.gauche, false);
    actif = true;
    arreter();
    envoyer(globalThis.window, 'keydown', { key: 'ArrowLeft' });
    assert.equal(etat.gauche, false);
});

test('passer : les essais perdus avant un rechargement comptent', () => {
    const essais = compterEssais(2, 1);
    assert.equal(essais.peutPasser(), false);
    essais.noter(false);
    assert.deepEqual([essais.peutPasser(), essais.perdus], [true, 2]);
    assert.equal(compterEssais(2, 2).peutPasser(), true);
});

test('entrées avec des boutons à l’écran : deux pouces à la fois, un saut par appui, le pouce qui déborde garde son côté', () => {
    const page = Object.assign(new EventTarget(), { hidden: false });
    Object.assign(globalThis, { window: new EventTarget(), document: page });
    const zone = new EventTarget();
    let tenues;
    const commandes = { lire: ({ clientX }, avant) => (avant === 'saut' || (!avant && clientX > 200) ? 'saut' : clientX < 95 ? 'gauche' : 'droite'), allumer: (t) => { tenues = [...t]; } };
    let actif = true;
    const { etat, relacher } = ecouterEntrees(zone, { actif: () => actif, echelle: () => 2, surPause: () => {}, commandes });
    const envoyer = (cible, type, donnees) => cible.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), donnees));
    const lire = () => [etat.gauche, etat.droite, etat.saut];
    envoyer(zone, 'pointerdown', { pointerId: 1, clientX: 50 });
    envoyer(zone, 'pointerdown', { pointerId: 2, clientX: 320 });
    assert.deepEqual([lire(), tenues], [[true, false, true], ['gauche', 'saut']]);
    etat.saut = false; // lu par la partie
    envoyer(globalThis.window, 'pointermove', { pointerId: 2, clientX: 50 });
    envoyer(globalThis.window, 'pointermove', { pointerId: 1, clientX: 260 });
    assert.deepEqual([lire(), etat.glisse], [[false, true, false], 0]);
    envoyer(globalThis.window, 'pointerup', { pointerId: 1 });
    assert.deepEqual(lire(), [false, false, false]);

    for (const key of ['ArrowUp', ' ', 'Z', 'w']) {
        envoyer(globalThis.window, 'keydown', { key });
        assert.equal(etat.saut, true, key);
        etat.saut = false;
        envoyer(globalThis.window, 'keydown', { key, repeat: true });
        assert.equal(etat.saut, false, `${key} tenue`);
    }
    envoyer(zone, 'pointerdown', { pointerId: 3, clientX: 50 });
    envoyer(globalThis.window, 'keydown', { key: 'ArrowLeft' });
    envoyer(globalThis.window, 'keyup', { key: 'ArrowLeft' });
    assert.equal(etat.gauche, true, 'le doigt tient encore');
    relacher();
    assert.deepEqual([lire(), tenues], [[false, false, false], []]);
    actif = false;
    envoyer(zone, 'pointerdown', { pointerId: 4, clientX: 50 });
    assert.equal(etat.gauche, false);
});

test('« Pause » répond dès que le doigt se pose (pas de clic quand l’autre pouce joue encore), au clic pour la souris', () => {
    let pauses = 0;
    let retenus = 0;
    const { onpointerdown, onclick } = desLAppui(() => { pauses += 1; });
    const appui = (pointerType) => onpointerdown({ pointerType, preventDefault: () => { retenus += 1; } });
    appui('touch');
    appui('pen');
    assert.deepEqual([pauses, retenus], [2, 2]);
    appui('mouse');
    assert.deepEqual([pauses, retenus], [2, 2]);
    onclick();
    assert.equal(pauses, 3);
});

test('entrées d’un jeu à cases : chaque appui dans l’ordre, du doigt ou du clavier ; les boutons gardent leurs touches', () => {
    const page = Object.assign(new EventTarget(), { hidden: false });
    Object.assign(globalThis, { window: new EventTarget(), document: page });
    const zone = Object.assign(new EventTarget(), { getBoundingClientRect: () => ({ left: 10, top: 20 }) });
    let pauses = 0;
    const { etat, relacher } = ecouterEntrees(zone, { actif: () => true, echelle: () => 2, surPause: () => { pauses += 1; }, appuis: true });
    const envoyer = (cible, type, donnees) => cible.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), donnees));
    envoyer(zone, 'pointerdown', { pointerId: 1, clientX: 110, clientY: 60 });
    envoyer(zone, 'pointerdown', { pointerId: 2, clientX: 30, clientY: 20 });
    // Clavier français : la touche 3 écrit « " » sans majuscule
    for (const e of [{ key: '"', code: 'Digit3' }, { key: '5', code: 'Numpad5' }, { key: 'ArrowRight' }, { key: 'ArrowLeft', repeat: true }, { key: ' ' }, { key: ' ', repeat: true }, { key: 'Enter' }, { key: 'Enter', repeat: true }]) {
        envoyer(globalThis.window, 'keydown', e);
    }
    assert.deepEqual(etat.appuis, [{ x: 50, y: 20 }, { x: 10, y: 0 }, { numero: 3 }, { numero: 5 }, { cote: 1 }, { cote: -1 }, { choisir: true }, { valider: true }]);
    assert.deepEqual([etat.gauche, etat.droite, etat.glisse], [false, false, 0]);
    envoyer(globalThis.window, 'keydown', { key: 'Escape' });
    assert.equal(pauses, 1);
    relacher();
    assert.deepEqual(etat.appuis, [], 'rien ne reste après une pause');
});

test('entrées d’un jeu où l’on glisse : un doigt suivi du début à la fin, touches lues par le jeu, geste interrompu', () => {
    const page = Object.assign(new EventTarget(), { hidden: false });
    Object.assign(globalThis, { window: new EventTarget(), document: page });
    const zone = Object.assign(new EventTarget(), { getBoundingClientRect: () => ({ left: 0, top: 0 }) });
    const { etat, relacher } = ecouterEntrees(zone, {
        actif: () => true, echelle: () => 2, surPause() {}, glisser: true, appuis: (e) => (e.key === 'Tab' && !e.shiftKey ? { cote: 1, tab: true } : null),
    });
    const envoyer = (cible, type, donnees) => {
        const e = Object.assign(new Event(type, { cancelable: true }), donnees);
        cible.dispatchEvent(e);
        return e.defaultPrevented;
    };
    const fenetre = globalThis.window;
    envoyer(zone, 'pointerdown', { pointerId: 1, clientX: 10, clientY: 20 });
    envoyer(zone, 'pointerdown', { pointerId: 2, clientX: 90, clientY: 90 });
    envoyer(fenetre, 'pointermove', { pointerId: 2, clientX: 80, clientY: 90 });
    envoyer(fenetre, 'pointermove', { pointerId: 1, clientX: 30, clientY: 20 });
    envoyer(fenetre, 'pointerup', { pointerId: 2, clientX: 80, clientY: 90 });
    envoyer(fenetre, 'pointerup', { pointerId: 1, clientX: 30, clientY: 40 });
    assert.deepEqual(etat.appuis, [{ x: 5, y: 10 }, { bouge: { x: 15, y: 10 } }, { lache: { x: 15, y: 20 } }]);
    relacher();
    envoyer(zone, 'pointerdown', { pointerId: 3, clientX: 0, clientY: 0 });
    envoyer(fenetre, 'pointercancel', { pointerId: 3 });
    assert.deepEqual(etat.appuis.at(-1), { lache: null });
    relacher();
    assert.equal(envoyer(fenetre, 'keydown', { key: 'Tab' }), true);
    assert.equal(envoyer(fenetre, 'keydown', { key: 'Tab', shiftKey: true }), false, 'laissée à la page');
    assert.deepEqual(etat.appuis, [{ cote: 1, tab: true }]);
});
