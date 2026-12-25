/*
 * Caméra et obstacles posés au sol (#523) : les étals, piles, charrettes, réverbères, piliers et objets ont des
 * hauteurs comptées depuis le sol (comme pour le personnage), alors que la caméra calcule en altitude du monde. Sur le
 * relief d'une grande scène, ils restaient « sous terre » pour elle : elle traversait un étal du quai des Belges ou un
 * pilier des halles. obstaclesPourCamera() les pose sur le relief ; les polygones des terrains (bâtiments, bords des
 * quais) ont déjà un haut absolu. Cas unitaires, extrait versionné du quai des Belges, puis vrais terrains de Marseille
 * (ressources hors Git : tests sautés s'ils sont absents).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    RECUL_MIN, TANGAGE_MAX, TANGAGE_MIN, directionRecul, monteeVoulue, obstaclesPourCamera, placerCamera, reculLibre,
    visee,
} from '../src/logique/camera.js';
import { RAYON, libre } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { dansPolygone, hauteurSol } from '../src/logique/terrain.js';
import { terrainsDe } from './aide-terrains.js';

const essai = JSON.parse(readFileSync(new URL('./fixtures/terrain-essai.json', import.meta.url)));
const marche = JSON.parse(readFileSync(new URL('../outils/ign/marche.json', import.meta.url)));
const plan = JSON.parse(readFileSync(new URL('../src/scenes/marseille/plan.json', import.meta.url)));
const terrains = terrainsDe(plan);
const absent = terrains ? false : 'terrains de Marseille non générés (ressources hors Git)';

/** Le point { x, y, z } est-il dans l'obstacle (prisme, cylindre ou boîte) ? */
function dedans(p, o) {
    if (p.y < o.min[1] || p.y > o.max[1]) return false;
    if (o.polygone) return dansPolygone(p.x, p.z, o.polygone);
    if (o.cercle) return Math.hypot(p.x - o.cercle.x, p.z - o.cercle.z) < o.cercle.r;
    return p.x > o.min[0] && p.x < o.max[0] && p.z > o.min[2] && p.z < o.max[2];
}

/** Premier obstacle traversé par le segment a → b (échantillonné tous les 5 cm), ou null. */
function traverse(a, b, obstacles) {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 0.05);
    for (let i = 1; i <= n; i++) {
        const p = { x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n, z: a.z + ((b.z - a.z) * i) / n };
        const o = obstacles.find((ob) => dedans(p, ob));
        if (o) return o;
    }
    return null;
}

/**
 * Caméra placée comme dans src/scene/monde.js : montée contre un obstacle trop proche (#518), puis recul libre ; null
 * si le recul reste au minimum (RECUL_MIN, obstacle à moins d'un mètre du point visé : limite connue de #518).
 */
function placer(personnage, lacet, distance, obstacles) {
    const depuis = visee(personnage);
    const vue = { lacet, tangage: TANGAGE_MIN };
    const camera = { ...vue, tangage: Math.min(TANGAGE_MAX, vue.tangage + monteeVoulue(depuis, vue, distance, obstacles)) };
    const recul = reculLibre(depuis, directionRecul(camera), distance, obstacles);
    if (recul <= RECUL_MIN + 1e-6) return null;
    return { depuis, recul, position: placerCamera(personnage, camera, recul).position };
}

/** Lacet pour lequel la caméra recule du point visé vers (x, z) (directionRecul : -sin, -cos). */
const lacetVers = (depuis, x, z) => Math.atan2(-(x - depuis.x), -(z - depuis.z));

test('obstaclesPourCamera : boîte, cercle et polygone posés relevés du sol à leur centre ; terrain et mer intacts', () => {
    const sol = (x, z) => 10 + x + z;
    const boite = { min: [0, 0, 0], max: [2, 2.3, 2] };
    const cercle = { cercle: { x: 5, z: 5, r: 1 }, min: [4, 0, 4], max: [6, 4.3, 6] };
    const pose = { polygone: [[0, 0], [2, 0], [2, 2]], min: [0, 0, 0], max: [2, 1.4, 2] };
    const batiment = { polygone: [[0, 0], [2, 0], [2, 2]], min: [0, -1000, 0], max: [2, 25, 2] };
    const mer = { nom: 'mer', mer: {} };
    const [b, c, p, bat, m] = obstaclesPourCamera([boite, cercle, pose, batiment, mer], sol);
    assert.deepEqual([b.min[1], b.max[1]], [12, 14.3]);
    assert.deepEqual([c.min[1], c.max[1]], [20, 24.3]);
    assert.deepEqual([p.min[1], p.max[1]], [12, 13.4]);
    assert.equal(c.cercle, cercle.cercle);
    assert.equal(bat, batiment);
    assert.equal(m, mer);
    // La liste d'origine (celle du personnage) n'est pas touchée
    assert.deepEqual(boite.min, [0, 0, 0]);
    // Petite scène (sol plat à 0) : mêmes hauteurs
    assert.deepEqual(obstaclesPourCamera([boite], () => 0)[0].max, boite.max);
    // Petits objets marqués : ni le bâtiment, ni la colonne, ni le bord d'un quai
    assert.deepEqual([b, c, p, bat, m].map((o) => Boolean(o.petit)), [true, false, true, false, false]);
    const reverbere = { cercle: { x: 0, z: 0, r: 0.2 }, min: [-0.2, 0, -0.2], max: [0.2, 4.5, 0.2] };
    const pile = { ...batiment, max: [2, 13.6, 2] }; // polygone d'un terrain, 1,6 m au-dessus du sol
    assert.deepEqual(obstaclesPourCamera([reverbere, pile], sol).map((o) => o.petit), [true, true]);
});

