import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allureDemandee, facteurMolette, facteurPincement, estToucheMaj, gestesScene, raccourciDe, JOYSTICKS, SEUIL_COURSE_JOYSTICK, zoomDeTouche } from '../src/logique/commandes.js';
import { DISTANCE_MAX, DISTANCE_MIN, cameraDepart, zoomer } from '../src/logique/camera.js';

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
    const doigt = (intensite) => allureDemandee({ x: 1, y: 0, intensite }, { joystick: true, reglage: 'vif' });
    assert.deepEqual(doigt(intensiteAuBordDuBouton), { direction: { x: 1, y: 0, intensite: 1 }, course: true });
    assert.equal(doigt(SEUIL_COURSE_JOYSTICK).course, true);
    assert.equal(doigt(SEUIL_COURSE_JOYSTICK / 2).course, false);
    assert.equal(doigt(SEUIL_COURSE_JOYSTICK / 2).direction.intensite, 0.5);
    assert.ok(doigt(SEUIL_COURSE_JOYSTICK - 1e-6).direction.intensite > 0.99); // pleine marche juste avant de courir
    assert.equal(doigt(0).course, false);
});

test('joystick, trois réglages (#809) : se tourner sans avancer, marcher, courir ; jamais hors du joystick', () => {
    const doigt = (reglage, intensite) => allureDemandee({ x: 0, y: -1, intensite }, { joystick: true, reglage });
    for (const reglage of ['doux', 'moyen']) {
        const { tourner, course } = JOYSTICKS[reglage];
        assert.equal(doigt(reglage, 0.1).direction.tourner, true, 'tout petit appui');
        const marche = doigt(reglage, tourner);
        assert.equal(marche.direction.tourner, undefined);
        assert.ok(marche.direction.intensite >= 0.4 && !marche.course, 'on avance franchement');
        assert.ok(doigt(reglage, course - 1e-6).direction.intensite > 0.99);
        assert.deepEqual(doigt(reglage, course), { direction: { x: 0, y: -1, intensite: 1 }, course: true });
        // Doigt à la course : rayon 0,8 × (0,2 + 0,8 × intensité) du joystick, donc 10 px au moins avant son bord (112 px)
        assert.ok(56 * (1 - 0.8 * (0.2 + 0.8 * course)) > 10, 'sans sortir le doigt (#515)');
    }
    assert.ok(JOYSTICKS.doux.course > JOYSTICKS.moyen.course && JOYSTICKS.moyen.course > JOYSTICKS.vif.course);
    assert.deepEqual(JOYSTICKS.vif, { tourner: 0, course: SEUIL_COURSE_JOYSTICK }, 'comme avant');
    assert.deepEqual(allureDemandee({ x: 0, y: -1, intensite: 0.65 }, { joystick: true }).course, false, 'moyen sans réglage');
    assert.deepEqual(doigt('inconnu', 0.8), doigt('moyen', 0.8));
    // Clavier : aucun réglage ne change rien
    assert.deepEqual(allureDemandee({ x: 0, y: -1, intensite: 1 }, { reglage: 'doux' }), { direction: { x: 0, y: -1, intensite: 1 }, course: false });
});

test('zoom : doigts écartés ou molette vers l’écran avancent la caméra', () => {
    assert.ok(facteurPincement(100, 200) < 1);
    assert.ok(facteurPincement(200, 100) > 1);
    assert.equal(facteurPincement(0, 100), 1);
    assert.ok(facteurMolette({ deltaY: -100 }) < 1 && facteurMolette({ deltaY: 100 }) > 1);
    assert.equal(facteurMolette({ deltaY: 10000 }), facteurMolette({ deltaY: 400 })); // borné par événement
    assert.ok(facteurMolette({ deltaY: 10000 }) <= 1.5);
    assert.equal(facteurMolette({}), 1);
    // Firefox : lignes (×16) et pages
    assert.equal(facteurMolette({ deltaY: 3, deltaMode: 1 }), facteurMolette({ deltaY: 48 }));
    assert.ok(facteurMolette({ deltaY: 1, deltaMode: 2 }) > facteurMolette({ deltaY: 100 }));
});

