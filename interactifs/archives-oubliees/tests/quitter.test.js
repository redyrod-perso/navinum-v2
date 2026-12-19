// Sortie pendant le jeu (#532) : avant, on ne quittait la salle qu'à la fin (« Revenir à l'accueil »). Les actions de
// la salle ont un bouton « Quitter la partie » qui quitte la partie (départ voulu : plus de reprise) et revient à
// l'accueil ; l'affichage se vérifie au navigateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

test('salle : un bouton « Quitter la partie » pendant le jeu, qui quitte la partie', () => {
    assert.match(source('ecrans/salle.js'), /el\('div', \{ class: 'ao-actions' \}[\s\S]*?'aria-label': 'Quitter la partie'[^\n]*onclick: quitterSalle/);
    const quitter = source('jeu/partie.js').match(/export async function quitterSalle\(\) \{[\s\S]*?\n\}/)?.[0] ?? '';
    assert.match(quitter, /etat\.partie\.quitter\(\)/);
    assert.match(quitter, /ecranAccueil\(\)/);
});
