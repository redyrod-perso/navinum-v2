// Tests de la logique du jeu (modules purs) : `npm test` (node --test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAS, PAS_FIN, actionTouche, decrirePosition, pointDuClic, viseurInitial } from '../src/logique/viseur.js';
import { classement, compteurArcade, formatDuree, resultatVerification } from '../src/logique/partie.js';

const scene = { largeur: 1000, hauteur: 600 };

test('un clic donne le point dans les coordonnées de l’image de référence, quel que soit le zoom', () => {
    const rect = { left: 100, top: 50, width: 500, height: 300 };
    assert.deepEqual(pointDuClic(350, 200, rect, scene), { x: 500, y: 300 });
    assert.deepEqual(pointDuClic(100, 50, rect, scene), { x: 0, y: 0 });
    // Bord de l'image (arrondi du navigateur) : point borné à l'image
    assert.deepEqual(pointDuClic(601, 351, rect, scene), { x: 1000, y: 600 });
});

test('le viseur part du centre de l’image', () => {
    assert.deepEqual(viseurInitial(scene), { x: 500, y: 300 });
});

test('les flèches déplacent le viseur, Maj pour un pas fin, Origine le recentre', () => {
    const v = { x: 500, y: 300 };
    assert.deepEqual(actionTouche('ArrowRight', {}, v, scene), { type: 'deplacer', viseur: { x: 500 + PAS * 1000, y: 300 } });
    assert.deepEqual(actionTouche('ArrowLeft', {}, v, scene).viseur, { x: 450, y: 300 });
    assert.deepEqual(actionTouche('ArrowUp', {}, v, scene).viseur, { x: 500, y: 270 });
    assert.deepEqual(actionTouche('ArrowDown', { maj: true }, v, scene).viseur, { x: 500, y: 300 + PAS_FIN * 600 });
    assert.deepEqual(actionTouche('Home', {}, { x: 3, y: 4 }, scene), { type: 'deplacer', viseur: { x: 500, y: 300 } });
});

test('le viseur ne sort jamais de l’image', () => {
    assert.deepEqual(actionTouche('ArrowLeft', {}, { x: 10, y: 0 }, scene).viseur, { x: 0, y: 0 });
    assert.deepEqual(actionTouche('ArrowUp', {}, { x: 10, y: 0 }, scene).viseur, { x: 10, y: 0 });
    assert.deepEqual(actionTouche('ArrowRight', {}, { x: 990, y: 600 }, scene).viseur, { x: 1000, y: 600 });
    assert.deepEqual(actionTouche('ArrowDown', {}, { x: 990, y: 590 }, scene).viseur, { x: 990, y: 600 });
});

test('Entrée ou Espace désignent le point du viseur ; les autres touches restent au navigateur', () => {
    const v = { x: 120, y: 80 };
    assert.deepEqual(actionTouche('Enter', {}, v, scene), { type: 'designer', point: { x: 120, y: 80 } });
    assert.deepEqual(actionTouche(' ', {}, v, scene), { type: 'designer', point: { x: 120, y: 80 } });
    assert.equal(actionTouche('Tab', {}, v, scene), null);
    assert.equal(actionTouche('a', {}, v, scene), null);
});

test('la position du viseur est décrite par sa zone et en pourcentages', () => {
    assert.equal(decrirePosition({ x: 500, y: 300 }, scene), 'Viseur au centre : 50 % de la largeur, 50 % de la hauteur.');
    assert.equal(decrirePosition({ x: 100, y: 60 }, scene), 'Viseur en haut à gauche : 10 % de la largeur, 10 % de la hauteur.');
    assert.equal(decrirePosition({ x: 900, y: 540 }, scene), 'Viseur en bas à droite : 90 % de la largeur, 90 % de la hauteur.');
    assert.equal(decrirePosition({ x: 500, y: 0 }, scene), 'Viseur en haut au centre : 50 % de la largeur, 0 % de la hauteur.');
    assert.equal(decrirePosition({ x: 0, y: 300 }, scene), 'Viseur au milieu à gauche : 0 % de la largeur, 50 % de la hauteur.');
});

test('la réponse du serveur devient un résultat annoncé', () => {
    assert.deepEqual(resultatVerification({ juste: true, deja: false, revele: { libelle: 'Le chapeau' } }),
        { type: 'trouve', annonce: 'Trouvé : Le chapeau.' });
    assert.equal(resultatVerification({ juste: true }).annonce, 'Trouvé : une différence.');
    assert.equal(resultatVerification({ juste: true, deja: true }).type, 'deja');
    assert.equal(resultatVerification({ juste: false }).type, 'rate');
    assert.equal(resultatVerification(null).type, 'rate');
});

test('classement : trouvées d’abord, puis moins de mauvais clics, sans modifier la liste', () => {
    const joueurs = [
        { nom: 'A', score: 2, erreurs: 3 },
        { nom: 'B', score: 3, erreurs: 5 },
        { nom: 'C', score: 2, erreurs: 1 },
    ];
    assert.deepEqual(classement(joueurs).map((j) => j.nom), ['B', 'C', 'A']);
    assert.equal(joueurs[0].nom, 'A');
});

test('durée restante en minutes et secondes', () => {
    assert.equal(formatDuree(61000), '1:01');
    assert.equal(formatDuree(59001), '1:00');
    assert.equal(formatDuree(0), '0:00');
    assert.equal(formatDuree(-500), '0:00');
});

test('compteur arcade (#427) : trouvées, temps et mauvais clics à largeur fixe, phrase pour les lecteurs d’écran', () => {
    assert.deepEqual(compteurArcade({ trouvees: 3, total: 7, restant: 84000, erreurs: 1 }), {
        trouvees: '3/7', temps: '1:24', erreurs: '01', urgent: false,
        libelle: '3 différences trouvées sur 7, temps restant 1:24, 1 mauvais clic',
    });
    assert.equal(compteurArcade({ trouvees: 2, total: 12 }).trouvees, '02/12');
    assert.equal(compteurArcade({ trouvees: 0, total: 7 }).temps, null, 'sans chrono, pas de temps');
    assert.equal(compteurArcade({ trouvees: 0, total: 7, restant: 15000 }).urgent, true);
    assert.equal(compteurArcade({ trouvees: 0, total: 7, restant: 15000, termine: true }).urgent, false);
    assert.equal(compteurArcade({ trouvees: 1, total: 7, erreurs: 0 }).libelle, '1 différence trouvée sur 7, 0 mauvais clic');
});
