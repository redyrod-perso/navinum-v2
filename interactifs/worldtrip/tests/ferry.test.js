/*
 * Ferry-boat d'une grande scène (#492, partie 2) : plan relu, passeurs (points d'intérêt et obstacles), traversée
 * permise ou non selon les quartiers fermés, mouvement du bateau (départ et accostage en douceur), places à bord ;
 * Marseille : quais à terre, bateau et trajet dans l'eau (sur les vrais terrains s'ils sont générés), route dégagée de
 * tout bateau du décor ou de la vie de la ville (#516).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    DUREE_MAX, DUREE_MIN, DUREE_TRAVERSEE, aBord, avancement, enFace, lireFerry, pointsDuFerry, positionBateau,
    resteTraversee, traversee, traverseePermise, rappelPendantTraversee,
} from '../src/logique/ferry.js';
import { libelle, verbe } from '../src/ecrans/interactions.js';
import { libre, RAYON } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { PORTEE, aPortee } from '../src/logique/proximite.js';
import { hauteurSol, NIVEAU_MER } from '../src/logique/terrain.js';
import { lireQuartiers, quartierDe, quartiersFermes } from '../src/logique/quartiers.js';
import { lireVie } from '../src/logique/vie.js';
import { lireVoyage, obstaclesDesPoints } from '../src/logique/voyage.js';
import { terrainsDe } from './aide-terrains.js';

const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, import.meta.url)));
const MARSEILLE = lire('../src/scenes/marseille/plan.json');
/** Bateaux posés par outils/blender/marseille.py : [x, z, cap, longueur, largeur] de chaque coque (versionné). */
const BATEAUX = lire('../outils/ign/bateaux.json');
const PROCHE = 1e-9;

const quai = (id, nom, z, sens) => ({
    id, nom, passeur: { x: 0, z, angle: 1 }, bateau: { x: 0, z: z + 10 * sens }, arrivee: { x: 2, z, angle: 2 },
});
const PLAN = {
    ferry: {
        nom: 'Le ferry-boat', passeur: 'Le passeur', histoire: 'Depuis 1880.', duree: 20,
        embarcaderes: [quai('nord', 'Quai nord', -100, 1), quai('sud', 'Quai sud', 100, -1)],
    },
};
const FERRY = lireFerry(PLAN);

test('ferry : relu du plan ; sans ferry, avec un embarcadère incomplet ou deux ids égaux, pas de ferry', () => {
    assert.equal(FERRY.nom, 'Le ferry-boat');
    assert.equal(FERRY.duree, 20);
    assert.deepEqual(FERRY.embarcaderes.map((e) => e.id), ['nord', 'sud']);
    assert.equal(lireFerry({}), null);
    assert.equal(lireFerry(null), null);
    assert.equal(lireFerry({ ferry: { embarcaderes: [PLAN.ferry.embarcaderes[0]] } }), null);
    assert.equal(lireFerry({ ferry: { embarcaderes: [PLAN.ferry.embarcaderes[0], { ...PLAN.ferry.embarcaderes[1], bateau: { x: 'a', z: 0 } }] } }), null);
    assert.equal(lireFerry({ ferry: { embarcaderes: [PLAN.ferry.embarcaderes[0], { ...PLAN.ferry.embarcaderes[1], id: 'nord' }] } }), null);
    // Textes et durée par défaut, durée bornée
    const minimal = lireFerry({ ferry: { embarcaderes: PLAN.ferry.embarcaderes } });
    assert.deepEqual([minimal.nom, minimal.passeur, minimal.histoire, minimal.duree], ['Le ferry-boat', 'Le passeur', '', DUREE_TRAVERSEE]);
    assert.equal(lireFerry({ ferry: { ...PLAN.ferry, duree: 1 } }).duree, DUREE_MIN);
    assert.equal(lireFerry({ ferry: { ...PLAN.ferry, duree: 9999 } }).duree, DUREE_MAX);
    assert.equal(enFace(FERRY, 'nord').id, 'sud');
    assert.equal(enFace(FERRY, 'sud').id, 'nord');
});

