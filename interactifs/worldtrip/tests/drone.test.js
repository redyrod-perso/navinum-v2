/* Plan de drone (src/logique/drone.js) : super course, à bord d'un véhicule et tour d'arrivée (#670). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ecartAngle, pasPersonnage } from '../src/logique/deplacement.js';
import {
    DUREE_RACCORD, DUREE_TOUR, RACCORD_MAX, RECUL_DRONE, RETOUR_GESTE, TANGAGE_DRONE, cercleDuTour, creerDrone, creerRaccord, creerTour, vueDeDrone, vueDegagee,
} from '../src/logique/drone.js';
import { REGARD_JOUEUR } from '../src/logique/camera.js';
import { estRecente, memoireAEcrire, OPTIONS_PAR_DEFAUT } from '../src/logique/carnet.js';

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
    assert.deepEqual(vueDeDrone(vue, 5, 0), { distance: 5, tangage: 0.35, regard: REGARD_JOUEUR });
    assert.equal(vueDeDrone(vue, 5, 1).distance, RECUL_DRONE);
    assert.deepEqual(vueDeDrone(vue, 30, 1), { distance: 30, tangage: 0.35, regard: 0 });
});

/* ---- Tour d'arrivée (#670) ---- */

/** Joue le tour `duree` s ; `a(t)` : ce qui est donné à pas(). */
function tourner(duree, a = () => ({})) {
    const tour = creerTour();
    const vus = [];
    for (let t = 0; t < duree; t += dt) vus.push({ t, ...tour.pas({ dt, ...a(t) }) });
    return vus;
}
const sansSaut = (vus) => {
    for (let k = 1; k < vus.length; k++) {
        assert.ok(Math.abs(ecartAngle(vus[k - 1].ecart, vus[k].ecart)) < 0.25, `rotation à ${vus[k].t}`);
        assert.ok(Math.abs(vus[k].part - vus[k - 1].part) < 0.08, `vue à ${vus[k].t}`);
    }
};

test('tour : 360° dans un seul sens, en vue de drone, puis derrière le joueur, sans saut, en 13 s environ, à 35° par seconde au plus', () => {
    const vus = tourner(16);
    const fin = vus.findIndex((v) => v.fini);
    assert.ok(vus[fin].t > 13 && vus[fin].t < 15, `${vus[fin].t}`);
    for (let k = 1; k < fin; k++) assert.ok(vus[k].ecart >= vus[k - 1].ecart);
    proche(vus[fin - 1].ecart, 2 * Math.PI, 1e-6, 'tour complet');
    assert.ok(vus.slice(0, fin).filter((v) => v.ecart < 1.6 * Math.PI).every((v) => v.part === 1));
    assert.deepEqual([vus[fin].ecart, vus[fin].part], [0, 0]);
    sansSaut(vus);
    assert.ok(DUREE_TOUR > 12);
    for (let k = 1; k < fin; k++) assert.ok((vus[k].ecart - vus[k - 1].ecart) / dt < (35 * Math.PI) / 180, `vitesse à ${vus[k].t}`);
});

test('tour : il attend que rien ne soit devant ; un écran qui s’ouvre le passe', () => {
    const vus = tourner(6, (t) => ({ libre: t > 2 && t < 4, geste: t < 1 }));
    assert.ok(vus.filter((v) => v.t < 2).every((v) => v.ecart === 0 && v.part === 1 && !v.fini));
    assert.ok(vus.find((v) => v.t > 3.9).ecart > 0.2);
    assert.ok(vus.find((v) => v.t > 4.1 + RETOUR_GESTE).fini);
    sansSaut(vus);
});

test('tour : un geste, à tout moment, ramène la caméra derrière le joueur par le plus court, sans saut', () => {
    for (let quand = 0; quand < 15; quand += 0.35) {
        const vus = tourner(17, (t) => ({ geste: t >= quand && t < quand + dt }));
        sansSaut(vus);
        const fin = vus.find((v) => v.fini);
        assert.ok(fin.t <= Math.max(quand + RETOUR_GESTE + 0.1, 0.1), `geste à ${quand} : fini à ${fin.t}`);
    }
});

