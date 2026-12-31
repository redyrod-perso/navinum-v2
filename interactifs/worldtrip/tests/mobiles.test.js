/* Passants et attelages qu'on contourne (#784) : src/logique/mobiles.js, sans moteur 3D. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SUIVI, nouveauCompagnon, pasCompagnon } from '../src/logique/compagnon.js';
import { RAYON, VITESSE_COURSE, VITESSE_MARCHE, libre } from '../src/logique/deplacement.js';
import { mobileJoueur, mobilePassant, mobileVehicule, mobilesPres, pasParmi, toucheMobile } from '../src/logique/mobiles.js';
import { commandeVers, nouveauTrajet, suivreTrajet } from '../src/logique/trajet.js';
import { FORMES_CIRCUIT } from '../src/logique/vie.js';

const LIMITES = { minX: -50, maxX: 50, minZ: -50, maxZ: 50 };
const DT = 1 / 30;
const mur = (x0, z0, x1, z1) => ({ min: [x0, 0, z0], max: [x1, 3, z1] });
const EST = Math.PI / 2;
const { emprise } = FORMES_CIRCUIT.fiacre;
/** Un mobile qui avance tout droit : fonction du temps. */
const passant = (x, z, angle, vitesse = 1.2) => (t) => mobilePassant({ x: x + Math.sin(angle) * vitesse * t, z: z + Math.cos(angle) * vitesse * t, angle }, vitesse);
const fiacre = (x, z, angle, vitesse = 2.8) => (t) => mobileVehicule({ x: x + Math.sin(angle) * vitesse * t, z: z + Math.cos(angle) * vitesse * t, angle }, emprise, vitesse);

/** Joue `duree` s : `vers` { x, z } (null : arrêté). Rend la fin et le relevé : profondeur dans un mobile, plus grand pas, images dans un mur. */
function jouer({ depart, vers = null, mobiles, obstacles = [], duree, course = false, elan = 1, dt = DT, limites = LIMITES }) {
    let etat = { angle: 0, ...depart };
    const releve = { dedans: 0, saut: 0, murs: 0, arrivee: null, trace: [] };
    for (let t = 0; t < duree; t += dt) {
        const la = mobiles.map((m) => m(t));
        const commande = vers ? commandeVers(etat, vers) : { x: 0, y: 0, intensite: 0 };
        const avant = etat;
        etat = { ...etat, ...pasParmi(etat, commande, { lacet: 0, course, elan, dt, obstacles, limites, mobiles: mobilesPres(la, etat) }) };
        releve.saut = Math.max(releve.saut, Math.hypot(etat.x - avant.x, etat.z - avant.z));
        if (la.some((m) => toucheMobile(m, etat.x, etat.z, RAYON - 0.1))) releve.dedans += 1;
        if (!libre(etat.x, etat.z, RAYON - 1e-6, obstacles)) releve.murs += 1;
        releve.trace.push({ x: etat.x, z: etat.z });
        if (vers && releve.arrivee === null && Math.hypot(etat.x - vers.x, etat.z - vers.z) < 0.3) { releve.arrivee = t; break; }
    }
    return { ...releve, etat };
}

test('sans mobile proche, le pas du personnage est celui d’avant', () => {
    const etat = { x: 1, z: 2, angle: 0 };
    const commande = { x: 0, y: -1, intensite: 1 };
    const options = { lacet: 0.4, course: true, dt: DT, obstacles: [], limites: LIMITES };
    const loin = pasParmi(etat, commande, { ...options, mobiles: [mobilePassant({ x: 8, z: 2, angle: 0 }, 1)] });
    assert.deepEqual(loin, pasParmi(etat, commande, options));
    assert.equal(loin.gene, false);
});

