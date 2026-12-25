/*
 * Fond de la carte (#622) : le plan est demandé avant les modèles 3D ; tant qu'il manque, « Chargement… » plutôt qu'un plan
 * vide.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { arrive } from './faux-dom-images.js';

const { miniCarte } = await import('../src/ecrans/carte.js');

test('mini-carte : « Chargement… » tant que le plan manque, rien s’il était déjà là ou s’il a échoué', async () => {
    const carte = { minX: 0, minZ: 0, maxX: 100, maxZ: 100, largeur: 100, hauteur: 100 };
    const mini = (url) => miniCarte(carte, url, {}).noeud;
    const premiere = mini('plan.webp');
    assert.equal(premiere.querySelector('.wt-carte__attente')?.textContent, 'Chargement…');
    await arrive('plan.webp', [2575, 3288]);
    assert.equal(premiere.querySelector('.wt-carte__attente'), null);
    assert.equal(mini('plan.webp').querySelector('.wt-carte__attente'), null, 'changement de niveau : le plan est déjà là');
    const seconde = mini('plan-perdu.webp');
    await arrive('plan-perdu.webp', null);
    assert.equal(seconde.querySelector('.wt-carte__attente'), null);
});

test('le plan de la destination est demandé avant le moteur 3D et les modèles', () => {
    const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
    const charger = main.slice(main.indexOf('async function chargerDestination()'));
    const demande = charger.indexOf('chargerImage(fond)');
    assert.ok(demande > 0 && demande < charger.indexOf("import('./scene/monde.js')"));
});
