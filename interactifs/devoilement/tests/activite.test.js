// Écran du musée (#638) : avant, « Toujours là ? » s'affichait devant un joueur éliminé qui regarde la fin de la manche.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rappelerActivite, regardeLaManche } from '../src/logique/activite.js';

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

test('éliminé après avoir joué : il regarde ; joueur parti, pause ou manche finie : non', () => {
    const vu = { elimine: true, fini: null, pause: false, aJoue: true };
    assert.equal(regardeLaManche(vu), true);
    assert.equal(regardeLaManche({ ...vu, elimine: false }), false, 'encore en jeu : ses actions comptent');
    assert.equal(regardeLaManche({ ...vu, aJoue: false }), false, 'personne devant l\'écran depuis le début de la manche');
    assert.equal(regardeLaManche({ ...vu, pause: true }), false);
    assert.equal(regardeLaManche({ ...vu, fini: 'temps' }), false);
});

test('boucle de jeu : suivi à chaque image, « a joué » remis à zéro à chaque manche', () => {
    const main = source('main.js');
    assert.match(main, /rappelerActivite\(\(\) => api\.poste\.signalerActivite\(\)\)/);
    assert.match(main, /activite\(regardeLaManche\(\{ elimine: moi\(\)\.elimine, fini: etat\.fini, pause: jeu\.pause, aJoue \}\), maintenant\)/);
    const boucle = main.match(/function demarrerBoucle\(\) \{[\s\S]*?\n\}/)?.[0] ?? '';
    assert.match(boucle, /let aJoue = false;/);
    assert.match(boucle, /if \(direction\) aJoue = true;/);
});
