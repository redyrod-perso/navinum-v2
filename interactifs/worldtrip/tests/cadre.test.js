/*
 * Cadre de la caméra d'une image à l'autre (#810) : rues étroites, yeux levés, dézoom. Trajets témoins dans les vraies villes : aide-camera.js
 * (ressources hors Git : tests sautés si les terrains sont absents).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DELAI_YEUX, TANGAGE_RUE, creerCadre, creerYeux, rueEtroite } from '../src/logique/cadre.js';
import {
    PLAN_PROCHE, RECUL_JOUEUR, TANGAGE_JOUEUR, TANGAGE_MIN, TANGAGE_YEUX, leverDesYeux, orbiter, partDessus, planProche, regardJoueur, tangageVue,
} from '../src/logique/camera.js';
import { TRAJETS, mesurer, rejouer, villeDe } from './aide-camera.js';

const DT = 1 / 30;
const DEMI_CHAMP = 0.45; // la moitié de src/scene/monde.js CHAMP
const mur = (x0, x1, haut = 15) => ({ min: [x0, 0, -80], max: [x1, haut, 80] });
const rue = (largeur, haut) => [mur(-20, -largeur / 2, haut), mur(largeur / 2, 20, haut)];
const plat = () => 0;
/** Angle du regard au-dessus de l'horizon (radians). */
const regardDe = ({ position: o, cible: c }) => Math.atan2(c.y - o.y, Math.hypot(c.x - o.x, c.z - o.z));
/** La scène au repos : `n` images du même réglage ; `tangage` du joueur, yeux levés compris (comme monde.js). */
function poser({ tangage = TANGAGE_JOUEUR, distance = RECUL_JOUEUR, lacet = 0, vise = { x: 0, y: 0, z: 0 }, obstacles = [], sol = plat, max = 90, n = 90, reduit = false }) {
    const cadre = creerCadre(distance);
    const bas = Math.max(TANGAGE_MIN, tangage);
    const image = { vise, vue: { lacet, tangage: tangageVue(bas, distance, max) }, plane: { distance, regard: regardJoueur(distance) }, lever: leverDesYeux(tangage) * (1 - partDessus(distance, max)), sol, obstacles, dt: DT, reduit };
    let r;
    for (let i = 0; i < n; i += 1) r = cadre.pas(image);
    return r;
}

test('rue étroite : de hauts murs des deux côtés, pas une place, une façade seule ni des murets', () => {
    const p = { x: 0, y: 0, z: 0 };
    assert.equal(rueEtroite(p, rue(5)), 1);
    assert.equal(rueEtroite({ x: 1.8, y: 0, z: 0 }, rue(5)), 1, 'près d’un mur aussi');
    const entre = rueEtroite(p, rue(8.5));
    assert.ok(entre > 0 && entre < 1);
    assert.equal(rueEtroite(p, rue(14)), 0);
    assert.equal(rueEtroite(p, [mur(1, 20)]), 0);
    assert.equal(rueEtroite(p, rue(5, 2)), 0, 'murets');
    assert.equal(rueEtroite(p, []), 0);
    assert.equal(rueEtroite({ x: 0, y: 30, z: 0 }, rue(5)), 0, 'l’altitude du personnage compte');
});

test('rue étroite : tourner sur soi-même ne fait jamais monter la caméra au-dessus du joueur, et elle ne traverse pas les murs', () => {
    const obstacles = rue(4.5);
    const cadre = creerCadre();
    let haut = 0;
    for (let i = 0; i < 240; i += 1) {
        const v = cadre.pas({ vise: { x: 0, y: 0, z: 0 }, vue: { lacet: (i * 2 * Math.PI) / 240, tangage: TANGAGE_JOUEUR }, plane: { distance: RECUL_JOUEUR, regard: 0.15 }, sol: plat, obstacles, dt: DT });
        haut = Math.max(haut, v.tangage);
    }
    assert.ok(haut <= TANGAGE_RUE + 1e-9, `${haut}`);
    for (const lacet of [0.4, 1, Math.PI / 2]) assert.ok(Math.abs(poser({ lacet, obstacles }).position.x) < 2.25, 'au repos, dans la rue');
    // Un joueur qui regarde de haut garde son angle
    assert.ok(poser({ lacet: Math.PI / 2, tangage: 0.9, obstacles }).tangage >= 0.9);
    // Dans l'axe de la rue, le recul du joueur est gardé : Lou, à côté de lui, reste entière à l'écran (#713)
    assert.equal(poser({ obstacles }).recul, RECUL_JOUEUR);
});

test('lever les yeux : le regard monte jusqu’au sommet, la caméra ne descend ni sous le sol ni dans un mur', () => {
    let cam = { lacet: 0, tangage: TANGAGE_JOUEUR, distance: RECUL_JOUEUR };
    let avant = regardDe(poser({}));
    for (let k = 0; k < 40; k += 1) { // glisser vers le haut, par petits gestes
        cam = orbiter(cam, 0, -8);
        const v = poser({ tangage: cam.tangage });
        const regard = regardDe(v);
        assert.ok(regard >= avant - 1e-9 && regard - avant < 0.06, `continu : ${avant} → ${regard}`);
        assert.ok(v.position.y >= 1.5, 'jamais plus bas que les épaules');
        avant = regard;
    }
    assert.equal(cam.tangage, TANGAGE_YEUX);
    // Le haut de l'image : 75° au moins, le sommet d'une tour de 40 m vue à 11 m
    assert.ok((avant + DEMI_CHAMP) * (180 / Math.PI) > 75, `${avant}`);
    // Dos au mur : la caméra n'y entre pas, ne monte pas, et le regard reste le même
    const colle = poser({ tangage: -0.6, obstacles: [{ min: [-20, 0, -30], max: [20, 15, -1.5] }] });
    assert.ok(colle.position.z > -1.5 && colle.tangage <= TANGAGE_MIN + 1e-9);
    assert.ok(Math.abs(regardDe(colle) - regardDe(poser({ tangage: -0.6 }))) < 1e-6);
    // Le sol remonte derrière le joueur : la caméra passe au-dessus sans baisser les yeux
    const pente = poser({ tangage: -0.6, sol: (x, z) => Math.max(0, -z * 0.5) });
    assert.ok(pente.position.y > -pente.position.z * 0.5 + 0.3);
    assert.ok(Math.abs(regardDe(pente) - regardDe(colle)) < 1e-6);
});

