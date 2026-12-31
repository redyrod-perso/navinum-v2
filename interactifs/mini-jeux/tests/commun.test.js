// Morceaux communs aux mini-jeux : cadence fixe, taille des pixels, essais avant de passer, entrées, contours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creerCadence } from '../src/commun/boucle.js';
import { echelleDe } from '../src/commun/cadre.js';
import { cerner } from '../src/commun/dessin.js';
import { ecouterEntrees } from '../src/commun/entrees.js';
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
