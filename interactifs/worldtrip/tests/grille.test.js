import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RAYON, avancer, libre, obstaclesAuSol, touche } from '../src/logique/deplacement.js';
import { CASE, avecObstacle, indexer, obstaclesPres } from '../src/logique/grille.js';
import { reculLibre } from '../src/logique/camera.js';
import { RAYON_AUTOUR, autourDeMoi } from '../src/logique/proximite.js';
import { DETOUR, GRAND_DETOUR, chemin } from '../src/logique/trajet.js';

/** Générateur pseudo-aléatoire reproductible (les essais sont les mêmes à chaque lancement). */
function hasard(graine) {
    let s = graine;
    return () => {
        s = (s * 1664525 + 1013904223) % 4294967296;
        return s / 4294967296;
    };
}

/** 300 obstacles de toutes les sortes sur 200 m × 200 m (coordonnées négatives comprises), dont un grand bâtiment. */
function obstaclesMeles() {
    const h = hasard(42);
    const liste = [];
    for (let n = 0; n < 300; n++) {
        const x = -100 + h() * 200;
        const z = -100 + h() * 200;
        const t = 0.5 + h() * 12;
        if (n % 3 === 0) {
            liste.push({ nom: `boite-${n}`, min: [x, 0, z], max: [x + t, 3, z + t / 2] });
        } else if (n % 3 === 1) {
            liste.push({ nom: `cercle-${n}`, cercle: { x, z, r: t / 4 }, min: [x - t / 4, 0, z - t / 4], max: [x + t / 4, 4, z + t / 4] });
        } else {
            const polygone = [[x, z], [x + t, z + 1], [x + t / 2, z + t]];
            liste.push({ nom: `polygone-${n}`, polygone, min: [x, -1000, z], max: [x + t, 9, z + t] });
        }
    }
    liste.push({ nom: 'grand', polygone: [[-60, -60], [-20, -60], [-20, -30], [-60, -30]], min: [-60, -1000, -60], max: [-20, 12, -30] });
    return liste;
}

test('grille : chaque obstacle qui touche le cercle est parmi les obstacles voisins (cercles de toutes tailles)', () => {
    const tous = obstaclesMeles();
    const index = indexer(tous);
    const h = hasard(7);
    for (let n = 0; n < 5000; n++) {
        const x = -110 + h() * 220;
        const z = -110 + h() * 220;
        const rayon = n % 10 === 0 ? h() * 20 : RAYON;
        const pres = new Set(obstaclesPres(index, x, z, rayon));
        for (const o of tous) {
            if (touche(x, z, rayon, o)) assert.ok(pres.has(o), `${o.nom} manquant en ${x.toFixed(1)}, ${z.toFixed(1)}`);
        }
        assert.equal(libre(x, z, rayon, index), libre(x, z, rayon, tous));
    }
});

test('grille : peu d’obstacles testés à chaque pas, la mer (sans emprise) toujours comprise', () => {
    const relief = { x0: -100, z0: -100, pas: 10, nx: 21, nz: 21, altitudes: new Float64Array(21 * 21).fill(5) };
    const mer = { nom: 'mer', mer: relief };
    const index = indexer([...obstaclesMeles(), mer]);
    assert.equal(index.length, 302);
    assert.ok(obstaclesPres(index, 3, 3, RAYON).length < 20);
    assert.ok(obstaclesPres(index, 3, 3, RAYON).includes(mer));
    assert.ok(obstaclesPres(index, 500, 500, RAYON).includes(mer), 'loin de tout, la mer reste testée');
    // Liste copiée : la liste d'origine n'est pas touchée ; une liste filtrée perd la grille et rend tout (même résultat)
    assert.equal(Object.hasOwn(obstaclesMeles(), 'grille'), false);
    const filtree = obstaclesAuSol(index);
    assert.equal(filtree.grille, undefined);
    assert.equal(obstaclesPres(filtree, 3, 3, RAYON), filtree);
    // Un obstacle à cheval sur plusieurs cases est trouvé depuis chacune
    const grand = index.find((o) => o.nom === 'grand');
    for (const [x, z] of [[-59, -59], [-21, -31], [-40, -45]]) assert.ok(obstaclesPres(index, x, z, RAYON).includes(grand));
    assert.ok(CASE > RAYON * 4);
});

