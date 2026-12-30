/*
 * Commandes de la page (src/interface/commandes.js) avec de faux événements : Maj au clavier et joystick tenu
 * décident de la course (#515 : le personnage courait toujours au clavier, et jamais au doigt sans sortir du joystick).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

class Cible extends EventTarget {
    classes = new Set();
    classList = { toggle: (nom, oui) => { this.classes[oui ? 'add' : 'delete'](nom); } };
    contains() { return false; }
    setPointerCapture() {}
}
globalThis.window = new EventTarget();
globalThis.document = { activeElement: null, body: null };
globalThis.Element = class {};
const { ecouterCommandes } = await import('../src/interface/commandes.js');

const evenement = (type, champs) => Object.assign(new Event(type), champs);

/** Commandes communes simulées : la direction que la librairie rendrait. */
function preparer() {
    const commune = { valeur: { x: 0, y: 0, intensite: 0 }, direction() { return this.valeur; }, arreter() {} };
    const joystick = new Cible();
    const commandes = ecouterCommandes({ zone: new Cible(), deplacement: commune, joystick, camera: { lacet: 0, distance: 6 } });
    return { commune, joystick, commandes };
}

test('clavier : flèche seule = marche, Maj enfoncée = course, Maj relâchée = marche', () => {
    const { commune, commandes } = preparer();
    commune.valeur = { x: 0, y: -1, intensite: 1 }; // flèche ou Z : intensité 1 au clavier
    assert.equal(commandes.course(), false);
    window.dispatchEvent(evenement('keydown', { code: 'ShiftLeft', key: 'Shift' }));
    assert.equal(commandes.course(), true);
    window.dispatchEvent(evenement('keyup', { code: 'ShiftLeft', key: 'Shift' }));
    assert.equal(commandes.course(), false);
    commandes.arreter();
});

test('joystick tenu : bouton à son arrêt = course à pleine vitesse, à mi-course = marche', () => {
    const { commune, joystick, commandes } = preparer();
    joystick.dispatchEvent(evenement('pointerdown', { pointerId: 7 }));
    commune.valeur = { x: 0, y: -1, intensite: 0.69 }; // bouton arrêté au bord de son cercle
    assert.equal(commandes.course(), true);
    assert.ok(joystick.classes.has('wt-joystick--course'), 'le bord devient doré (#809)');
    assert.equal(commandes.direction().intensite, 1);
    commune.valeur = { x: 0, y: -1, intensite: 0.3 };
    assert.equal(commandes.course(), false);
    const { intensite } = commandes.direction();
    assert.ok(intensite >= 0.4 && intensite <= 0.6, `marche à ${intensite}`); // réglage Moyen (#809) : 0,4 dès qu'on avance
    joystick.dispatchEvent(evenement('pointerup', { pointerId: 7 }));
    commune.valeur = { x: 0, y: -1, intensite: 1 }; // doigt levé : de nouveau le clavier, sans Maj
    assert.equal(commandes.course(), false);
    assert.ok(!joystick.classes.has('wt-joystick--course'));
    commandes.arreter();
});

test('perte du focus : Maj et doigt oubliés', () => {
    const { commune, joystick, commandes } = preparer();
    window.dispatchEvent(evenement('keydown', { code: 'ShiftRight', key: 'Shift' }));
    joystick.dispatchEvent(evenement('pointerdown', { pointerId: 3 }));
    window.dispatchEvent(new Event('blur'));
    commune.valeur = { x: 1, y: 0, intensite: 1 };
    assert.equal(commandes.course(), false);
    commandes.arreter();
});

test('un geste (touche, appui, molette) est signalé, pas une touche encore tenue (#670)', () => {
    let gestes = 0;
    const commandes = ecouterCommandes({
        zone: new Cible(), deplacement: { direction: () => ({ x: 0, y: 0, intensite: 0 }), arreter() {} }, camera: { lacet: 0, distance: 6 }, surGeste: () => { gestes += 1; },
    });
    window.dispatchEvent(evenement('keydown', { code: 'Enter', key: 'Enter', repeat: true }));
    assert.equal(gestes, 0);
    window.dispatchEvent(evenement('keydown', { code: 'KeyA', key: 'a' }));
    window.dispatchEvent(evenement('pointerdown', { pointerId: 1 }));
    window.dispatchEvent(evenement('wheel', {}));
    assert.equal(gestes, 3);
    commandes.arreter();
    window.dispatchEvent(evenement('pointerdown', { pointerId: 1 }));
    assert.equal(gestes, 3);
});
