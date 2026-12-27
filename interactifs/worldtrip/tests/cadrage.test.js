/*
 * Cadrage de la caméra (#713), toutes les villes : le haut de l'image dépasse l'horizon (les toits, le ciel) derrière le joueur et pendant
 * tout le tour, le joueur et Lou restent entiers à l'écran, debout comme couché.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import {
    DISTANCE_MAX, REGARD_MAX, TANGAGE_MAX, cameraDepart, directionRecul, monteePente, monteeVoulue, obstaclesPourCamera, placerCamera, reculLibre, regardReleve,
    regardTotal, tangageVue, visee,
} from '../src/logique/camera.js';
import { A_COTE, HAUTEUR_TETE, nouveauCompagnon, pasCompagnon, placeACote } from '../src/logique/compagnon.js';
import { obstaclesAuSol, pasPersonnage } from '../src/logique/deplacement.js';
import { RECUL_DRONE, cercleDuTour, creerTour, tourAFaire, versLeDrone, vueDeDrone } from '../src/logique/drone.js';
import { indexer } from '../src/logique/grille.js';
import { hauteurAffichee } from '../src/logique/terrain.js';
import { terrainsDe } from './aide-terrains.js';

const CHAMP = 0.9; // src/scene/monde.js
const DEGRE = Math.PI / 180;
const ECRANS = { debout: 375 / 812, couche: 812 / 375 };
const vide = { obstacles: [], limites: { minX: -500, maxX: 500, minZ: -500, maxZ: 500 } };

/** Ce que voit la caméra : `haut` (degrés du haut de l'image au-dessus de l'horizon), et place d'un point à l'écran (-1 à 1, bas et gauche : -1). */
function regarder({ position: o, cible: c }, ratio) {
    const [dx, dy, dz] = [c.x - o.x, c.y - o.y, c.z - o.z];
    const l = Math.hypot(dx, dz);
    const pente = Math.atan2(dy, l);
    const [ax, az] = [dx / l, dz / l];
    return {
        haut: (pente + CHAMP / 2) / DEGRE,
        ecran: (p) => {
            const [x, y, z] = [p.x - o.x, p.y - o.y, p.z - o.z];
            const devant = x * ax + z * az;
            const fond = devant * Math.cos(pente) + y * Math.sin(pente);
            const demi = fond * Math.tan(CHAMP / 2);
            return { x: (x * az - z * ax) / (demi * ratio), y: (y * Math.cos(pente) - devant * Math.sin(pente)) / demi };
        },
    };
}
const vueJoueur = (p, lacet, distance = cameraDepart(0).distance) => {
    const cam = { ...cameraDepart(lacet), distance };
    const vue = versLeDrone({ ...cam, tangage: tangageVue(cam.tangage, distance) }, distance, null, 0);
    return placerCamera(p, { lacet, tangage: vue.tangage }, vue.distance, vue.regard);
};
/** Entier à l'écran : pieds (un peu vers la caméra), tête et côtés. */
function entier(vue, p, lacet, demi, taille, quoi) {
    for (const cote of [-demi, demi]) for (const y of [0, taille]) {
        const avant = y ? 0 : -0.12;
        const e = vue.ecran({ x: p.x + Math.cos(lacet) * cote + Math.sin(lacet) * avant, y, z: p.z - Math.sin(lacet) * cote + Math.cos(lacet) * avant });
        assert.ok(Math.abs(e.x) < 1 && Math.abs(e.y) < 0.97, `${quoi} : ${e.x.toFixed(2)}, ${e.y.toFixed(2)}`);
    }
}