test('passant de face, par derrière, arrêté ou qui traverse : on glisse autour, sans le traverser ni perdre de temps', () => {
    const vers = { x: 12, z: 0 };
    for (const [nom, m] of Object.entries({
        'de face': passant(10, 0, -EST), 'par derrière': passant(2, 0, EST, 1), arrêté: passant(5, 0, 0, 0), 'à peine de côté': passant(5, 0.1, 0, 0), 'qui traverse': passant(5, -2.7, 0),
    })) for (const [allure, course, elan, vitesse] of [['marche', false, 1, VITESSE_MARCHE], ['course', true, 1, VITESSE_COURSE], ['super course', true, 2.4, VITESSE_COURSE * 2.4]]) {
        const r = jouer({ depart: { x: 0, z: 0 }, vers, mobiles: [m], duree: 12, course, elan });
        assert.equal(r.dedans, 0, `${nom}, ${allure} : traversé`);
        assert.ok(r.arrivee !== null && r.arrivee < 12 / vitesse + 1, `${nom}, ${allure} : arrivé en ${r.arrivee}`);
        assert.ok(r.saut <= vitesse * DT + 0.1, `${nom}, ${allure} : saut de ${r.saut}`);
    }
});

test('attelage de travers, arrêté : on en fait le tour, à la marche comme à la course', () => {
    for (const course of [false, true]) for (const z of [-1.5, 0, 1.2, 3.5]) {
        const r = jouer({ depart: { x: -8, z }, vers: { x: 8, z }, mobiles: [fiacre(0, 0, 0, 0)], duree: 20, course });
        assert.equal(r.dedans, 0);
        assert.ok(r.arrivee !== null && r.arrivee < 14, `z ${z} : ${r.arrivee}`);
    }
});

test('calèche ou passant qui arrive sur un joueur arrêté : écarté de côté, en douceur, jamais emmené devant', () => {
    for (const [nom, m, large] of [['calèche', fiacre(-12, 0, EST), 0.95], ['passant', passant(-6, 0, EST), 0.3]]) for (const z of [-0.5, 0, 0.3]) {
        const r = jouer({ depart: { x: 0, z }, mobiles: [m], duree: 10 });
        assert.ok(Math.abs(r.etat.x) < 0.3, `${nom} : emmené de ${r.etat.x} m`);
        assert.ok(Math.abs(r.etat.z) >= large && Math.abs(r.etat.z) < 1.6, `${nom} : écarté à ${r.etat.z}`);
        assert.ok(r.saut <= 2.6 * DT + 1e-6, `${nom} : saut de ${r.saut}`);
        assert.ok(r.dedans <= 6, `${nom} : dedans ${r.dedans} images`);
        assert.equal(r.etat.allure, 'repos');
        if (z) assert.equal(Math.sign(r.etat.z), Math.sign(z), 'du côté le plus proche');
    }
});

test('entre la calèche et un mur : écarté de l’autre côté ; murs des deux côtés, on le laisse traverser sans bouger', () => {
    const m = fiacre(-12, 0, EST);
    const unMur = [mur(-50, 0.9, 50, 2)];
    const r = jouer({ depart: { x: 0, z: 0.5 }, mobiles: [m], obstacles: unMur, duree: 10 });
    assert.ok(r.etat.z <= -1.3, `reste en ${r.etat.z}`);
    assert.equal(r.murs, 0);
    const ruelle = [mur(-50, 1.2, 50, 2), mur(-50, -2, 50, -1.2)];
    const coince = jouer({ depart: { x: 0, z: 0 }, mobiles: [m], obstacles: ruelle, duree: 10 });
    assert.deepEqual([coince.etat.x, coince.etat.z], [0, 0]);
    // Et en marchant vers elle, à l'arrêt : il passe quand même
    const traverse = jouer({ depart: { x: -8, z: 0 }, vers: { x: 8, z: 0 }, mobiles: [fiacre(0, 0, EST, 0)], obstacles: ruelle, duree: 10 });
    assert.ok(traverse.arrivee !== null && traverse.arrivee < 8.5, `arrivé en ${traverse.arrivee}`);
});

