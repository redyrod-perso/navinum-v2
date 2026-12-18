/*
 * Grande scène « Marseille vers 1880 » (#488) : on marche sur les vrais terrains des quartiers (ressources hors Git,
 * générés par outils/blender/marseille.py ; tests sautés s'ils sont absents), comme dans le jeu (src/scene/monde.js) :
 * obstacles des terrains et mer rangés dans une grille, 30 images par seconde, suivreTrajet() et pasPersonnage().
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RAYON, libre, obstaclesAuSol, pasPersonnage } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { PORTEE } from '../src/logique/proximite.js';
import { hauteurSol, NIVEAU_MER } from '../src/logique/terrain.js';
import { chemin, commandeVers, nouveauTrajet, suivreTrajet } from '../src/logique/trajet.js';
import { terrainsDe } from './aide-terrains.js';

const plan = JSON.parse(readFileSync(new URL('../src/scenes/marseille/plan.json', import.meta.url)));
const terrains = terrainsDe(plan);
const absent = !terrains && 'ressources/terrains absent (blender -b -P outils/blender/marseille.py)';
const tous = terrains ? obstaclesAuSol([...terrains.obstacles, { nom: 'mer', mer: terrains.relief }]) : [];
const obstacles = indexer(tous);

/**
 * Marche de `depart` jusqu'à `cible` par chemin() puis image par image (au plus `secondes`). Toutes les 10 images, la
 * position est revérifiée contre tous les obstacles, sans la grille. Rend { fin, position, altitudes, sautMax }.
 */
function marcher(depart, cible, secondes) {
    const etapes = chemin(depart, cible, { obstacles, limites: plan.limites, portee: PORTEE });
    assert.ok(etapes, 'aucun chemin');
    const trajet = nouveauTrajet(etapes, 0);
    let etat = { ...depart, angle: 0 };
    let sol = hauteurSol(terrains.relief, etat.x, etat.z);
    const altitudes = [sol];
    let sautMax = 0;
    for (let image = 1; image < 30 * secondes; image++) {
        const suite = suivreTrajet(trajet, etat, (image * 1000) / 30);
        if (!suite.etape) return { fin: suite.fin ? 'arrivé' : 'coincé', position: etat, altitudes, sautMax };
        etat = pasPersonnage(etat, commandeVers(etat, suite.etape), { lacet: 0, course: false, dt: 1 / 30, obstacles, limites: plan.limites });
        const y = hauteurSol(terrains.relief, etat.x, etat.z);
        sautMax = Math.max(sautMax, Math.abs(y - sol));
        sol = y;
        altitudes.push(y);
        if (image % 10 === 0) {
            assert.ok(libre(etat.x, etat.z, RAYON, tous), `dans un obstacle en ${etat.x.toFixed(1)}, ${etat.z.toFixed(1)}`);
            assert.ok(y > NIVEAU_MER, `dans la mer en ${etat.x.toFixed(1)}, ${etat.z.toFixed(1)}`);
        }
    }
    return { fin: 'trop long', position: etat, altitudes, sautMax };
}

test('Marseille : du quai des Belges au fort Saint-Jean à pied, sans traverser bâtiment ni mer, en suivant le sol', { skip: absent }, () => {
    const fort = { x: -1050, z: -80 }; // devant le fort Saint-Jean, à l'entrée du port (17,8 m)
    const r = marcher(plan.depart, fort, 15 * 60);
    assert.equal(r.fin, 'arrivé', `${r.fin} en ${r.position.x.toFixed(1)}, ${r.position.z.toFixed(1)}`);
    assert.ok(Math.hypot(r.position.x - fort.x, r.position.z - fort.z) <= PORTEE);
    // Le personnage monte du quai (1,2 m) au fort, sans à-coup d'une image à l'autre
    assert.ok(r.altitudes[0] < 3 && r.altitudes.at(-1) > 12, `${r.altitudes[0]} → ${r.altitudes.at(-1)}`);
    assert.ok(r.sautMax < 0.3, `saut de ${r.sautMax.toFixed(2)} m`);
});

