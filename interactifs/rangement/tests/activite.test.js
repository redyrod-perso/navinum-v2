// Écran du musée (#638) : avant, « Toujours là ? » s'affichait pendant la pause de 30 s entre deux entrepôts, sur un écran réglé à
// moins de 30 s.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rappelerActivite } from '../src/logique/activite.js';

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

test('battement : compte à rebours avant un entrepôt seulement, jamais pendant le jeu ni après la fin', () => {
    const tic = source('jeu/partie.js').match(/function tic\(\) \{[\s\S]*?\n\}/)?.[0] ?? '';
    assert.match(tic, /activite\(Boolean\(p && !p\.fin && !finiParLeServeur\(\) && maintenant\(\) < p\.debut\), performance\.now\(\)\)/);
    assert.match(source('jeu/partie.js'), /rappelerActivite\(\(\) => api\.poste\.signalerActivite\(\)\)/);
});