test('bord de quai et bord de la place : jamais dans l’eau ni hors limites', () => {
    const quai = [mur(-50, 0.6, 50, 50)]; // l'eau, au format du bord de quai
    for (const z of [0, 0.2]) {
        const r = jouer({ depart: { x: 0, z }, mobiles: [fiacre(-12, 0, EST)], obstacles: quai, duree: 10 });
        assert.equal(r.murs, 0);
        assert.ok(r.etat.z < -1.2);
    }
    const limites = { ...LIMITES, maxZ: 0.4 };
    const r = jouer({ depart: { x: 0, z: 0 }, mobiles: [fiacre(-12, 0, EST)], limites, duree: 10 });
    assert.ok(r.trace.every((p) => p.z <= limites.maxZ - RAYON + 1e-9) && r.etat.z < -1.2);
});

test('mouvements réduits : foule immobile, serrée ou dans une ruelle, on arrive toujours', () => {
    const groupe = [[4, 0], [4, 0.9], [4, -0.9], [5, 0.4], [5.2, -1.6]].map(([x, z]) => passant(x, z, 0, 0));
    assert.ok(jouer({ depart: { x: 0, z: 0 }, vers: { x: 10, z: 0 }, mobiles: groupe, duree: 15 }).arrivee < 9);
    const ruelle = [mur(-50, 0.5, 50, 2), mur(-50, -2, 50, -0.5)];
    const r = jouer({ depart: { x: 0, z: 0 }, vers: { x: 10, z: 0 }, mobiles: [passant(4, 0, EST, 0)], obstacles: ruelle, duree: 15 });
    assert.ok(r.arrivee !== null && r.murs === 0);
});

test('image très longue (onglet en arrière-plan) et temps nul : ni saut, ni valeur abîmée', () => {
    const etat = { x: 0, z: 0, angle: 0 };
    const options = { lacet: 0, course: true, obstacles: [], limites: LIMITES, mobiles: [passant(0.2, 0, EST)(0), fiacre(1, 0, EST)(0)] };
    for (const commande of [{ x: 0, y: 0, intensite: 0 }, { x: -1, y: 0, intensite: 1 }]) {
        const long = pasParmi(etat, commande, { ...options, dt: 30 });
        assert.ok(Math.hypot(long.x, long.z) < 0.9);
        const nul = pasParmi(etat, commande, { ...options, dt: 0 });
        assert.deepEqual([nul.x, nul.z, nul.vitesse], [0, 0, 0]);
    }
    const sur = pasParmi(etat, { x: 0, y: 0, intensite: 0 }, { ...options, dt: DT, mobiles: [passant(0, 0, 0)(0)] }); // exactement au même endroit
    assert.ok(Number.isFinite(sur.x) && Number.isFinite(sur.z));
});

/** Marche automatique le long d'`etapes` : rend { fini, t }. */
function marcheSeule(etapes, mobiles, obstacles = [], duree = 40) {
    const trajet = nouveauTrajet(etapes, 0);
    let etat = { x: 0, z: 0, angle: 0, gene: false };
    for (let t = 0; t < duree; t += DT) {
        const pres = mobilesPres(mobiles.map((m) => m(t)), etat);
        const suite = suivreTrajet(trajet, etat, t * 1000, { mobiles: pres, obstacles, limites: LIMITES, rayon: RAYON, gene: etat.gene });
        if (!suite.etape) return { fini: suite.fin, t, etat };
        etat = { ...etat, ...pasParmi(etat, commandeVers(etat, suite.etape), { lacet: 0, course: false, dt: DT, obstacles, limites: LIMITES, mobiles: pres }) };
    }
    return { fini: null, t: duree, etat };
}

test('marche automatique : ni un passant, ni un attelage, même arrêtés sur une étape ou à l’arrivée, ne l’arrêtent', () => {
    const etapes = [{ x: 8, z: 0 }, { x: 8, z: 8 }];
    for (const [nom, mobiles] of Object.entries({
        'passant de face': [passant(7, 0, -EST)], 'passant sur l’étape': [passant(8, 0, 0, 0)], 'passant à l’arrivée': [passant(8, 8, 0, 0)],
        'passant lent devant': [passant(1.2, 0, EST, 0.6)], 'attelage en travers': [fiacre(4, 0, 0, 0)], 'attelage sur l’étape': [fiacre(8, 0, 0, 0)],
        'attelage qui passe': [fiacre(4, -9, 0, 1.3)],
    })) {
        const r = marcheSeule(etapes, mobiles);
        assert.equal(r.fini, true, `${nom} : ${JSON.stringify(r)}`);
        assert.ok(r.t < 16, `${nom} : ${r.t} s`);
    }
});

