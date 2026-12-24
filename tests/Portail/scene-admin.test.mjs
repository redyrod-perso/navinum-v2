/* Formulaire de la scène dans l'admin (#604) : noms des places, rang d'un objet dans les noms de ses champs. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { enPourcentage, renumeroter } from '../../assets/admin/scene.js';
import { EMPLACEMENTS, nomDePlace } from '../../assets/portail/chemin/scene.js';

test('chaque place a son nom, celui de sa position dans le moteur', () => {
    const noms = EMPLACEMENTS.map((places) => places.map((_, rang) => nomDePlace(rang, places.length)));
    assert.deepEqual(noms, [
        ['au centre'],
        ['devant à gauche', 'derrière à droite'],
        ['devant', 'derrière à gauche', 'derrière à droite'],
        ['devant à gauche', 'devant à droite', 'derrière à gauche', 'derrière à droite'],
        ['devant', 'à gauche', 'à droite', 'derrière à gauche', 'derrière à droite'],
    ]);
    assert.equal(nomDePlace(0, 9), 'au centre', 'trop d\'objets : pas d\'erreur');
});

test('un objet déplacé ou ajouté prend le rang de sa place', () => {
    assert.equal(renumeroter('scene[objets][2][image]', 0), 'scene[objets][0][image]');
    assert.equal(renumeroter('scene[objets][__name__][taille]', 4), 'scene[objets][4][taille]');
    assert.equal(renumeroter('scene_objets_2_image_erreur', 1), 'scene_objets_1_image_erreur');
    assert.equal(renumeroter('scene_objets___name___image', 3), 'scene_objets_3_image');
    assert.equal(renumeroter('scene_objets_3', 1), 'scene_objets_1');
    assert.equal(renumeroter('scene[sol][image]', 1), 'scene[sol][image]');
});

test('valeur d\'un curseur', () => {
    assert.equal(enPourcentage('1.15', '100'), '115 %');
    assert.equal(enPourcentage('45', '1'), '45 %');
});
