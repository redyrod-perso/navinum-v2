/* Les blocs de l'écran pendant le tour d'arrivée (#828) : src/logique/tour-ecran.js, src/ecrans/exploration.js, src/styles.css. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creerTour } from '../src/logique/drone.js';
import { ecranDuTour } from '../src/logique/tour-ecran.js';
import './faux-dom-images.js';

const lire = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');

/** Le vrai tour (drone.js), image par image ; `a(t)` : { geste, panneau, reduit }. Rend les moments où l'écran change. */
function arrivee(a = () => ({})) {
    const [tour, ecran] = [creerTour(), ecranDuTour()];
    const moments = [];
    let fini = false;
    let avant = null;
    for (let t = 0; t < 20; t += 1 / 30) {
        const { geste = false, panneau = false, reduit = false } = a(t);
        if (!fini) fini = tour.pas({ dt: 1 / 30, libre: !panneau, geste, reduit }).fini;
        const e = ecran.pas({ tour: !fini, geste, panneau });
        if (e.cache !== avant) moments.push({ t, ...e });
        avant = e.cache;
    }
    return moments;
}

test('cachés pendant tout le tour, puis en fondu', () => {
    const [debut, fin, ...reste] = arrivee();
    assert.deepEqual([debut.cache, fin.cache, fin.fondu, reste.length], [true, false, true, 0]);
    assert.ok(fin.t > 12, `${fin.t} s`);
});

test('un geste passe le tour : là aussitôt, sans fondu, avant même que la caméra soit revenue', () => {
    const [, fin, ...reste] = arrivee((t) => ({ geste: t >= 3 && t < 3.05 }));
    assert.ok(Math.abs(fin.t - 3) < 0.05, `${fin.t} s`);
    assert.deepEqual([fin.fondu, fin.geste, reste.length], [false, true, 0]);
    const [, panneau] = arrivee((t) => ({ panneau: t >= 5 }));
    assert.ok(Math.abs(panneau.t - 5) < 0.05, 'un panneau ouvert aussi');
});

test('un panneau ouvert à l’arrivée : le tour attend, puis les cache quand même', () => {
    const [debut, fin] = arrivee((t) => ({ panneau: t < 2 }));
    assert.ok(debut.cache && fin.t > 14 && fin.fondu);
});

test('ni tour (reprise), ni mouvements : là tout de suite, sans fondu', () => {
    const ecran = ecranDuTour();
    for (let i = 0; i < 5; i++) assert.deepEqual(ecran.pas({ tour: false }), { cache: false, fondu: false, geste: false });
    assert.deepEqual(arrivee(() => ({ reduit: true })).map((m) => [m.cache, m.fondu]), [[false, false]]);
});

test('à l’écran : cachés, ils ne prennent ni le doigt ni le focus ; le titre et les annonces restent ; opacité seule', async () => {
    globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
    const { ecranExploration } = await import('../src/ecrans/exploration.js');
    const { racine, tour } = ecranExploration({}, { titre: 'Bordeaux', scene: { texte: 'Une ville' } });
    tour({ cache: true, fondu: false });
    assert.match(racine.className, /wt-jeu--tour/);
    tour({ cache: false, fondu: true });
    assert.match(racine.className, /wt-jeu--fondu/);
    assert.doesNotMatch(racine.className, /wt-jeu--tour/);
    tour({ cache: false, fondu: false });
    assert.match(racine.className, /wt-jeu--fondu/, 'le fondu va au bout');
    // Le toucher qui passe le tour n'appuie pas sur le bouton revenu dessous
    tour({ cache: false, fondu: false, geste: true });
    assert.match(racine.className, /wt-jeu--geste/);
    const css = lire('../src/styles.css');
    assert.match(css, /\.wt-jeu--geste [^{]*\{ pointer-events: none !important; \}/);
    const regle = /\n(\.wt-jeu--tour [^{]*)\{([^}]*)\}/.exec(css);
    assert.match(regle[1], /:not\(\.wt-scene, \.wt-hud, \.sr-only\)/, 'les annonces des lecteurs d’écran restent lues');
    assert.match(regle[1], /:not\(\.wt-titre\)/);
    assert.equal(regle[2].trim(), 'visibility: hidden;');
    assert.equal(/@keyframes wt-blocs \{([^\n]*)\}/.exec(css)[1].trim(), 'from { opacity: 0; }');
    assert.match(css, /\.wt-jeu--reduit\.wt-jeu--fondu [^{]*\{ animation: none; \}/);
    const main = lire('../src/main.js');
    assert.match(main, /surGeste: \(\) => \{ if \(!panneauOuvert\(\)\) passerLeTour\(\); \}/);
    assert.match(main, /&& !jeu\.monde\.tour && !jeu\.ecran\.bulle\?\.visible, maintenant/, 'une carte d’avis ne passe pas pendant qu’elle est cachée');
});