test('un vrai mur arrête toujours la marche automatique au bout de 1,5 s, et un mobile au bout de 8 s au plus', () => {
    const r = marcheSeule([{ x: 8, z: 0 }], [], [mur(3, -40, 4, 40)]);
    assert.equal(r.fini, false);
    assert.ok(r.t < 4);
    const trajet = nouveauTrajet([{ x: 8, z: 0 }], 0);
    const parmi = { mobiles: [], obstacles: [], limites: LIMITES, rayon: RAYON, gene: true };
    let t = 0;
    while (suivreTrajet(trajet, { x: 0, z: 0 }, t, parmi).etape && t < 60000) t += 33;
    assert.ok(t > 8000 && t < 10000, `${t} ms`);
});

test('un passant qui va de travers n’emmène pas avec lui celui qui veut passer, au joystick ou en marche automatique (#837)', () => {
    // Relevé à Nantes, près de la cathédrale : le passant va vers le nord-ouest, le joueur vers le sud-ouest
    const vers = { x: -42.4, z: 44.5 };
    const mobiles = [passant(0.1, 0.8, -2.5, 1.1)];
    const r = marcheSeule([vers], mobiles, [], 12);
    assert.equal(r.fini, null, 'abandon');
    assert.ok(Math.hypot(r.etat.x - vers.x, r.etat.z - vers.z) < 61.5 - 18, `resté en ${JSON.stringify(r.etat)}`);
    // Joystick tenu dans une direction, trois passants autour : il avance toujours là où il veut
    const trois = [passant(1.475, 0.418, 1.537, 1.144), passant(0.917, -1.352, 2.31, 1.264), passant(-0.299, 0.57, 1.914, 1.033)];
    let etat = { x: 0, z: 0, angle: 0 };
    for (let t = 0; t < 12; t += DT) {
        etat = { ...etat, ...pasParmi(etat, { x: 0, y: -1, intensite: 1 }, { lacet: 0, course: false, dt: DT, obstacles: [], limites: LIMITES, mobiles: trois.map((m) => m(t)) }) };
    }
    assert.ok(etat.z > 16, `avancé de ${etat.z} m`);
});

test('écarté du chemin derrière un coin de mur, on revient sur le chemin au lieu d’abandonner (#837)', () => {
    const limites = { minX: -300, maxX: 300, minZ: -300, maxZ: 300 };
    const biais = { min: [-11, -1000, 133.3], max: [-7, 9.3, 140.7], polygone: [[-11, 140.6], [-7.2, 133.3], [-7, 133.4], [-10.8, 140.7]] };
    // Un passant a poussé le joueur en `ou`, d'où la ligne droite vers l'étape bute sur le mur
    for (const [nom, de, ou, etape, obstacles] of [
        ['mur de face', { x: 0, z: 0 }, { x: 4, z: 1.4 }, { x: 20, z: 0 }, [mur(6, 0.8, 7, 1.9)]],
        ['bout d’un mur de biais, relevé à La Rochelle', { x: 74.25, z: 7.75 }, { x: -6.751, z: 133.153 }, { x: -49.75, z: 196.75 }, [biais]],
    ]) {
        const trajet = nouveauTrajet([etape], 0);
        const parmi = { mobiles: [], obstacles, limites, rayon: RAYON, gene: false };
        suivreTrajet(trajet, de, 0, parmi);
        let etat = { ...ou, angle: 0 };
        let suite = null;
        for (let t = DT; t < 60; t += DT) {
            suite = suivreTrajet(trajet, etat, t * 1000, parmi);
            if (!suite.etape) break;
            etat = { ...etat, ...pasParmi(etat, commandeVers(etat, suite.etape), { lacet: 0, course: false, dt: DT, obstacles, limites }) };
        }
        assert.equal(suite.fin, true, `${nom} : ${JSON.stringify(etat)}`);
    }
});