test('pavé tactile (#517) : pincer (wheel + ctrlKey, petits deltaY) zoome franchement, dans les bornes', () => {
    // Un pincement Chrome/Safari : une trentaine d'événements de quelques unités
    let cam = cameraDepart(0);
    for (let i = 0; i < 30; i++) cam = zoomer(cam, facteurMolette({ deltaY: -4, ctrlKey: true }));
    assert.ok(cam.distance < 2.5, `doigts écartés : on s'approche (${cam.distance})`);
    assert.equal(cam.distance, Math.max(DISTANCE_MIN, cam.distance));
    for (let i = 0; i < 200; i++) cam = zoomer(cam, facteurMolette({ deltaY: 4, ctrlKey: true }));
    assert.equal(cam.distance, DISTANCE_MAX);
    // Même deltaY : le pincement (ctrlKey) agit plus que le défilement à deux doigts, lui progressif
    assert.ok(facteurMolette({ deltaY: 4, ctrlKey: true }) > facteurMolette({ deltaY: 4 }));
    assert.ok(facteurMolette({ deltaY: 4 }) < 1.02, 'défilement à deux doigts : petits pas, sans saut');
});

test('clavier (#517) : + et − zooment, quelle que soit la disposition, Ctrl laissé au navigateur', () => {
    assert.equal(zoomDeTouche({ code: 'Equal', key: '+' }), 'zoomAvant'); // AZERTY, Maj
    assert.equal(zoomDeTouche({ code: 'Equal', key: '=' }), 'zoomAvant'); // QWERTY sans Maj
    assert.equal(zoomDeTouche({ code: 'NumpadAdd', key: '+' }), 'zoomAvant');
    assert.equal(zoomDeTouche({ code: 'Digit6', key: '-' }), 'zoomArriere'); // AZERTY
    assert.equal(zoomDeTouche({ code: 'Minus', key: '-' }), 'zoomArriere');
    assert.equal(zoomDeTouche({ code: 'NumpadSubtract', key: '-' }), 'zoomArriere');
    assert.equal(zoomDeTouche({ code: 'KeyE', key: 'e' }), null);
    assert.equal(raccourciDe({ code: 'NumpadAdd', key: '+' }, false), 'zoomAvant');
    assert.equal(raccourciDe({ code: 'Minus', key: '-' }, true), 'zoomArriere');
});

test('gestes (#517) : un doigt tourne, deux pincent, même avec le joystick tenu', () => {
    const g = gestesScene();
    // Le doigt du joystick (id 1) est sur le joystick, hors de la scène : il n'arrive jamais ici
    g.appui(2, 100, 100);
    assert.deepEqual(g.glisse(2, 110, 95), { tourner: { dx: 10, dy: -5 } });
    // Deuxième doigt sur la scène : pincement, sans rotation
    g.appui(3, 210, 95);
    const ecarte = g.glisse(3, 310, 95); // écart 100 → 200
    assert.ok(ecarte.zoom < 1 && !ecarte.tourner);
    assert.ok(Math.abs(ecarte.zoom - 0.5) < 1e-9);
    const rapproche = g.glisse(2, 210, 95); // écart 200 → 100
    assert.ok(Math.abs(rapproche.zoom - 2) < 1e-9);
    // Un troisième doigt ne fait rien
    g.appui(4, 0, 0);
    assert.equal(g.glisse(4, 50, 50), null);
    assert.equal(g.fin(4), true);
    // On lève un doigt : l'autre reprend la rotation, sans saut (sa position a été suivie pendant le pincement)
    g.fin(3);
    assert.deepEqual(g.glisse(2, 212, 95), { tourner: { dx: 2, dy: 0 } });
    // Un doigt inconnu (posé sur un bouton, sur le joystick) est ignoré ; fin d'un doigt déjà levé : rien
    assert.equal(g.glisse(9, 0, 0), null);
    assert.equal(g.fin(9), false);
    g.vider();
    assert.equal(g.nombre(), 0);
});

test('gestes : reposer un second doigt après un pincement repart de son nouvel écart (pas de saut de zoom)', () => {
    const g = gestesScene();
    g.appui(1, 0, 0);
    g.appui(2, 100, 0);
    g.fin(2);
    g.appui(5, 300, 0); // écart 300, pas 100
    assert.ok(Math.abs(g.glisse(5, 300, 0).zoom - 1) < 1e-9);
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
    assert.equal(raccourciDe(touche('Tab', 'Tab'), true), 'lieux');
    assert.equal(raccourciDe(touche('Tab', 'Tab'), false), null); // Tab passe au bouton suivant
    assert.equal(raccourciDe(touche('Tab', 'Tab', { shiftKey: true }), true), null);
    assert.equal(raccourciDe(touche('KeyW', 'z'), true), null);
});
