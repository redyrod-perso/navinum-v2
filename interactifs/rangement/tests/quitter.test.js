// Sortie pendant le jeu (#532) : avant, on ne quittait qu'à l'écran de fin (« Quitter l'équipe ») et une partie solo
// se reprenait sans fin. Les outils du jeu ont un bouton « Quitter la partie », qui quitte la partie (départ voulu :
// plus de reprise) ; le retour au menu se vérifie au navigateur (tests/parties/specs/malle.spec.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

test('outils du jeu : un bouton « Quitter la partie » qui quitte la partie', () => {
    const outils = source('ecrans/jeu.js').match(/function outilsJeu\(p\) \{[\s\S]*?\n\}/)?.[0] ?? '';
    assert.match(outils, /'aria-label': 'Quitter la partie'[^\n]*onclick: quitterLaPartie/);
    const quitter = source('jeu/partie.js').match(/export async function quitterLaPartie\(\) \{[\s\S]*?\n\}/)?.[0] ?? '';
    assert.match(quitter, /etat\.partie\.quitter\(\)/, 'en ligne : départ voulu, la reprise est effacée');
    assert.match(quitter, /ecranAccueilHorsLigne\(\)/);
});
