// Animations du personnage (#264, partie 3/3) : choix de l'animation, numéros des images, accord avec la planche
// livrée et avec les scripts Blender qui la produisent. Sans DOM ni Phaser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    ANIMATIONS, DIRECTIONS, DUREE_INTERACTION, IMAGE, IMAGES_PAR_RANGEE, animationDe, cle, definitions, images,
} from '../src/monde/animation.js';

const lire = (chemin) => readFileSync(new URL(`../${chemin}`, import.meta.url));

/** Largeur et hauteur d'un PNG (en-tête IHDR). */
function taillePng(chemin) {
    const octets = lire(chemin);
    return { largeur: octets.readUInt32BE(16), hauteur: octets.readUInt32BE(20) };
}

test('planches livrées : une rangée par direction, les animations à la suite', () => {
    assert.equal(IMAGES_PAR_RANGEE, 22);
    for (const planche of ['public/graphismes/personnage.png', 'public/graphismes/personnage-vetement.png']) {
        assert.deepEqual(taillePng(planche), { largeur: IMAGES_PAR_RANGEE * IMAGE.largeur, hauteur: DIRECTIONS.length * IMAGE.hauteur }, planche);
    }
});

test('les scripts Blender rendent et montent les mêmes animations, directions et tailles', () => {
    const attendu = ANIMATIONS.map((a) => `('${a.nom}', ${a.images})`).join(', ');
    const rendu = lire('outils/blender/personnage.py').toString();
    const montage = lire('outils/blender/assembler.py').toString();
    assert.ok(rendu.includes(`ANIMATIONS = (${attendu})`), 'personnage.py');
    assert.ok(montage.includes(`PERSO_ANIMATIONS = (${attendu})`), 'assembler.py');
    assert.ok(rendu.includes(`LARGEUR, HAUTEUR, PIEDS = ${IMAGE.largeur}, ${IMAGE.hauteur}, ${IMAGE.pieds}`));
    assert.ok(montage.includes(`PERSO_L, PERSO_H, PERSO_PIEDS = ${IMAGE.largeur}, ${IMAGE.hauteur}, ${IMAGE.pieds}`));
    assert.ok(montage.includes(`PERSO_DIRECTIONS = (${DIRECTIONS.map((d) => `'${d}'`).join(', ')})`));
    const ordre = [...rendu.matchAll(/\('(se|so|ne|no)', -?\d+\)/g)].map((m) => m[1]);
    assert.deepEqual(ordre, [...DIRECTIONS], 'rangées rendues dans l\'ordre du jeu');
});

test('numéros des images : rangée de la direction, colonnes de l\'animation', () => {
    assert.deepEqual(images('repos', 'se'), [0, 1, 2, 3]);
    assert.deepEqual(images('marche', 'se'), [4, 5, 6, 7, 8, 9, 10, 11]);
    assert.deepEqual(images('interaction', 'so'), [22 + 12, 22 + 13, 22 + 14, 22 + 15]);
    assert.deepEqual(images('victoire', 'no'), [66 + 16, 66 + 17, 66 + 18, 66 + 19, 66 + 20, 66 + 21]);
    assert.throws(() => images('danse', 'se'), /inconnue/);
    assert.throws(() => images('repos', 'est'), /inconnue/);
});

test('mouvement réduit : une pose fixe par animation, pas de marche animée', () => {
    assert.deepEqual(images('repos', 'ne', true), [44]);
    assert.deepEqual(images('marche', 'ne', true), [44], 'la marche garde la pose de repos');
    assert.deepEqual(images('interaction', 'ne', true), [44 + 12 + 3]);
    assert.deepEqual(images('victoire', 'ne', true), [44 + 16 + 3]);
    for (const d of definitions(true)) assert.equal(d.images.length, 1, d.cle);
});

test('définitions pour le moteur : 4 animations × 4 directions, clés uniques, boucles', () => {
    const defs = definitions();
    assert.equal(defs.length, 16);
    assert.equal(new Set(defs.map((d) => d.cle)).size, 16);
    const parCle = Object.fromEntries(defs.map((d) => [d.cle, d]));
    assert.equal(parCle['marche-so'].repetition, -1);
    assert.equal(parCle['interaction-se'].repetition, 0, 'le geste est joué une fois');
    assert.equal(parCle['victoire-ne'].cadence, 8);
    assert.equal(defs.flatMap((d) => d.images).length, IMAGES_PAR_RANGEE * DIRECTIONS.length, 'toutes les images servent');
});

test('choix de l\'animation : victoire, puis geste à l\'arrêt, puis marche ou repos', () => {
    assert.equal(animationDe({ bouge: true, orient: 'ne' }), 'marche-ne');
    assert.equal(animationDe({ bouge: false, orient: 'no' }), 'repos-no');
    assert.equal(animationDe({ interaction: true, orient: 'se' }), 'interaction-se');
    assert.equal(animationDe({ interaction: true, bouge: true, orient: 'se' }), 'marche-se', 'se déplacer interrompt le geste');
    assert.equal(animationDe({ victoire: true, bouge: true, interaction: true, orient: 'so' }), 'victoire-so');
    assert.equal(animationDe({ orient: 'nord' }), 'repos-so', 'orientation inconnue : face au joueur');
    assert.equal(animationDe(), 'repos-so');
    assert.equal(cle('repos', 'se'), 'repos-se');
    assert.equal(DUREE_INTERACTION, 450);
});
