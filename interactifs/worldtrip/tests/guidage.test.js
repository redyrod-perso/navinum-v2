/* Le guide par le vrai chemin (#779) : src/logique/guidage.js. Dans les vraies villes : guidage-villes.test.js. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VITESSE_COURSE } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { GUIDAGE, PAROLES, suiviChemin, suiviParoles } from '../src/logique/guidage.js';
import { angleVers, distance } from '../src/logique/proximite.js';
import { BASSIN, BUT, boite, limites, objectif, promenade } from './aide-guidage.js';
import { lire } from './aide-parcours.js';

test('la flèche vise le prochain point du chemin et les mètres sont ceux qui restent à marcher, pas le but à travers l’eau', () => {
    let premier = null;
    let avant = Infinity;
    const { p } = promenade({
        depart: { x: -30, z: 0 },
        image({ guide }) {
            premier ??= guide;
            assert.equal(guide.etat, 'chemin');
            assert.ok(guide.metres <= avant + 1e-6, 'suivre le chemin rapproche toujours');
            avant = guide.metres;
        },
    });
    assert.ok(premier.metres > 150 && premier.metres < 180, `${premier.metres} m`);
    assert.ok(premier.prochain.z > 55, 'vers le bout du bassin');
    assert.ok(distance(p, BUT) <= 2.5);
});

test('ce que dit Lou en faisant le tour : c’est le bon chemin, on approche, on y est presque, c’est ici ; une fois chacune', () => {
    const { dites } = promenade({ depart: { x: -30, z: 0 } });
    assert.deepEqual(dites.map((d) => d.situation), ['contourner', 'approche', 'presque', 'devant']);
    assert.ok(dites[1].metres < PAROLES.approche && dites[2].metres < PAROLES.presque);
});

test('vraiment le mauvais chemin : « on s’éloigne », une seule fois ; jamais à moins de 60 m, ni pendant un panneau', () => {
    const dos = (t, g, p) => angleVers(p, g.prochain) + Math.PI;
    assert.deepEqual(promenade({ depart: { x: -30, z: 0 }, diriger: dos, duree: 40000 }).dites.map((d) => d.situation), ['detour']);
    const { dites } = promenade({ depart: { x: 0, z: 0 }, cible: { ...BUT, x: 0, z: 20 }, obstacles: indexer([]), diriger: dos, duree: 8000 });
    assert.deepEqual(dites, [], 'de 20 à 57 m');
    const paroles = suiviParoles();
    const guide = (metres) => ({ etat: 'chemin', depart: 1, cherche: false, metres });
    const pas = (metres, plus) => paroles.pas({ position: { x: -metres, z: 0 }, objectif: { cle: 'a', cible: { ...BUT, x: 0 } }, guide: guide(metres), ...plus });
    assert.equal(pas(100), null);
    assert.equal(pas(140, { occupe: true }), null);
    assert.equal(pas(141), null, 'on compte depuis la fermeture du panneau');
    assert.equal(pas(175), 'detour');
    assert.equal(paroles.pas({ position: { x: -300, z: 0 }, objectif, guide: { ...guide(300), etat: 'sans' } }), null, 'sans chemin, rien sur la distance');
});

test('un but tout près dès le début : ni « on approche », ni « c’est ici » d’emblée', () => {
    const o = { cle: 'b', cible: BUT };
    const paroles = suiviParoles();
    assert.equal(paroles.pas({ position: { x: 29, z: 0 }, objectif: o, guide: { etat: 'chemin', metres: 1 } }), null);
    const { dites } = promenade({ depart: { x: 30, z: 40 } });
    assert.deepEqual(dites.map((d) => d.situation), ['presque', 'devant']);
});

test('recalcul seulement quand il le faut : ni à chaque image, ni en suivant le chemin ; le dernier chemin reste en attendant', () => {
    const calculs = (options) => {
        let n = 0;
        let avant = false;
        promenade({ depart: { x: -30, z: 0 }, ...options, image: ({ guide }) => { if (guide.cherche && !avant) n += 1; avant = guide.cherche; if (guide.t > 5000) assert.equal(guide.etat, 'chemin'); } });
        return n;
    };
    assert.equal(calculs({ calcul: 0 }), 1);
    const perdu = calculs({ calcul: 0, diriger: (t, g, p) => angleVers(p, g.prochain) + Math.PI, duree: 30000 });
    assert.ok(perdu >= 2 && perdu <= 2 + (30 * VITESSE_COURSE) / GUIDAGE.recul, `${perdu} calculs en 30 s`);
});

test('parti de l’autre côté : le chemin est refait par là, sans repasser par l’ancien', () => {
    const deuxCotes = indexer([boite(-20, -60, 20, 50)]);
    let fin = null;
    promenade({ depart: { x: -30, z: 0 }, obstacles: deuxCotes, diriger: (t, g, p) => (p.z > -58 ? Math.PI : null), duree: 25000, image: ({ guide }) => { fin = guide; } });
    assert.ok(fin.prochain.z < -55, 'par le sud');
});

test('but ou scène changés, saut, aucun chemin', () => {
    const chemin = suiviChemin();
    const base = { obstacles: BASSIN, limites, calcul: Infinity };
    const a = chemin.pas({ ...base, position: { x: -30, z: 0 }, cible: BUT, maintenant: 0 });
    assert.equal(chemin.pas({ ...base, position: { x: -30, z: 0 }, cible: null, maintenant: 10 }), null);
    const b = chemin.pas({ ...base, position: { x: -30, z: 0 }, cible: BUT, maintenant: 20 });
    assert.notEqual(a.depart, b.depart);
    const c = chemin.pas({ ...base, position: { x: 30, z: 50 }, cible: BUT, maintenant: 40 });
    assert.ok(c.depart !== b.depart && c.metres < 51, 'voyage rapide');
    // Un quartier s'ouvre : le chemin est refait
    const ferme = suiviChemin();
    const enclos = indexer([boite(-6, -6, 6, -5), boite(-6, 5, 6, 6), boite(-6, -6, -5, 6), boite(5, -6, 6, 6)]);
    let g = ferme.pas({ ...base, obstacles: enclos, position: { x: 0, z: 0 }, cible: BUT, maintenant: 0 });
    for (let t = 20; g.etat === 'attente'; t += 20) g = ferme.pas({ ...base, obstacles: enclos, position: { x: 0, z: 0 }, cible: BUT, maintenant: t });
    assert.deepEqual([g.etat, g.prochain.x, g.prochain.z, g.metres], ['sans', 30, 0, 30], 'à vol d’oiseau');
    g = ferme.pas({ ...base, obstacles: indexer([]), position: { x: 0, z: 0 }, cible: BUT, maintenant: 500 });
    assert.equal(g.etat, 'chemin');
});

test('premier calcul : on patiente un court instant, pas plus', () => {
    const chemin = suiviChemin();
    const pas = (maintenant) => chemin.pas({ position: { x: -30, z: 0 }, cible: BUT, obstacles: BASSIN, limites, maintenant, calcul: 0 });
    assert.deepEqual([pas(0).etat, pas(10).patiente], ['attente', true]);
    assert.equal(pas(GUIDAGE.patience + 10).patiente, false);
});

test('branchements : une seule source pour la boussole, les chevrons et Lou', () => {
    const main = lire('../src/main.js');
    assert.match(main, /jeu\.guidage = jeu\.chemin\.pas\(/);
    assert.match(main, /guide: jeu\.guidage,\s*\}\)\);/, 'chevrons');
    assert.match(main, /paroles\.pas\(\{[^}]*guide: jeu\.guidage/, 'Lou');
    assert.doesNotMatch(main, /veilleDetour|coteOuAller/);
    const [css, bloc] = [lire('../src/styles.css'), lire('../src/ecrans/a-faire.js')];
    // Le chevron du bloc « À faire » est un vrai bouton : le toucher n'atteint plus la scène
    const bascule = css.match(/^\.wt-mission__bascule \{([^}]*)\}/m)[1];
    assert.ok(/pointer-events: auto/.test(bascule) && /width: 44px;\s*height: 44px/.test(bascule));
    assert.match(bloc, /el\('button', \{ \.\.\.commande, class: 'wt-mission__bascule'/);
    assert.match(bloc, /for \(const b of \[ligne, chevron\]\) b\.setAttribute\('aria-expanded'/);
    for (const mouvements of ['.wt-jeu--reduit', '@media (prefers-reduced-motion: reduce) {']) assert.ok(css.includes(`${mouvements} .wt-direction .wt-icone { animation: none; }`));
});