test('après avoir traversé un passant qui le retenait, on contourne de nouveau les suivants, sans lâcher le joystick (#837)', () => {
    let etat = { x: 0, z: 0, angle: 0, tour: { sens: 1, x: 0, z: 0, ici: { x: 0, z: 0 }, gene: 5, avance: 0, repos: 0, traverse: true } };
    const mobiles = [passant(0, 5, 0, 0)(0)];
    for (let t = 0; t < 6; t += DT) {
        etat = { ...etat, ...pasParmi(etat, { x: 0, y: -1, intensite: 1 }, { lacet: 0, course: false, dt: DT, obstacles: [], limites: LIMITES, mobiles: mobilesPres(mobiles, etat) }) };
        assert.ok(!toucheMobile(mobiles[0], etat.x, etat.z, RAYON - 0.05), `traversé en ${etat.x}, ${etat.z}`);
    }
    assert.ok(etat.z > 7, `resté en ${etat.z}`);
});

test('retenu hors de son chemin, on abandonne après trois retours au plus : jamais de marche sans fin (#837)', () => {
    // Rien ne barre la ligne droite vers le chemin, mais le personnage n'avance pas
    const trajet = nouveauTrajet([{ x: 20, z: 0 }], 0);
    const parmi = { mobiles: [], obstacles: [], limites: LIMITES, rayon: RAYON, gene: false };
    suivreTrajet(trajet, { x: 0, z: 0 }, 0, parmi);
    let t = 0;
    let suite = { etape: true };
    while (suite.etape && t < 60000) suite = suivreTrajet(trajet, { x: 5, z: 2 }, t += 100, parmi);
    assert.equal(suite.fin, false, 'marche sans fin');
    assert.ok(t < 10000, `${t} ms`);
    assert.ok(trajet.etapes.length <= 2, `${trajet.etapes.length} étapes empilées`);
});

/** Lou avec le joueur `pas(t, joueur)`, `duree` s ; rend l'image la plus proche du joueur et la fin. */
function avecLou({ joueur: depart, lou, bouge = () => ({}), mobiles = [], obstacles = [], duree, lacet = 0 }) {
    let joueur = { angle: 0, vitesse: 0, allure: 'repos', ...depart };
    const contexte = { obstacles, limites: LIMITES, visible: () => true, voisins: [], lacet };
    const c = nouveauCompagnon(joueur, contexte);
    if (lou) Object.assign(c, lou);
    const releve = { pres: Infinity, dedans: 0, reapparu: 0, saut: 0 };
    for (let t = 0; t < duree; t += DT) {
        joueur = { ...joueur, ...bouge(t, joueur) };
        const la = mobiles.map((m) => m(t));
        const avant = { x: c.x, z: c.z };
        const evenements = pasCompagnon(c, joueur, { ...contexte, dt: DT, maintenant: t * 1000, mobiles: mobilesPres(la, c) });
        if (evenements.includes('reapparu')) releve.reapparu += 1;
        else releve.saut = Math.max(releve.saut, Math.hypot(c.x - avant.x, c.z - avant.z));
        releve.pres = Math.min(releve.pres, Math.hypot(c.x - joueur.x, c.z - joueur.z));
        if (la.some((m) => toucheMobile(m, c.x, c.z, 0.15))) releve.dedans += 1;
        assert.ok(libre(c.x, c.z, 0.25 - 1e-6, obstacles), 'Lou dans un mur');
    }
    return { ...releve, c, joueur };
}
const marche = (vitesse) => (t, j) => ({ x: j.x + vitesse * DT, angle: EST, vitesse, allure: vitesse > 3 ? 'course' : 'marche' });

