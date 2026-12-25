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

test('téléphone en paysage : « Quitter » hors de la partie des actions qui défile, donc jamais coupé (#622)', () => {
    // Dans la page : à côté des actions du jeu, pas dedans
    assert.match(source('ecrans/salle.js'), /el\('div', \{ class: 'ao-actions__jeu' \}, boutonIndices, signaux, voix\),[\s\S]{0,400}ao-quitter/);
    // Styles du téléphone en paysage : la colonne ne défile plus, les actions du jeu si ; « Quitter » en premier, 44 px
    const bloc = source('styles.css').split('@media ').find((b) => b.startsWith('(orientation: landscape) and (max-height: 500px)') && b.includes('.ao-quitter {')) ?? '';
    const regle = (selecteur) => bloc.slice(bloc.indexOf(`${selecteur} {`)).split('}')[0];
    assert.match(regle('.ao-actions'), /overflow: hidden/);
    assert.match(regle('.ao-actions__jeu'), /min-height: 0; overflow-y: auto/);
    assert.match(regle('.ao-actions > .ao-quitter'), /order: -1; flex: none; min-height: 44px/);
});
