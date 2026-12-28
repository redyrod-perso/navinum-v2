/*
 * Bord des quais du Vieux-Port (#514) : le relief au pas de 10 m ne suit pas le mur du quai (la mer interpolée
 * commençait jusqu'à plusieurs mètres au large), si bien que le joueur, Lou et les passants marchaient dans l'eau.
 * outils/ign/terrain.py écrit une bande fine le long de chaque mur de quai (obstacles_quais()) : on s'arrête au bord.
 * Le bassin portuaire (polygone de outils/ign/vieux-port.json, versionné) dit où est l'eau visible.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RAYON, libre, obstaclesAuSol, pasPersonnage } from '../src/logique/deplacement.js';
import { pointDeReapparition, RAYON as RAYON_LOU } from '../src/logique/compagnon.js';
import { indexer } from '../src/logique/grille.js';
import { PORTEE } from '../src/logique/proximite.js';
import { dansPolygone, distanceBord, hauteurSol, lireTerrain, NIVEAU_MER } from '../src/logique/terrain.js';
import { chemin, commandeVers, nouveauTrajet, suivreTrajet } from '../src/logique/trajet.js';
import { lireVie } from '../src/logique/vie.js';
import { terrainsDe } from './aide-terrains.js';

const plan = JSON.parse(readFileSync(new URL('../src/scenes/marseille/plan.json', import.meta.url)));
const extrait = JSON.parse(readFileSync(new URL('../outils/ign/vieux-port.json', import.meta.url)));
const bassin = extrait.bassin.reduce((a, b) => (b.length > a.length ? b : a));
const dansLEau = (p) => dansPolygone(p.x, p.z, bassin);

/**
 * Côtés du bassin bordés d'un mur de quai dans la fenêtre [x0, z0, x1, z1] : { milieu, terre } où `terre` est la
 * normale tournée vers le quai (comme obstacles_quais() d'outils/ign/terrain.py : la terre derrière n'est pas la mer).
 */
function bordsDuQuai(relief, [x0, z0, x1, z1]) {
    const bords = [];
    for (let k = 0; k < bassin.length; k++) {
        const [xa, za] = bassin[k];
        const [xb, zb] = bassin[(k + 1) % bassin.length];
        const lg = Math.hypot(xb - xa, zb - za);
        const milieu = { x: (xa + xb) / 2, z: (za + zb) / 2 };
        if (lg < 2 || milieu.x < x0 || milieu.x > x1 || milieu.z < z0 || milieu.z > z1) continue;
        let n = { x: -(zb - za) / lg, z: (xb - xa) / lg };
        if (dansPolygone(milieu.x + n.x * 1.5, milieu.z + n.z * 1.5, bassin)) n = { x: -n.x, z: -n.z };
        const quai = { x: milieu.x + n.x * 1.5, z: milieu.z + n.z * 1.5 };
        if (hauteurSol(relief, quai.x, quai.z) <= 0.1) continue; // entrée du port : pas de mur
        bords.push({ milieu, terre: n, quai });
    }
    return bords;
}

/** Le joueur part à 1,5 m du mur et court 3 s droit vers l'eau : où s'arrête-t-il ? */
function foncerVersLEau(bord, obstacles, limites) {
    let etat = { x: bord.quai.x, z: bord.quai.z, angle: 0 };
    // Commande à l'écran avec une caméra de lacet 0 (regard vers +z) : x → -x du monde, y → -z du monde
    const commande = { x: bord.terre.x, y: bord.terre.z, intensite: 1 };
    for (let i = 0; i < 90; i++) etat = pasPersonnage(etat, commande, { lacet: 0, course: true, dt: 1 / 30, obstacles, limites });
    return etat;
}