test('tour, mouvements réduits : pas de tour, la caméra est tout de suite derrière lui', () => {
    assert.ok(tourner(1, () => ({ reduit: true })).every((v) => v.fini && v.ecart === 0 && v.part === 0));
});

test('cercle du tour : bas sur une place ; entre des murs il monte, dans une cour il se rapproche ; jamais sous le sol', () => {
    const p = { x: 0, y: 0, z: 0, angle: 0 };
    const rue = (l, haut) => [{ min: [l, 0, -99], max: [l + 10, haut, 99] }, { min: [-l - 10, 0, -99], max: [-l, haut, 99] }];
    assert.deepEqual(cercleDuTour(p, []), { distance: RECUL_DRONE, tangage: TANGAGE_DRONE });
    const basse = cercleDuTour(p, rue(6, 8));
    assert.ok(basse.tangage > TANGAGE_DRONE && basse.distance >= RECUL_DRONE * 0.6, JSON.stringify(basse));
    const cour = cercleDuTour(p, [...rue(3, 30), { min: [-9, 0, 3], max: [9, 30, 9] }, { min: [-9, 0, -9], max: [9, 30, -3] }]);
    assert.ok(cour.distance < 7 && cour.distance * Math.cos(cour.tangage) <= 3, JSON.stringify(cour));
    const cote = (x) => Math.max(0, x * 0.9);
    const pente = cercleDuTour(p, [], { sol: cote });
    assert.ok(1.5 + Math.sin(pente.tangage) * pente.distance > cote(Math.cos(pente.tangage) * pente.distance) + 1, JSON.stringify(pente));
});

test('reprise : une page rechargée dans les 10 minutes ne refait pas le tour, une nouvelle visite oui', () => {
    const t0 = 1_800_000_000_000;
    const voyage = [{ rang: 0, scene: { id: 'ville' }, points: [] }];
    const m = memoireAEcrire({ carnet: { lieux: [], objets: [] }, destination: 0, options: OPTIONS_PAR_DEFAUT, voyage }, t0);
    assert.equal(estRecente(m, voyage, t0 + 60_000), true);
    assert.equal(estRecente(m, voyage, t0 + 3_600_000), false);
    assert.equal(estRecente(m, voyage, t0 - 3_600_000), false, 'horloge reculée');
    for (const vieux of [null, {}, { quand: 'x' }]) assert.equal(estRecente(vieux, voyage, t0), false);
});

/* ---- À bord (#670) ---- */

/** Monte à 1 s, descend à `fin` s ; `cap(t)` : cap du véhicule ; `glisse(t)` : rotation de la caméra par le joueur. */
function voyager(duree, fin, cap, { glisse = () => 0, reduit = false } = {}) {
    const drone = creerDrone();
    let lacet = 0;
    const vus = [];
    for (let t = 0; t < duree; t += dt) {
        lacet += glisse(t);
        const aBord = t >= 1 && t < fin;
        const angle = aBord ? cap(t) : 0;
        const c = { x: 0, y: 0, intensite: 0 };
        if (!aBord) drone.lacetDeCourse(c, lacet);
        const pas = drone.pas({ reste: 0, aBord, commande: c, lacet, angle, dt, reduit, degagee: () => false });
        lacet = pas.lacet;
        vus.push({ t, lacet, part: pas.part, angle });
    }
    return vus;
}

