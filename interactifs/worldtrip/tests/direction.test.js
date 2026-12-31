/* Chevrons au bord de l'écran (#779) : src/logique/direction.js. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VITESSE_COURSE, VITESSE_MARCHE, directionMonde } from '../src/logique/deplacement.js';
import { CHEVRONS, coteDeLEcran, placerChevrons, suiviDirection } from '../src/logique/direction.js';
import { VITESSE_ELAN } from '../src/logique/elan.js';
import { suiviChemin, virages } from '../src/logique/guidage.js';
import { indexer } from '../src/logique/grille.js';
import { angleVers, distance } from '../src/logique/proximite.js';

const limites = { minX: -400, maxX: 400, minZ: -400, maxZ: 400 };
const boite = (x0, z0, x1, z1) => ({ min: [x0, 0, z0], max: [x1, 3, z1] });
const IMAGE = 1000 / 30;

/**
 * Le joueur suit le chemin jusqu'à `cible` à `vitesse` ; `diriger(t, angle)` change sa direction, `plus(t)` le reste. Rend les périodes
 * affichées [{ type, cote, de, a, ou }] (ms), et le guide de chaque début.
 */
function marcher({ murs, depart, cible, vitesse, duree = 120000, diriger = (t, angle) => angle, plus = () => ({}) }) {
    const [obstacles, chemin, suivi] = [indexer(murs), suiviChemin(), suiviDirection()];
    const p = { ...depart };
    const periodes = [];
    let avant = null;
    for (let t = 0; t < duree && distance(p, cible) > 3; t += IMAGE) {
        const guide = chemin.pas({ position: p, cible, obstacles, limites, maintenant: t, calcul: Infinity });
        const angle = diriger(t, angleVers(p, guide.prochain));
        const d = suivi.pas({ maintenant: t, libre: true, position: p, vitesse, angle, lacet: angle, guide, ...plus(t) });
        const cle = d && `${d.type} ${d.cote}`;
        if (cle && cle !== avant) periodes.push({ quoi: cle, de: t, ou: { ...p }, guide });
        if (cle) periodes.at(-1).a = t;
        avant = cle;
        p.x += (Math.sin(angle) * vitesse * IMAGE) / 1000;
        p.z += (Math.cos(angle) * vitesse * IMAGE) / 1000;
    }
    return { periodes, p };
}

// Un long mur dont il faut passer le bout (x = 30) : un virage à droite (vers −x) derrière lui, vers un but caché
const MUR = [boite(-200, 40, 30, 80)];
const TRAJET = { murs: MUR, depart: { x: 31, z: 0 }, cible: { id: 'but', x: -100, z: 100 } };

test('le côté est celui de l’écran, comme au joystick ; droit devant ou dans le dos de la caméra, celui où se tourne le personnage', () => {
    for (const lacet of [0, 1, 2.5, -2, Math.PI]) {
        for (const [attendu, commande] of [['droite', { x: 1, y: 0 }], ['gauche', { x: -1, y: 0 }]]) {
            const d = directionMonde(commande, lacet);
            for (const angle of [lacet, lacet + Math.PI]) assert.equal(coteDeLEcran(lacet, angle, Math.atan2(d.x, d.z)), attendu);
        }
    }
    assert.equal(coteDeLEcran(0, 1, 0), 'droite');
    assert.equal(coteDeLEcran(0, -1, 0), 'gauche');
});

for (const [allure, vitesse] of [['en course', VITESSE_COURSE], ['en super course', VITESSE_ELAN]]) {
    test(`${allure} : 2 secondes avant le virage, du bon côté, partis dès que le joueur a tourné`, () => {
        const { periodes } = marcher({ ...TRAJET, vitesse });
        assert.deepEqual(periodes.map((x) => x.quoi), ['virage droite']);
        const [v] = periodes;
        const coin = v.guide.virages[0].etape;
        const secondes = distance(v.ou, coin) / vitesse;
        assert.ok(secondes > 1.8 && secondes <= CHEVRONS.avant, `${secondes} s avant`);
        const affiches = (v.a - v.de) / 1000;
        assert.ok(affiches > 1 && affiches < 2.6, `affichés ${affiches} s`);
    });
}