test('Marseille : on entre dans le fort Saint-Jean par sa porte, côté ville ; les remparts arrêtent le personnage (#490)', { skip: absent }, () => {
    const porte = { x: -975, z: -42 }; // entre les deux bouts de rempart (outils/ign/1880.json)
    const fosse = { x: -945, z: -75 }; // dans le fossé, au pied du rempart est
    const cour = { x: -1005, z: -60 }; // dans le fort
    const etapes = chemin(fosse, cour, { obstacles, limites: plan.limites, portee: PORTEE });
    assert.ok(etapes, 'aucun chemin');
    assert.ok(etapes.some((p) => Math.hypot(p.x - porte.x, p.z - porte.z) < 6), 'le chemin ne passe pas par la porte');
    const r = marcher(fosse, cour, 120);
    assert.equal(r.fin, 'arrivé', `${r.fin} en ${r.position.x.toFixed(1)}, ${r.position.z.toFixed(1)}`);
    // Tout droit vers l'ouest depuis le fossé : le rempart arrête le personnage
    let etat = { ...fosse, angle: 0 };
    for (let image = 0; image < 30 * 20; image++) {
        etat = pasPersonnage(etat, commandeVers(etat, { x: -1005, z: -75 }), { lacet: 0, course: false, dt: 1 / 30, obstacles, limites: plan.limites });
    }
    assert.ok(etat.x > -975, `le personnage a traversé le rempart (${etat.x.toFixed(1)})`);
});

test('Marseille : du quai du Port aux pentes du Panier, le personnage monte en suivant le relief', { skip: absent }, () => {
    const angle = plan.emplacements.find((e) => e.id === 'angle-quai-du-port');
    const panier = { x: -560, z: -250 }; // vers le haut du Panier (23 m)
    const r = marcher(angle, panier, 10 * 60);
    assert.equal(r.fin, 'arrivé', `${r.fin} en ${r.position.x.toFixed(1)}, ${r.position.z.toFixed(1)}`);
    assert.ok(r.altitudes.at(-1) - r.altitudes[0] > 15, `${r.altitudes[0]} → ${r.altitudes.at(-1)}`);
    assert.ok(r.sautMax < 0.3, `saut de ${r.sautMax.toFixed(2)} m`);
});

test('Marseille : la mer arrête le personnage au bord du quai des Belges', { skip: absent }, () => {
    let etat = { ...plan.depart };
    for (let image = 0; image < 30 * 40; image++) {
        // Plein ouest, vers le bassin
        etat = pasPersonnage(etat, commandeVers(etat, { x: -1000, z: etat.z }), { lacet: 0, course: false, dt: 1 / 30, obstacles, limites: plan.limites });
    }
    assert.ok(etat.x > -50 && etat.x < plan.sortie.x + 3, `${etat.x}`);
    assert.ok(hauteurSol(terrains.relief, etat.x, etat.z) > NIVEAU_MER);
});

test('Marseille : PNJ, objets et repères posés sur le relief, du quai au haut du Panier (#493)', { skip: absent }, async () => {
    const { altitudeRepere, pointsDeScene } = await import('../src/logique/voyage.js');
    const sol = (x, z) => hauteurSol(terrains.relief, x, z);
    const points = pointsDeScene(plan, {
        pnj: [{ id: 'titin', emplacement: 'montee-des-accoules' }, { id: 'rosa', emplacement: 'halles-delacroix' }],
        objets: [{ id: 'cordage', emplacement: 'rue-des-muettes', forme: 'cordage' }, { id: 'oranges', emplacement: 'milieu-du-quai', forme: 'cagette' }],
    });
    const altitude = Object.fromEntries(points.map((p) => [p.id, sol(p.x, p.z)]));
    // Le Panier est bien plus haut que le port : un PNJ posé à y = 0 y serait enterré
    assert.ok(altitude.titin > 20 && altitude.cordage > 20, JSON.stringify(altitude));
    assert.ok(altitude.rosa > 4 && altitude.oranges > NIVEAU_MER && altitude.oranges < 3, JSON.stringify(altitude));
    for (const p of points) assert.equal(altitudeRepere(p, sol), altitude[p.id] + p.hauteur);
    // Petite scène : sol plat (0), le repère à sa hauteur
    assert.equal(altitudeRepere({ x: 1, z: 2, hauteur: 2.4 }, () => 0), 2.4);
});
