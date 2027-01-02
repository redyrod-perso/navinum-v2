/*
 * Vie de la ville (#494) : nombre de passants et de mouettes selon le cran de qualité, arrêt en mouvements réduits,
 * passants sur leurs trajets, bateaux, pavillons, fumée ; Marseille : trajets libres d'obstacles et vapeurs dans l'eau
 * (sur les vrais terrains s'ils sont générés).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    ROUE, angleRoue, piecesRoue, CIRCUIT, ECART_MIN, FORMES_CIRCUIT, FOULE, POSTE, SILHOUETTES, VITESSE_MAX, VITESSE_MIN, balancement, boucleDe, bouffee, claquement, foule, habitants,
    lesPlusProches, lireVie, obstaclesDesPostes, passants, positionCircuit, positionPassant, vehiculesDesCircuits, vitesseSilhouette, vol,
} from '../src/logique/vie.js';
import { CRANS, cranDepart } from '../src/logique/qualite.js';
import { APPARENCES } from '../src/logique/voyage.js';
import { RAYON, VITESSE_MARCHE, libre, obstaclesAuSol } from '../src/logique/deplacement.js';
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
        assert.ok(foule(CRANS[i], { circuits: 99 }).circuits < foule(CRANS[i - 1], { circuits: 99 }).circuits);
        assert.ok(foule(CRANS[i], { postes: 99 }).postes < foule(CRANS[i - 1], { postes: 99 }).postes);
    }
    assert.deepEqual(foule(cranDepart('auto', false)), { passants: 32, mouettes: 10, circuits: 0, postes: 0 }); // ordinateur
    assert.deepEqual(foule(cranDepart('auto', true)), { passants: 12, mouettes: 4, circuits: 0, postes: 0 }); // téléphone
    assert.deepEqual(foule({ nom: 'minimale' }), { passants: 6, mouettes: 0, circuits: 0, postes: 0 });
    // Scène sans trajet ni cercle (marché, village) : personne
    assert.deepEqual(foule(CRANS[0], { trajets: 0, cercles: 0 }), { passants: 0, mouettes: 0, circuits: 0, postes: 0 });
});

test('mouvements réduits : pas de mouette, la foule reste (immobile)', () => {
    assert.deepEqual(foule(CRANS[0], { reduit: true }), { passants: 32, mouettes: 0, circuits: 0, postes: 0 });
});

test('portée d\'une scène (#723) : au-delà, ni passants ni groupes ; sans elle ou abîmée, rien ne change', () => {
    const places = [{ x: 200, z: 0 }, { x: 10, z: 0 }, { x: 50, z: 0 }];
    assert.deepEqual(lesPlusProches(places, { x: 0, z: 0 }, 3), [1, 2, 0]);
    assert.deepEqual(lesPlusProches(places, { x: 0, z: 0 }, 3, 130), [1, 2]);
    assert.equal(lireVie({ vie: { portee: 130 } }).portee, 130);
    for (const portee of [0, -5, 'x', null]) assert.equal(lireVie({ vie: { portee } }).portee, Infinity);
});

test('portée des véhicules d’une scène (#757) : la sienne, ou aucune limite', () => {
    assert.equal(lireVie({ vie: { porteeVehicules: 160 } }).porteeVehicules, 160);
    for (const v of [undefined, 0, -3, '160']) assert.equal(lireVie({ vie: { porteeVehicules: v } }).porteeVehicules, Infinity);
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
        assert.ok(x.vitesse > 0 && x.vitesse < VITESSE_MARCHE); // plus lents que le joueur
    }
    assert.deepEqual(passants(6, trajets), p.slice(0, 6));
    assert.deepEqual(passants(4, []), []);
    for (const s of SILHOUETTES) assert.ok(APPARENCES[s], `silhouette ${s} sans apparence`);
    for (const f of Object.values(FORMES_CIRCUIT)) assert.ok(APPARENCES[f.homme], `homme de conduite « ${f.homme} » sans apparence`);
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
    assert.deepEqual(lireVie({}), { trajets: [], vapeurs: [], mouettes: [], ecart: null, portee: Infinity, porteeVehicules: Infinity, circuits: [], amarres: [], postes: [], silhouettes: SILHOUETTES.map((n) => APPARENCES[n]), brumes: [], roues: [] });
    const v = lireVie({ vie: {
        trajets: [{ id: 'un-point', points: [[0, 0]] }, { id: 'nul', points: [[1, 1], [1, 1]] }, { points: [[0, 'a'], [1, 1]] }, 'x'],
        vapeurs: [{ x: 1 }, { x: 1, z: 2 }, { x: 1, z: 2, angle: 1, hauteur: 2, echoue: true }, { x: 1, z: 2, hauteur: 'a', echoue: 'oui' }],
        mouettes: [{ x: 1, z: 2 }, null],
    } });
    assert.deepEqual(v.trajets, []);
    const flottant = { x: 1, z: 2, angle: 0, hauteur: 0, echoue: false };
    assert.deepEqual(v.vapeurs, [flottant, { x: 1, z: 2, angle: 1, hauteur: 2, echoue: true }, flottant]); // échoué (#723)
    assert.deepEqual(v.mouettes, [{ x: 1, z: 2, rayon: 20, hauteur: 15 }]);
});

test('grande ville (#558) : circuits, écart et navires amarrés relus, bornés ; abîmés, ils sont ignorés', () => {
    const v = lireVie({ vie: {
        ecart: 1,
        circuits: [
            { id: 'a', forme: 'fiacre', points: [[0, 0], [50, 0]], largeur: 6, vitesse: 99, nombre: 40 },
            { id: 'b', forme: 'charrette', points: [[0, 0], [50, 0]], largeur: 6 },
            { id: 'inconnue', forme: 'constructor', points: [[0, 0], [50, 0]], largeur: 6 },
            { id: 'sans-largeur', forme: 'fiacre', points: [[0, 0], [50, 0]] },
            { id: 'un-point', forme: 'fiacre', points: [[0, 0]], largeur: 6 }, null,
        ],
        amarres: [{ nom: 'chaland', ampleur: 7, mat: 12 }, { nom: 'ponton' }, { ampleur: 1 }, null],
    } });
    assert.equal(v.ecart, ECART_MIN);
    assert.deepEqual(v.circuits.map((c) => [c.id, c.vitesse, c.nombre]), [['a', CIRCUIT.vitesseMax, CIRCUIT.nombreMax], ['b', FORMES_CIRCUIT.charrette.vitesse, 1]]);
    assert.deepEqual(v.amarres, [{ nom: 'chaland', ampleur: 1, mat: 12 }, { nom: 'ponton', ampleur: 0.5, mat: null }]);
    assert.equal(lireVie(MARSEILLE).ecart, null, 'Marseille garde sa foule répartie sur tous ses trajets');
});

test('boucle d\'un circuit : on tient sa droite à l\'aller comme au retour, sans saut de position ni de cap', () => {
    const boucle = boucleDe([[0, 0], [40, 0], [40, 60]], 6);
    // Vers l'est, la droite est au sud (+z) ; au retour, de l'autre côté de la ligne
    assert.ok(Math.abs(boucle.points[0].z - 3) < PROCHE);
    assert.ok(Math.abs(boucle.points.at(-1).x - boucle.points[0].x) < PROCHE && Math.abs(boucle.points.at(-1).z - boucle.points[0].z) < PROCHE, 'boucle fermée');
    assert.ok(boucle.points.some((p) => Math.abs(p.x) < PROCHE && Math.abs(p.z + 3) < PROCHE));
    for (const p of boucle.points) {
        const d = Math.min(Math.hypot(p.x - Math.min(40, Math.max(0, p.x)), p.z), Math.hypot(p.x - 40, p.z - Math.min(60, Math.max(0, p.z))));
        assert.ok(d < 3 * Math.SQRT2 + PROCHE && d > 3 - 1e-6, `${p.x}, ${p.z} à ${d} m de la ligne`);
    }
    const c = { forme: 'fiacre', vitesse: 2, nombre: 1, boucle };
    let avant = positionCircuit({ depart: 0 }, c, 0);
    for (let s = 0.05; s < (2 * boucle.longueur) / 2 + 5; s += 0.05) {
        const p = positionCircuit({ depart: 0 }, c, s);
        assert.ok(Math.hypot(p.x - avant.x, p.z - avant.z) < 0.2, `saut à ${s} s`);
        const virage = Math.abs(Math.atan2(Math.sin(p.angle - avant.angle), Math.cos(p.angle - avant.angle)));
        assert.ok(virage < 0.2, `cap brusque à ${s} s : ${virage}`);
        avant = p;
    }
    const arret = positionCircuit({ depart: 7 }, c, 500, { reduit: true });
    assert.deepEqual(arret, positionCircuit({ depart: 7 }, c, 0, { reduit: true }), 'mouvements réduits : immobile');
    assert.equal(arret.metres, 0);
    assert.equal(boucleDe([[0, 0]], 6), null);
});

test('véhicules d\'un circuit : autant que demandé, jamais l\'un sur l\'autre', () => {
    const { circuits } = lireVie({ vie: { circuits: [{ forme: 'charrette', points: [[0, 0], [90, 0]], largeur: 6, nombre: 3 }] } });
    const v = vehiculesDesCircuits(circuits);
    assert.equal(v.length, 3);
    for (let i = 1; i < 3; i++) assert.ok(Math.abs(v[i].depart - v[i - 1].depart - circuits[0].boucle.longueur / 3) < 1e-6);
});

test('foule d\'une grande ville : un passant tous les `ecart` m, seuls les plus proches de la caméra', () => {
    const trajets = lireVie({ vie: { trajets: [{ points: [[0, 0], [100, 0]] }, { points: [[1000, 0], [1010, 0]] }, { points: [[0, 50], [0, 250]] }] } }).trajets;
    const gens = habitants(trajets, 25);
    assert.deepEqual([0, 1, 2].map((t) => gens.filter((p) => p.trajet === t).length), [8, 1, 16], 'au moins un par trajet');
    for (const p of gens) {
        assert.ok(p.depart >= 0 && p.depart < 2 * trajets[p.trajet].longueur);
        assert.equal(p.vitesse, vitesseSilhouette(p.silhouette));
    }
    const places = gens.map((p) => positionPassant(p, trajets[p.trajet], 12));
    const vus = lesPlusProches(places, { x: 1000, z: 0 }, 3);
    assert.equal(gens[vus[0]].trajet, 1);
    const d = places.map((p) => Math.hypot(p.x - 1000, p.z));
    assert.ok(Math.max(...vus.map((i) => d[i])) <= Math.min(...d.filter((_, i) => !vus.includes(i))));
    assert.deepEqual(lesPlusProches(places, { x: 0, z: 0 }, 0), []);
    assert.equal(lesPlusProches(places, { x: 0, z: 0 }, 999).length, gens.length);
});

test('Marseille : trajets des passants libres d\'obstacles, vapeurs dans l\'eau (vrais terrains)', (t) => {
    const vie = lireVie(MARSEILLE);
    assert.equal(vie.trajets.length, 5);
    assert.equal(vie.vapeurs.length, 2);
    assert.equal(vie.mouettes.length, 3);
    const terrains = terrainsDe(MARSEILLE);
    if (!terrains) {
        t.skip('terrains absents (voir tests/terrains.test.js)');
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

test('groupes à leur poste (#666) : gens abîmés ignorés, pose inconnue debout, groupe borné ; chacun arrête le joueur', () => {
    const gens = [{ x: 1, z: 2, angle: 0.5, apparence: 'cordier', pose: 'ouvrage' }, { x: 3, z: 2, apparence: 'officier', pose: 'assis' },
        { x: 'a', z: 2, apparence: 'cordier' }, { x: 5, z: 2, apparence: 'inconnu' }, null];
    const lu = lireVie({ vie: { postes: [{ id: 'a', gens, objets: [{ x: 9, z: 9, forme: 'etal', contenu: 'or' }, { x: 9, z: 9, forme: 'char' }, null] }, { id: 'vide', gens: [] }, null, { id: 'foule', gens: Array.from({ length: 20 }, (_, i) => ({ x: i, z: 9, apparence: 'cordier' })) }] } });
    assert.deepEqual(lu.postes.map((p) => [p.id, p.gens.length]), [['a', 2], ['foule', POSTE.gensMax]]);
    assert.deepEqual(lu.postes[0], {
        id: 'a', x: 2, z: 2,
        gens: [{ x: 1, z: 2, angle: 0.5, apparence: 'cordier', pose: 'ouvrage' }, { x: 3, z: 2, angle: 0, apparence: 'officier', pose: 'debout' }],
        objets: [{ x: 9, z: 9, angle: 0, forme: 'etal', rayon: 1, contenu: 'legume' }],
    });
    const obstacles = obstaclesAuSol(obstaclesDesPostes(lu));
    assert.ok(!libre(1, 2.4, RAYON, obstacles), 'on passe à travers');
    assert.ok(libre(1, 2 + POSTE.rayon + RAYON + 0.01, RAYON, obstacles));
    assert.ok(!libre(9, 9.9, RAYON, obstacles), 'on passe à travers l’étal');
    assert.deepEqual(obstaclesDesPostes(lireVie({})), []);
});

test('roue à eau (#887) : abîmée, elle est ignorée ; elle tourne dans le sens demandé, s\'arrête en mouvements réduits, et tient dans son rayon', () => {
    const r = { x: 1, y: 0.5, z: 2, rayon: 1.6, largeur: 3 };
    const { roues } = lireVie({ vie: { roues: [r, { ...r, angle: 1, tour: -5 }, { ...r, tour: 0 }, { ...r, rayon: 0 }, { ...r, largeur: 'a' }, { x: 1 }, null] } });
    assert.deepEqual(roues, [{ ...r, angle: 0, tour: ROUE.tour }, { ...r, angle: 1, tour: -5 }, { ...r, angle: 0, tour: ROUE.tour }]);
    assert.ok(Math.abs(angleRoue(roues[0], ROUE.tour / 4) - Math.PI / 2) < PROCHE);
    assert.ok(angleRoue(roues[1], 1) < 0);
    for (const s of [0, 3, 1000]) assert.equal(angleRoue(roues[0], s, { reduit: true }), 0);
    const pieces = piecesRoue(r);
    assert.equal(pieces.filter((p) => p.taille[0] === r.largeur).length, 12, 'douze aubes');
    for (const { taille: [, h, p], distance } of pieces) assert.ok(Math.hypot(distance + p / 2, h / 2) <= r.rayon + 0.01, `${distance}`);
});