test('caméra : un étal posé sur un relief à 18 m ne la rapproche pas ; elle passe au-dessus plutôt que dedans', () => {
    const sol = () => 18;
    const etal = { min: [-2, 0, -1.5], max: [0, 2.3, 1.5] };
    const personnage = { x: 2.5, y: 18, z: 0 };
    const depuis = visee(personnage);
    const lacet = lacetVers(depuis, -1, 0);
    const bas = directionRecul({ lacet, tangage: TANGAGE_MIN });
    // Sans être posé, l'étal est « sous terre » : la caméra le traversait
    assert.equal(reculLibre(depuis, bas, 8, [etal]), 8);
    const poses = obstaclesPourCamera([etal], sol);
    assert.equal(reculLibre(depuis, bas, 8, poses), 8);
    // À 3,5 m, elle finirait dans l'étal : elle monte
    const vue = { lacet, tangage: TANGAGE_MIN };
    const montee = monteeVoulue(depuis, vue, 3.5, poses);
    assert.ok(montee > 0);
    const { position } = placerCamera(personnage, { lacet, tangage: TANGAGE_MIN + montee }, 3.5);
    assert.ok(!poses.some((o) => dedans(position, o)));
    // Vue plongeante : la caméra passe au-dessus de l'étal (3,8 m au plus haut ici)
    assert.equal(reculLibre(depuis, directionRecul({ lacet, tangage: 0.9 }), 8, poses), 8);
});

test('quai des Belges (extrait versionné) : caméra basse tournée vers un étal, ni rapprochée ni dedans', () => {
    const sol = (x, z) => hauteurSol(essai.relief, x, z);
    const obstacles = indexer(essai.obstacles);
    const poses = indexer(obstaclesPourCamera(essai.obstacles, sol));
    // Étal de 1,8 × 3,1 m (x de -40,4 à -38,6, z de -43,55 à -40,45), haut de 2,3 m sur le quai à 1,2 m
    const personnage = { x: -36.5, z: -42 };
    assert.ok(libre(personnage.x, personnage.z, RAYON, obstacles));
    personnage.y = sol(personnage.x, personnage.z);
    const depuis = visee(personnage);
    const camera = { lacet: lacetVers(depuis, -39.5, -42), tangage: TANGAGE_MIN };
    const montee = monteeVoulue(depuis, camera, 3, poses);
    assert.ok(montee > 0);
    const haute = { ...camera, tangage: camera.tangage + montee };
    assert.equal(reculLibre(depuis, directionRecul(haute), 3, poses), 3);
    assert.ok(![...poses].some((o) => dedans(placerCamera(personnage, haute, 3).position, o)));
    assert.equal(reculLibre(depuis, directionRecul({ ...camera, tangage: 0.9 }), 6, poses), 6);
});

test('quai des Belges (extrait versionné) : la caméra ne finit dans aucun étal, ne traverse aucun bord de quai, et reste au-dessus du quai', () => {
    const sol = (x, z) => hauteurSol(essai.relief, x, z);
    const obstacles = indexer(essai.obstacles);
    const poses = obstaclesPourCamera(essai.obstacles, sol);
    const index = indexer(poses);
    const grands = poses.filter((o) => !o.petit);
    const etals = poses.filter((o) => o.petit && !o.cercle);
    assert.ok(etals.length > 0);
    let essais = 0;
    for (let x = -50; x <= 30; x += 4) {
        for (let z = -50; z <= 30; z += 4) {
            if (!libre(x, z, RAYON, obstacles) || sol(x, z) < 1) continue; // sur le quai, hors des obstacles
            const personnage = { x, y: sol(x, z), z };
            const depuis = visee(personnage);
            for (let k = 0; k < 16; k++) {
                const vue = placer(personnage, (k * Math.PI) / 8, 10, index);
                if (!vue) continue;
                const o = traverse(depuis, vue.position, grands) ?? etals.find((e) => dedans(vue.position, e)) ?? null;
                assert.equal(o, null, `caméra dans ${JSON.stringify(o?.min)} depuis (${x}, ${z}), lacet ${k}`);
                // Au-dessus de l'eau comme du quai, jamais sous le niveau du quai d'où l'on regarde
                assert.ok(vue.position.y >= personnage.y, `caméra sous le quai depuis (${x}, ${z})`);
                essais++;
            }
        }
    }
    assert.ok(essais > 1000, `${essais} essais`);
});