test('à pied, aucun chevron (#828) : ni virage, ni demi-tour ; un pas plus lent d’un instant ne les coupe pas, s’arrêter de courir si', () => {
    assert.deepEqual(marcher({ ...TRAJET, vitesse: VITESSE_MARCHE }).periodes, []);
    assert.deepEqual(marcher({ ...TRAJET, vitesse: VITESSE_MARCHE, diriger: () => Math.PI, duree: 8000 }).periodes, []);
    const [normal] = marcher({ ...TRAJET, vitesse: VITESSE_COURSE }).periodes;
    const lent = (duree) => marcher({ ...TRAJET, vitesse: VITESSE_COURSE, plus: (t) => (t >= normal.de + 300 && t < normal.de + 300 + duree ? { vitesse: 1 } : {}) }).periodes;
    assert.deepEqual(lent(200).map((x) => [x.quoi, x.de]), [['virage droite', normal.de]]);
    assert.ok(lent(1000)[0].a <= normal.de + 300 + CHEVRONS.ralenti);
});

test('la boussole montre l’autre côté (#828) : le virage d’après attend que l’étape d’avant soit passée', () => {
    const suivi = suiviDirection();
    const etape = { x: 10, z: 20 };
    // L'étape est devant à gauche ; après elle, le chemin part à droite
    const guide = { etat: 'chemin', but: { x: -60, z: 40 }, prochain: etape, metres: 95, etapes: [etape, { x: -60, z: 40 }], virages: [{ etape, vers: -1.3 }], passe: null, toutDroit: () => false };
    const base = { libre: true, position: { x: 0, z: 0 }, vitesse: VITESSE_ELAN, lacet: 0, guide };
    for (let t = 0; t < 1000; t += IMAGE) assert.equal(suivi.pas({ ...base, maintenant: t, angle: 0 }), null);
    const face = { angle: angleVers(base.position, etape), lacet: angleVers(base.position, etape) };
    for (let t = 1000; t < 1100; t += IMAGE) suivi.pas({ ...base, ...face, maintenant: t });
    assert.deepEqual(suivi.pas({ ...base, ...face, maintenant: 1100 }), { type: 'virage', cote: 'droite' });
    // La caméra tourne : la boussole repasse à gauche, ils partent aussitôt
    assert.equal(suivi.pas({ ...base, maintenant: 1140, angle: angleVers(base.position, etape), lacet: 0 }), null);
});

test('le but se rejoint tout droit (#828) : aucun virage annoncé, même si le chemin en fait un', () => {
    const etape = { x: 0, z: 10 };
    const guide = { etat: 'chemin', but: { x: 5, z: 40 }, prochain: etape, metres: 42, etapes: [etape, { x: 5, z: 40 }], virages: [{ etape, vers: 0.9 }], passe: null };
    const vu = (toutDroit) => [0, 50, 100].reduce((suivi, t) => (suivi.vu = suivi.pas({ maintenant: t, libre: true, position: { x: 0, z: 0 }, vitesse: VITESSE_ELAN, angle: 0, lacet: 0, guide: { ...guide, toutDroit: () => toutDroit } }), suivi), suiviDirection()).vu;
    assert.equal(vu(true), null);
    assert.equal(vu(false).type, 'virage');
});

test('il va tout droit au virage : ils partent, puis le font se retourner', () => {
    const { periodes } = marcher({ ...TRAJET, vitesse: VITESSE_COURSE, diriger: () => 0, duree: 40000 });
    assert.equal(periodes[0].quoi, 'virage droite');
    assert.match(periodes[1].quoi, /^demi-tour/);
    assert.ok(periodes[1].de > periodes[0].a);
});