/** Marche image par image de `depart` à `cible` par chemin() (trajet d'un PNJ ou de Lou) : positions traversées. */
function marcher(depart, cible, obstacles, limites) {
    const etapes = chemin(depart, cible, { obstacles, limites, portee: PORTEE });
    assert.ok(etapes, `chemin de ${depart.x}, ${depart.z} à ${cible.x}, ${cible.z}`);
    const trajet = nouveauTrajet(etapes, 0);
    let etat = { ...depart, angle: 0 };
    const vues = [etat];
    for (let image = 1; image < 30 * 300; image++) {
        const suite = suivreTrajet(trajet, etat, (image * 1000) / 30);
        if (!suite.etape) return { arrive: suite.fin, vues };
        etat = pasPersonnage(etat, commandeVers(etat, suite.etape), { lacet: 0, course: false, dt: 1 / 30, obstacles, limites });
        vues.push(etat);
    }
    return { arrive: false, vues };
}

/* ---- Extrait versionné du quai des Belges (tests/fixtures/terrain-essai, toujours présent) ---- */

const essai = lireTerrain(readFileSync(new URL('./fixtures/terrain-essai.bin', import.meta.url)));
const obstaclesEssai = indexer(obstaclesAuSol([...essai.obstacles, { nom: 'mer', mer: essai.relief }]));
const r = essai.relief;
const fenetreEssai = [r.x0 + 5, r.z0 + 5, r.x0 + (r.nx - 1) * r.pas - 5, r.z0 + (r.nz - 1) * r.pas - 5];
const limitesEssai = { minX: r.x0, maxX: r.x0 + (r.nx - 1) * r.pas, minZ: r.z0, maxZ: r.z0 + (r.nz - 1) * r.pas };

test('bord du quai (extrait) : un pas vers l\'eau depuis le bord du quai est refusé, le joueur reste sur la pierre', () => {
    const bords = bordsDuQuai(essai.relief, fenetreEssai).filter((b) => libre(b.quai.x, b.quai.z, RAYON, obstaclesEssai));
    assert.ok(bords.length >= 3, `${bords.length} côtés du quai dans l'extrait`);
    let auBord = 0;
    for (const b of bords) {
        const fin = foncerVersLEau(b, obstaclesEssai, limitesEssai);
        assert.ok(!dansLEau(fin), `entré dans l'eau en ${fin.x.toFixed(1)}, ${fin.z.toFixed(1)} (bord ${b.milieu.x.toFixed(1)}, ${b.milieu.z.toFixed(1)})`);
        assert.ok(distanceBord(fin.x, fin.z, bassin) >= RAYON, 'le corps ne déborde pas au-dessus de l\'eau');
        if (distanceBord(fin.x, fin.z, bassin) < 1) auBord++; // sinon arrêté par une borne d'amarrage ou la criée
    }
    // Il va bien jusqu'au bord (le quai n'est pas fermé loin du mur)
    assert.ok(auBord >= bords.length / 2, `${auBord} arrivées au bord sur ${bords.length}`);
});

test('bord du quai (extrait) : posé au bord, le joueur peut repartir le long du quai et vers la terre', () => {
    const [b] = bordsDuQuai(essai.relief, fenetreEssai).filter((x) => libre(x.quai.x, x.quai.z, RAYON, obstaclesEssai));
    const fin = foncerVersLEau(b, obstaclesEssai, limitesEssai);
    const commande = { x: -b.terre.x, y: -b.terre.z, intensite: 1 }; // dos à l'eau
    const repart = pasPersonnage(fin, commande, { lacet: 0, course: false, dt: 0.1, obstacles: obstaclesEssai, limites: limitesEssai });
    assert.ok(Math.hypot(repart.x - fin.x, repart.z - fin.z) > 0.15);
});

/* ---- Sur les vrais terrains (ressources hors Git, tests sautés s'ils sont absents) ---- */

