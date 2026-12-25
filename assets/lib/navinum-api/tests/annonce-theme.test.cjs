/**
 * Zone d'annonce des lecteurs d'écran, ajoutée à la fin de la page : elle n'allonge pas un jeu qui occupe tout l'écran.
 * jsdom ne calcule pas la mise en page : on vérifie la règle du thème qui la sort du flux.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

test('zone d’annonce en fin de page : fixée en haut, sans allonger la page', () => {
    const css = readFileSync(path.join(__dirname, '../../../../public/theme/navinum.css'), 'utf8');
    const { window } = new JSDOM(`<style>${css}</style><main style="height:100vh"></main><div class="nv-lecteur"></div>`);
    const style = window.getComputedStyle(window.document.querySelector('body > .nv-lecteur'));
    assert.deepEqual([style.position, style.top], ['fixed', '0px']);
});
