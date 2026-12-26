/* Super course (src/logique/elan.js) et son (src/affichage/sons.js). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creerSons } from '../src/affichage/sons.js';
import { OPTIONS_PAR_DEFAUT, lireMemoire } from '../src/logique/carnet.js';
import { VITESSE_COURSE, pasPersonnage } from '../src/logique/deplacement.js';
import { COURSE_AVANT, DUREE, LIBRE_PENDANT, VITESSE_ELAN, pasElan, sansElan, voieLibre } from '../src/logique/elan.js';
import { INTERPOLATION } from '../src/logique/equipe.js';

const limites = { minX: -500, maxX: 500, minZ: -500, maxZ: 500 };
const dt = 1 / 30;

/** Court tout droit vers +z pendant `duree` s, comme monde.js ; `commande(t)` : intensité demandée. */
function courir(duree, obstacles = [], commande = () => 1) {
    let etat = { x: 0, z: 0, angle: 0 };
    let elan = sansElan();
    const evenements = [];
    let max = 0;
    for (let t = 0; t < duree; t += dt) {
        const pas = pasPersonnage(etat, { x: 0, y: -1, intensite: commande(t) }, { lacet: 0, course: true, dt, obstacles, limites, elan: elan.facteur });
        etat = { ...etat, ...pas };
        max = Math.max(max, pas.vitesse);
        const suite = pasElan(elan, { court: pas.allure === 'course', dt, degage: (m) => voieLibre(etat, etat.angle, m, obstacles, limites) });
        elan = suite.elan;
        if (suite.evenement) evenements.push([suite.evenement, t]);
    }
    return { etat, evenements, max, elan };
}

test('après 5 s de course, très vite pendant la durée du son, puis de nouveau 5 s plus tard', () => {
    const { evenements, max } = courir(COURSE_AVANT * 2 + DUREE + 1);
    assert.deepEqual(evenements.map(([e]) => e), ['debut', 'fin', 'debut']);
    assert.ok(Math.abs(evenements[0][1] - COURSE_AVANT) < 0.1);
    assert.ok(Math.abs(evenements[1][1] - evenements[0][1] - DUREE) < 0.1);
    assert.ok(Math.abs(evenements[2][1] - evenements[1][1] - COURSE_AVANT) < 0.1);
    assert.ok(Math.abs(max - VITESSE_ELAN) < 0.01);
});

test('un arrêt remet le compte à zéro et coupe l’élan aussitôt', () => {
    assert.deepEqual(courir(9, [], (t) => (t > 4 && t < 4.2 ? 0 : 1)).evenements, []);
    const { evenements, elan } = courir(6.5, [], (t) => (t < 6 ? 1 : 0));
    assert.deepEqual(evenements.map(([e]) => e), ['debut', 'fin']);
    assert.equal(elan.facteur, 1);
});

test('pas d’élan face à un mur proche ; lancé, il ralentit avant le mur sans le traverser', () => {
    const mur = (z) => [{ min: [-50, 0, z], max: [50, 10, z + 0.5] }];
    const z5 = VITESSE_COURSE * COURSE_AVANT;
    assert.deepEqual(courir(6, mur(z5 + 8)).evenements, []);
    const loin = z5 + 30;
    const { evenements, etat } = courir(12, mur(loin));
    assert.deepEqual(evenements.map(([e]) => e), ['debut', 'fin']);
    assert.ok(evenements[1][1] - evenements[0][1] < DUREE - 0.5, 'coupé avant la fin');
    assert.ok(etat.z < loin);
    assert.equal(voieLibre({ x: 0, z: 498 }, 0, LIBRE_PENDANT, [], limites), false, 'bord de la zone');
});

test('à plusieurs : deux signaux de position, même un en retard, ne passent pas pour une téléportation', () => {
    assert.ok(VITESSE_ELAN * 0.45 < INTERPOLATION.teleport);
});

test('le son : joué, recommencé du début, coupé et remis en cours de lecture (#676), sans erreur si le navigateur refuse', async () => {
    const lus = [];
    const creer = (url) => ({ url, paused: true, currentTime: 9, play() { lus.push(this); this.paused = false; return Promise.reject(new Error('refusé')); }, pause() { this.paused = true; } });
    let actif = true;
    const sons = creerSons({ actif: () => actif, creer });
    sons.couper('elan'); // jamais joué : rien
    sons.jouer('elan');
    assert.match(lus[0].url, /elan\.mp3$/);
    assert.equal(lus[0].currentTime, 0);
    sons.couper('elan');
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(lus[0].paused, true);
    sons.jouer('elan');
    assert.equal(lus[0].muted, false);
    actif = false;
    sons.regler();
    assert.deepEqual([lus[0].muted, lus[0].paused], [true, false], 'coupé aussitôt');
    actif = true;
    sons.regler();
    assert.equal(lus[0].muted, false, 'remis, le son continue');
    actif = false;
    sons.jouer('elan');
    assert.equal(lus[0].muted, true, 'joué muet');
});

test('réglage « Sons du jeu » : actif par défaut, gardé quand il est coupé', () => {
    assert.equal(OPTIONS_PAR_DEFAUT.sons, true);
    assert.equal(lireMemoire({ options: {} }, []).options.sons, true);
    assert.equal(lireMemoire({ options: { sons: false } }, []).options.sons, false);
});
