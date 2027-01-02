// Calculs du chemin animé du portail (#599) : node --test tests/Portail/*.test.mjs (CI, job « Librairie et interactifs construits »)
import test from 'node:test';
import assert from 'node:assert/strict';
import { cadrer, densite, placerCamera, projeter, versLeSol } from '../../assets/portail/chemin/camera.js';
import { estClaire, teinte, versRvb } from '../../assets/portail/chemin/couleurs.js';
import { visibiliteRepere } from '../../assets/portail/chemin/dessin.js';
import { dureeImage, suivre } from '../../assets/portail/chemin/mouvement.js';
import { MARGE_SCENE, PAS_POINTS, RAYONS, placeSurLigne, pointiller, tracerChemin } from '../../assets/portail/chemin/trace.js';

/** Téléphones debout et couchés, tablettes, fenêtre presque carrée, ordinateurs. */
const FORMATS = [[320, 568], [375, 812], [390, 844], [640, 360], [812, 375], [844, 390], [768, 1024], [1024, 960], [1024, 768], [1440, 900], [2560, 1080]];
const proche = (a, b, ecart = 1e-6) => assert.ok(Math.abs(a - b) <= ecart, `${a} ≠ ${b}`);

/** Changements de direction d'une suite de nœuds, au sol. */
function angles(noeuds, ecart) {
    const caps = noeuds.slice(1).map(([v, x], i) => Math.atan2(x - noeuds[i][1], (v - noeuds[i][0]) * ecart));
    return caps.slice(1).filter((cap, i) => Math.abs(cap - caps[i]) > 0.05).length;
}

test('taille des scènes : celle validée sur la maquette, à 2 px près', () => {
    const diametre = (genre, l, h) => {
        const cadre = cadrer(l, h);
        return 2 * RAYONS[genre][cadre.large ? 'large' : 'debout'] * cadre.echelle;
    };
    proche(diametre('exposition', 390, 844), 206, 2);
    proche(diametre('exposition', 1440, 900), 381, 2);
    proche(diametre('jeu', 390, 844), 133, 2);
    proche(diametre('jeu', 1440, 900), 239, 2);
});

test('caméra : le point du sol retrouvé depuis l’écran est celui qui y est projeté', () => {
    for (const [l, h] of FORMATS) {
        const vue = placerCamera(cadrer(l, h), 0.4, -7);
        for (const [px, py] of [[0, 0], [l, 0], [l / 2, h / 3], [0, h], [l, h]]) {
            const sol = versLeSol(vue, px, py);
            const p = projeter(vue, sol.x, 0, sol.z);
            proche(p.x, px, 0.01);
            proche(p.y, py, 0.01);
        }
    }
});

test('caméra : ce qui est loin est plus haut et plus petit, ce qui est en hauteur monte', () => {
    const vue = placerCamera(cadrer(390, 844), 0, 0);
    const [ici, loin, haut] = [projeter(vue, 0, 0, 0), projeter(vue, 0, 0, 5), projeter(vue, 0, 1, 0)];
    assert.deepEqual([ici.x, ici.y], [vue.centreX, vue.centreY]);
    assert.ok(loin.y < ici.y && loin.k < ici.k);
    assert.ok(haut.y < ici.y);
});

test('caméra : au-dessus de l’horizon et sans taille, des nombres utilisables', () => {
    const vue = placerCamera(cadrer(320, 6000), 0, 0);
    const sol = versLeSol(vue, 160, 0);
    assert.ok(Number.isFinite(sol.z) && sol.z > 0 && sol.k > 0);
    for (const valeur of Object.values(cadrer(0, 0))) assert.ok(Number.isFinite(Number(valeur)));
});

test('finesse du dessin : celle de l’écran, limitée à 2, et moins sur une grande toile', () => {
    assert.equal(densite(390, 844, 1), 1);
    assert.equal(densite(390, 844, 3), 2);
    assert.equal(densite(1920, 1080, 2), 1.25);
    assert.equal(densite(390, 844, undefined), 1);
});

test('scènes : de part et d’autre du chemin, entières à l’écran, sans se toucher, dans tous les formats', () => {
    for (const [l, h] of FORMATS) {
        for (const genre of Object.keys(RAYONS)) {
            const cadre = cadrer(l, h);
            const { scenes, ecart } = tracerChemin(8, cadre, { genre });
            scenes.forEach((scene, i) => {
                assert.equal(scene.v, i);
                proche(scene.z, -ecart * i);
                assert.ok(Math.abs(scene.x) + scene.rayon < cadre.demi, `${l}×${h} : la scène ${i} sort de l’écran`);
                assert.equal(Math.sign(scene.x), i % 2 ? -1 : 1);
                assert.equal(scene.cote, -Math.sign(scene.x), 'le texte va du côté libre');
                const suivante = scenes[i + 1];
                if (suivante) assert.ok(Math.hypot(suivante.x - scene.x, suivante.z - scene.z) > 2 * scene.rayon + 1);
            });
        }
    }
});

test('ligne : plusieurs angles entre deux scènes, jamais le même dessin deux fois de suite, sans sortir de l’écran', () => {
    for (const [l, h] of FORMATS) {
        const cadre = cadrer(l, h);
        const { scenes, lignes: [ligne], ecart } = tracerChemin(7, cadre);
        ligne.noeuds.forEach(([v, x], i) => {
            assert.ok(i === 0 || v > ligne.noeuds[i - 1][0], 'l’avancée ne recule jamais');
            assert.ok(Math.abs(x) < cadre.demi);
        });
        const dessins = scenes.slice(1).map((_, i) => {
            const troncon = ligne.noeuds.filter(([v]) => v >= i && v <= i + 1);
            assert.ok(angles(troncon, ecart) >= 3, `${l}×${h}, tronçon ${i} : ${angles(troncon, ecart)} angle(s)`);
            // Même dessin vu dans un miroir : même suite d'écarts, au signe près
            return troncon.slice(1).map(([v, x], j) => `${(v - i).toFixed(2)}:${Math.abs(x - troncon[j][1]).toFixed(2)}`).join(' ');
        });
        dessins.slice(1).forEach((dessin, i) => assert.notEqual(dessin, dessins[i]));
    }
});

