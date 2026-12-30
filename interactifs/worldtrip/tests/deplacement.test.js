import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    RAYON, VITESSE_COURSE, VITESSE_MARCHE, allure, avancer, directionMonde, ecartAngle, obstaclesAuSol, pasPersonnage,
    touche, tournerVers,
} from '../src/logique/deplacement.js';

const plan = JSON.parse(readFileSync(new URL('../src/scenes/marche/plan.json', import.meta.url)));
const obstacles = obstaclesAuSol(plan.obstacles);
const proche = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);

test('la commande suit la caméra : « haut » avance là où elle regarde, « droite » va à sa droite', () => {
    const versNord = Math.PI; // caméra regardant vers -z
    let d = directionMonde({ x: 0, y: -1 }, versNord);
    proche(d.x, 0); proche(d.z, -1);
    d = directionMonde({ x: 1, y: 0 }, versNord); // à droite en regardant le nord : l'est (+x)
    proche(d.x, 1); proche(d.z, 0);
    d = directionMonde({ x: 0, y: -1 }, 0); // caméra regardant vers +z
    proche(d.z, 1);
    d = directionMonde({ x: 1, y: -1 }, 0);
    proche(Math.hypot(d.x, d.z), 1);
});

test('le plan du marché : départ libre, toit de l’arcade ignoré au sol', () => {
    assert.ok(!obstacles.some((o) => touche(plan.depart.x, plan.depart.z, RAYON, o)));
    assert.ok(!obstacles.some((o) => o.nom === 'arcade-toit'));
    assert.ok(obstacles.some((o) => o.nom === 'facade-nord'));
});

test('le personnage ne traverse ni un étal ni la fontaine, même avec un grand pas', () => {
    // Droit sur l'étal aux poissons (x -10.6 à -7.4, z 0.3 à 1.7) depuis le sud
    let p = { x: -9, z: 4 };
    p = avancer(p, { x: 0, z: -10 }, obstacles, plan.limites);
    assert.ok(p.z >= 1.7 + RAYON - 1e-6, `arrêté à z=${p.z}`);
    // Fontaine (cercle de rayon 2,1 en 0, -2)
    p = avancer({ x: 0, z: 5 }, { x: 0, z: -6 }, obstacles, plan.limites);
    assert.ok(Math.hypot(p.x, p.z + 2) >= 2.1 + RAYON - 1e-6);
});

test('contre un mur, il glisse le long de lui', () => {
    // En diagonale contre la façade ouest (x = -15) : x bloqué, z continue
    const p = avancer({ x: -14, z: 5 }, { x: -2, z: 2 }, obstacles, plan.limites);
    assert.ok(p.x >= -15 + RAYON - 1e-6 && p.x <= -14);
    proche(p.z, 7, 1e-6);
});

test('il reste dans les limites de la place (le parapet au sud, la mer derrière)', () => {
    const p = avancer({ x: 0, z: 12 }, { x: 0, z: 20 }, obstacles, plan.limites);
    assert.ok(p.z <= plan.limites.maxZ - RAYON + 1e-9);
});

test('il passe sous l’arcade, entre les colonnes', () => {
    const p = avancer({ x: -6, z: -8 }, { x: 0, z: -6 }, obstacles, plan.limites);
    assert.ok(p.z < -13, `arrêté à z=${p.z}`);
});

test('un pas : vitesse de marche, de course, et repos sans commande', () => {
    const etat = { x: 0, z: 10, angle: Math.PI };
    const opts = { lacet: Math.PI, dt: 0.05, obstacles, limites: plan.limites };
    const marche = pasPersonnage(etat, { x: 0, y: -1, intensite: 1 }, { ...opts, course: false });
    proche(marche.vitesse, VITESSE_MARCHE, 1e-6);
    assert.equal(marche.allure, 'marche');
    const course = pasPersonnage(etat, { x: 0, y: -1, intensite: 1 }, { ...opts, course: true });
    proche(course.vitesse, VITESSE_COURSE, 1e-6);
    assert.equal(course.allure, 'course');
    const repos = pasPersonnage(etat, { x: 0, y: 0, intensite: 0 }, { ...opts, course: false });
    assert.deepEqual(repos, { x: 0, z: 10, angle: Math.PI, vitesse: 0, allure: 'repos' });
});

test('un long pas de temps (onglet revenu) est borné : pas de saut', () => {
    const etat = { x: 0, z: 10, angle: Math.PI };
    const p = pasPersonnage(etat, { x: 0, y: -1, intensite: 1 }, { lacet: Math.PI, dt: 5, course: true, obstacles, limites: plan.limites });
    assert.ok(Math.abs(p.z - 10) <= VITESSE_COURSE * 0.1 + 1e-9);
});

test('bloqué contre un mur, il ne marche pas sur place', () => {
    const etat = { x: 0, z: plan.limites.maxZ - RAYON, angle: 0 };
    const p = pasPersonnage(etat, { x: 0, y: -1, intensite: 1 }, { lacet: 0, dt: 0.05, course: false, obstacles, limites: plan.limites });
    assert.equal(p.allure, 'repos');
    assert.equal(allure(1), 'marche');
    assert.equal(allure(4.5), 'course');
});

test('le personnage tourne vers sa direction par le plus court chemin', () => {
    proche(ecartAngle(3, -3), 2 * Math.PI - 6);
    proche(tournerVers(0, 1, 0.05, 10), 0.5);
    proche(tournerVers(0, 0.2, 0.05, 10), 0.2);
    proche(tournerVers(3, -3, 0.01, 10), 3.1);
});

test('tout petit appui sur le joystick (#809) : il se tourne sans avancer ; relu et gardé en mémoire', async () => {
    const { lireMemoire, memoireAEcrire, OPTIONS_PAR_DEFAUT } = await import('../src/logique/carnet.js');
    const etat = { x: 1, z: 2, angle: 0 };
    const pas = pasPersonnage(etat, { x: 1, y: 0, intensite: 0.1, tourner: true }, { lacet: 0, course: false, dt: 0.05, obstacles: [], limites: { minX: -9, maxX: 9, minZ: -9, maxZ: 9 } });
    assert.deepEqual([pas.x, pas.z, pas.vitesse, pas.allure], [1, 2, 0, 'repos']);
    assert.notEqual(pas.angle, 0);
    const relu = (joystick) => lireMemoire(memoireAEcrire({ carnet: { lieux: [], objets: [], decouverts: {} }, destination: 0, options: { ...OPTIONS_PAR_DEFAUT, joystick }, missions: { reussies: [], enCours: null } }), []).options.joystick;
    assert.deepEqual(['doux', 'moyen', 'vif', 'nimporte', undefined, 'toString'].map(relu), ['doux', 'moyen', 'vif', 'moyen', 'moyen', 'moyen']);
});
