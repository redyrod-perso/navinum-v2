/*
 * WorldTrip sur un vrai téléphone (#765) : à l'entrée, le HUD est entier sous l'en-tête même si la page est restée défilée (Safari) ;
 * sans pincer, la distance de la caméra se règle dans le menu.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './faux-dom-images.js';

const { ouvrirMenu } = await import('../src/ecrans/menu.js');
const { OPTIONS_PAR_DEFAUT } = await import('../src/logique/carnet.js');
const lire = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');

test('la ville est fixe, comme l’en-tête : un défilement gardé par le navigateur ne cache pas le haut du HUD', () => {
    const css = lire('../src/styles.css');
    assert.match(css, /^\.wt-jeu \{ position: fixed; top: 0;/m);
    // Sur iPhone, 100vh (thème) dépasse la partie visible : la page défilerait encore
    assert.match(css, /body:has\([^{]*\.wt-jeu[^{]*\{ overflow: hidden; min-height: 0; \}/);
});

test('à l’entrée, la page est remise en haut, aussi en mouvements réduits', () => {
    const main = lire('../src/main.js');
    const corps = main.slice(main.indexOf('async function ouvrirLaVille('), main.indexOf('function entrer(exploration'));
    const [entre, haut, sortie] = ['entrer(exploration, monde, place)', 'window.scrollTo({ top: 0', 'mouvementsReduits('].map((m) => corps.indexOf(m));
    assert.ok(entre > 0 && entre < haut && haut < sortie);
});

test('menu : « Distance de la caméra » sur un écran tactile seulement', () => {
    const curseurs = (recul) => {
        const { racine } = ouvrirMenu(OPTIONS_PAR_DEFAUT, { surChanger() {}, surFermer() {}, recul });
        return racine.querySelectorAll('input').filter((e) => e.getAttribute('type') === 'range');
    };
    assert.equal(curseurs(null).length, 1, 'ordinateur : la vitesse seule');
    const regles = [];
    const [distance] = curseurs({ part: () => 0.29, regler: (p) => regles.push(p) });
    assert.deepEqual([distance.getAttribute('value'), distance.getAttribute('aria-valuetext')], ['3', '3 sur 10']);
    distance.value = '10';
    distance.ecoutes.input({ target: distance });
    assert.deepEqual(regles, [1]);
    assert.equal(distance.getAttribute('aria-valuetext'), '10 sur 10');
});