test('ligne : elle passe par le centre de chaque scène', () => {
    const { scenes, lignes: [ligne] } = tracerChemin(5, cadrer(1440, 900));
    for (const scene of scenes) proche(placeSurLigne(ligne.noeuds, scene.v), scene.x);
    proche(placeSurLigne(ligne.noeuds, -1), scenes[0].x);
    proche(placeSurLigne(ligne.noeuds, 99), scenes[4].x);
    assert.equal(placeSurLigne([], 1), 0);
});

test('pointillé : pas régulier, angles compris', () => {
    const noeuds = [[0, 0], [0.5, 2], [0.6, -1], [1, 0.3], [1, 1]];
    const ecart = 6;
    // Longueur parcourue le long de la ligne jusqu'à un point posé sur le segment `i`
    const debuts = noeuds.map((_, i) => noeuds.slice(1, i + 1).reduce((s, [v, x], j) => s + Math.hypot(x - noeuds[j][1], (v - noeuds[j][0]) * ecart), 0));
    const points = pointiller(noeuds, ecart);
    points.forEach((point, n) => {
        const attendu = n * PAS_POINTS;
        const i = Math.max(0, debuts.findLastIndex((d) => d <= attendu + 1e-9));
        proche(debuts[i] + Math.hypot(point.x - noeuds[i][1], (point.v - noeuds[i][0]) * ecart), attendu, 1e-6);
        proche(point.z, -ecart * point.v);
    });
    assert.equal(points.length, Math.ceil(debuts.at(-1) / PAS_POINTS));
});

test('pointillé : interrompu sous les scènes, présent jusqu’à leur bord', () => {
    for (const [l, h] of FORMATS) {
        const { scenes, lignes: [ligne] } = tracerChemin(4, cadrer(l, h));
        for (const scene of scenes) {
            const plusProche = Math.min(...ligne.points.map((p) => Math.hypot(p.x - scene.x, p.z - scene.z))) - scene.rayon;
            assert.ok(plusProche >= MARGE_SCENE && plusProche < MARGE_SCENE + 2 * PAS_POINTS, `${l}×${h} : ${plusProche}`);
        }
    }
});

test('plan : aucune scène, une seule, et place laissée après la dernière', () => {
    const cadre = cadrer(390, 844);
    const { scenes, lignes, fin, hauteurPage } = tracerChemin(0, cadre);
    assert.deepEqual({ scenes, lignes, fin, hauteurPage }, { scenes: [], lignes: [], fin: 0, hauteurPage: 844 });
    const seule = tracerChemin(1, cadre);
    assert.equal(seule.scenes.length, 1);
    assert.deepEqual(seule.lignes, []);
    const plan = tracerChemin(3, cadre, { suite: 0.95 });
    proche(plan.fin, 2.95);
    proche(plan.hauteurPage, 2.95 * plan.pas + 844, 1);
});

test('repère : caché sous une scène, plein sur le chemin, y compris sans scène', () => {
    const scenes = [{ x: 0, z: 0, rayon: 1 }];
    assert.equal(visibiliteRepere(0.5, 0, scenes), 0);
    assert.equal(visibiliteRepere(3, 0, scenes), 1);
    const bord = visibiliteRepere(1.25, 0, scenes);
    assert.ok(bord > 0 && bord < 1);
    assert.equal(visibiliteRepere(0, 0, []), 1);
});

test('mouvement : la caméra glisse vers le défilement ; mouvement réduit, elle y est tout de suite', () => {
    let avancee = 0;
    const premiere = suivre(avancee, 1, 0.016, false);
    assert.ok(premiere > 0 && premiere < 0.5);
    for (let i = 0; i < 200; i++) avancee = suivre(avancee, 1, 0.016, false);
    assert.equal(avancee, 1, 'elle finit par arriver');
    assert.equal(suivre(0, 1, 0.016, true), 1);
});

test('mouvement : pas de saut après une pause, ni à la première image', () => {
    assert.equal(dureeImage(null, 5000), 0);
    proche(dureeImage(1000, 1016), 0.016);
    assert.equal(dureeImage(1000, 61000), 0.05);
    assert.equal(dureeImage(1000, 900), 0);
});

test('couleurs : écritures du thème comprises, les autres laissées au navigateur', () => {
    assert.deepEqual(versRvb(' #14213d '), [20, 33, 61]);
    assert.deepEqual(versRvb('#F80'), [255, 136, 0]);
    assert.deepEqual(versRvb('rgba(242, 232, 207, 0.14)'), [242, 232, 207]);
    assert.deepEqual(versRvb('rgb(10 20 30 / 50%)'), [10, 20, 30]);
    for (const autre of ['', null, undefined, 'hsl(10 50% 50%)', 'corail', '#12']) assert.equal(versRvb(autre), null);
    assert.equal(teinte([10.4, 20, 30], 0.5), 'rgba(10, 20, 30, 0.5)');
});

test('couleurs : fond clair ou sombre, pour le cœur des traits de lumière', () => {
    assert.equal(estClaire(versRvb('#14213d')), false);
    assert.equal(estClaire(versRvb('#f2e8cf')), true);
});