test('ferry : un passeur par quai, point « Monter à bord » vers l’autre quai, obstacle comme un PNJ', () => {
    const points = pointsDuFerry(FERRY);
    assert.deepEqual(points.map((p) => [p.id, p.type, p.embarcadere, p.vers]), [
        ['ferry-nord', 'ferry', 'nord', 'sud'], ['ferry-sud', 'ferry', 'sud', 'nord'],
    ]);
    assert.equal(verbe(points[0]), 'Monter à bord');
    assert.equal(libelle(points[0]), 'Le passeur du ferry-boat');
    assert.deepEqual(pointsDuFerry(null), []);
    assert.deepEqual(obstaclesDesPoints(points).map((o) => o.nom), ['ferry-nord', 'ferry-sud']);
    // À portée près du passeur seulement (pas depuis le bateau)
    assert.equal(aPortee({ x: 0, z: -100 + PORTEE - 0.5 }, points)?.id, 'ferry-nord');
    assert.equal(aPortee({ x: 0, z: -90 }, points), null);
});

test('ferry : chaque destination d’une scène avec ferry reçoit ses passeurs, pas les autres', () => {
    const scenes = { avec: { id: 'avec', titre: 'Avec', depart: { x: 0, z: 0 }, emplacements: [], ...PLAN }, sans: { id: 'sans', titre: 'Sans', depart: { x: 0, z: 0 }, emplacements: [] } };
    const voyage = lireVoyage({ destinations: [{ scene: 'avec' }, { scene: 'sans' }] }, scenes, { parDefaut: 'sans' });
    assert.deepEqual(voyage[0].points.filter((p) => p.type === 'ferry').map((p) => p.id), ['ferry-nord', 'ferry-sud']);
    assert.deepEqual(voyage[1].points.filter((p) => p.type === 'ferry'), []);
});

test('ferry : pas de traversée si l’un des deux quais est dans un quartier fermé (la mission qui l’ouvre est donnée)', () => {
    const quartiers = lireQuartiers({ quartiers: [
        { id: 'n', nom: 'Le nord', modele: 'a', terrain: 'a', polygone: [[-50, -200], [50, -200], [50, 0], [-50, 0]] },
        { id: 's', nom: 'Le sud', modele: 'b', terrain: 'b', ouvreApres: 1, polygone: [[-50, 0], [50, 0], [50, 200], [-50, 200]] },
    ] });
    const missions = [{ id: 'm1', titre: 'Le passeur' }];
    const fermes = quartiersFermes(quartiers, { missions, reussies: [], depart: { x: 0, z: -100 } });
    assert.deepEqual(fermes.map((f) => f.id), ['s']);
    for (const depuis of ['nord', 'sud']) {
        const r = traverseePermise(FERRY, depuis, { quartiers, fermes });
        assert.equal(r.permis, false, depuis);
        assert.equal(r.ferme.mission.titre, 'Le passeur');
    }
    const ouvert = quartiersFermes(quartiers, { missions, reussies: ['m1'], depart: { x: 0, z: -100 } });
    assert.deepEqual(traverseePermise(FERRY, 'nord', { quartiers, fermes: ouvert }), { permis: true, ferme: null });
    // Petite scène (sans quartiers) : toujours permis ; embarcadère inconnu : non
    assert.deepEqual(traverseePermise(FERRY, 'nord'), { permis: true, ferme: null });
    assert.equal(traverseePermise(FERRY, 'ouest', { quartiers, fermes: ouvert }).permis, false);
});