for (const [nom, ratio] of Object.entries(ECRANS)) {
    test(`${nom} : à l'arrêt, en marchant et après un demi-tour de la caméra, le joueur et Lou sont entiers, le ciel visible`, () => {
        let joueur = { x: 0, z: 0, angle: 0, vitesse: 0, allure: 'repos' };
        let lacet = 0;
        const lou = nouveauCompagnon(joueur, vide);
        const dt = 1 / 30;
        for (let k = 0; k < 600; k++) {
            const t = k * dt;
            const marche = t > 2 && t < 9;
            if (t > 12 && t < 13) lacet += Math.PI * dt; // le joueur, arrêté, tourne la caméra
            joueur = { ...joueur, ...pasPersonnage(joueur, marche ? { x: 0, y: -1, intensite: 1 } : { x: 0, y: 0, intensite: 0 }, { lacet, course: false, dt, ...vide }) };
            pasCompagnon(lou, joueur, { ...vide, dt, maintenant: t * 1000, lacet });
            if (t > 12 && t < 16) continue; // Lou reprend sa place
            const vue = regarder(vueJoueur(joueur, lacet), ratio);
            assert.ok(vue.haut >= 15, `${vue.haut}`);
            entier(vue, joueur, lacet, 0.3, 1.8, `joueur à ${t.toFixed(1)} s`);
            entier(vue, lou, lacet, 0.22, HAUTEUR_TETE, `Lou à ${t.toFixed(1)} s`);
        }
    });
}

test('la caméra tourne autour du joueur arrêté (tour d’arrivée, regard) : il ne cache Lou qu’un instant, et elle ne tourne pas sans cesse', () => {
    const joueur = { x: 0, z: 0, angle: 0, vitesse: 0, allure: 'repos' };
    const dt = 1 / 30;
    /** { cachee: plus long moment caché (s), marche: part du temps où elle marche } */
    const suivre = (lacetA, duree) => {
        const lou = nouveauCompagnon(joueur, vide);
        let [cachee, pire, pas] = [0, 0, 0];
        for (let t = 0; t < duree; t += dt) {
            const lacet = lacetA(t);
            pasCompagnon(lou, joueur, { ...vide, dt, maintenant: t * 1000, lacet });
            const devant = lou.x * Math.sin(lacet) + lou.z * Math.cos(lacet);
            const large = Math.abs(lou.x * Math.cos(lacet) - lou.z * Math.sin(lacet));
            cachee = devant > 0 && large < 0.35 ? cachee + dt : 0;
            pire = Math.max(pire, cachee);
            if (lou.allure !== 'repos') pas += dt;
        }
        return { cachee: pire, marche: pas / duree };
    };
    for (const sens of [1, -1]) {
        const tour = suivre((t) => sens * Math.min(1, t / 13) * 2 * Math.PI, 15);
        assert.ok(tour.cachee < 0.8, `tour : cachée ${tour.cachee.toFixed(2)} s`);
        assert.ok(tour.marche < 0.4, `tour : elle marche ${(100 * tour.marche).toFixed(0)} % du temps`);
        for (let quart = 0.2; quart < 3.1; quart += 0.2) {
            const regard = suivre((t) => sens * Math.min(quart, t * 3), 4);
            assert.ok(regard.cachee < 1, `regard tourné de ${quart.toFixed(1)} : cachée ${regard.cachee.toFixed(2)} s`);
        }
    }
    assert.match(readFileSync(new URL('../src/scene/monde.js', import.meta.url), 'utf8'), /etat\(\)\.lacet \+ \(arrivee\?\.vue\.ecart \?\? 0\)/, 'le tour compte');
});

test('Lou accompagne sans à-coup : sa vitesse suit celle du joueur, et il ne tourne pas en rond à l’arrêt', () => {
    let joueur = { x: 0, z: 0, angle: 0, vitesse: 0, allure: 'repos' };
    const lou = nouveauCompagnon(joueur, vide);
    let changements = 0;
    for (let k = 0; k < 300; k++) {
        joueur = { ...joueur, ...pasPersonnage(joueur, { x: 0, y: -1, intensite: k < 200 ? 1 : 0 }, { lacet: 0, course: false, dt: 1 / 30, ...vide }) };
        const avant = lou.allure;
        pasCompagnon(lou, joueur, { ...vide, dt: 1 / 30, maintenant: k * 33, lacet: 0 });
        if (lou.allure !== avant) changements += 1;
    }
    assert.ok(changements <= 2, `${changements} changements d'allure`);
    assert.equal(lou.allure, 'repos');
});