const terrains = terrainsDe(plan);
const absent = !terrains && 'ressources/terrains absent (python3 outils/ign/terrain.py)';
const obstacles = terrains ? indexer(obstaclesAuSol([...terrains.obstacles, { nom: 'mer', mer: terrains.relief }])) : [];
const zone = terrains ? [plan.limites.minX, plan.limites.minZ, plan.limites.maxX, plan.limites.maxZ] : null;

test('bord du quai (terrains générés) : sur tout le Vieux-Port, on fonce vers l\'eau et on s\'arrête au bord', { skip: absent }, () => {
    const bords = bordsDuQuai(terrains.relief, zone);
    assert.ok(bords.length > 100, `${bords.length} côtés du quai`);
    const dedans = [];
    let auBord = 0;
    for (const b of bords) {
        // Un départ encombré (bâtiment ou mobilier au ras du quai) ne dit rien du bord : on le saute
        if (!libre(b.quai.x, b.quai.z, RAYON, obstacles)) continue;
        const fin = foncerVersLEau(b, obstacles, plan.limites);
        if (dansLEau(fin) || distanceBord(fin.x, fin.z, bassin) < RAYON) dedans.push(`${fin.x.toFixed(1)}, ${fin.z.toFixed(1)}`);
        if (distanceBord(fin.x, fin.z, bassin) < 1) auBord++;
    }
    assert.deepEqual(dedans, [], `dans l'eau : ${dedans.slice(0, 10).join(' ; ')}`);
    assert.ok(auBord > 100, `${auBord} arrivées au bord du quai`);
});

test('bord du quai (terrains générés) : un trajet de PNJ entre deux points du quai ne traverse jamais l\'eau', { skip: absent }, () => {
    const point = (id) => plan.emplacements.find((e) => e.id === id) ?? plan.lieux.find((l) => l.id === id);
    const [hdv, huiles] = plan.ferry.embarcaderes;
    const essais = [
        [plan.sortie, hdv.passeur],            // quai des Belges → quai du Port, au ras de l'eau
        [hdv.arrivee, plan.sortie],
        [plan.sortie, huiles.passeur],         // quai des Belges → Rive-Neuve
        [point('quai-poissonnieres'), point('vers-rive-neuve')],
    ].filter(([a, b]) => a && b);
    assert.ok(essais.length >= 3);
    for (const [a, b] of essais) {
        const { arrive, vues } = marcher({ x: a.x, z: a.z }, { x: b.x, z: b.z }, obstacles, plan.limites);
        assert.ok(arrive, `de ${a.x}, ${a.z} à ${b.x}, ${b.z} : pas arrivé`);
        const mouille = vues.find(dansLEau);
        assert.equal(mouille, undefined, mouille && `dans l'eau en ${mouille.x.toFixed(1)}, ${mouille.z.toFixed(1)}`);
    }
});