test('bord du quai : une caméra basse au-dessus de l’eau est arrêtée par la bande du quai, libre au-dessus', () => {
    const bande = essai.obstacles.find((o) => o.polygone && o.max[1] <= 1.2 + 1e-6);
    assert.ok(bande, 'bande du bord du quai dans l’extrait');
    // À 3 m de la bande (le long de z), à 1 m de haut, vers elle : arrêtée avant elle (haut absolu, #518)
    const [cx, cz] = bande.polygone.reduce(([sx, sz], [x, z]) => [sx + x / 4, sz + z / 4], [0, 0]);
    const depuis = { x: cx + 3, y: 1, z: cz };
    assert.ok(!dansPolygone(depuis.x, depuis.z, bande.polygone));
    const recul = reculLibre(depuis, { x: -1, y: 0, z: 0 }, 6, [bande]);
    assert.ok(recul < 3, `recul ${recul}`);
    // Bande inchangée pour la caméra : son bas est négatif (haut absolu)
    assert.equal(obstaclesPourCamera([bande], () => 1.2)[0], bande);
    const haut = { x: -Math.cos(0.4), y: Math.sin(0.4), z: 0 };
    assert.equal(reculLibre({ ...depuis, y: 1.5 }, haut, 6, [bande]), 6);
});

test('halles de Noailles (terrains générés) : étals et piliers au-dessus du sol pour la caméra, qui ne les traverse pas', { skip: absent }, () => {
    const { relief, obstacles } = terrains;
    const sol = (x, z) => hauteurSol(relief, x, z);
    const poses = obstaclesPourCamera(obstacles, sol);
    const index = indexer(poses);
    // Étals des halles (polygones de marche.json) : haut absolu à 1,4 m au-dessus du sol (outils/ign/terrain.py)
    const etals = marche.filter((o) => o.polygone && /^halle-.*-etal/.test(o.nom));
    assert.ok(etals.length >= 10);
    for (const e of etals) {
        const lu = poses.find((o) => o.polygone && Math.abs(o.polygone[0][0] - e.polygone[0][0]) < 0.06
            && Math.abs(o.polygone[0][1] - e.polygone[0][1]) < 0.06);
        assert.ok(lu, `${e.nom} dans les terrains`);
        const s = sol((e.min[0] + e.max[0]) / 2, (e.min[2] + e.max[2]) / 2);
        assert.ok(Math.abs(lu.max[1] - (s + 1.4)) < 0.3, `${e.nom} : haut ${lu.max[1]}, sol ${s}`);
    }
    // Piliers : cercles posés, au-dessus du sol après obstaclesPourCamera()
    const piliers = marche.filter((o) => /^halle-.*-pilier/.test(o.nom));
    for (const p of piliers) {
        const lu = poses.find((o) => o.cercle && Math.hypot(o.cercle.x - p.cercle.x, o.cercle.z - p.cercle.z) < 0.01);
        assert.ok(lu.min[1] > 1 && lu.max[1] > lu.min[1] + 5, `${p.nom} : ${lu.min[1]} → ${lu.max[1]}`);
    }
    // Depuis les allées des halles, caméra basse dans toutes les directions : jamais derrière un gros pilier ni dans un étal
    const marche3D = poses.filter((o) => o.min[1] >= 0 || (o.polygone && o.max[1] < 100));
    let essais = 0;
    for (const id of ['halle-des-capucins', 'etal-des-capucins', 'halles-delacroix', 'etal-delacroix']) {
        const e = plan.emplacements.find((p) => p.id === id);
        const voisins = marche3D.filter((o) => Math.hypot((o.min[0] + o.max[0]) / 2 - e.x, (o.min[2] + o.max[2]) / 2 - e.z) < 20);
        const personnage = { x: e.x, y: sol(e.x, e.z), z: e.z };
        for (let k = 0; k < 32; k++) {
            const vue = placer(personnage, (k * Math.PI) / 16, 12, index);
            if (!vue) continue;
            const o = traverse(vue.depuis, vue.position, voisins.filter((v) => !v.petit))
                ?? voisins.find((v) => v.petit && !v.cercle && dedans(vue.position, v)) ?? null;
            assert.equal(o, null, `${id}, lacet ${k} : caméra dans ${JSON.stringify(o?.min)}`);
            essais++;
        }
    }
    assert.ok(essais > 64, `${essais} essais`);
});