test('Lou change de côté si un mur ou un coéquipier prend sa place ; sans place, il suit derrière', () => {
    const joueur = { x: 0, z: 0, angle: 0, vitesse: 0, allure: 'repos' };
    const droite = placeACote(joueur, 0, vide);
    assert.ok(droite.x < 0 && droite.z > 0, 'à droite de l’écran, un peu devant');
    assert.ok(placeACote(joueur, 0, { ...vide, voisins: [droite] }).x > 0);
    const mur = (x) => ({ min: [x, 0, -9], max: [x + 1, 9, 9] });
    assert.equal(placeACote(joueur, 0, { ...vide, obstacles: [mur(0.6), mur(-1.6)] }), null);
    // Le nez au mur : à sa hauteur, pas dans son dos où l'écran le couperait
    const nez = placeACote(joueur, 0, { ...vide, obstacles: [{ min: [-9, 0, 0.4], max: [9, 9, 1] }] });
    assert.ok(nez && nez.z >= -A_COTE.derriere);
});

test('un angle de mur sépare Lou de sa place : il y réapparaît, sans rester dans le dos du joueur', () => {
    const joueur = { x: 0, z: 0, angle: 0, vitesse: 0, allure: 'repos' };
    const angle = { ...vide, obstacles: [{ min: [-9, 0, -0.9], max: [-0.45, 9, 9] }] }; // le mur prend le côté droit, et cache la gauche à Lou
    const lou = { ...nouveauCompagnon(joueur, vide), x: -1.2, z: -2 };
    angle.obstacles.push({ min: [0.5, 0, -9], max: [9, 9, -0.9] });
    for (let k = 0; k < 150; k++) pasCompagnon(lou, joueur, { ...angle, dt: 1 / 30, maintenant: k * 33, lacet: 0 });
    assert.ok(lou.x > 0.5 && lou.z > -0.7, `${lou.x}, ${lou.z}`);
});

test('la caméra qui monte contre un obstacle garde le joueur dans l’image, pieds compris s’il y a la place', () => {
    for (const [tangage, recul] of [[0.4, 6], [0.5, 5], [0.6, 6], [0.69, 6]]) {
        const releve = regardTotal(0.15, tangage - 0.24, { tangage, recul });
        const vue = regarder(placerCamera({ x: 0, z: 0 }, { lacet: 0, tangage }, recul, releve), 1);
        assert.ok(vue.ecran({ x: 0, y: 0, z: 0 }).y > -1, `${tangage}, ${recul} : ${vue.ecran({ x: 0, y: 0, z: 0 }).y}`);
    }
});

test('regard relevé : entier de près, il s’efface en reculant ; la vue de dessus ne change pas ; les deux regards sont bornés', () => {
    const regard = (d) => versLeDrone({ tangage: 0.24 }, d, null, 0).regard;
    assert.equal(regard(3), regard(8));
    for (let d = 8; d < 30; d += 0.5) assert.ok(regard(d + 0.5) <= regard(d) && regard(d) - regard(d + 0.5) < 0.02);
    assert.equal(regard(30), 0);
    assert.equal(regard(DISTANCE_MAX), 0);
    for (let m = 0; m < 1; m += 0.05) {
        assert.equal(regardTotal(0, m, { tangage: 0.9 + m, recul: 30 }), regardReleve(m), 'vue de loin : comme avant');
        const pres = regardTotal(regard(6), m, { tangage: 0.24 + m, recul: 6 });
        assert.ok(pres >= regard(6) && pres <= REGARD_MAX);
    }
});

test('super course et véhicule : toits et ciel visibles, le joueur entier, sans saut depuis la vue du joueur', () => {
    const joueur = { distance: 6, tangage: 0.24 };
    for (const reglage of [null, { avant: joueur, joueur, max: 60 }]) {
        let avant = null;
        for (let part = 0; part <= 1.001; part += 0.05) {
            const v = vueDeDrone({ tangage: 0.24 }, 6, Math.min(1, part), RECUL_DRONE, reglage);
            const vue = regarder(placerCamera({ x: 0, z: 0 }, { lacet: 0, tangage: v.tangage }, v.distance, v.regard), ECRANS.couche);
            assert.ok(vue.haut >= 15, `${part} : ${vue.haut}`);
            assert.ok(vue.ecran({ x: 0, y: 0, z: 0 }).y > -0.97, `pieds à ${part}`);
            if (avant !== null) assert.ok(Math.abs(vue.haut - avant) < 1.5);
            avant = vue.haut;
        }
    }
});

