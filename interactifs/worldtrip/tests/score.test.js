import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DUREE_GAIN_DEFAUT, dureeCss, gainsDuScore } from '../src/logique/score.js';

const etat = (objets, xp, monuments) => ({ objets: { faites: objets, total: 6 }, xp, monuments: { faites: monuments, total: 4 } });

test('capsule du HUD (#513) : rien au premier affichage ni sans changement', () => {
    assert.deepEqual(gainsDuScore(null, etat(2, 40, 1)), []);
    assert.deepEqual(gainsDuScore(etat(2, 40, 1), etat(2, 40, 1)), []);
});

test('capsule du HUD (#513) : « +1 » par compteur qui augmente, texte lu', () => {
    assert.deepEqual(gainsDuScore(etat(2, 40, 1), etat(3, 80, 1)), [
        { cle: 'objets', gain: 1, texte: '+1 objet : 3 sur 6' },
        { cle: 'xp', gain: 40, texte: '+40 XP : 80 au total' },
    ]);
    assert.deepEqual(gainsDuScore(etat(0, 0, 1), etat(0, 0, 3)), [{ cle: 'monuments', gain: 2, texte: '+2 monuments : 3 sur 4' }]);
});

test('capsule du HUD (#513) : une baisse ou un autre total (autre destination) ne compte pas', () => {
    assert.deepEqual(gainsDuScore(etat(3, 40, 1), etat(1, 40, 1)), []);
    assert.deepEqual(gainsDuScore(etat(1, 40, 1), { ...etat(2, 40, 1), objets: { faites: 2, total: 9 } }), []);
});

test('durée du gain (#525) : écrite une seule fois, dans styles.css, et lue par le JS', () => {
    assert.equal(dureeCss('600ms'), 600);
    assert.equal(dureeCss(' 0.6s'), 600);
    assert.equal(dureeCss(''), DUREE_GAIN_DEFAUT);
    assert.equal(dureeCss('n’importe quoi', 250), 250);
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    const decl = /--wt-duree-gain:\s*([^;]+);/.exec(css);
    assert.ok(decl, 'variable --wt-duree-gain déclarée');
    assert.equal(dureeCss(decl[1]), DUREE_GAIN_DEFAUT, 'la valeur de secours suit la feuille de style');
    assert.match(css, /animation: wt-gain var\(--wt-duree-gain\)/, 'l’animation lit la variable');
    const js = readFileSync(new URL('../src/ecrans/exploration.js', import.meta.url), 'utf8');
    assert.doesNotMatch(js, /DUREE_GAIN\b|, 600\)/, 'plus de durée en dur côté JS');
});

test('barre de progression (#525) : les segments à faire ont un liseré clair (visibles sur tout décor)', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    const regle = /\.wt-progression__segment \{([^}]*)\}/.exec(css)[1];
    assert.match(regle, /box-shadow: inset 0 0 0 1px color-mix\(in srgb, var\(--nv-/);
    assert.doesNotMatch(regle, /#[0-9a-f]{3,6}\b|rgba?\(/i, 'aucune couleur en dur');
});

test('capsule du HUD : pas de filet devant le premier compteur visible (ville sans objet à ramasser : il semblait coupé à gauche)', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    const filets = [...css.matchAll(/([^{}]*)\{[^{}]*border-left: 1px solid[^{}]*\}/g)].map(([, s]) => s.trim()).filter((s) => s.includes('.wt-score__compteur'));
    assert.deepEqual(filets.map((s) => s.split('\n').at(-1)), ['.wt-score__compteur:not([hidden]) ~ .wt-score__compteur::before'], 'un compteur caché ne compte pas');
});