test('deux virages rapprochés : l’un après l’autre ; une courbe douce ou un petit écart n’en sont pas', () => {
    // Couloir en baïonnette : à gauche, 12 m plus loin à droite
    const murs = [boite(-3, -20, -2, 20), boite(2, -20, 3, 23), boite(-15, 20, -2, 21), boite(3, 23, 4, 24), boite(-11, 23, 3, 24), boite(-16, 20, -15, 80), boite(-11, 24, -10, 80)];
    const { periodes } = marcher({ murs, depart: { x: 0, z: -15 }, cible: { id: 'b', x: -13, z: 75 }, vitesse: VITESSE_COURSE });
    assert.equal(periodes.length, 2, JSON.stringify(periodes.map((x) => x.quoi)));
    assert.notEqual(periodes[0].quoi, periodes[1].quoi);
    assert.ok(periodes[1].de > periodes[0].a);

    const quai = Array.from({ length: 20 }, (_, i) => ({ x: 60 * (1 - Math.cos(i / 12)), z: 60 * Math.sin(i / 12) }));
    assert.deepEqual(virages(quai), [], 'le long d’un quai arrondi');
    assert.deepEqual(virages([{ x: 0, z: 0 }, { x: 0, z: 30 }, { x: 1.5, z: 32 }, { x: 1.5, z: 60 }]), [], 'autour d’un arbre');
    assert.deepEqual(virages([{ x: 0, z: 0 }, { x: 0, z: 30 }, { x: 2, z: 32 }, { x: 30, z: 32 }]).length, 1, 'coin coupé en deux : un seul virage');
});

test('mauvais sens : du côté le plus court pour se retourner, jusqu’à ce qu’il soit revenu ; pas pour un écart bref', () => {
    const base = { murs: [], depart: { x: 0, z: 0 }, cible: { id: 'b', x: 0, z: 150 }, vitesse: VITESSE_COURSE };
    const tourne = (sens) => marcher({ ...base, duree: 12000, diriger: (t, angle) => (t > 2000 && t < 6000 ? sens * 2.6 : angle) }).periodes;
    // Tourné vers sa gauche (angle positif), il revient par sa droite
    assert.deepEqual(tourne(1).map((x) => x.quoi), ['demi-tour droite']);
    assert.deepEqual(tourne(-1).map((x) => x.quoi), ['demi-tour gauche']);
    assert.ok(tourne(1)[0].a < 6100);
    // Il se retourne aussitôt : pas un éclair
    const [bref] = marcher({ ...base, diriger: (t, angle) => (t > 2000 && t < 2500 ? 2.6 : angle) }).periodes;
    assert.ok(bref.a - bref.de >= CHEVRONS.min - 2 * IMAGE);
    assert.deepEqual(marcher({ ...base, diriger: (t, angle) => (t > 2000 && t < 2300 ? 2.6 : angle) }).periodes, []);
});

test('rien avec un panneau, sans chemin, ou devant le but', () => {
    assert.deepEqual(marcher({ ...TRAJET, vitesse: VITESSE_COURSE, plus: () => ({ libre: false }) }).periodes, []);
    const suivi = suiviDirection();
    const base = { libre: true, position: { x: 0, z: 0 }, vitesse: VITESSE_COURSE, angle: Math.PI, lacet: Math.PI };
    const guide = (g) => ({ etat: 'chemin', but: { x: 0, z: 30 }, prochain: { x: 0, z: 30 }, metres: 30, etapes: [], virages: [], passe: null, ...g });
    for (const g of [null, guide({ etat: 'sans' }), guide({ etat: 'attente' }), guide({ prochain: { x: 0, z: 6 }, metres: 6 })]) {
        for (let t = 0; t < 2000; t += IMAGE) assert.equal(suivi.pas({ ...base, maintenant: t, guide: g }), null);
    }
    let vu = null;
    for (let t = 2000; t < 4000; t += IMAGE) vu = suivi.pas({ ...base, maintenant: t, guide: guide() });
    assert.equal(vu.type, 'demi-tour');
    for (let t = 4000; t < 4100 + CHEVRONS.ralenti; t += IMAGE) vu = suivi.pas({ ...base, vitesse: 0, maintenant: t, guide: guide() });
    assert.equal(vu, null, 'il ne court plus');
});

test('place : au bord, jamais sur un bouton', () => {
    const taille = { largeur: 100, hauteur: 48 };
    const ecran = { largeur: 390, hauteur: 844 };
    const colonne = { gauche: 338, haut: 60, droite: 382, bas: 420 };
    const joystick = { gauche: 280, haut: 700, droite: 382, bas: 830 };
    const droite = placerChevrons({ cote: 'droite', taille, ecran, obstacles: [colonne, joystick] });
    assert.ok(droite.x + taille.largeur <= ecran.largeur && droite.y >= colonne.bas && droite.y + taille.hauteur <= joystick.haut);
    assert.deepEqual(placerChevrons({ cote: 'gauche', taille, ecran, obstacles: [colonne, joystick] }), { x: 8, y: Math.round(844 * 0.45 - 24) });
});
