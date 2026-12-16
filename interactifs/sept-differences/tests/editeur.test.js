// Éditeur des zones (#412) : logique pure (pose, déplacement, bornes, rayon, chevauchement, contrôle, aperçu).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    ATTENDUES, RAYON_MIN, ajouterScene, chevauchementFort, controler, decaler, identifiantLibre, modifier, placer, poser,
    rayonMax, rayonParDefaut, redimensionner, retirer, retirerScene, tolerance, toucher, zoneSous, zonesPourLaConfiguration,
} from '../src/logique/editeur.js';

const scene = { id: 's', titre: 'S', image: 'a.jpg', imageModifiee: 'b.jpg', largeur: 1000, hauteur: 600, differences: [] };

test('poser : rayon par défaut, zone entière dans l’image même posée au bord', () => {
    assert.equal(rayonParDefaut(scene), 36);
    const zones = poser([], { x: 500, y: 300 }, scene);
    assert.deepEqual(zones, [{ x: 500, y: 300, r: 36, libelle: '', anecdote: '' }]);
    const coin = poser(zones, { x: 0, y: 600 }, scene);
    assert.deepEqual([coin[1].x, coin[1].y], [36, 564], 'ramenée dans l’image');
    assert.equal(zones.length, 1, 'liste d’origine intacte');
    assert.equal(rayonParDefaut({ largeur: 40, hauteur: 40 }), RAYON_MIN, 'petite image : rayon minimal');
});

test('zoneSous : la plus proche du centre parmi celles qui contiennent le point', () => {
    const zones = [{ x: 100, y: 100, r: 50 }, { x: 130, y: 100, r: 50 }];
    assert.equal(zoneSous(zones, { x: 125, y: 100 }), 1);
    assert.equal(zoneSous(zones, { x: 90, y: 100 }), 0);
    assert.equal(zoneSous(zones, { x: 500, y: 500 }), -1);
});

test('placer et décaler : bornés à l’image, au clavier par pas', () => {
    const zones = [{ x: 500, y: 300, r: 40, libelle: 'a' }];
    assert.deepEqual(placer(zones, 0, { x: 2000, y: -10 }, scene)[0], { x: 960, y: 40, r: 40, libelle: 'a' });
    assert.deepEqual(decaler(zones, 0, 1, 0, scene)[0], { x: 520, y: 300, r: 40, libelle: 'a' }, 'pas de 2 % de la largeur');
    assert.deepEqual(decaler(zones, 0, 0, -1, scene, { fin: true })[0], { x: 500, y: 297, r: 40, libelle: 'a' }, 'pas fin');
    assert.equal(decaler(zones, 3, 1, 0, scene), zones, 'zone inconnue : inchangée');
});

test('redimensionner : rayon borné (5 au moins, la moitié du petit côté au plus), zone ramenée dans l’image', () => {
    const zones = [{ x: 30, y: 300, r: 20 }];
    assert.equal(redimensionner(zones, 0, 1, scene)[0].r, RAYON_MIN);
    assert.equal(redimensionner(zones, 0, 9999, scene)[0].r, rayonMax(scene));
    assert.deepEqual(redimensionner(zones, 0, 60, scene)[0], { x: 60, y: 300, r: 60 }, 'agrandie au bord : recentrée');
    assert.equal(redimensionner(zones, 0, 'abc', scene)[0].r, RAYON_MIN);
});

test('retirer, modifier, zones pour la configuration (entiers, anecdote vide retirée)', () => {
    const zones = [{ x: 1.4, y: 2.6, r: 10.2, libelle: 'a', anecdote: ' ' }, { x: 5, y: 5, r: 5, libelle: 'b', anecdote: 'Vrai' }];
    assert.deepEqual(retirer(zones, 0).map((z) => z.libelle), ['b']);
    assert.equal(modifier(zones, 0, 'libelle', 'c')[0].libelle, 'c');
    assert.equal(zones[0].libelle, 'a');
    assert.deepEqual(zonesPourLaConfiguration(zones), [{ x: 1, y: 3, r: 10, libelle: 'a' }, { x: 5, y: 5, r: 5, libelle: 'b', anecdote: 'Vrai' }]);
});

test('chevauchement fort : centres plus proches que la moitié de la somme des rayons', () => {
    assert.equal(chevauchementFort({ x: 0, y: 0, r: 40 }, { x: 39, y: 0, r: 40 }), true);
    assert.equal(chevauchementFort({ x: 0, y: 0, r: 40 }, { x: 41, y: 0, r: 40 }), false, 'léger chevauchement accepté');
});

test('contrôle : nombre, images, débordement, libellé, chevauchement ; rien à redire sur une scène juste', () => {
    const juste = { ...scene, differences: Array.from({ length: ATTENDUES }, (_, i) => ({ x: 60 + i * 120, y: 300, r: 40, libelle: `D${i + 1}` })) };
    assert.deepEqual(controler(juste), []);
    const fautive = { ...scene, imageModifiee: '', differences: [{ x: 10, y: 300, r: 40, libelle: '' }, { x: 45, y: 300, r: 40, libelle: 'b' }] };
    assert.deepEqual(controler(fautive), [
        'Choisissez l’image d’origine et l’image modifiée.',
        '2 différence(s) posée(s) sur 7 attendues.',
        'Différence 1 : elle dépasse de l’image.',
        'Différence 1 : libellé manquant.',
        'Différences 1 et 2 : elles se chevauchent trop.',
    ]);
    assert.deepEqual(controler({ ...juste, differences: juste.differences.slice(0, 3) }, { attendues: 3 }), [], 'nombre réglé');
    assert.deepEqual(controler({ ...scene, differences: '•••' }), ['0 différence(s) posée(s) sur 7 attendues.'], 'pas une liste : aucune zone');
});

test('aperçu : même règle que le serveur (rayon + tolérance, la plus proche l’emporte)', () => {
    const zones = [{ x: 100, y: 100, r: 20 }, { x: 150, y: 100, r: 20 }];
    assert.equal(toucher(zones, { x: 127, y: 100 }), -1);
    assert.equal(toucher(zones, { x: 127, y: 100 }, 12), 1, 'tolérance');
    assert.equal(toucher(zones, { x: 124, y: 100 }, 12), 0, 'la plus proche');
    assert.equal(tolerance({ properties: { scenes: { items: { properties: { differences: { 'x-navinum': { verification: { tolerance: 12 } } } } } } } }), 12);
    assert.equal(tolerance({}), 0);
});

test('scènes : identifiant libre, ajout, retrait', () => {
    assert.equal(identifiantLibre([{ id: 'scene-2' }, { id: 'x' }]), 'scene-3');
    assert.equal(identifiantLibre([{ id: 'scene-1' }]), 'scene-2');
    const scenes = ajouterScene([{ id: 'scene-2' }]);
    assert.equal(scenes[1].id, 'scene-3');
    assert.deepEqual(scenes[1].differences, []);
    assert.deepEqual(retirerScene(scenes, 0).map((s) => s.id), ['scene-3']);
});