test('à bord : derrière le joueur du départ à l’arrivée, virage compris, même dans une rue étroite ; vue normale ensuite', () => {
    const virage = (t) => Math.min(Math.PI / 2, Math.max(0, (t - 6) * 0.8)) + 2;
    const vus = voyager(16, 12, virage);
    for (const v of vus.filter((w) => w.t > 3.5 && w.t < 12)) {
        assert.ok(Math.abs(ecartAngle(v.lacet, v.angle)) < 0.35, `derrière lui à ${v.t}`);
        assert.equal(v.part, 1);
    }
    proche(vus.find((v) => v.t > 11.9).lacet, virage(12), 0.02);
    assert.equal(vus.at(-1).part, 0);
    for (let k = 1; k < vus.length; k++) assert.ok(Math.abs(vus[k].lacet - vus[k - 1].lacet) < 0.1 && Math.abs(vus[k].part - vus[k - 1].part) < 0.06);
});

test('à bord : le joueur tourne la caméra, elle lui obéit jusqu’au trajet suivant ; mouvements réduits : elle ne bouge pas', () => {
    const vus = voyager(12, 11, (t) => 1 + t * 0.1, { glisse: (t) => (t > 4 && t < 5 ? 0.03 : 0) });
    const i = vus.findIndex((v) => v.t > 5.1);
    assert.equal(vus.find((v) => v.t > 10.9).lacet, vus[i].lacet);
    assert.equal(vus[i].part, 1, 'toujours en vue de drone');
    assert.ok(voyager(6, 5, () => 2, { reduit: true }).every((v) => v.lacet === 0 && v.part === 0));
});

test('après la descente, une direction tenue se comprend depuis la caméra du moment, pas depuis celle d’avant le trajet', () => {
    const drone = creerDrone();
    const c = { x: 0, y: 1, intensite: 1 };
    drone.lacetDeCourse(c, 0);
    let lacet = 0;
    for (let t = 0; t < 3; t += dt) ({ lacet } = drone.pas({ reste: 0, aBord: true, commande: { x: 0, y: 0, intensite: 0 }, lacet, angle: 2, dt, degagee: () => true }));
    proche(lacet, 2, 0.02);
    assert.equal(drone.lacetDeCourse(c, lacet), lacet);
});

test('à bord : le zoom et l’inclinaison du joueur s’appliquent au plan de drone', () => {
    const avant = { distance: 5, tangage: 0.35 };
    const vue = (joueur, part = 1) => vueDeDrone({ tangage: joueur.tangage }, joueur.distance, part, RECUL_DRONE, { avant, joueur, max: 60 });
    assert.equal(vue(avant).distance, RECUL_DRONE);
    proche(vue(avant).tangage, TANGAGE_DRONE, 1e-9);
    proche(vue({ distance: 10, tangage: 0.35 }).distance, RECUL_DRONE * 2, 1e-9);
    assert.equal(vue({ distance: 90, tangage: 0.35 }).distance, 60);
    proche(vue({ distance: 5, tangage: 0.55 }).tangage, TANGAGE_DRONE + 0.2, 1e-9);
    assert.equal(vue({ distance: 10, tangage: 0.35 }, 0).distance, 10);
});

test('montée et descente : la caméra rejoint le personnage en douceur ; trop loin, elle coupe', () => {
    const raccord = creerRaccord();
    const o = { x: 0, y: 0, z: 0 };
    assert.deepEqual(raccord.pas(dt), o);
    raccord.sauter({ x: 0, y: 0, z: 0 }, { x: 10, y: 1, z: 0 });
    let avant = -10;
    for (let t = 0; t < DUREE_RACCORD; t += dt) {
        const e = raccord.pas(dt);
        assert.ok(e.x >= avant && e.x - avant < 0.7, `${e.x}`);
        avant = e.x;
    }
    proche(raccord.pas(dt).x, 0, 1e-9);
    raccord.sauter({ x: 0, y: 0, z: 0 }, { x: RACCORD_MAX + 1, y: 0, z: 0 });
    proche(raccord.pas(dt).x, 0, 1e-9);
});

/* ---- En course (#675) ---- */

