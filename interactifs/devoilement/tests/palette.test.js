// Palette d'ambiance du plateau (#319) : rôles complets, dérivation du thème, contrastes des palettes fixes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COULEURS_JOUEURS, NOMS_PALETTES, PALETTES, ROLES, contraste, couleursJoueurs, ecartCouleurs, hexEnRgb, melange, paletteAmbiance } from '../src/affichage/palette.js';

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

test('couleurs des joueurs (#333) : loin du voile, des bords, de la mèche, des ennemis et des objets, et entre elles', () => {
    assert.deepEqual(Object.keys(COULEURS_JOUEURS).sort(), [...NOMS_PALETTES].sort(), 'une liste par palette');
    for (const nom of NOMS_PALETTES) {
        const palette = paletteAmbiance(nom, {});
        const joueurs = couleursJoueurs(nom);
        assert.equal(joueurs.length, 6, nom);
        joueurs.forEach((couleur, k) => {
            const rgb = hexEnRgb(couleur);
            assert.ok(rgb, `${nom} joueur ${k + 1} : couleur hexadécimale`);
            for (const role of ['voile', 'bord', 'trace', 'meche', 'rodeur', 'gardien', 'traqueur', 'bonus', 'piege']) {
                const ecart = ecartCouleurs(rgb, hexEnRgb(palette[role]));
                assert.ok(ecart >= 35, `${nom} joueur ${k + 1} (${couleur}) trop proche de ${role} (${palette[role]}) : ΔE ${ecart.toFixed(1)}`);
            }
            assert.ok(contraste(rgb, hexEnRgb(palette.sombre)) >= 3, `${nom} joueur ${k + 1} : se détache du contour sombre`);
            joueurs.slice(k + 1).forEach((autre, i) => {
                const ecart = ecartCouleurs(rgb, hexEnRgb(autre));
                assert.ok(ecart >= 25, `${nom} : joueurs ${k + 1} et ${k + 2 + i} trop proches (ΔE ${ecart.toFixed(1)})`);
            });
        });
    }
    assert.deepEqual(couleursJoueurs('inconnue'), couleursJoueurs('theme'));
});

/** Variables du thème Navinum (public/theme/navinum.css), variante nuit (par défaut) ou sable, en camelCase. */
function variablesDuTheme(variante) {
    const css = readFileSync(new URL('../../../public/theme/navinum.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const selecteurs = variante === 'sable' ? [':root', '[data-nv-theme="sable"]'] : [':root'];
    const brutes = {};
    for (const [, selecteur, corps] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
        if (!selecteurs.includes(selecteur.trim())) continue;
        for (const [, nom, valeur] of corps.matchAll(/--nv-([a-z0-9-]+)\s*:\s*([^;]+);/g)) brutes[nom] = valeur.trim();
    }
    const resoudre = (v) => {
        const m = /^var\(--nv-([a-z0-9-]+)\)$/.exec(v ?? '');
        return m ? resoudre(brutes[m[1]]) : v;
    };
    return Object.fromEntries(Object.keys(brutes).map((nom) => [nom.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase()), resoudre(brutes[nom])]));
}

test('palette theme : couleurs des joueurs prises dans le thème Navinum (--nv-joueur-*), secours sinon', () => {
    const variables = { joueur1: '#111111', joueur3: '#333333', joueur4: '' };
    const joueurs = couleursJoueurs('theme', variables);
    assert.equal(joueurs[0], '#111111');
    assert.equal(joueurs[2], '#333333');
    assert.equal(joueurs[1], COULEURS_JOUEURS.theme[1], 'variable absente : secours');
    assert.equal(joueurs[3], COULEURS_JOUEURS.theme[3], 'variable vide : secours');
    assert.deepEqual(couleursJoueurs('nuit', variables), COULEURS_JOUEURS.nuit, 'palettes fixes : leurs propres couleurs');
    assert.deepEqual(couleursJoueurs('inconnue', variables), joueurs);

    // Avec le vrai thème (variantes nuit et sable) : les couleurs des joueurs restent loin des pièces du plateau
    for (const variante of ['nuit', 'sable']) {
        const theme = variablesDuTheme(variante);
        assert.ok(hexEnRgb(theme.joueur1) && hexEnRgb(theme.fond), `${variante} : variables lues`);
        const palette = paletteAmbiance('theme', theme);
        const couleurs = couleursJoueurs('theme', theme);
        assert.deepEqual(couleurs, [1, 2, 3, 4, 5, 6].map((k) => theme[`joueur${k}`]), `${variante} : couleurs du thème`);
        couleurs.forEach((couleur, k) => {
            const rgb = hexEnRgb(couleur);
            for (const role of ['voile', 'bord', 'trace', 'meche', 'rodeur', 'gardien', 'traqueur', 'bonus', 'piege']) {
                const ecart = ecartCouleurs(rgb, hexEnRgb(palette[role]));
                assert.ok(ecart >= 30, `${variante} joueur ${k + 1} (${couleur}) trop proche de ${role} (${palette[role]}) : ΔE ${ecart.toFixed(1)}`);
            }
            assert.ok(contraste(rgb, hexEnRgb(palette.sombre)) >= 3, `${variante} joueur ${k + 1} : se détache du contour sombre`);
        });
    }
});

test('outils de couleur', () => {
    assert.equal(ecartCouleurs([10, 20, 30], [10, 20, 30]), 0);
    assert.equal(Math.round(ecartCouleurs([0, 0, 0], [255, 255, 255])), 100, 'noir / blanc : ΔE 100');
    assert.deepEqual(hexEnRgb('#fff'), [255, 255, 255]);
    assert.deepEqual(hexEnRgb('#0a0B0c'), [10, 11, 12]);
    assert.equal(hexEnRgb('rgb(1, 2, 3)'), null);
    assert.equal(Math.round(contraste([0, 0, 0], [255, 255, 255])), 21);
    assert.equal(contraste([10, 10, 10], [10, 10, 10]), 1);
    assert.equal(melange([0, 0, 0], [255, 255, 255], 0.5), 'rgb(128, 128, 128)');
});
