import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMPTEURS, DUREE_GAIN_DEFAUT, dureeCss, gainsDuScore, nomDuCarnet } from '../src/logique/score.js';

const etat = (objets, monuments, missions) => ({ objets: { faites: objets, total: 6 }, monuments: { faites: monuments, total: 4 }, missions: { faites: missions, total: 2 } });

test('compteurs du carnet (#780) : rien au premier affichage ni sans changement', () => {
    assert.deepEqual(gainsDuScore(null, etat(2, 1, 0)), []);
    assert.deepEqual(gainsDuScore(etat(2, 1, 0), etat(2, 1, 0)), []);
});

test('compteurs du carnet (#780) : celui qui augmente, texte lu ; les XP sont dans l’en-tête', () => {
    assert.deepEqual(COMPTEURS, ['objets', 'monuments', 'missions']);
    assert.deepEqual(gainsDuScore(etat(2, 1, 0), etat(3, 1, 1)), [
        { cle: 'objets', gain: 1, texte: '+1 objet : 3 sur 6' },
        { cle: 'missions', gain: 1, texte: '+1 mission : 1 sur 2' },
    ]);
    assert.deepEqual(gainsDuScore(etat(0, 1, 0), etat(0, 3, 0)), [{ cle: 'monuments', gain: 2, texte: '+2 monuments : 3 sur 4' }]);
});

test('compteurs du carnet : une baisse ou un autre total (autre destination) ne compte pas', () => {
    assert.deepEqual(gainsDuScore(etat(3, 1, 1), etat(1, 1, 0)), []);
    assert.deepEqual(gainsDuScore(etat(1, 1, 0), { ...etat(2, 1, 0), objets: { faites: 2, total: 9 } }), []);
});

test('nom lu du carnet (#780) : tous ses compteurs, au singulier et au pluriel, sans ceux qui n’ont rien à compter', () => {
    const c = (objets, monuments, missions) => ({ objets, monuments, missions });
    const n = (faites, total) => ({ faites, total });
    assert.equal(nomDuCarnet(c(n(1, 3), n(1, 3), n(0, 2))), 'Carnet : 1 objet sur 3, 1 monument sur 3, 0 mission sur 2');
    assert.equal(nomDuCarnet(c(n(3, 3), n(2, 3), n(2, 2))), 'Carnet : 3 objets sur 3, 2 monuments sur 3, 2 missions sur 2');
    assert.equal(nomDuCarnet(c(n(0, 0), n(1, 3), n(0, 0))), 'Carnet : 1 monument sur 3');
    assert.equal(nomDuCarnet(c(n(0, 0), n(0, 0), n(0, 0))), 'Carnet');
    assert.equal(nomDuCarnet(null), 'Carnet');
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

test('compteur sans rien à compter : caché, son filet avec lui ; mouvements réduits : il ne grandit pas', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    assert.match(css, /\.wt-score__compteur\[hidden\] \{ display: none; \}/);
    assert.doesNotMatch(css, /\.wt-score__compteur[^{]*::before/);
    assert.match(css, /\.wt-jeu--reduit \.wt-score__compteur--gagne \{ animation: none; \}/);
    assert.match(css, /prefers-reduced-motion: reduce\) \{[^@]*\.wt-score__compteur--gagne \{ animation: none; \}/);
});
