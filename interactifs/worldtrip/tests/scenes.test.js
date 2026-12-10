import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { RAYON, obstaclesAuSol, pasPersonnage, touche } from '../src/logique/deplacement.js';
import { PORTEE, aPortee } from '../src/logique/proximite.js';
import { chemin, commandeVers } from '../src/logique/trajet.js';
import { CONTENU_LOT1, FORMES, PNJ, obstaclesDeDestination, obstaclesDesPoints, pointsDeScene } from '../src/logique/voyage.js';

const dossier = new URL('../src/scenes/', import.meta.url);
const ids = readdirSync(dossier, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const plan = (id) => JSON.parse(readFileSync(new URL(`${id}/plan.json`, dossier)));
const surEmplacement = (scene, e, type) => ({ id: `essai-${e.id}`, emplacement: e.id, ...(type === 'objet' ? { forme: 'amphore' } : {}) });

/** Remplit tous les emplacements d'une scène (le pire cas pour circuler : tout est occupé). */
function plein(scene) {
    const contenu = { pnj: [], objets: [] };
    for (const e of scene.emplacements) {
        if (e.pour.includes('pnj')) contenu.pnj.push(surEmplacement(scene, e, 'pnj'));
        else contenu.objets.push(surEmplacement(scene, e, 'objet'));
    }
    return pointsDeScene(scene, contenu);
}

function suivre(depart, etapes, obstacles, limites) {
    let etat = { ...depart };
    for (const etape of etapes) {
        for (let n = 0; n < 3000 && Math.hypot(etape.x - etat.x, etape.z - etat.z) > 0.3; n++) {
            etat = pasPersonnage(etat, commandeVers(etat, etape), { lacet: 0, course: false, dt: 1 / 30, obstacles, limites });
        }
    }
    return etat;
}

test('catalogue : au moins le marché et le village, chacun avec son plan et son modèle', () => {
    assert.ok(ids.includes('marche') && ids.includes('village'));
    for (const id of ids) {
        const s = plan(id);
        assert.equal(s.id, id);
        assert.ok(s.titre && s.texte && s.limites && s.depart, id);
        assert.ok(existsSync(new URL(`../public/${s.modele}`, import.meta.url)), `${id} : ${s.modele} manquant`);
    }
});

for (const id of ids) {
    const scene = plan(id);
    const sol = obstaclesAuSol(scene.obstacles);

    test(`${id} : 6 à 10 emplacements, identifiants et libellés uniques, réservés aux PNJ, aux objets ou aux deux`, () => {
        assert.ok(scene.emplacements.length >= 6 && scene.emplacements.length <= 10, `${scene.emplacements.length} emplacements`);
        assert.equal(new Set(scene.emplacements.map((e) => e.id)).size, scene.emplacements.length);
        assert.equal(new Set(scene.emplacements.map((e) => e.libelle)).size, scene.emplacements.length);
        for (const e of scene.emplacements) {
            assert.match(e.id, /^[a-z0-9-]+$/);
            assert.ok(e.pour.length > 0 && e.pour.every((t) => t === 'pnj' || t === 'objet'), e.id);
            assert.ok(Number.isFinite(e.x) && Number.isFinite(e.z) && Number.isFinite(e.angle), e.id);
        }
    });

    test(`${id} : départ libre, aucun emplacement dans un obstacle ni hors des limites, ni trop près d'un autre`, () => {
        assert.ok(!sol.some((o) => touche(scene.depart.x, scene.depart.z, RAYON, o)), 'départ');
        const grand = Math.max(PNJ.rayon, ...Object.values(FORMES).map((f) => f.rayon));
        const { limites } = scene;
        for (const e of scene.emplacements) {
            assert.ok(!sol.some((o) => touche(e.x, e.z, grand, o)), `${e.id} dans un obstacle`);
            assert.ok(e.x - grand > limites.minX && e.x + grand < limites.maxX && e.z - grand > limites.minZ && e.z + grand < limites.maxZ, `${e.id} hors des limites`);
            assert.ok(Math.hypot(e.x - scene.depart.x, e.z - scene.depart.z) > grand + RAYON, `${e.id} sur le départ`);
            for (const f of scene.emplacements) {
                if (f !== e) assert.ok(Math.hypot(e.x - f.x, e.z - f.z) > 2 * grand + 2 * RAYON, `${e.id} trop près de ${f.id}`);
            }
        }
    });

    test(`${id} : tous les emplacements occupés, un chemin mène depuis le départ à portée de chacun (vraie logique de déplacement)`, () => {
        const points = plein(scene);
        assert.equal(points.length, scene.emplacements.length);
        const obstacles = obstaclesAuSol(obstaclesDeDestination(scene, points));
        assert.ok(!obstacles.some((o) => touche(scene.depart.x, scene.depart.z, RAYON, o)));
        for (const point of points) {
            const etapes = chemin(scene.depart, point, { obstacles, limites: scene.limites, portee: PORTEE });
            assert.ok(etapes, `${point.emplacement} : aucun chemin`);
            const arrivee = suivre(scene.depart, etapes, obstacles, scene.limites);
            assert.ok(Math.hypot(arrivee.x - point.x, arrivee.z - point.z) <= PORTEE, `${point.emplacement} : arrivée à ${Math.hypot(arrivee.x - point.x, arrivee.z - point.z).toFixed(2)} m`);
        }
    });
}

test('formes : chacune est un nœud de objets.glb (le jeu le copie sur l’emplacement de l’objet)', () => {
    const glb = readFileSync(new URL('../public/modeles/objets.glb', import.meta.url));
    const gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
    const noeuds = gltf.nodes.map((n) => n.name);
    for (const forme of Object.keys(FORMES)) assert.ok(noeuds.includes(forme), `${forme} absent de objets.glb`);
});

test('lot 1 : Rosa et les deux objets sont replacés sur les emplacements du marché, aux mêmes endroits', () => {
    const points = pointsDeScene(plan('marche'), CONTENU_LOT1.marche);
    assert.deepEqual(points.map((p) => [p.id, p.type, p.x, p.z]), [['pnj', 'pnj', -9, -0.4], ['objet1', 'objet', 9, 2.4], ['objet2', 'objet', 3.2, -5.5]]);
    assert.equal(aPortee({ x: -9, z: 1.7 + RAYON + 0.01 }, points).id, 'pnj');
    const obstacles = obstaclesDesPoints(points);
    assert.equal(obstacles.find((o) => o.nom === 'objet2').objet, 'objet2');
    assert.equal(obstacles.find((o) => o.nom === 'pnj').objet, undefined);
});

test('un élément invalide est ignoré et signalé : emplacement inconnu, réservé à l’autre type, déjà pris, forme inconnue', () => {
    const messages = [];
    const points = pointsDeScene(plan('marche'), {
        pnj: [{ id: 'a', emplacement: 'nulle-part' }, { id: 'b', emplacement: 'sous-arcade' }],
        objets: [
            { id: 'c', emplacement: 'etal-poissons', forme: 'amphore' },
            { id: 'd', emplacement: 'sous-arcade', forme: 'amphore' },
            { id: 'e', emplacement: 'bord-de-mer', forme: 'soucoupe' },
            { id: 'f', emplacement: 'bord-de-mer', forme: 'cagette' },
        ],
    }, (m) => messages.push(m));
    assert.deepEqual(points.map((p) => p.id), ['b', 'f']);
    assert.equal(messages.length, 4);
});
