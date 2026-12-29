import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    DISTANCE_MAX, DISTANCE_MIN, MARGE, RECUL_MIN, TANGAGE_MAX, TANGAGE_MIN, cameraDepart, directionRecul, distanceBoite,
    DISTANCE_ENSEMBLE, DISTANCE_MONTEE, PAS_TOUCHE, TANGAGE_DESSUS, TANGAGE_ENSEMBLE, lisserZoom, orbiter, partDuRecul, placerCamera, reculDeLaPart, reculLibre, tangageVue,
    visee, zoomer, FACTEUR_TOUCHER, monteeVoulue, monteePente, GARDE_SOL,
} from '../src/logique/camera.js';
import { aBord, TENDELET, toitDuBateau } from '../src/logique/ferry.js';

const plan = JSON.parse(readFileSync(new URL('../src/scenes/marche/plan.json', import.meta.url)));
const proche = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);

test('la caméra se place derrière le personnage, au-dessus de ses épaules', () => {
    const cam = cameraDepart(Math.PI); // regarde vers -z
    const { position, cible } = placerCamera({ x: 0, z: 10 }, cam, 5);
    assert.ok(position.z > 10, 'derrière (au sud)');
    assert.ok(position.y > cible.y, 'au-dessus');
    proche(Math.hypot(position.x - cible.x, position.y - cible.y, position.z - cible.z), 5);
});

test('orbiter : glisser à droite regarde à droite, tangage et zoom bornés, axe inversable', () => {
    const cam = cameraDepart(Math.PI);
    const droite = orbiter(cam, 100, 0);
    // Regarder vers le nord puis tourner à droite : la caméra regarde un peu vers l'est (+x)
    assert.ok(Math.sin(droite.lacet) > 0);
    assert.equal(orbiter(cam, 0, 10000).tangage, TANGAGE_MAX);
    assert.equal(orbiter(cam, 0, -10000).tangage, TANGAGE_MIN);
    assert.ok(orbiter(cam, 0, 50, { inverser: true }).tangage < cam.tangage);
    assert.equal(zoomer(cam, 100).distance, DISTANCE_MAX);
    assert.equal(zoomer(cam, 0.01).distance, DISTANCE_MIN);
});

