/*
 * Revenir dans une partie à plusieurs après avoir fermé la page (#842) : le menu donne le code et la façon de revenir ; « tu continues le
 * voyage seul » se voit même avec un panneau ouvert ou pendant un chargement.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './faux-dom-images.js';

const { ouvrirMenu } = await import('../src/ecrans/menu.js');
const { OPTIONS_PAR_DEFAUT } = await import('../src/logique/carnet.js');
const lire = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const main = lire('../src/main.js');
const texteDuMenu = (options) => ouvrirMenu(OPTIONS_PAR_DEFAUT, { surChanger() {}, surFermer() {}, ...options }).racine.textContent;

test('menu, à plusieurs seulement : le code et comment revenir, mot pour mot', () => {
    const phrase = 'Partie K7P2. Tu dois t’arrêter ? Rouvre le jeu sur le même appareil : ta place est gardée 2 heures tant qu’un coéquipier joue.';
    assert.ok(texteDuMenu({ codePartie: 'K7P2' }).includes(phrase));
    assert.doesNotMatch(texteDuMenu({}), /Rouvre le jeu/);
    // Seul (pas de code) ou sur un écran du musée : rien
    assert.match(main, /codePartie: plusieursPossible\(\) \? codeDuGroupe\(\) : null/);
    assert.match(main, /plusieursPossible = \(\) => jeu\.garde && !etatLocal\.config\.modeBorne && !appareilPartage\(\)/);
    assert.match(lire('../src/groupe.js'), /codeDuGroupe = \(\) => \(groupe\.actif \?/);
});

test('les deux heures promises sont celles du manifeste', () => {
    const { retour } = JSON.parse(lire('../public/navinum.json')).configSchema['x-navinum'];
    assert.equal(retour.equipe, 2 * 3600);
    assert.equal(retour.delai, 900, 'une partie vide se ferme toujours en 15 minutes');
});

test('partie arrêtée : le message se voit aussi avec un panneau ouvert, ou à l’arrivée après un chargement', () => {
    const fin = main.slice(main.indexOf('    fin: (message) => {'), main.indexOf('/** Titre de la mission en cours'));
    assert.match(fin, /if \(!jeu\.monde\) \{\s+jeu\.groupeFini = message;/);
    assert.match(fin, /if \(panneauOuvert\(\)\) \{\s+montrerAvis\(\{ titre: 'Voyage à plusieurs', detail: message \}\)/);
    assert.match(main, /if \(jeu\.groupeFini && !enGroupe\(\)\) montrerAvis\(\{ titre: 'Voyage à plusieurs', detail: jeu\.groupeFini \}\);\s+jeu\.groupeFini = null;/);
});