test('ferry : le bateau part et accoste en douceur, avance sans recul, arrive en face au bout de la durée', () => {
    assert.equal(avancement(0), 0);
    assert.equal(avancement(1), 1);
    assert.ok(Math.abs(avancement(0.5) - 0.5) < PROCHE, 'symétrique');
    assert.equal(avancement(-1), 0);
    assert.equal(avancement(2), 1);
    let avant = 0;
    for (let i = 1; i <= 1000; i += 1) {
        const k = avancement(i / 1000);
        assert.ok(k >= avant - PROCHE && k - avant < 0.003, `continu et croissant à ${i}`);
        avant = k;
    }
    // Vitesse presque nulle aux deux bouts
    assert.ok(avancement(0.001) < 0.0001);
    assert.ok(1 - avancement(0.999) < 0.0001);

    const tr = traversee(FERRY, 'nord');
    assert.deepEqual([tr.depart.id, tr.arrivee.id, tr.longueur, tr.duree], ['nord', 'sud', 180, 20]);
    assert.ok(Math.abs(tr.angle) < PROCHE, 'cap vers le sud (+z)');
    assert.deepEqual(positionBateau(tr, 0), { x: 0, z: -90, angle: tr.angle, fini: false });
    assert.equal(positionBateau(tr, 10).z, 0);
    assert.deepEqual(positionBateau(tr, 20), { x: 0, z: 90, angle: tr.angle, fini: true });
    assert.equal(positionBateau(tr, 25).z, 90);
    assert.deepEqual([resteTraversee(tr, 0), resteTraversee(tr, 0.5), resteTraversee(tr, 19.9), resteTraversee(tr, 30)], [20, 20, 1, 0]);
    // Retour : dans l'autre sens
    const retour = traversee(FERRY, 'sud');
    assert.equal(retour.arrivee.id, 'nord');
    assert.ok(Math.abs(Math.abs(retour.angle) - Math.PI) < PROCHE);
    assert.equal(positionBateau(retour, 20).z, -90);
});

test('ferry : places à bord tournées avec le bateau (avant, côté)', () => {
    const proche = (a, b) => assert.ok(Math.abs(a.x - b.x) < PROCHE && Math.abs(a.z - b.z) < PROCHE, JSON.stringify([a, b]));
    proche(aBord({ x: 5, z: 5, angle: 0 }), { x: 5, z: 5 });
    proche(aBord({ x: 0, z: 0, angle: 0 }, { avant: 2 }), { x: 0, z: 2 });
    proche(aBord({ x: 0, z: 0, angle: 0 }, { cote: 1 }), { x: 1, z: 0 });
    proche(aBord({ x: 0, z: 0, angle: Math.PI / 2 }, { avant: 2 }), { x: 2, z: 0 });
    proche(aBord({ x: 0, z: 0, angle: Math.PI / 2 }, { cote: 1 }), { x: 0, z: -1 });
});

test('Marseille : ferry-boat de l’hôtel de ville à la place aux Huiles, environ 30 s, ouvert dès le départ', () => {
    const ferry = lireFerry(MARSEILLE);
    assert.ok(ferry, 'plan.ferry complet');
    assert.deepEqual(ferry.embarcaderes.map((e) => e.id), ['hotel-de-ville', 'place-aux-huiles']);
    assert.equal(ferry.duree, 30);
    for (const e of ferry.embarcaderes) {
        // Le bateau à quai est en vue du passeur, on descend près du passeur
        assert.ok(Math.hypot(e.bateau.x - e.passeur.x, e.bateau.z - e.passeur.z) < 20, e.id);
        assert.ok(Math.hypot(e.arrivee.x - e.passeur.x, e.arrivee.z - e.passeur.z) < 8, e.id);
    }
    // Les deux quais sont dans le quartier du départ : la traversée ne demande aucune mission
    const quartiers = lireQuartiers(MARSEILLE);
    for (const e of ferry.embarcaderes) assert.equal(quartierDe(quartiers, e.passeur), quartierDe(quartiers, MARSEILLE.depart), e.id);
});

