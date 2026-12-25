/* Plan de drone pendant la super course (src/logique/drone.js). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ecartAngle, pasPersonnage } from '../src/logique/deplacement.js';
import { RECUL_DRONE, creerDrone, vueDeDrone, vueDegagee } from '../src/logique/drone.js';

const limites = { minX: -500, maxX: 500, minZ: -500, maxZ: 500 };
const dt = 1 / 30;
const proche = (a, b, e, m) => assert.ok(Math.abs(a - b) < e, `${m ?? ''} ${a} ≠ ${b}`);

/** Joue `duree` s, comme monde.js ; super course de 0,5 à 4,4 s. `commande(t)`, `glisse(t)` : rotation du joueur (rad). */
function jouer(duree, commande, { glisse = () => 0, reduit = false, degagee = () => true } = {}) {
    const drone = creerDrone();
    let etat = { x: 0, z: 0, angle: 0 };
    let lacet = 0;
    const vus = [];
    for (let t = 0; t < duree; t += dt) {
        lacet += glisse(t);
        const c = { intensite: 1, ...commande(t) };
        const reste = t >= 0.5 && t < 4.4 ? 4.4 - t : 0;
        const sens = drone.lacetDeCourse(c, lacet);
        etat = { ...etat, ...pasPersonnage(etat, c, { lacet: sens, course: true, dt, obstacles: [], limites }) };
        const pas = drone.pas({ reste, commande: c, lacet, angle: etat.angle, dt, reduit, degagee });
        lacet = pas.lacet;
        vus.push({ t, lacet, part: pas.part, ...etat });
    }
    return vus;
}
const DIRECTIONS = { avant: { x: 0, y: -1 }, droite: { x: 1, y: 0 }, gauche: { x: -1, y: 0 }, arriere: { x: 0, y: 1 } };

for (const [nom, commande] of Object.entries(DIRECTIONS)) {
    test(`touche « ${nom} » tenue : il court tout droit, la caméra finit derrière lui, sans à-coup`, () => {
        const vus = jouer(8, () => commande);
        const cap = Math.atan2(vus[10].x, vus[10].z);
        for (const [i, v] of vus.entries()) {
            if (i > 10) proche(ecartAngle(cap, Math.atan2(v.x, v.z)), 0, 1e-6, 'cap');
            if (i) assert.ok(Math.abs(v.lacet - vus[i - 1].lacet) < 0.1 && Math.abs(v.part - vus[i - 1].part) < 0.06);
        }
        proche(ecartAngle(vus.find((v) => v.t > 4.3).lacet, cap), 0, 0.05, 'derrière lui');
        assert.equal(vus.find((v) => v.t > 2).part, 1);
        assert.equal(vus.at(-1).part, 0, 'revenue à la vue du joueur');
    });
}

test('changer de touche se comprend depuis la nouvelle vue de la caméra', () => {
    const vus = jouer(8, (t) => (t < 6 ? DIRECTIONS.droite : DIRECTIONS.avant));
    const avant = vus.find((v) => v.t > 5.9);
    const fin = vus.at(-1);
    proche(ecartAngle(avant.lacet, Math.atan2(fin.x - vus.at(-20).x, fin.z - vus.at(-20).z)), 0, 0.01);
});

test('le joueur tourne la caméra : elle lui obéit et le personnage suit, sans saut', () => {
    const vus = jouer(4, () => DIRECTIONS.droite, { glisse: (t) => (t > 1.5 && t < 2 ? 0.02 : 0) });
    const i = vus.findIndex((v) => v.t > 2.1);
    assert.equal(vus.at(-1).lacet, vus[i].lacet, 'plus de rotation automatique');
    for (let k = 1; k < vus.length; k++) assert.ok(Math.abs(ecartAngle(vus[k - 1].angle, vus[k].angle)) < 0.35);
});

test('mouvements réduits, ou vue bouchée : pas d’envol', () => {
    const reduit = jouer(5, () => DIRECTIONS.droite, { reduit: true });
    assert.ok(reduit.every((v) => v.part === 0 && v.lacet === 0));
    const rue = jouer(5, () => DIRECTIONS.droite, { degagee: () => false });
    assert.ok(rue.every((v) => v.part === 0));
    assert.notEqual(rue.at(-1).lacet, 0, 'mais la caméra passe derrière lui');
});

test('vue dégagée : une place, oui ; un immeuble devant ou derrière, non ; une pile, oui', () => {
    const p = { x: 0, y: 0, z: 0, angle: 0 };
    const bloc = (z0, z1, haut, plus = {}) => ({ min: [-10, 0, z0], max: [10, haut, z1], ...plus });
    assert.equal(vueDegagee(p, []), true);
    assert.equal(vueDegagee(p, [bloc(30, 40, 15)]), false);
    assert.equal(vueDegagee(p, [bloc(-12, -6, 15)]), false);
    assert.equal(vueDegagee(p, [bloc(90, 100, 15)]), true, 'loin : il ferme la vue sans la boucher');
    assert.equal(vueDegagee(p, [bloc(5, 6, 1.6, { petit: true })]), true);
});

test('vue : du zoom du joueur au drone ; déjà plus loin, il garde la sienne', () => {
    const vue = { tangage: 0.35 };
    assert.deepEqual(vueDeDrone(vue, 5, 0), { distance: 5, tangage: 0.35, regard: 0 });
    assert.equal(vueDeDrone(vue, 5, 1).distance, RECUL_DRONE);
    assert.deepEqual(vueDeDrone(vue, 30, 1), { distance: 30, tangage: 0.35, regard: 0 });
});