/** Court (ou marche : `court(t)` faux) comme monde.js, sans super course sauf `elan(t)` : secondes restantes. */
function courir(duree, commande, { court = () => true, elan = () => 0, glisse = () => 0, reduit = false } = {}) {
    const drone = creerDrone();
    let etat = { x: 0, z: 0, angle: 0 };
    let lacet = 0;
    const vus = [];
    for (let t = 0; t < duree; t += dt) {
        lacet += glisse(t);
        const c = { intensite: 1, ...commande(t) };
        const sens = drone.lacetDeCourse(c, lacet);
        const pas = pasPersonnage(etat, c, { lacet: sens, course: court(t), dt, obstacles: [], limites });
        etat = { ...etat, ...pas };
        const vu = drone.pas({ reste: elan(t), court: pas.allure === 'course', commande: c, lacet, angle: etat.angle, dt, reduit, degagee: () => true });
        lacet = vu.lacet;
        vus.push({ t, lacet, part: vu.part, ...etat });
    }
    return vus;
}

for (const [nom, commande] of Object.entries(DIRECTIONS)) {
    test(`en course vers « ${nom} » : la caméra revient derrière lui en 2 s au plus, sans à-coup ni recul ; le cap ne dévie pas`, () => {
        const vus = courir(6, () => commande);
        const cap = Math.atan2(vus[10].x - vus[9].x, vus[10].z - vus[9].z);
        for (let k = 1; k < vus.length; k++) {
            proche(ecartAngle(cap, Math.atan2(vus[k].x - vus[k - 1].x, vus[k].z - vus[k - 1].z)), 0, 1e-6, 'cap');
            const v = (i) => (vus[i].lacet - vus[i - 1].lacet) / dt;
            if (k > 1) assert.ok(Math.abs(v(k) - v(k - 1)) < 0.3, `à-coup à ${vus[k].t}`);
        }
        proche(ecartAngle(vus.find((v) => v.t >= 2).lacet, cap), 0, 0.12, 'derrière lui');
        proche(ecartAngle(vus.at(-1).lacet, cap), 0, 0.01);
        assert.ok(vus.every((v) => v.part === 0), 'ni recul ni montée');
    });
}

test('en marche, ou en mouvements réduits : la caméra ne tourne pas seule', () => {
    assert.ok(courir(4, () => DIRECTIONS.droite, { court: () => false }).every((v) => v.lacet === 0));
    assert.ok(courir(4, () => DIRECTIONS.droite, { reduit: true }).every((v) => v.lacet === 0));
});

test('de la course à la marche sans lâcher le joystick : le cap reste le même', () => {
    const vus = courir(5, () => DIRECTIONS.droite, { court: (t) => t < 2 });
    for (const v of vus.slice(10)) proche(ecartAngle(-Math.PI / 2, v.angle), 0, 1e-6);
});

test('en course, le joueur tourne la caméra : elle lui obéit, même après un arrêt très court, jusqu’à la course suivante', () => {
    const glisse = (t) => (t > 0.5 && t < 0.8 ? 0.05 : 0);
    const vu = (vus, t) => vus.find((v) => v.t >= t).lacet;
    const vus = courir(9, () => DIRECTIONS.droite, { glisse, court: (t) => !(t > 2 && t < 2.2) && !(t > 4 && t < 5) });
    assert.equal(vu(vus, 1), vu(vus, 4.9), 'arrêt de 0,2 s : la même course');
    proche(ecartAngle(vu(vus, 8.9), vus.at(-1).angle), 0, 0.02, 'course suivante : derrière lui');
});

test('le joueur tourne la caméra pendant la super course : la course qui suit ne la reprend pas', () => {
    const vus = courir(8, () => DIRECTIONS.droite, { elan: (t) => (t > 2 && t < 5 ? 5 - t : 0), glisse: (t) => (t > 3 && t < 3.3 ? 0.05 : 0) });
    assert.equal(vus.find((v) => v.t > 3.5).lacet, vus.at(-1).lacet);
});