test('grille : le personnage s’arrête au même endroit, avec ou sans grille, et ne traverse pas un mur à cheval sur deux cases', () => {
    const tous = obstaclesMeles();
    const index = indexer(tous);
    const limites = { minX: -120, maxX: 120, minZ: -120, maxZ: 120 };
    const h = hasard(3);
    for (let n = 0; n < 200; n++) {
        const depart = { x: -100 + h() * 200, z: -100 + h() * 200 };
        if (!libre(depart.x, depart.z, RAYON, tous)) continue;
        const pas = { x: (h() - 0.5) * 6, z: (h() - 0.5) * 6 };
        assert.deepEqual(avancer(depart, pas, index, limites), avancer(depart, pas, tous, limites));
    }
    // Mur fin le long d'une limite de case (x = 2 × CASE)
    const mur = indexer([{ nom: 'mur', min: [2 * CASE - 0.05, 0, -50], max: [2 * CASE + 0.05, 3, 50] }]);
    const arrivee = avancer({ x: 2 * CASE - 3, z: 0 }, { x: 6, z: 0 }, mur, limites);
    assert.ok(arrivee.x < 2 * CASE - RAYON + 0.01, `${arrivee.x}`);
});

test('grille : la caméra est arrêtée par le même mur, avec ou sans grille', () => {
    const tous = obstaclesMeles();
    const index = indexer(tous);
    const h = hasard(11);
    for (let n = 0; n < 500; n++) {
        const depuis = { x: -100 + h() * 200, y: 1.5, z: -100 + h() * 200 };
        const a = h() * 2 * Math.PI;
        const direction = { x: Math.sin(a) * 0.95, y: 0.31, z: Math.cos(a) * 0.95 };
        assert.equal(reculLibre(depuis, direction, 9, index), reculLibre(depuis, direction, 9, tous));
    }
});

test('lieux proches : seuls les points à moins de RAYON_AUTOUR m, du plus proche au plus loin', () => {
    const points = [{ id: 'loin', x: RAYON_AUTOUR + 1, z: 0 }, { id: 'bord', x: 0, z: RAYON_AUTOUR }, { id: 'pres', x: 3, z: 4 }];
    assert.deepEqual(autourDeMoi({ x: 0, z: 0 }, points, RAYON_AUTOUR).map((p) => [p.id, p.distance]), [['pres', 5], ['bord', RAYON_AUTOUR]]);
    assert.deepEqual(autourDeMoi({ x: 0, z: 0 }, points).map((p) => p.id), ['pres', 'bord', 'loin'], 'sans rayon : tous');
    assert.ok(RAYON_AUTOUR > Math.hypot(30, 30), 'une petite scène (30 m de côté) tient entière dans le rayon');
});

test('chemin : sur une grande place, la recherche reste près du départ et de la cible (jamais au-delà de GRAND_DETOUR m)', () => {
    const limites = { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 };
    // Un mur de 2 × (GRAND_DETOUR + 20) m entre le départ et la cible : le contourner sort de la fenêtre de recherche
    const long = indexer([{ nom: 'mur', min: [-0.5, 0, -GRAND_DETOUR - 20], max: [0.5, 3, GRAND_DETOUR + 20] }]);
    const debut = performance.now();
    assert.equal(chemin({ x: -10, z: 0 }, { x: 10, z: 0 }, { obstacles: long, limites, portee: 3 }), null);
    assert.ok(performance.now() - debut < 4500, 'abandon rapide'); // toute la fenêtre est explorée ; en jeu, un peu par image
    // Un mur plus court se contourne
    const court = indexer([{ nom: 'mur', min: [-0.5, 0, -DETOUR / 2], max: [0.5, 3, DETOUR / 2] }]);
    const etapes = chemin({ x: -10, z: 0 }, { x: 10, z: 0 }, { obstacles: court, limites, portee: 3 });
    assert.ok(etapes && etapes.length >= 2);
    assert.ok(etapes.every((e) => Math.abs(e.z) <= DETOUR / 2 + 2));
    // Trajet de 1 km en terrain libre : trouvé vite, en ligne droite
    const debut2 = performance.now();
    assert.equal(chemin({ x: -500, z: 0 }, { x: 500, z: 3 }, { obstacles: indexer([]), limites, portee: 3 }).length, 1);
    assert.ok(performance.now() - debut2 < 2000);
});

test('un obstacle de plus sans refaire la grille (#558) : mêmes réponses qu’une grille refaite, la liste d’origine intacte', () => {
    const base = indexer(obstaclesMeles());
    const n = base.length;
    const voiture = { id: 'voiture', min: [-6, 0, -1], max: [6, 3, 1] };
    const vite = avecObstacle(base, voiture);
    const refaite = indexer([...base, voiture]);
    for (let x = -100; x <= 100; x += 1.7) {
        for (let z = -100; z <= 100; z += 2.3) assert.equal(libre(x, z, RAYON, vite), libre(x, z, RAYON, refaite), `${x}, ${z}`);
    }
    assert.ok(!libre(0, 0, RAYON, vite));
    assert.equal(base.length, n);
    assert.ok(!base.grille.partout.includes(voiture));
    assert.ok(!libre(0, 0, RAYON, avecObstacle([], voiture)), 'une liste sans grille aussi');
});