test('Lou s’écarte du joueur qui vient sur elle, et des passants ; dans une rue étroite elle ne le bloque pas et suit', () => {
    const r = avecLou({ joueur: { x: 0, z: 0 }, lou: { x: 3, z: 0 }, bouge: (t, j) => (t < 1.6 ? marche(VITESSE_MARCHE)(t, j) : { vitesse: 0, allure: 'repos' }), duree: 4, lacet: EST });
    assert.ok(r.pres > 0.45, `à ${r.pres} m du joueur`);
    const passe = avecLou({ joueur: { x: 0, z: 0 }, mobiles: [passant(-1, -5, 0)], duree: 9 });
    assert.ok(passe.dedans <= 3 && passe.reapparu === 0, JSON.stringify(passe));
    const ruelle = [mur(-50, 0.8, 50, 2), mur(-50, -2, 50, -0.8)];
    const suit = avecLou({ joueur: { x: 0, z: 0 }, bouge: marche(VITESSE_MARCHE), obstacles: ruelle, mobiles: [passant(9, 0, -EST), passant(14, 0.2, -EST)], duree: 8, lacet: EST });
    assert.equal(suit.reapparu, 0);
    assert.ok(Math.hypot(suit.c.x - suit.joueur.x, suit.c.z - suit.joueur.z) < SUIVI.loin + 1);
});

test('Lou au milieu d’une foule immobile (mouvements réduits) : elle trouve une place et s’arrête, sans tourner autour', () => {
    const mobiles = [passant(-1, 0.5, 0, 0), passant(1, 0.5, 0, 0), passant(-1, -0.4, 0, 0)];
    const r = avecLou({ joueur: { x: 0, z: 0 }, lou: { x: 0, z: -6 }, mobiles, duree: 10 });
    assert.equal(r.c.allure, 'repos');
    assert.ok(!mobiles.some((m) => toucheMobile(m(0), r.c.x, r.c.z, 0.2)));
});

test('sans `mobiles` (petite scène, essais), Lou marche comme avant ; le joueur n’est jamais gêné par elle', () => {
    assert.equal(mobileJoueur({ x: 1, z: 2, angle: 0 }).vitesse, 0);
    const joueur = { x: 0, z: 0, angle: 0, vitesse: 0, allure: 'repos' };
    const c = nouveauCompagnon(joueur, { obstacles: [], limites: LIMITES, voisins: [] });
    Object.assign(c, { x: 0.1, z: 0 });
    pasCompagnon(c, joueur, { dt: DT, maintenant: 0, obstacles: [], limites: LIMITES });
    assert.deepEqual([c.x, c.z], [0.1, 0]);
});

test('foules tirées au hasard, même enchevêtrées : jamais dans un mur, et la marche automatique arrive presque toujours', () => {
    let graine = 7;
    const r = () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647; };
    const essais = 1200;
    let manques = 0;
    for (let n = 0; n < essais; n++) {
        const large = 1 + r() * 3;
        const rue = n % 2 === 0;
        const obstacles = rue ? [mur(-50, large, 50, large + 1), mur(-50, -large - 1, 50, -large)] : [];
        const vitesse = n % 4 < 2 ? 1 : 0;
        const mobiles = Array.from({ length: 1 + Math.floor(r() * 4) }, () => (r() < 0.5
            ? fiacre(3 + r() * 8, (r() - 0.5) * (rue ? large : 8), rue ? EST * (r() < 0.5 ? 1 : -1) : r() * 7, vitesse * r() * 2.8)
            : passant(3 + r() * 8, (r() - 0.5) * (rue ? 2 * large : 8), r() * 7, vitesse * 1.2)));
        const fin = marcheSeule([{ x: 18, z: rue ? 0 : (r() - 0.5) * 10 }], mobiles, obstacles);
        assert.ok(libre(fin.etat.x, fin.etat.z, RAYON - 1e-6, obstacles));
        if (!fin.fini) manques += 1;
    }
    assert.ok(manques <= essais * 0.01, `${manques} abandons sur ${essais}`);
});
