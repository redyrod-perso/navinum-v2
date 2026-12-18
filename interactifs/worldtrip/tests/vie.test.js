/*
 * Vie de la ville (#494) : nombre de passants et de mouettes selon le cran de qualité, arrêt en mouvements réduits,
 * passants sur leurs trajets, bateaux, pavillons, fumée ; Marseille : trajets libres d'obstacles et vapeurs dans l'eau
 * (sur les vrais terrains s'ils sont générés).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    FOULE, SILHOUETTES, VITESSE_MAX, VITESSE_MIN, balancement, bouffee, claquement, foule, lireVie, passants,
    positionPassant, vitesseAnimation, vitesseSilhouette, vol,
} from '../src/logique/vie.js';
import { CRANS, cranDepart } from '../src/logique/qualite.js';
import { APPARENCES } from '../src/logique/voyage.js';
import { obstaclesAuSol } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { ligneLibre } from '../src/logique/trajet.js';
import { hauteurSol, NIVEAU_MER } from '../src/logique/terrain.js';
import { terrainsDe } from './aide-terrains.js';

const MARSEILLE = JSON.parse(readFileSync(new URL('../src/scenes/marseille/plan.json', import.meta.url)));
const PROCHE = 1e-9;
const TRAJET = lireVie({ vie: { trajets: [{ id: 't', points: [[0, 0], [10, 0], [10, 5]] }] } }).trajets[0];

test('nombre de passants et de mouettes selon le cran de qualité : chaque cran en montre moins', () => {
    for (const c of CRANS) assert.ok(FOULE[c.nom], `cran ${c.nom} sans foule`);
    for (let i = 1; i < CRANS.length; i++) {
        assert.ok(foule(CRANS[i]).passants < foule(CRANS[i - 1]).passants);
        assert.ok(foule(CRANS[i]).mouettes <= foule(CRANS[i - 1]).mouettes);
    }
    assert.deepEqual(foule(cranDepart('auto', false)), { passants: 32, mouettes: 10 }); // ordinateur
    assert.deepEqual(foule(cranDepart('auto', true)), { passants: 12, mouettes: 4 }); // téléphone
    assert.deepEqual(foule({ nom: 'minimale' }), { passants: 6, mouettes: 0 });
    // Scène sans trajet ni cercle (marché, village) : personne
    assert.deepEqual(foule(CRANS[0], { trajets: 0, cercles: 0 }), { passants: 0, mouettes: 0 });
});

test('mouvements réduits : pas de mouette, la foule reste (immobile)', () => {
    assert.deepEqual(foule(CRANS[0], { reduit: true }), { passants: 32, mouettes: 0 });
});

test('passants : répartis sur les trajets et les silhouettes, les mêmes quand le cran change', () => {
    const trajets = [TRAJET, { ...TRAJET, id: 'u' }];
    const p = passants(12, trajets);
    assert.equal(p.length, 12);
    assert.deepEqual(new Set(p.map((x) => x.trajet)), new Set([0, 1]));
    assert.equal(new Set(p.map((x) => x.silhouette)).size, SILHOUETTES.length);
    for (const x of p) {
        assert.ok(x.vitesse >= VITESSE_MIN && x.vitesse <= VITESSE_MAX);
        assert.ok(x.depart >= 0 && x.depart < 2 * TRAJET.longueur);
        assert.equal(x.vitesse, vitesseSilhouette(x.silhouette)); // même pas que l'animation de sa silhouette
        assert.ok(vitesseAnimation(x.silhouette) > 0 && vitesseAnimation(x.silhouette) < 1); // plus lents que le joueur
    }
    assert.deepEqual(passants(6, trajets), p.slice(0, 6));
    assert.deepEqual(passants(4, []), []);
    for (const s of SILHOUETTES) assert.ok(APPARENCES[s], `silhouette ${s} sans apparence`);
});

test('un passant fait l\'aller-retour sur son trajet, tourné dans le sens de la marche', () => {
    const p = { trajet: 0, silhouette: 0, depart: 0, vitesse: 1 };
    const debut = positionPassant(p, TRAJET, 0);
    assert.ok(Math.abs(debut.x) < PROCHE && Math.abs(debut.z) < PROCHE);
    assert.equal(debut.allure, 'marche');
    const a = positionPassant(p, TRAJET, 4); // aller, premier segment, vers +x
    assert.ok(Math.abs(a.x - 4) < PROCHE && Math.abs(a.z) < PROCHE);
    assert.ok(Math.abs(a.angle - Math.PI / 2) < PROCHE);
    const b = positionPassant(p, TRAJET, 12); // aller, second segment, vers +z
    assert.ok(Math.abs(b.x - 10) < PROCHE && Math.abs(b.z - 2) < PROCHE);
    assert.ok(Math.abs(b.angle) < PROCHE);
    const bout = positionPassant(p, TRAJET, 15);
    assert.ok(Math.abs(bout.x - 10) < PROCHE && Math.abs(bout.z - 5) < PROCHE);
    const retour = positionPassant(p, TRAJET, 26); // 11 m sur le retour : 4 m avant le départ, vers -x
    assert.ok(Math.abs(retour.x - 4) < PROCHE && Math.abs(retour.z) < PROCHE);
    assert.ok(Math.abs(Math.abs(retour.angle) - Math.PI / 2) < PROCHE && retour.angle < 0);
    const tour = positionPassant(p, TRAJET, 30); // de retour au départ
    assert.ok(Math.abs(tour.x) < PROCHE && Math.abs(tour.z) < PROCHE);
});

test('mouvements réduits : chaque passant reste à sa place de départ, au repos', () => {
    const p = { trajet: 0, silhouette: 0, depart: 7, vitesse: 1.2 };
    const avant = positionPassant(p, TRAJET, 0, { reduit: true });
    for (const s of [1, 10, 1000]) assert.deepEqual(positionPassant(p, TRAJET, s, { reduit: true }), avant);
    assert.equal(avant.allure, 'repos');
    assert.ok(Math.abs(avant.x - 7) < PROCHE);
});

test('bateaux et pavillons : houle bornée, arrêtés en mouvements réduits', () => {
    let max = 0;
    for (let s = 0; s < 60; s += 0.1) {
        const b = balancement(s, 1.2);
        max = Math.max(max, Math.abs(b.roulis));
        assert.ok(Math.abs(b.roulis) <= 0.05 && Math.abs(b.tangage) <= 0.025 && Math.abs(b.pilonnement) <= 0.08);
        assert.ok(Math.abs(balancement(s, 1.2, { ampleur: 0.4 }).roulis) <= 0.02 + PROCHE);
        assert.ok(Math.abs(claquement(s, 0)) <= 0.45);
    }
    assert.ok(max > 0.04, 'le bateau bouge');
    assert.deepEqual(balancement(12.3, 0.5, { reduit: true }), { roulis: 0, tangage: 0, pilonnement: 0 });
    assert.equal(claquement(12.3, 0.5, { reduit: true }), 0);
});

test('mouettes : en rond sur leur cercle, à peu près à leur hauteur', () => {
    const cercle = { x: 10, z: -5, rayon: 20, hauteur: 15 };
    for (let s = 0; s < 30; s += 0.5) {
        const m = vol(cercle, 3, s);
        assert.ok(Math.abs(Math.hypot(m.x - 10, m.z + 5) - 20) < 1e-6);
        assert.ok(Math.abs(m.y - 15) <= 1.5);
    }
    // Le cap suit le déplacement
    const a = vol(cercle, 0, 1);
    const b = vol(cercle, 0, 1.01);
    assert.ok(Math.abs(Math.atan2(b.x - a.x, b.z - a.z) - a.angle) < 0.01);
});

test('fumée : la bouffée monte, grossit puis se dissout ; panache figé en mouvements réduits', () => {
    const debut = bouffee(0, 8, 0);
    const milieu = bouffee(0, 8, 3);
    assert.ok(milieu.montee > debut.montee && milieu.taille > debut.taille && milieu.derive > debut.derive);
    assert.ok(bouffee(0, 8, 5.99).taille < 0.1);
    for (let k = 0; k < 8; k++) assert.deepEqual(bouffee(k, 8, 42, { reduit: true }), bouffee(k, 8, 0));
});

test('lecture de `vie` : éléments abîmés ignorés, rien sans `vie`', () => {
    assert.deepEqual(lireVie({}), { trajets: [], vapeurs: [], mouettes: [] });
    const v = lireVie({ vie: {
        trajets: [{ id: 'un-point', points: [[0, 0]] }, { id: 'nul', points: [[1, 1], [1, 1]] }, { points: [[0, 'a'], [1, 1]] }, 'x'],
        vapeurs: [{ x: 1 }, { x: 1, z: 2 }],
        mouettes: [{ x: 1, z: 2 }, null],
    } });
    assert.deepEqual(v.trajets, []);
    assert.deepEqual(v.vapeurs, [{ x: 1, z: 2, angle: 0 }]);
    assert.deepEqual(v.mouettes, [{ x: 1, z: 2, rayon: 20, hauteur: 15 }]);
});

test('Marseille : trajets des passants libres d\'obstacles, vapeurs dans l\'eau (vrais terrains)', (t) => {
    const vie = lireVie(MARSEILLE);
    assert.equal(vie.trajets.length, 5);
    assert.equal(vie.vapeurs.length, 2);
    assert.equal(vie.mouettes.length, 3);
    const terrains = terrainsDe(MARSEILLE);
    if (!terrains) {
        t.skip('terrains de Marseille non générés (outils/README.md)');
        return;
    }
    const obstacles = indexer(obstaclesAuSol([...terrains.obstacles, { nom: 'mer', mer: terrains.relief }]));
    for (const tr of vie.trajets) {
        for (let i = 1; i < tr.points.length; i++) {
            assert.ok(ligneLibre(tr.points[i - 1], tr.points[i], obstacles, MARSEILLE.limites), `${tr.id}, segment ${i}`);
        }
    }
    // Coque d'un vapeur (40 m sur 12) entièrement dans l'eau
    for (const v of vie.vapeurs) {
        for (let u = -20; u <= 20; u += 2) {
            for (let w = -6; w <= 6; w += 2) {
                const x = v.x + u * Math.sin(v.angle) + w * Math.cos(v.angle);
                const z = v.z + u * Math.cos(v.angle) - w * Math.sin(v.angle);
                assert.ok(hauteurSol(terrains.relief, x, z) <= NIVEAU_MER, `vapeur ${v.x}, ${v.z} à terre en ${x}, ${z}`);
            }
        }
    }
});
