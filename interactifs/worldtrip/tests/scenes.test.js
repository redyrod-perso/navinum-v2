import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { VOYAGE_DU_MARCHE } from '../outils/schema.js';
import { RAYON, obstaclesAuSol, pasPersonnage, touche } from '../src/logique/deplacement.js';
import { PORTEE, RAYON_AUTOUR, aPortee } from '../src/logique/proximite.js';
import { chemin, commandeVers, nouveauTrajet, suivreTrajet } from '../src/logique/trajet.js';
import { ACCESSOIRES, APPARENCES, FORMES, LIMITES, PNJ, lireVoyage, pieceVisible, obstaclesDeDestination, obstaclesDesPoints, pointsDeScene } from '../src/logique/voyage.js';
import { indexer } from '../src/logique/grille.js';
import { terrainsDe } from './aide-terrains.js';
import { modeleDe } from '../src/logique/personnages.js';

const dossier = new URL('../src/scenes/', import.meta.url);
const ids = readdirSync(dossier, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const plan = (id) => JSON.parse(readFileSync(new URL(`${id}/plan.json`, dossier)));

/** Plan tel que le jeu le voit (src/scene/monde.js) : avec les obstacles des terrains et la mer, s'ils sont générés. */
function planDuJeu(id) {
    const s = plan(id);
    const terrains = terrainsDe(s);
    return terrains ? { ...s, obstacles: [...s.obstacles, ...terrains.obstacles, { nom: 'mer', mer: terrains.relief }] } : s;
}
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

/**
 * Trajet vers un lieu proche marché comme dans le jeu (src/scene/monde.js) : 30 images par seconde, suivreTrajet() (abandon
 * si coincé) et pasPersonnage(). Rend { fin, position }.
 */
export function marcher(depart, cible, obstacles, limites, secondes = 60) {
    const etapes = chemin(depart, cible, { obstacles, limites, portee: PORTEE });
    if (etapes === null) return { fin: 'aucun chemin', position: depart };
    const trajet = nouveauTrajet(etapes, 0);
    let etat = { ...depart, angle: 0 };
    for (let image = 1; image < 30 * secondes; image++) {
        const suite = suivreTrajet(trajet, etat, (image * 1000) / 30);
        if (!suite.etape) return { fin: suite.fin ? 'arrivé' : 'coincé', position: etat };
        etat = pasPersonnage(etat, commandeVers(etat, suite.etape), { lacet: 0, course: false, dt: 1 / 30, obstacles, limites });
    }
    return { fin: 'trop long', position: etat };
}

test('catalogue : le marché, le village et Marseille, chacun avec son plan et son modèle (ou ses quartiers)', () => {
    // src/scenes/index.js importe du JSON à la manière de Vite : on le lit au lieu de l'importer
    const index = readFileSync(new URL('index.js', dossier), 'utf8');
    for (const id of ids) assert.match(index, new RegExp(`from './${id}/plan\\.json'`), `${id} absent de src/scenes/index.js`);
    assert.ok(ids.includes('marche') && ids.includes('village') && ids.includes('marseille'));
    for (const id of ids) {
        const s = plan(id);
        assert.equal(s.id, id);
        assert.ok(s.titre && s.texte && s.limites && s.depart, id);
        if (s.quartiers) {
            // Grande scène : modèles et terrains hors Git, déclarés au manifeste (tests/terrain.test.js)
            assert.ok(!s.modele && s.quartiers.length > 0, id);
            for (const q of s.quartiers) assert.ok(q.id && q.nom && q.modele && q.allege && q.terrain, `${id}/${q.id}`);
        } else {
            assert.ok(existsSync(new URL(`../public/${s.modele}`, import.meta.url)), `${id} : ${s.modele} manquant`);
        }
    }
});

for (const id of ids) {
    const scene = planDuJeu(id);
    const sol = indexer(obstaclesAuSol(scene.obstacles));
    // Une grande scène accueille jusqu'à LIMITES.pnj PNJ et LIMITES.objets objets, chacun sur son emplacement (#488)
    const maxEmplacements = scene.quartiers ? LIMITES.pnj + LIMITES.objets : 10;

    if (scene.quartiers) {
        test(`${id} : terrains des quartiers chargés pour les tests de circulation`, {
            skip: !terrainsDe(scene) && 'ressources/terrains absent (blender -b -P outils/blender/marseille.py) : obstacles du plan seuls',
        }, () => assert.ok(sol.length > 1000));
    }

    test(`${id} : 6 à ${maxEmplacements} emplacements, identifiants et libellés uniques, réservés aux PNJ, aux objets ou aux deux`, () => {
        assert.ok(scene.emplacements.length >= 6 && scene.emplacements.length <= maxEmplacements, `${scene.emplacements.length} emplacements`);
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

    /**
     * Grande scène (#493) : les emplacements sont dans toute la ville, on n'y va pas d'un trait depuis le départ. Chacun
     * est atteint à pied depuis l'endroit le plus proche où l'on arrive autrement : le départ, un lieu de la mini-carte
     * (voyage rapide, #492) ou l'arrivée d'un ferry-boat ; la liste des lieux proches ne guide qu'entre points proches
     * (RAYON_AUTOUR) : on ne vérifie les trajets d'un emplacement à l'autre qu'entre ceux-là.
     */
    const origines = scene.quartiers
        ? [scene.depart, ...(scene.lieux ?? []), ...(scene.ferry?.embarcaderes ?? []).map((e) => e.arrivee)]
        : [scene.depart];
    const origine = (point) => origines.reduce((a, b) => (Math.hypot(b.x - point.x, b.z - point.z) < Math.hypot(a.x - point.x, a.z - point.z) ? b : a));
    const voisins = (a, b) => !scene.quartiers || Math.hypot(a.x - b.x, a.z - b.z) <= RAYON_AUTOUR;

    if (scene.quartiers) {
        test(`${id} : grande scène, chaque emplacement est à pied (moins de 2 min) d'un lieu de la carte, d'une arrivée du ferry-boat ou du départ`, () => {
            const points = plein(scene);
            const obstacles = indexer(obstaclesAuSol(obstaclesDeDestination(scene, points)));
            for (const point of points) {
                // Un voyage rapide ou un ferry-boat qui arrive sur un PNJ ou un objet y coincerait le personnage
                for (const o of origines) assert.ok(Math.hypot(o.x - point.x, o.z - point.z) > 2, `${point.emplacement} sur l'arrivée ${o.x}, ${o.z}`);
                const de = origine(point);
                assert.ok(Math.hypot(de.x - point.x, de.z - point.z) < 150, `${point.emplacement} : à ${Math.hypot(de.x - point.x, de.z - point.z).toFixed(0)} m du lieu le plus proche`);
                const r = marcher(de, point, obstacles, scene.limites, 120);
                assert.equal(r.fin, 'arrivé', `${point.emplacement} depuis ${de.x}, ${de.z} : ${r.fin}`);
            }
        });
    }

    test(`${id} : tous les emplacements occupés, un chemin mène depuis le départ à portée de chacun (vraie logique de déplacement)`, () => {
        const tous = plein(scene);
        assert.equal(tous.length, scene.emplacements.length);
        const obstacles = indexer(obstaclesAuSol(obstaclesDeDestination(scene, tous)));
        const points = tous.filter((p) => !scene.quartiers || Math.hypot(p.x - scene.depart.x, p.z - scene.depart.z) < 100);
        assert.ok(!obstacles.some((o) => touche(scene.depart.x, scene.depart.z, RAYON, o)));
        for (const point of points) {
            const etapes = chemin(scene.depart, point, { obstacles, limites: scene.limites, portee: PORTEE });
            assert.ok(etapes, `${point.emplacement} : aucun chemin`);
            const arrivee = suivre(scene.depart, etapes, obstacles, scene.limites);
            assert.ok(Math.hypot(arrivee.x - point.x, arrivee.z - point.z) <= PORTEE, `${point.emplacement} : arrivée à ${Math.hypot(arrivee.x - point.x, arrivee.z - point.z).toFixed(2)} m`);
        }
    });

    test(`${id} : scène pleine, d'un emplacement à n'importe quel autre, le personnage arrive (trajets de plusieurs étapes, règle du jeu)`, () => {
        const points = plein(scene);
        const obstacles = indexer(obstaclesAuSol(obstaclesDeDestination(scene, points)));
        const arrivees = new Map();
        for (const point of points) {
            const r = marcher(origine(point), point, obstacles, scene.limites, 120);
            assert.equal(r.fin, 'arrivé', `départ → ${point.id}`);
            arrivees.set(point.id, r.position);
        }
        for (const de of points) {
            for (const vers of [...points, { id: 'sortie', ...scene.sortie }]) {
                if (vers === de || !voisins(de, vers)) continue;
                const r = marcher(arrivees.get(de.id), vers, obstacles, scene.limites);
                assert.equal(r.fin, 'arrivé', `${de.id} → ${vers.id} : ${r.fin} en ${r.position.x.toFixed(1)}, ${r.position.z.toFixed(1)}`);
                assert.ok(Math.hypot(r.position.x - vers.x, r.position.z - vers.z) <= PORTEE);
            }
        }
    });

    test(`${id} : point de sortie dans les limites, hors des obstacles, atteint depuis le départ même scène pleine`, () => {
        const { sortie, limites } = scene;
        assert.ok(sortie && sortie.libelle && Number.isFinite(sortie.x) && Number.isFinite(sortie.z), 'sortie');
        assert.ok(!scene.emplacements.some((e) => e.id === 'sortie'), 'un emplacement ne s’appelle pas « sortie »');
        assert.ok(sortie.x > limites.minX && sortie.x < limites.maxX && sortie.z > limites.minZ && sortie.z < limites.maxZ, 'hors des limites');
        const obstacles = indexer(obstaclesAuSol(obstaclesDeDestination(scene, plein(scene))));
        assert.ok(!obstacles.some((o) => touche(sortie.x, sortie.z, RAYON, o)), 'dans un obstacle');
        const etapes = chemin(scene.depart, sortie, { obstacles, limites, portee: PORTEE });
        assert.ok(etapes, 'aucun chemin');
        const arrivee = suivre(scene.depart, etapes, obstacles, limites);
        assert.ok(Math.hypot(arrivee.x - sortie.x, arrivee.z - sortie.z) <= PORTEE, 'trop loin');
    });
}

test('formes : chacune est un nœud de objets.glb (le jeu le copie sur l’emplacement de l’objet)', () => {
    const glb = readFileSync(new URL('../public/modeles/objets.glb', import.meta.url));
    const gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
    const noeuds = gltf.nodes.map((n) => n.name);
    for (const forme of Object.keys(FORMES)) assert.ok(noeuds.includes(forme), `${forme} absent de objets.glb`);
    // Chaque forme a son dessin pour le carnet (fiche sans image de la médiathèque)
    for (const forme of Object.keys(FORMES)) assert.ok(existsSync(new URL(`../public/images/${forme}.svg`, import.meta.url)), `${forme}.svg manquant`);
});

test('costumes de 1880 (#493) : accessoires du personnage montrés aux seuls PNJ qui les portent, jamais au joueur', () => {
    // Matières du personnage réaliste (#519) : décrites par src/personnages.json (le modèle est hors du build)
    const personnages = JSON.parse(readFileSync(new URL('../src/personnages.json', import.meta.url), 'utf8'));
    const matieres = Object.keys(personnages.personnage.triangles);
    assert.ok(matieres.includes('sac'), 'matière sac absente de personnage.glb');
    // Les accessoires sont sur les modèles des PNJ (homme, femme, ancien), pas sur celui du joueur
    for (const m of ['homme', 'femme', 'ancien']) {
        for (const a of ['chapeau', 'casquette', 'foulard', 'tablier']) assert.ok(a in personnages[m].triangles, `matière ${a} absente de ${m}.glb`);
    }
    for (const a of ['foulard', 'bonnet', 'chapeau', 'chignon', 'chale', 'tablier']) assert.ok(a in personnages.femme1880.triangles, `matière ${a} absente de femme1880.glb`);
    // Le joueur (sans apparence) : ni chapeau, ni tablier… mais son t-shirt et son sac
    for (const a of ACCESSOIRES) assert.equal(pieceVisible(null, a), false, a);
    assert.ok(pieceVisible(null, 'vetement') && pieceVisible(null, 'sac'));
    // Les apparences d'aujourd'hui n'ont pas d'accessoire
    assert.equal(pieceVisible(APPARENCES.marchande, 'tablier'), false);
    assert.ok(pieceVisible(APPARENCES.marchande, 'sac'));
    // Poissonnière : foulard et tablier teints, pas de casquette, pas de sac à dos
    const p = APPARENCES.poissonniere;
    assert.deepEqual(['chapeau', 'casquette', 'foulard', 'tablier', 'sac', 'peau'].map((m) => pieceVisible(p, m)), [false, false, true, true, false, true]);
    for (const [id, a] of Object.entries(APPARENCES)) {
        for (const acc of a.accessoires ?? []) {
            assert.ok(ACCESSOIRES.includes(acc), `${id} : ${acc} inconnu`);
            assert.ok(Array.isArray(a[acc]) && a[acc].length === 3, `${id} : couleur de ${acc}`);
            assert.ok(acc in personnages[modeleDe(a)].triangles, `${id} : ${acc} absent de son modèle ${modeleDe(a)}`);
        }
        for (const m of a.sans ?? []) assert.ok(matieres.includes(m), `${id} : ${m} n'est pas une matière du personnage`);
    }
});

test('lot 1 : Rosa et les deux objets sont replacés sur les emplacements du marché, aux mêmes endroits', () => {
    const [{ points }] = lireVoyage({ destinations: VOYAGE_DU_MARCHE }, { marche: plan('marche') });
    assert.deepEqual(points.map((p) => [p.id, p.type, p.x, p.z]), [['etal-poissons', 'pnj', -9, -0.4], ['devant-citrons', 'objet', 9, 2.4], ['pres-fontaine', 'objet', 3.2, -5.5]]);
    assert.equal(aPortee({ x: -9, z: 1.7 + RAYON + 0.01 }, points).id, 'etal-poissons');
    const obstacles = obstaclesDesPoints(points);
    assert.equal(obstacles.find((o) => o.nom === 'pres-fontaine').objet, 'pres-fontaine');
    assert.equal(obstacles.find((o) => o.nom === 'etal-poissons').objet, undefined);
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