test('bord du quai : trajets des passants, points du plan et ferry-boat hors de l\'eau, bateau à quai dans l\'eau', () => {
    for (const tr of lireVie(plan).trajets) {
        for (let i = 1; i < tr.points.length; i++) {
            const [a, b] = [tr.points[i - 1], tr.points[i]];
            for (let t = 0; t <= 1; t += 0.01) {
                const p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
                assert.ok(!dansLEau(p) || distanceBord(p.x, p.z, bassin) < 0, `passants ${tr.id}, segment ${i} dans l'eau en ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
            }
        }
    }
    const points = [...plan.emplacements, ...plan.lieux, plan.depart, plan.sortie,
        ...plan.ferry.embarcaderes.flatMap((e) => [e.passeur, e.arrivee])];
    for (const p of points) assert.ok(!dansLEau(p), `${p.id ?? ''} (${p.x}, ${p.z}) dans l'eau`);
    // Ferry-boat : le bateau attend dans l'eau, le passeur et l'arrivée sont sur le quai, à portée du bord
    for (const e of plan.ferry.embarcaderes) {
        assert.ok(dansLEau(e.bateau), `bateau ${e.id}`);
        for (const p of [e.passeur, e.arrivee]) assert.ok(distanceBord(p.x, p.z, bassin) < 5, `${e.id} loin du bord`);
    }
});

test('bord du quai (terrains générés) : Lou réapparaît sur le quai, jamais dans l\'eau, même dos au bassin', { skip: absent }, () => {
    for (const b of bordsDuQuai(terrains.relief, zone).filter((_, i) => i % 10 === 0)) {
        if (!libre(b.quai.x, b.quai.z, RAYON, obstacles)) continue;
        const joueur = { x: b.quai.x, z: b.quai.z, angle: Math.atan2(b.terre.x, b.terre.z) }; // dos à l'eau
        const p = pointDeReapparition(joueur, { obstacles, limites: plan.limites });
        if (!p) continue;
        assert.ok(!dansLEau(p) && distanceBord(p.x, p.z, bassin) >= RAYON_LOU, `Lou dans l'eau en ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
    }
});

test('bord du quai : le relief seul laissait marcher dans l\'eau (garde-fou du correctif)', () => {
    // Sans les bandes du bord du quai, au moins un point du bassin de l'extrait est « marchable » par le relief
    const r0 = essai.relief;
    let mouilles = 0;
    for (let x = fenetreEssai[0]; x <= fenetreEssai[2]; x += 1) {
        for (let z = fenetreEssai[1]; z <= fenetreEssai[3]; z += 1) {
            if (dansPolygone(x, z, bassin) && hauteurSol(r0, x, z) > NIVEAU_MER) mouilles++;
        }
    }
    assert.ok(mouilles > 0, 'le relief suit le mur : les bandes du quai ne seraient plus utiles');
});

test('bord du quai (terrains générés) : le joueur debout près du bord a les pieds sur le sol affiché, pas dessous (#522)', { skip: absent }, () => {
    // Le modèle dessine la terre à 1,2 m au moins (SOL_MIN d'outils/ign/terrain.py) jusqu'au mur du quai ; le relief
    // marché, au pas de 10 m, interpolait entre la terre et la mer et enfonçait le personnage (jambes coupées)
    const enfonces = [];
    let essais = 0;
    for (const b of bordsDuQuai(terrains.relief, zone)) {
        for (const d of [0.6, 1, 2, 3, 5, 8]) {
            const x = b.milieu.x + b.terre.x * d;
            const z = b.milieu.z + b.terre.z * d;
            if (dansPolygone(x, z, bassin) || !libre(x, z, RAYON, obstacles)) continue;
            essais++;
            const h = hauteurSol(terrains.relief, x, z);
            if (h < 1.2 - 1e-9) enfonces.push(`${x.toFixed(1)}, ${z.toFixed(1)} : ${h.toFixed(2)} m`);
        }
    }
    assert.ok(essais > 500, `${essais} points au bord du quai`);
    assert.deepEqual(enfonces, [], `${enfonces.length} points sous le sol affiché : ${enfonces.slice(0, 8).join(' ; ')}`);
});

test('chemin : un bassin à contourner loin de la ligne directe (#724), et rien quand il n’y en a pas', () => {
    // Un mur de x = -200 à x = 70 : on ne passe qu'au bout, à plus de 40 m (DETOUR) de la boîte départ-cible
    const mur = (minX, maxX) => indexer([{ nom: 'mur', min: [minX, 0, -1], max: [maxX, 5, 1] }]);
    const limites = { minX: -100, maxX: 100, minZ: -60, maxZ: 60 };
    const [a, b] = [{ x: 0, z: -10 }, { x: 0, z: 10 }];
    const etapes = chemin(a, b, { obstacles: mur(-200, 70), limites, portee: 3 });
    assert.ok(etapes?.some((e) => e.x > 70), 'passe au bout du mur');
    assert.equal(chemin(a, b, { obstacles: mur(-200, 200), limites, portee: 3 }), null);
});
