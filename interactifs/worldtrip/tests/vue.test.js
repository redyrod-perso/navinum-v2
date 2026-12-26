/* Repères cachés par un bâtiment (src/logique/vue.js) : un losange sur une façade ne dit plus qu'il est devant. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { indexer, obstaclesDuSegment } from '../src/logique/grille.js';
import { CALCULS_PAR_IMAGE, DUREE_VUE, cacheANommer, estCache, decalageEtiquette, descenteEtiquette, suiviCaches, texteDemiTour, texteRepere } from '../src/logique/vue.js';

const immeuble = { min: [-10, -1000, 10], max: [10, 12, 20], polygone: [[-10, 10], [10, 10], [10, 20], [-10, 20]] };
const etal = { min: [-2, 0, 4], max: [2, 2.3, 5] };
const reverbere = { min: [-0.2, 0, 6], max: [0.2, 5, 6.4], cercle: { x: 0, z: 6.2, r: 0.2 } };
const oeil = { x: 0, y: 2, z: 0 };

for (const [nom, preparer] of [['liste simple', (l) => l], ['grille', (l) => indexer(l)]]) {
    test(`un immeuble cache le point derrière lui, pas celui devant ni à côté (${nom})`, () => {
        const obstacles = preparer([immeuble, etal, reverbere, { nom: 'mer', mer: {} }]);
        assert.equal(estCache(oeil, { x: 0, y: 2, z: 40 }, obstacles), true);
        assert.equal(estCache(oeil, { x: 0, y: 2, z: 8 }, obstacles), false, 'devant : ni étal ni réverbère ne cachent');
        assert.equal(estCache(oeil, { x: 40, y: 2, z: 15 }, obstacles), false, 'à côté');
        assert.equal(estCache({ x: 0, y: 40, z: 0 }, { x: 0, y: 2, z: 60 }, obstacles), false, 'vu de haut, par-dessus le toit');
        assert.equal(estCache(oeil, { x: 0, y: 2, z: 10.3 }, obstacles), false, 'adossé à la façade');
    });
}

test('obstaclesDuSegment ne manque aucun obstacle touché, dans tous les sens', () => {
    const liste = [];
    for (let x = -40; x < 40; x += 5) for (let z = -40; z < 40; z += 5) liste.push({ min: [x, 0, z], max: [x + 3, 9, z + 3] });
    const grille = indexer(liste);
    for (let k = 0; k < 360; k += 7) {
        const a = { x: 3.7, y: 1, z: -2.2 };
        const b = { x: a.x + 45 * Math.cos(k * Math.PI / 180), y: 1, z: a.z + 45 * Math.sin(k * Math.PI / 180) };
        const trouves = new Set(obstaclesDuSegment(grille, a, b));
        for (let t = 0; t <= 1; t += 0.002) {
            const [x, z] = [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t];
            for (const o of liste) if (x >= o.min[0] && x <= o.max[0] && z >= o.min[2] && z <= o.max[2]) assert.ok(trouves.has(o), `${k}°`);
        }
    }
    assert.equal(obstaclesDuSegment(grille, { x: 1, z: -30 }, { x: 1, z: 30 }).length > 0, true, 'segment droit nord-sud');
});

test('le suivi étale les calculs, garde le résultat puis le refait', () => {
    const points = Array.from({ length: CALCULS_PAR_IMAGE + 2 }, (_, i) => ({ id: `p${i}` }));
    const suivi = suiviCaches();
    let calculs = 0;
    const calculer = () => { calculs++; return true; };
    assert.equal(suivi.pas(points, 0, calculer).size, CALCULS_PAR_IMAGE);
    assert.equal(suivi.pas(points, 16, calculer).size, points.length);
    suivi.pas(points, 32, calculer);
    assert.equal(calculs, points.length, 'rien à refaire tout de suite');
    assert.equal(suivi.pas([points[0]], DUREE_VUE + 1, () => false).size, 0, 'revu : on le voit maintenant');
});

test('un seul repère caché porte un texte : le plus proche, à l’écran, même loin', () => {
    const points = [{ id: 'vu', distance: 5 }, { id: 'hors', distance: 20 }, { id: 'a', distance: 35 }, { id: 'b', distance: 40 }];
    const caches = new Set(['hors', 'a', 'b']);
    assert.equal(cacheANommer(points, caches, (p) => p.id !== 'hors'), 'a');
    assert.equal(cacheANommer([{ id: 'a', distance: 200 }], new Set(['a'])), 'a');
    assert.equal(cacheANommer(points, new Set()), null);
});

test('texte d’un repère (#673) : « derrière le bâtiment » sur une seconde ligne, sans nom pour le plus proche', () => {
    const p = { libelle: 'Pierrot, gabarrier', distance: 35 };
    assert.equal(texteRepere({ ...p, mission: 'cible' }), 'Mission : Pierrot, gabarrier · 35 m');
    assert.equal(texteRepere({ ...p, mission: 'cible', cache: true }), 'Mission : Pierrot, gabarrier\nderrière le bâtiment · 35 m');
    assert.equal(texteRepere({ ...p, aPortee: true, distance: 2 }), 'Pierrot, gabarrier · 2 m');
    assert.equal(texteRepere({ ...p, cache: true, nomme: true }), 'Derrière le bâtiment · 35 m');
    assert.equal(texteRepere({ ...p, cache: true }), '');
    assert.equal(texteRepere({ ...p, mission: 'offre' }), '');
});

test('« demi-tour » (#673) : seulement pour la cible de la mission, dans le dos de la caméra et pas à portée', () => {
    const cible = { mission: 'cible', ecran: null, distance: 35 };
    const autre = { mission: null, ecran: null, distance: 5 };
    assert.equal(texteDemiTour([autre, cible]), 'demi-tour · 35 m');
    assert.equal(texteDemiTour([autre, { ...autre, mission: 'offre' }]), '');
    assert.equal(texteDemiTour([{ ...cible, ecran: { x: 1, y: 1 } }]), '');
    assert.equal(texteDemiTour([{ ...cible, aPortee: true, distance: 2 }]), '');
});

test('une étiquette au bord reste entière dans un écran de 375 px (#673)', () => {
    assert.equal(decalageEtiquette(187, 200, 375), 0);
    assert.equal(decalageEtiquette(10, 200, 375), 94);
    assert.equal(decalageEtiquette(370, 200, 375), 271 - 370);
    assert.equal(decalageEtiquette(-5, 200, 375), 0, 'repère hors de l’écran');
    assert.equal(decalageEtiquette(100, 500, 375), 87.5, 'trop large : centrée');
});

test('une étiquette à l’horizon n’est pas couverte par le haut de l’écran : elle passe sous son repère (#673)', () => {
    assert.equal(descenteEtiquette(300, 42, 40, 105), 0, 'assez de place au-dessus');
    // Repère à 130 px, haut de l'écran jusqu'à 105 : l'étiquette commence à 148
    assert.equal(130 - 40 - 42 + descenteEtiquette(130, 42, 40, 105), 148);
    // Repère lui-même sous le HUD : l'étiquette juste en dessous de celui-ci
    assert.equal(60 - 40 - 42 + descenteEtiquette(60, 42, 40, 105), 109);
    assert.equal(-90 - 40 - 42 + descenteEtiquette(-90, 42, 40, 105), 109, 'repère au-dessus de l’écran (caméra penchée contre un mur)');
});