const terrains = terrainsDe(MARSEILLE);
test('Marseille (terrains générés) : passeurs et arrivées à terre et libres, bateau à quai et trajet dans l’eau',
    { skip: terrains ? false : 'terrains absents (voir tests/terrains.test.js)' }, () => {
        const ferry = lireFerry(MARSEILLE);
        const obstacles = indexer([...terrains.obstacles, { nom: 'mer', mer: terrains.relief }]);
        const eau = (p) => hauteurSol(terrains.relief, p.x, p.z) <= NIVEAU_MER;
        for (const e of ferry.embarcaderes) {
            assert.ok(libre(e.passeur.x, e.passeur.z, RAYON + 0.5, obstacles), `passeur ${e.id}`);
            assert.ok(libre(e.arrivee.x, e.arrivee.z, RAYON + 0.5, obstacles), `arrivée ${e.id}`);
        }
        for (const depuis of ['hotel-de-ville', 'place-aux-huiles']) {
            const tr = traversee(ferry, depuis);
            // Coque (4 m × 13,4 m, src/scene/monde.js) dans l'eau tout le long, à quai aux deux bouts compris
            for (let i = 0; i <= 50; i += 1) {
                const b = positionBateau(tr, (tr.duree * i) / 50);
                for (const avant of [-6.7, 0, 6.7]) {
                    for (const cote of [-2, 2]) {
                        const p = aBord(b, { avant, cote });
                        assert.ok(eau(p), `${depuis} ${i} (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
                    }
                }
            }
        }
    });

// Route du ferry et bateaux du port (#516). Même géométrie que outils/blender/marseille.py (COQUE_FERRY,
// DEGAGEMENT_FERRY, rectangle(), se_coupent()) : coque du ferry (COQUE de tests/vehicule-scene.test.js)
// élargie du dégagement, à chaque instant de la traversée, contre la coque de chaque bateau.
const COQUE_FERRY = { longueur: 13.4, largeur: 4 };
const DEGAGEMENT_FERRY = 2;
/** Vapeur amarré (construireVapeur() de src/scene/vie.js) : coque, proue et poupe, de -18 à +18,7 m. */
const COQUE_VAPEUR = { longueur: 37, largeur: 7 };

const rectangle = (x, z, angle, longueur, largeur) => {
    const s = Math.sin(angle);
    const c = Math.cos(angle);
    return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => [
        x + s * u * (longueur / 2) + c * v * (largeur / 2), z + c * u * (longueur / 2) - s * v * (largeur / 2),
    ]);
};
/** Polygones convexes qui se chevauchent (axes séparateurs) ; se toucher ne compte pas. */
const seCoupent = (p, q) => [p, q].every((poly) => poly.every(([xa, za], i) => {
    const [xb, zb] = poly[(i + 1) % poly.length];
    const projeter = (pts) => pts.map(([x, z]) => -(zb - za) * x + (xb - xa) * z);
    const a = projeter(p);
    const b = projeter(q);
    return Math.max(...a) > Math.min(...b) && Math.max(...b) > Math.min(...a);
}));
/** Bateaux { nom, coque } dont la coque touche celle du ferry (élargie) pendant la traversée `tr`. */
function bateauxSurLaRoute(tr, bateaux, pas = 0.5) {
    const touches = new Set();
    const n = Math.ceil(tr.longueur / pas);
    for (let i = 0; i <= n; i += 1) {
        const b = positionBateau(tr, (tr.duree * i) / n);
        const ferry = rectangle(b.x, b.z, b.angle, COQUE_FERRY.longueur + 2 * DEGAGEMENT_FERRY,
            COQUE_FERRY.largeur + 2 * DEGAGEMENT_FERRY);
        for (const bateau of bateaux) {
            const [x, z] = bateau.coque[0];
            if (Math.hypot(x - b.x, z - b.z) < 40 && seCoupent(ferry, bateau.coque)) touches.add(bateau.nom);
        }
    }
    return [...touches];
}
const bateauxDuPort = (plan, bateaux) => [
    ...bateaux.barques.map(([x, z, cap, l, w], i) => ({ nom: `barque ${i} (${x}, ${z})`, coque: rectangle(x, z, cap, l, w) })),
    ...bateaux.voiliers.map(([x, z, cap, l, w], i) => ({ nom: `voilier ${i} (${x}, ${z})`, coque: rectangle(x, z, cap, l, w) })),
    ...lireVie(plan).vapeurs.map((v, i) => ({
        nom: `vapeur ${i} (${v.x}, ${v.z})`, coque: rectangle(v.x, v.z, v.angle, COQUE_VAPEUR.longueur, COQUE_VAPEUR.largeur),
    })),
];

test('ferry : un bateau en travers de la route, ou trop près du ferry à quai, est vu ; un bateau à l’écart, non', () => {
    const tr = traversee(FERRY, 'nord'); // de (0, -90) à (0, 90)
    const bateaux = [
        { nom: 'voilier en travers', coque: rectangle(5, 10, Math.PI / 2, 34, 7.5) },
        { nom: 'barque sous le ferry à quai', coque: rectangle(1, -94, 0, 4.5, 1.6) },
        { nom: 'barque au ras du dégagement', coque: rectangle(2 + DEGAGEMENT_FERRY + 1.2, 0, 0, 6, 2) },
        { nom: 'barque derrière le quai', coque: rectangle(0, -104, 0, 4.5, 1.6) },
        { nom: 'voilier au large', coque: rectangle(60, 0, Math.PI / 2, 34, 7.5) },
    ];
    assert.deepEqual(bateauxSurLaRoute(tr, bateaux).sort(), ['barque sous le ferry à quai', 'voilier en travers']);
    assert.deepEqual(bateauxSurLaRoute(traversee(FERRY, 'sud'), bateaux).sort(), ['barque sous le ferry à quai', 'voilier en travers']);
});

test('Marseille : la route du ferry-boat, dans les deux sens et à quai, ne coupe aucun bateau du port (#516)', () => {
    const ferry = lireFerry(MARSEILLE);
    const bateaux = bateauxDuPort(MARSEILLE, BATEAUX);
    // Le relevé est complet : barques le long des quais, voiliers dans le bassin, vapeurs de la vie de la ville
    assert.ok(BATEAUX.barques.length > 1000 && BATEAUX.voiliers.length >= 8, 'outils/ign/bateaux.json complet');
    assert.ok(lireVie(MARSEILLE).vapeurs.length >= 2);
    for (const depuis of ['hotel-de-ville', 'place-aux-huiles']) {
        assert.deepEqual(bateauxSurLaRoute(traversee(ferry, depuis), bateaux), [], depuis);
    }
});

test('traversée : le rappel des touches déplié se replie au départ et se rouvre à l’arrivée (panneau lisible)', () => {
    // Écran rafraîchi à chaque image : l'état ne change qu'au départ et à l'arrivée
    let r = { ouvert: true, replie: false, enCours: false };
    r = rappelPendantTraversee(r, true);
    assert.deepEqual(r, { ouvert: false, replie: true, enCours: true });
    assert.deepEqual(rappelPendantTraversee(r, true), r, 'replié pendant toute la traversée');
    assert.deepEqual(rappelPendantTraversee(r, false), { ouvert: true, replie: false, enCours: false });
    // Rappel replié par le joueur : il le reste
    const ferme = { ouvert: false, replie: false, enCours: false };
    assert.equal(rappelPendantTraversee(rappelPendantTraversee(ferme, true), false).ouvert, false);
    // Le joueur le rouvre pendant la traversée : l'image suivante ne le referme pas, il reste ouvert à l'arrivée
    const rouvert = { ...rappelPendantTraversee({ ouvert: true, replie: false, enCours: false }, true), ouvert: true, replie: false };
    assert.equal(rappelPendantTraversee(rouvert, true).ouvert, true);
    assert.equal(rappelPendantTraversee(rouvert, false).ouvert, true);
    // Le joueur le referme après l'avoir rouvert : il reste fermé à l'arrivée
    assert.equal(rappelPendantTraversee({ ouvert: false, replie: false, enCours: true }, false).ouvert, false);
    // Sans traversée, rien ne bouge
    assert.deepEqual(rappelPendantTraversee(ferme, false), ferme);
});
