// Sortie pendant le jeu (#532) : avant, on ne quittait qu'à l'écran de fin (« Rejouer ») et une partie solo se
// reprenait sans fin. Les outils du jeu ont un bouton « Quitter la partie » (départ voulu : plus de reprise), qui
// ramène à l'entrée (créer, rejoindre, jouer seul) ; l'affichage se vérifie au navigateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');

test('outils du jeu : un bouton « Quitter la partie » pendant le jeu', () => {
    const outils = app.match(/<div className="sd-outils"[\s\S]*?<\/div>/)?.[0] ?? '';
    assert.match(outils, /<button[^\n]*partie\.quitter\(\)[^\n]*aria-label="Quitter la partie"/);
    assert.match(app, /quitter: <>/, 'son icône');
});

test('fin de partie : le résultat seul, sans les images, les outils ni la liste des trouvailles', () => {
    const fin = app.match(/if \(termine\) \{\s*return \(([\s\S]*?)<\/main>/)?.[1] ?? '';
    assert.match(fin, /<Fin /);
    assert.doesNotMatch(fin, /<Scene|sd-outils|sd-hud/);
    assert.doesNotMatch(app, /Ce que tu as découvert/);
});