test('un seul tour par arrivée : pseudo ou connexion, niveau changé, retour au choix, salle d’attente, ville recommencée', () => {
    const ville = 'bordeaux';
    assert.equal(tourAFaire({ ville, vue: undefined }), true, 'première visite');
    assert.equal(tourAFaire({ ville, vue: undefined, reprise: true }), false, 'page rechargée : pseudo, connexion');
    assert.equal(tourAFaire({ ville, vue: undefined, replace: true }), false, 'remis là où il était');
    assert.equal(tourAFaire({ ville, vue: ville }), false, 'même ville : niveau suivant, choix du niveau, salle d’attente');
    assert.equal(tourAFaire({ ville, vue: null, reprise: true }), true, 'niveau de l’équipe changé pendant le chargement : pas encore fait');
    assert.equal(tourAFaire({ ville, vue: null }), true, 'ville quittée puis retrouvée, ou recommencée');
    assert.equal(tourAFaire({ ville, vue: 'nantes' }), true);
    assert.equal(tourAFaire({ ville, vue: ville, duDebut: true }), true, '« Entrer » du début, à sa demande');
});

const dossier = new URL('../src/scenes/', import.meta.url);
for (const ville of readdirSync(dossier).filter((v) => existsSync(new URL(`${v}/plan.json`, dossier)))) {
    const plan = JSON.parse(readFileSync(new URL(`${ville}/plan.json`, dossier)));
    const terrains = terrainsDe(plan);
    const sol = terrains ? (x, z) => hauteurAffichee(terrains.relief, x, z) : () => 0;
    const bruts = [...(plan.obstacles ?? []), ...(terrains?.obstacles ?? [])];
    const obstacles = indexer(obstaclesPourCamera(bruts, sol, plan.toits));

    test(`${ville} : au départ, le haut de l'image dépasse l'horizon d'au moins 15° pendant tout le tour et derrière le joueur`, () => {
        const { x, z, angle } = plan.depart;
        const joueur = { x, z, angle, y: sol(x, z) };
        const cercle = cercleDuTour(joueur, obstacles, { sol });
        const tour = creerTour();
        const cam = cameraDepart(angle);
        let bas = 90;
        for (let t = 0; t < 16; t += 0.05) {
            const pas = tour.pas({ dt: 0.05 });
            const v = versLeDrone(cam, cam.distance, cercle, pas.part);
            const vue = { lacet: angle + pas.ecart, tangage: v.tangage };
            const depuis = visee(joueur);
            const montee = Math.max(monteePente(depuis, vue, v.distance, sol), monteeVoulue(depuis, vue, v.distance, obstacles));
            const c = { ...vue, tangage: Math.min(TANGAGE_MAX, vue.tangage + montee) };
            const recul = reculLibre(depuis, directionRecul(c), v.distance, obstacles);
            bas = Math.min(bas, regarder(placerCamera(joueur, c, recul, regardTotal(v.regard, montee, { tangage: c.tangage, recul })), 1).haut);
        }
        assert.ok(bas >= 15, `${bas.toFixed(1)}° ; cercle ${JSON.stringify(cercle)}`);
        const auSol = indexer(obstaclesAuSol(bruts));
        assert.ok(placeACote(joueur, angle, { obstacles: auSol, limites: plan.limites }), 'Lou a sa place à côté de lui');
    });
}

test('main.js : un seul tour, branché à chaque arrivée et à chaque départ', () => {
    const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
    const entrer = main.slice(main.indexOf('function entrer('), main.indexOf('function partir('));
    const ordre = ['jeu.tourVu = tour ? null : cleLieu(destination);', 'if (rattraperNiveau()) return;', '    jeu.tourVu = cleLieu(destination);\n'].map((t) => entrer.indexOf(t));
    assert.ok(ordre.every((i, k) => i > (ordre[k - 1] ?? 0)), 'noté comme vu une fois qu’on reste dans la ville');
    assert.match(main, /if \(rang !== jeu\.destination\) jeu\.tourVu = null;/);
    assert.match(main.slice(main.indexOf('function villeRecommencee(')), /tourVu: null/);
    // En équipe, l'heure est gardée en quittant la page : rechargée après plus de 10 min, elle ne refait pas le tour
    assert.match(main, /if \(depart && jeu\.monde && enGroupe\(\) && !appareilPartage\(\)[^\n]*sauver\(\{ keepalive: true \}\)/);
});
