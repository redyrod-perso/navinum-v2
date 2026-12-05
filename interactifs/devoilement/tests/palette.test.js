// Palette d'ambiance du plateau (#319) : rôles complets, dérivation du thème, contrastes des palettes fixes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOMS_PALETTES, PALETTES, ROLES, contraste, hexEnRgb, melange, paletteAmbiance } from '../src/affichage/palette.js';

test('chaque palette donne une couleur à chaque rôle', () => {
    assert.deepEqual(NOMS_PALETTES, ['theme', 'parchemin', 'nuit'], 'theme en premier : la palette par défaut');
    for (const nom of NOMS_PALETTES) {
        const palette = paletteAmbiance(nom, {});
        assert.deepEqual(Object.keys(palette).sort(), [...ROLES].sort(), nom);
        for (const role of ROLES) assert.ok(palette[role], `${nom}.${role}`);
    }
});

test('palette theme : dérivée des variables du thème Navinum, secours sans thème, nom inconnu = theme', () => {
    const variables = { fond: '#000000', surface: '#111111', texte: '#ffffff', accent: '#ff0000', progression: '#00ff00', recompense: '#ffff00', erreur: '#ff00ff' };
    const p = paletteAmbiance('theme', variables);
    assert.equal(p.voile, '#111111');
    assert.equal(p.sombre, '#000000');
    assert.equal(p.clair, '#ffffff');
    assert.equal(p.trace, '#ff0000');
    assert.equal(p.bord, '#00ff00');
    assert.equal(p.gardien, '#ffff00');
    assert.equal(p.rodeur, '#ff00ff');
    assert.ok(hexEnRgb(paletteAmbiance('theme', {}).voile), 'secours : thème absent');
    assert.equal(paletteAmbiance('theme', { surface: '' }).voile, paletteAmbiance('theme', {}).voile, 'variable vide ignorée');
    assert.deepEqual(paletteAmbiance('inconnue', variables), p);
    const copie = paletteAmbiance('nuit');
    copie.voile = 'x';
    assert.notEqual(PALETTES.nuit.voile, 'x', 'les palettes fixes ne sont pas modifiables par un appelant');
});

test('palettes fixes : contour sombre/clair net, chaque pièce se détache de son contour sombre', () => {
    for (const [nom, palette] of Object.entries(PALETTES)) {
        const rgb = Object.fromEntries(Object.entries(palette).map(([role, c]) => [role, hexEnRgb(c)]));
        assert.ok(contraste(rgb.sombre, rgb.clair) >= 7, `${nom} : sombre / clair`);
        for (const role of ['rodeur', 'gardien', 'traqueur', 'bonus', 'piege', 'trace', 'bord', 'meche']) {
            const avecSombre = contraste(rgb[role], rgb.sombre);
            const avecClair = contraste(rgb[role], rgb.clair);
            assert.ok(Math.max(avecSombre, avecClair) >= 3, `${nom}.${role} : se détache d'un des deux contours`);
        }
    }
});

test('outils de couleur', () => {
    assert.deepEqual(hexEnRgb('#fff'), [255, 255, 255]);
    assert.deepEqual(hexEnRgb('#0a0B0c'), [10, 11, 12]);
    assert.equal(hexEnRgb('rgb(1, 2, 3)'), null);
    assert.equal(Math.round(contraste([0, 0, 0], [255, 255, 255])), 21);
    assert.equal(contraste([10, 10, 10], [10, 10, 10]), 1);
    assert.equal(melange([0, 0, 0], [255, 255, 255], 0.5), 'rgb(128, 128, 128)');
});