test('distance jusqu’à une boîte : devant, à côté, derrière, depuis l’intérieur', () => {
    const boite = { min: [2, 0, -1], max: [3, 2, 1] };
    proche(distanceBoite({ x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, boite), 2);
    assert.equal(distanceBoite({ x: 0, y: 1, z: 5 }, { x: 1, y: 0, z: 0 }, boite), Infinity);
    assert.equal(distanceBoite({ x: 0, y: 1, z: 0 }, { x: -1, y: 0, z: 0 }, boite), Infinity);
    assert.equal(distanceBoite({ x: 2.5, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, boite), Infinity);
});

test('la caméra ne passe jamais derrière un mur', () => {
    // Personnage dos à la façade ouest (x = -15), caméra qui regarde vers l'est : elle reculerait dans le mur
    const perso = { x: -13, z: 5 };
    const cam = { lacet: Math.PI / 2, tangage: 0.1, distance: 6 };
    const depart = visee(perso);
    const recul = reculLibre(depart, directionRecul(cam), cam.distance, plan.obstacles);
    const { position } = placerCamera(perso, cam, recul);
    assert.ok(position.x > -15 + MARGE / 2, `caméra en x=${position.x}`);
    assert.ok(recul < cam.distance);
    // Sans mur derrière, le recul voulu est gardé
    const libre = reculLibre(visee({ x: 0, z: 8 }), directionRecul({ lacet: Math.PI, tangage: 0.35, distance: 5 }), 5, plan.obstacles);
    proche(libre, 5);
});

test('collé au mur, la caméra garde un recul minimal ; au-dessus du parapet bas, elle passe', () => {
    const perso = { x: -14.6, z: 5 };
    const recul = reculLibre(visee(perso), directionRecul({ lacet: Math.PI / 2, tangage: 0.1 }), 6, plan.obstacles);
    assert.equal(recul, RECUL_MIN);
    // Face au nord près du parapet (hauteur 0,9) : la caméra est au-dessus, rien ne la raccourcit
    const parapet = reculLibre(visee({ x: 0, z: 14 }), directionRecul({ lacet: Math.PI, tangage: 0.35 }), 5, plan.obstacles);
    proche(parapet, 5);
});

test('zoom (#517) : de tout près à la vue d’ensemble, la caméra monte quand on recule', () => {
    assert.ok(DISTANCE_MIN <= 2 && DISTANCE_MAX >= 20, 'amplitude : jusqu’à une vue d’ensemble');
    // Près : le tangage du joueur est gardé
    assert.equal(tangageVue(0.35, 5), 0.35);
    assert.equal(tangageVue(0.35, DISTANCE_MONTEE), 0.35);
    // On recule : la caméra monte sans à-coup, presque au-dessus au recul maximal
    let avant = 0.35;
    for (let d = DISTANCE_MONTEE; d <= DISTANCE_MAX; d += 0.5) {
        const t = tangageVue(0.35, d);
        assert.ok(t >= avant && t - avant < 0.06, `monte doucement à ${d} m`);
        avant = t;
    }
    // Vue d'ensemble à 30 m, puis vue de dessus au recul maximal (#525)
    proche(tangageVue(0.35, DISTANCE_ENSEMBLE), TANGAGE_ENSEMBLE);
    proche(tangageVue(0.35, DISTANCE_MAX), TANGAGE_DESSUS);
    assert.ok(DISTANCE_MAX >= 2.5 * DISTANCE_ENSEMBLE, 'on dézoome bien plus loin que l’ancienne vue d’ensemble');
    assert.ok(TANGAGE_DESSUS > TANGAGE_ENSEMBLE && TANGAGE_DESSUS < Math.PI / 2, 'jamais à la verticale (la visée resterait indéfinie)');
    // Recul maximal plus court (cran léger, petite scène) : vue d'ensemble puis dessus, sans à-coup
    avant = 0.35;
    for (let d = DISTANCE_MONTEE; d <= 40; d += 0.5) {
        const t = tangageVue(0.35, d, 40);
        assert.ok(t >= avant && t - avant < 0.06, `monte doucement à ${d} m (max 40)`);
        avant = t;
    }
    proche(tangageVue(0.35, 40, 40), TANGAGE_DESSUS);
    proche(tangageVue(0.35, 30, 30), TANGAGE_ENSEMBLE); // recul maximal de 30 m : la vue d’ensemble comme avant
    // Un joueur qui regarde déjà de haut n'est pas rabaissé
    assert.equal(tangageVue(TANGAGE_MAX, DISTANCE_MAX), Math.max(TANGAGE_MAX, TANGAGE_ENSEMBLE));
    // Vue d'ensemble : la caméra est haut au-dessus du personnage
    const { position } = placerCamera({ x: 0, z: 0 }, { lacet: 0, tangage: tangageVue(0.35, DISTANCE_MAX) }, DISTANCE_MAX);
    assert.ok(position.y > 20);
});

test('zoom lissé (#517) : converge vers le recul voulu sans le dépasser ; mouvements réduits : aussitôt', () => {
    let d = 5;
    const traces = [];
    for (let i = 0; i < 60; i++) { d = lisserZoom(d, 12, 1 / 60); traces.push(d); }
    assert.equal(d, 12, 'atteint en une seconde');
    assert.ok(traces.every((v, i) => v <= 12 && (i === 0 || v >= traces[i - 1])), 'monotone, sans dépasser');
    assert.ok(traces[0] < 7, 'pas de saut à la première image');
    // Dans l'autre sens, et un long dt (onglet en arrière-plan) ne dépasse pas
    assert.equal(lisserZoom(12, 3, 5), 3);
    assert.ok(lisserZoom(12, 3, 1 / 60) > 3);
    // Mouvements réduits : sans animation
    assert.equal(lisserZoom(5, 12, 1 / 60, { reduit: true }), 12);
    assert.equal(lisserZoom(5, 12, 0, { reduit: true }), 12);
    // Première image (dt nul) : rien ne bouge
    assert.equal(lisserZoom(5, 12, 0), 5);
});

test('zoom au bouton ou à la touche (#517) : pas réguliers, bornés, réversibles', () => {
    const cam = cameraDepart(0);
    const recule = zoomer(cam, PAS_TOUCHE);
    proche(zoomer(recule, 1 / PAS_TOUCHE).distance, cam.distance);
    let c = cam;
    for (let i = 0; i < 30; i++) c = zoomer(c, PAS_TOUCHE);
    assert.equal(c.distance, DISTANCE_MAX);
    for (let i = 0; i < 30; i++) c = zoomer(c, 1 / PAS_TOUCHE);
    assert.equal(c.distance, DISTANCE_MIN);
});

test('vue d’ensemble : le recul reste raccourci par un obstacle sur la ligne de vue', () => {
    const cam = { lacet: 0, tangage: tangageVue(0.35, DISTANCE_MAX) };
    const d = directionRecul(cam);
    // Un grand immeuble (25 m de haut) juste derrière le personnage, vers lequel recule la caméra
    const immeuble = { min: [-10, 0, -8], max: [10, 25, -3] };
    const libre = reculLibre(visee({ x: 0, z: 0 }), d, DISTANCE_MAX, [immeuble]);
    assert.ok(libre < DISTANCE_MAX && libre >= RECUL_MIN);
});

// #521 : finitions de la caméra

test('au doigt, la rotation est plus douce qu’à la souris pour la même sensibilité du menu', () => {
    const cam = cameraDepart(0);
    const reglage = { sensibilite: 0.005 };
    const souris = orbiter(cam, 100, 40, reglage);
    const doigt = orbiter(cam, 100, 40, { ...reglage, toucher: true });
    assert.ok(FACTEUR_TOUCHER > 0 && FACTEUR_TOUCHER < 1);
    proche(cam.lacet - souris.lacet, 0.5, 1e-9); // la souris garde la sensibilité du menu
    proche(cam.lacet - doigt.lacet, 0.5 * FACTEUR_TOUCHER);
    proche(doigt.tangage - cam.tangage, 40 * 0.005 * FACTEUR_TOUCHER);
    // L'inversion de l'axe vertical vaut aussi au doigt
    assert.ok(orbiter(cam, 0, 40, { ...reglage, toucher: true, inverser: true }).tangage < cam.tangage);
});

test('le zoom est borné au recul maximal donné (cran de qualité), et un recul trop grand y revient', () => {
    const cam = { ...cameraDepart(0), distance: 10 };
    assert.equal(zoomer(cam, 100, 20).distance, 20);
    assert.equal(zoomer(cam, 100).distance, DISTANCE_MAX, 'sans borne : le recul maximal du jeu');
    assert.equal(zoomer(cam, 100, 99).distance, DISTANCE_MAX, 'jamais au-delà de DISTANCE_MAX');
    // Le cran vient de baisser : le recul de 30 m est ramené à 20 m avant d'avancer d'un pas
    const loin = { ...cam, distance: 30 };
    proche(zoomer(loin, 1 / PAS_TOUCHE, 20).distance, 20 / PAS_TOUCHE);
    // La vue plongeante est atteinte au recul maximal du cran
    proche(tangageVue(0.35, 20, 20), TANGAGE_ENSEMBLE);
    assert.ok(tangageVue(0.35, 20) < TANGAGE_ENSEMBLE);
});

test('le tendelet du ferry-boat suit la position et le cap du bateau', () => {
    const toit = toitDuBateau({ x: 10, z: 20, angle: Math.PI / 2 }); // avant du bateau vers +x
    proche(toit.min[0], 10 + TENDELET.arriere);
    proche(toit.max[0], 10 + TENDELET.avant);
    proche(toit.min[2], 20 - TENDELET.demiLargeur);
    proche(toit.max[2], 20 + TENDELET.demiLargeur);
    assert.equal(toit.min[1], TENDELET.bas);
    assert.equal(toit.max[1], TENDELET.haut);
    assert.equal(toit.polygone.length, 4);
});

test('à bord du ferry-boat, la caméra ne passe pas à travers le tendelet', () => {
    const bateau = { x: 0, z: 0, angle: 0 };
    const passager = { ...aBord(bateau, { avant: -3.6 }), y: 0.55 }; // à l'arrière, sur le pont
    const depuis = visee(passager);
    // Caméra tournée vers l'avant du bateau, presque à l'horizontale : son recul traverse la toile
    const cam = { lacet: Math.PI, tangage: 0.1, distance: 8 };
    const toit = toitDuBateau(bateau);
    assert.equal(reculLibre(depuis, directionRecul(cam), cam.distance, []), cam.distance, 'sans le toit, rien ne l’arrête');
    const recul = reculLibre(depuis, directionRecul(cam), cam.distance, [], [toit]);
    assert.ok(recul < cam.distance - MARGE, `arrêtée par le tendelet (${recul})`);
    const { position } = placerCamera(passager, cam, recul);
    assert.ok(position.z < TENDELET.arriere, 'la caméra reste en deçà du bord du tendelet');
    // Caméra derrière le passager (vers la poupe) : le tendelet ne gêne pas
    const arriere = { ...cam, lacet: 0 };
    assert.equal(reculLibre(depuis, directionRecul(arriere), 5, [], [toit]), 5);
    // La montée tient compte du tendelet aussi
    assert.ok(monteeVoulue(depuis, cam, 3, [], [toit]) >= 0);
});

test('en descendant un escalier, la caméra reste au-dessus des marches (#665)', () => {
    const sol = (x, z) => Math.max(0, Math.min(8, -z * 0.533)); // 8 m de dénivelé sur 15 m, montée vers -z
    const cam = { lacet: 0, tangage: 0.3, distance: 8 }; // regarde vers +z : on descend
    let precedent = null;
    for (let z = -20; z <= 8; z += 0.1) {
        const perso = { x: 0, y: sol(0, z), z };
        const montee = monteePente(visee(perso), cam, cam.distance, sol);
        const { position } = placerCamera(perso, { ...cam, tangage: cam.tangage + montee }, cam.distance);
        assert.ok(position.y - sol(position.x, position.z) >= GARDE_SOL - 0.02, `z ${z.toFixed(1)} : ${position.y}`);
        if (precedent !== null) assert.ok(Math.abs(montee - precedent) < 0.05, `montée sans à-coup, z ${z.toFixed(1)}`);
        precedent = montee;
    }
    assert.ok(monteePente(visee({ x: 0, y: 4, z: -7.5 }), cam, 8, sol) > 0, 'sans elle, la caméra serait sous les marches');
    // Sol plat, ou montée de face : la caméra garde le tangage du joueur
    assert.equal(monteePente(visee({ x: 0, y: 0, z: 30 }), { ...cam, tangage: TANGAGE_MIN }, 8, sol), 0);
    assert.equal(monteePente(visee({ x: 0, y: 4, z: -7.5 }), { ...cam, lacet: Math.PI }, 8, sol), 0);
});

test('un mur rapproche la caméra dans une pente : elle reste au-dessus du sol (#678)', () => {
    // Une marche haute à 4 m derrière, puis un creux : au recul entier, rien ne manque ; rapprochée, elle était dessous
    const sol = (x, z) => (z <= -4 && z >= -6 ? 2.4 : 0);
    const perso = { x: 0, y: 0, z: 0 };
    const cam = { lacet: 0, tangage: 0.05, distance: 8 };
    const mur = [{ nom: 'mur', min: [-5, 0, -7], max: [5, 2.6, -5.9] }];
    const montee = monteePente(visee(perso), cam, cam.distance, sol);
    for (let recul = 3.2; recul <= 8; recul += 0.1) {
        const { position } = placerCamera(perso, { ...cam, tangage: cam.tangage + montee }, recul);
        assert.ok(position.y > sol(position.x, position.z) + 0.3, `recul ${recul.toFixed(1)} : ${position.y}`);
    }
    assert.ok(reculLibre(visee(perso), directionRecul(cam), 8, mur) < 6, 'sans montée, le mur la rapproche au-dessus de la marche');
});

test('distance de la caméra au curseur (#765) : de tout près au plus loin, aller et retour, bornée au cran', () => {
    proche(partDuRecul(DISTANCE_MIN), 0);
    proche(partDuRecul(DISTANCE_MAX), 1);
    proche(partDuRecul(200, 20), 1);
    proche(reculDeLaPart(1, 20), 20);
    proche(reculDeLaPart(-1), DISTANCE_MIN);
    for (const d of [2, 6, 13, 30]) proche(reculDeLaPart(partDuRecul(d, 30), 30), d);
    for (let p = 0; p < 1; p += 0.1) assert.ok(reculDeLaPart(p + 0.1) > reculDeLaPart(p));
});