test('dézoomer : les yeux levés le restent ; au recul maximal, la vue de dessus', () => {
    for (const distance of [6, 12, 20, 30]) assert.ok(regardDe(poser({ tangage: -0.4, distance })) > 0.35, `${distance} m`);
    for (const tangage of [-0.4, TANGAGE_JOUEUR]) assert.ok(regardDe(poser({ tangage, distance: 90 })) < -1.1);
    // Avant #810 : 20° de plongée à 15 m, plus de 40° à 25 m, sans que le joueur l'ait demandé
    assert.ok(regardDe(poser({ distance: 25 })) > -0.26);
});

test('repartir baisse les yeux en douceur ; un réglage bas, un doigt posé ou un joueur arrêté ne changent rien', () => {
    const marcher = (depart, secondes, options = {}) => {
        const yeux = creerYeux();
        const vus = [depart];
        for (let i = 0; i < secondes / DT; i += 1) vus.push(yeux.pas({ tangage: vus.at(-1), enMarche: true, dt: DT, ...options }));
        return vus;
    };
    const vus = marcher(-0.8, 5);
    assert.equal(vus[Math.floor(DELAI_YEUX / DT) - 1], -0.8, 'un pas de côté ne baisse pas les yeux');
    assert.equal(vus.at(-1), TANGAGE_JOUEUR);
    vus.forEach((t, i) => i && assert.ok(t >= vus[i - 1] && t - vus[i - 1] < 0.08));
    assert.equal(marcher(-0.8, 5, { enMarche: false }).at(-1), -0.8);
    assert.equal(marcher(-0.8, 5, { tenu: true }).at(-1), -0.8);
    assert.equal(marcher(TANGAGE_MIN, 5).at(-1), TANGAGE_MIN);
    assert.equal(marcher(0.9, 5).at(-1), 0.9);
    // Mouvements réduits : d'un coup
    assert.ok(marcher(-0.8, 5, { reduit: true }).every((t) => t === -0.8 || t === TANGAGE_JOUEUR));
    // Le joueur reprend la main pendant le retour : il garde ce qu'il règle
    const yeux = creerYeux();
    let t = -0.8;
    for (let i = 0; i < 25; i += 1) t = yeux.pas({ tangage: t, enMarche: true, dt: DT });
    assert.ok(t > -0.8 && t < TANGAGE_MIN);
    yeux.pas({ tangage: 0.1, enMarche: true, tenu: true, dt: DT });
    assert.equal(yeux.pas({ tangage: 0.1, enMarche: true, dt: DT }), 0.1);
});

test('contre un mur, la pierre qui dépasse de l’obstacle n’est pas dessinée ; le personnage, si', () => {
    assert.equal(planProche(3, 3), PLAN_PROCHE);
    assert.ok(planProche(1.6, 1.6, true) >= 0.4);
    for (const recul of [0.6, 0.8, 1, 3]) assert.ok(planProche(recul, recul, true) <= Math.max(PLAN_PROCHE, recul - 0.5 + 1e-9));
});

// Ce que donnait la caméra d'avant (0.141.0) au recul normal : chemin de l'angle (°/s), allers-retours par seconde
const AVANT = { 'Bordeaux, rue Saint-James': 4.28, 'Marseille, rue du Panier': 10.67, 'Nantes, passage vers Sainte-Croix': 3.67, 'La Rochelle, rue de la Grosse Horloge': 2.15 };
for (const trajet of TRAJETS) {
    test(`trajet témoin : ${trajet.nom}`, { skip: !villeDe(trajet.ville) && 'ressources/terrains absent' }, () => {
        const cadre = creerCadre();
        const images = rejouer(trajet, ({ distance, ...image }) => cadre.pas({ ...image, plane: { distance, regard: regardJoueur(distance) } }));
        const m = mesurer(images);
        if (trajet.centre) assert.ok(m.angle < 8 && m.sauts < 0.35, JSON.stringify(m));
        else assert.ok(m.angle < AVANT[trajet.nom] && m.angle < 2.5 && m.retours <= 0.12 && m.sauts <= 0.25, JSON.stringify(m));
    });
}

test('le jeu passe par ce cadre : yeux levés, retour à la marche, et le recul du drone', () => {
    const monde = readFileSync(new URL('../src/scene/monde.js', import.meta.url), 'utf8');
    for (const appel of ['cadre.pas({', 'leverDesYeux(joueur.tangage)', 'yeux.pas({', 'reglagesCamera.incliner(baisse)', 'camera.minZ = proche']) assert.ok(monde.includes(appel), appel);
});
