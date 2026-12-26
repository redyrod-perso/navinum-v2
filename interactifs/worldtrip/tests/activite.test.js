// Écran du musée (#638) : avant, « Toujours là ? » s'affichait pendant un trajet en tramway (jusqu'à 138 s à
// Bordeaux).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rappelerActivite, seJoueSeul } from '../src/logique/activite.js';

const source = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

/** Délai le plus court réglable dans l'admin (src/Entity/Poste.php), en ms. */
const DELAI_MIN = 20000;

test('activité signalée pendant toute la séquence, plus souvent que le délai le plus court, et plus rien après', () => {
    const signaux = [];
    let t = 0;
    const activite = rappelerActivite(() => signaux.push(t));
    for (; t < 138000; t += 250) activite(true, t);
    assert.equal(signaux[0], 0, 'dès le début : du temps a pu passer avant');
    signaux.forEach((s, i) => assert.ok((signaux[i + 1] ?? 138000) - s <= DELAI_MIN / 2));
    const compte = signaux.length;
    for (; t < 300000; t += 250) activite(false, t);
    assert.equal(signaux.length, compte, 'séquence finie : l\'écran abandonné se libère');
    activite(true, t);
    assert.equal(signaux.length, compte + 1, 'séquence suivante : signalée tout de suite');
});

test('trajet à bord et marche automatique : le jeu avance seul, sauf panneau ouvert', () => {
    const libre = { traversee: null, enMarche: false, panneau: false };
    assert.equal(seJoueSeul(libre), false, 'le joueur se promène');
    assert.equal(seJoueSeul({ ...libre, traversee: 12 }), true);
    assert.equal(seJoueSeul({ ...libre, traversee: 0 }), true, 'au départ');
    assert.equal(seJoueSeul({ ...libre, traversee: -5 }), true, 'à bord, à quai, à plusieurs');
    assert.equal(seJoueSeul({ ...libre, enMarche: true }), true);
    assert.equal(seJoueSeul({ traversee: 12, enMarche: true, panneau: true }), false);
    assert.equal(seJoueSeul({ ...libre, panneau: true, sequence: true }), true, 'le photographe travaille, dans son propre panneau (#656)');
});

test('le jeu suit la séquence à chaque image, et le chargement du décor tant qu\'il avance', () => {
    const main = source('main.js');
    assert.match(main, /rappelerActivite\(\(\) => api\.poste\.signalerActivite\(\)\)/);
    const image = main.match(/function miseAJourInterface\(\) \{[\s\S]*?\n\}/)?.[0] ?? '';
    assert.match(image, /activite\(seJoueSeul\(\{ traversee: secondes, enMarche: jeu\.monde\.enMarche, panneau: panneauOuvert\(\), sequence: jeu\.sequence \}\), performance\.now\(\)\)/);
    assert.match(main, /onProgres: \(f\) => \{\s*activite\(true, performance\.now\(\)\);/);
    assert.match(source('scene/monde.js'), /get enMarche\(\) \{ return trajet !== null; \}/);
});
