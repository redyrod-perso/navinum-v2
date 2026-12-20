/*
 * Lieux et joueurs sur la carte, rejoindre un coéquipier (#529) : lieux nommés lus dans le plan de la scène (lieux du
 * voyage rapide, embarcadères du ferry, repères), noms lisibles sans chevauchement, pastilles des coéquipiers (ramenées
 * au bord de la mini-carte), point d'arrivée de « Aller près de <joueur> » marchable (jamais dans l'eau, un mur ou un
 * quartier fermé, jamais de l'autre côté d'un mur) et règles du bouton (traversée, à bord, délai).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    TAILLE_NOM_LIEU, boiteNom, cadre, lieuxDeLaCarte, nomsLisibles, pastilleDansCadre, pastillesCoequipiers,
} from '../src/logique/carte.js';
import { RAYON, libre, obstaclesAuSol } from '../src/logique/deplacement.js';
import { DELAI_REJOINDRE, ECART_REJOINDRE, pointPres, rejoindrePermis } from '../src/logique/equipe.js';
import { indexer } from '../src/logique/grille.js';
import { obstaclesFermes, lireQuartiers, quartiersFermes } from '../src/logique/quartiers.js';

const marseille = JSON.parse(readFileSync(new URL('../src/scenes/marseille/plan.json', import.meta.url)));
const marche = JSON.parse(readFileSync(new URL('../src/scenes/marche/plan.json', import.meta.url)));
const LIMITES = { minX: -50, maxX: 50, minZ: -50, maxZ: 50 };
const mur = (x0, z0, x1, z1) => ({ min: [x0, 0, z0], max: [x1, 3, z1] });

test('les lieux nommés sont lus dans le plan de la scène : lieux, embarcadères du ferry, repères', () => {
    const lieux = lieuxDeLaCarte({
        lieux: [{ id: 'halles', nom: 'Les halles', x: 10, z: 20 }, { id: 'sans-nom', x: 0, z: 0 }],
        ferry: { nom: 'Le bac', embarcaderes: [{ id: 'nord', passeur: { x: 1, z: 2 } }, { id: 'sud', passeur: { x: 3, z: 4 } }] },
        reperes: [{ id: 'eglise', nom: 'Église', x: 5, z: 6 }, { id: 'halles', nom: 'Doublon', x: 0, z: 0 }, { nom: 'Sans id', x: 1, z: 1 }],
    });
    assert.deepEqual(lieux, [
        { id: 'halles', nom: 'Les halles', x: 10, z: 20, type: 'lieu' },
        { id: 'ferry:nord', nom: 'Le bac', x: 1, z: 2, type: 'ferry' },
        { id: 'ferry:sud', nom: 'Le bac', x: 3, z: 4, type: 'ferry' },
        { id: 'eglise', nom: 'Église', x: 5, z: 6, type: 'repere' },
    ]);
    assert.deepEqual(lieuxDeLaCarte({}), [], 'une scène sans lieux n’en montre aucun');
});

test('Marseille : les halles, les deux embarcadères du ferry-boat et tous les lieux du voyage rapide ont un nom', () => {
    const lieux = lieuxDeLaCarte(marseille);
    assert.equal(lieux.filter((l) => l.type === 'lieu').length, marseille.lieux.length);
    assert.equal(lieux.filter((l) => l.type === 'ferry').length, 2);
    assert.ok(lieux.some((l) => /halles/i.test(l.nom)), 'les halles se situent sur la carte');
    assert.ok(lieux.every((l) => l.nom && Number.isFinite(l.x) && Number.isFinite(l.z)));
    assert.deepEqual(lieuxDeLaCarte(marche).filter((l) => l.type !== 'lieu'), [], 'une petite scène sans ferry ni repère');
});

test('noms lisibles : un nom qui en chevaucherait un autre est sauté, il revient quand on rapproche', () => {
    const lieux = [{ id: 'a', nom: 'Hôtel de ville', x: 0, z: 0 }, { id: 'b', nom: 'Place voisine', x: 30, z: 0 }, { id: 'c', nom: 'Loin', x: 0, z: 200 }];
    // Carte agrandie sur téléphone : 700 m sur ~340 px, ~2 m par pixel : les noms de a et b se chevauchent
    const k = 700 / 340;
    assert.ok(boiteNom(lieux[0], k).x1 > boiteNom(lieux[1], k).x0);
    assert.deepEqual(nomsLisibles(lieux, k), ['a', 'c'], 'le premier (prioritaire) est gardé');
    assert.deepEqual(nomsLisibles(lieux, 0.25), ['a', 'b', 'c'], 'rapproché, tout se lit');
    const b = boiteNom(lieux[2], 1);
    assert.ok(b.z0 > 200 && b.z1 - b.z0 >= TAILLE_NOM_LIEU, 'le nom s’écrit sous le repère, à taille constante');
});

test('pastilles des coéquipiers : couleur du rang, initiale, position du jeu ; ramenées au bord hors du cadre', () => {
    const vus = [
        { nom: 'Tom', initiale: 'T', rang: 2, x: 10, z: -5, angle: 0 },
        { nom: 'Sans position', initiale: 'S', rang: 3 },
    ];
    assert.deepEqual(pastillesCoequipiers(vus), [{ nom: 'Tom', initiale: 'T', couleur: 2, x: 10, z: -5 }]);
    assert.deepEqual(pastillesCoequipiers(null), []);
    const carte = { minX: -100, minZ: -100, maxX: 100, maxZ: 100, largeur: 200, hauteur: 200 };
    const c = cadre(carte, { x: 0, z: 0 }, 40, 1); // mini-carte : 40 m autour du joueur
    assert.deepEqual(pastilleDansCadre(c, { x: 10, z: -5 }, 2), { x: 10, z: -5, dehors: false });
    assert.deepEqual(pastilleDansCadre(c, { x: 90, z: 0 }, 2), { x: 18, z: 0, dehors: true }, 'loin à l’est : au bord droit');
    assert.deepEqual(pastilleDansCadre(c, { x: -90, z: -90 }, 2), { x: -18, z: -18, dehors: true }, 'au nord-ouest : dans le coin');
    // Mini-carte ronde (écran tactile) : ramenée sur le cercle inscrit, pas dans le coin caché
    const rond = pastilleDansCadre(c, { x: -90, z: -90 }, 2, { rond: true });
    assert.ok(rond.dehors && Math.abs(Math.hypot(rond.x, rond.z) - 18) < 1e-9 && Math.abs(rond.x - rond.z) < 1e-9);
    assert.deepEqual(pastilleDansCadre(c, { x: 10, z: -5 }, 2, { rond: true }), { x: 10, z: -5, dehors: false });
});

test('« Aller près de » : arrivée marchable derrière le coéquipier, tournée vers lui', () => {
    const obstacles = indexer([]);
    const tom = { x: 0, z: 0, angle: 0 }; // regarde vers +z
    const p = pointPres(tom, obstacles, LIMITES);
    assert.ok(Math.abs(p.x) < 1e-9 && Math.abs(p.z + ECART_REJOINDRE) < 1e-9, 'derrière lui');
    assert.ok(Math.abs(p.angle) < 1e-9, 'tourné vers lui');
    assert.ok(libre(p.x, p.z, RAYON, obstacles));
});

test('« Aller près de » : jamais de l’autre côté d’un mur ou d’un quai, ni dans l’eau', () => {
    // Tom dos à un mur (le quai) : derrière lui le mur, puis l'eau (obstacle de mer, comme sur une grande scène)
    const eau = mur(-50, -50, 50, -0.6);
    const quai = mur(-50, -0.6, 50, -0.5);
    const obstacles = indexer(obstaclesAuSol([eau, quai]));
    const tom = { x: 0, z: 0, angle: 0 };
    const p = pointPres(tom, obstacles, LIMITES);
    assert.ok(p.z > -0.5, 'du côté de la terre');
    assert.ok(libre(p.x, p.z, RAYON, obstacles), 'jamais dans l’eau ni dans le mur');
    assert.ok(Math.hypot(p.x - tom.x, p.z - tom.z) >= ECART_REJOINDRE / 2, 'à côté de lui, pas sur lui');
});

test('« Aller près de » : dans une ruelle étroite, on arrive devant ou derrière, jamais dans les murs', () => {
    // Ruelle nord-sud de 1,2 m de large ; Tom regarde vers l'est (angle π/2), dans le mur
    const obstacles = indexer(obstaclesAuSol([mur(-50, -50, -0.6, 50), mur(0.6, -50, 50, 50)]));
    const p = pointPres({ x: 0, z: 0, angle: Math.PI / 2 }, obstacles, LIMITES);
    assert.ok(libre(p.x, p.z, RAYON, obstacles));
    assert.ok(Math.abs(p.z) >= ECART_REJOINDRE / 2, 'le long de la ruelle');
});

test('« Aller près de » : coéquipier sur l’eau (à bord) ou hors de la scène : pas de point', () => {
    const obstacles = indexer(obstaclesAuSol([mur(-50, -50, 50, 50)])); // tout est eau
    assert.equal(pointPres({ x: 0, z: 0, angle: 0 }, obstacles, LIMITES), null);
    assert.equal(pointPres({ x: 500, z: 0, angle: 0 }, indexer([]), LIMITES), null);
});

test('« Aller près de » : jamais dans un quartier fermé (obstacles des quartiers fermés compris)', () => {
    const quartiers = lireQuartiers({
        quartiers: [{ id: 'ferme', nom: 'Fermé', terrain: 't.glb', polygone: [[-0.5, -50], [50, -50], [50, 50], [-0.5, 50]], ouvreApres: 1 }],
    });
    const fermes = quartiersFermes(quartiers, { missions: [{ id: 'm1', titre: 'Mission' }] });
    assert.equal(fermes.length, 1);
    const obstacles = indexer(obstaclesFermes(quartiers, fermes));
    // Tom au bord du quartier fermé, il le regarde (angle π/2 = vers +x) : on n'arrive pas dedans
    const p = pointPres({ x: -1, z: 0, angle: Math.PI / 2 }, obstacles, LIMITES);
    assert.ok(p && p.x < -0.5 && libre(p.x, p.z, RAYON, obstacles));
});

test('« Aller près de » : refusé pendant la traversée, quand il est à bord, et moins de 5 s après la précédente', () => {
    assert.deepEqual(rejoindrePermis({ maintenant: 0 }), { permis: true, raison: null });
    assert.equal(rejoindrePermis({ enTraversee: true, maintenant: 0 }).permis, false);
    assert.equal(rejoindrePermis({ aBord: true, maintenant: 0 }).permis, false);
    assert.deepEqual(rejoindrePermis({ dernier: 1000, maintenant: 3000 }), { permis: false, raison: 'Encore 3 s' });
    assert.equal(rejoindrePermis({ dernier: 1000, maintenant: 1000 + DELAI_REJOINDRE }).permis, true);
});
