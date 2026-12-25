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

test('fin de partie : le résultat par-dessus les images, qu’on peut revoir avec leurs repères', () => {
    const rendu = app.match(/<main className="sd-jeu"[\s\S]*?\n {8}<\/>/)?.[0] ?? '';
    const [plateau, fin] = rendu.split('</main>');
    assert.equal(plateau.match(/<Scene [^>]*trouvees=\{trouvees\}[^>]*desactive=\{termine\}/g)?.length, 2, 'images gardées, sans effet au toucher');
    assert.match(fin, /<Fin /);
    assert.match(app, /onClick=\{revoir\}[^\n]*Revoir les différences/);
    assert.match(plateau, /Voir mon résultat/);
    assert.match(app, /setTimeout\(\(\) => setVue\('bilan'\), PAUSE_AVANT_BILAN\)/, 'les images seules un instant');
    assert.doesNotMatch(app, /Ce que tu as découvert/);
});
