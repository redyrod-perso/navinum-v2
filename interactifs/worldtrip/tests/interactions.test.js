import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VOYAGE_DU_MARCHE } from '../outils/schema.js';
import { RAYON, avancer, obstaclesAuSol, pasPersonnage, sansObjetsRamasses, touche } from '../src/logique/deplacement.js';
import {
    ECHELLE_LOIN, ECHELLE_PROCHE, PORTEE, aPortee, angleVers, autourDeMoi, echelleRepere, pointsPresents, texteDistance,
} from '../src/logique/proximite.js';
import { chemin, commandeVers, ligneLibre } from '../src/logique/trajet.js';
import { lireVoyage, obstaclesDeDestination } from '../src/logique/voyage.js';
import {
    OPTIONS_PAR_DEFAUT, compteObjets, lireMemoire, objetsDe, memoireAEcrire, mouvementsReduits, radiansParPixel, ramasser, visiter,
} from '../src/logique/carnet.js';

const plan = JSON.parse(readFileSync(new URL('../src/scenes/marche/plan.json', import.meta.url)));
// Voyage du lot 1 (le voyage par défaut jusqu'à #493) : Rosa derrière l'étal aux poissons, les citrons et l'amphore ;
// points nommés par emplacement
const voyage = lireVoyage({ destinations: VOYAGE_DU_MARCHE }, { marche: plan }, { parDefaut: 'marche' });
const [destination] = voyage;
const { points } = destination;
const [PNJ, CITRONS, AMPHORE] = ['etal-poissons', 'devant-citrons', 'pres-fontaine'];
const obstacles = obstaclesAuSol(obstaclesDeDestination(plan, points));
const { limites } = plan;

test('points d’intérêt : un objet ramassé n’en est plus un, la marchande reste', () => {
    assert.deepEqual(pointsPresents(points, []).map((p) => p.id), [PNJ, CITRONS, AMPHORE]);
    assert.deepEqual(pointsPresents(points, [CITRONS]).map((p) => p.id), [PNJ, AMPHORE]);
    assert.deepEqual(pointsPresents(points, [CITRONS, AMPHORE, PNJ]).map((p) => p.id), [PNJ]);
});

test('les obstacles d’un objet ramassé disparaissent, pas les autres', () => {
    const avant = sansObjetsRamasses(obstacles, []);
    const apres = sansObjetsRamasses(obstacles, [AMPHORE]);
    assert.equal(avant.length - apres.length, 1);
    assert.ok(!apres.some((o) => o.nom === AMPHORE));
    assert.ok(apres.some((o) => o.nom === CITRONS) && apres.some((o) => o.nom === PNJ));
});

test('lieux proches : du plus proche au plus loin, avec la distance', () => {
    const liste = autourDeMoi({ x: 9, z: 4 }, points);
    assert.deepEqual(liste.map((p) => p.id), [CITRONS, AMPHORE, PNJ]);
    assert.ok(Math.abs(liste[0].distance - 1.6) < 1e-9);
    assert.equal(texteDistance(liste[0].distance), '2 m');
    assert.equal(texteDistance(0.2), '1 m');
});

test('à portée : le point le plus proche à moins de PORTEE m, sinon rien', () => {
    assert.equal(aPortee({ x: 0, z: 10 }, points), null);
    assert.equal(aPortee({ x: 9, z: 4 }, points).id, CITRONS);
    // La marchande, derrière son étal, se parle depuis le devant de l'étal (côté sud)
    const devant = { x: -9, z: 1.7 + RAYON + 0.01 };
    assert.ok(!obstacles.some((o) => touche(devant.x, devant.z, RAYON, o)));
    assert.equal(aPortee(devant, points).id, PNJ);
});

test('le repère grossit quand on approche, borné des deux côtés', () => {
    assert.equal(echelleRepere(0), ECHELLE_PROCHE);
    assert.equal(echelleRepere(PORTEE), ECHELLE_PROCHE);
    assert.equal(echelleRepere(100), ECHELLE_LOIN);
    assert.ok(echelleRepere(8) < echelleRepere(5));
});

test('regarder un point : angle vers +z = 0, vers -x = -π/2', () => {
    assert.equal(angleVers({ x: 0, z: 0 }, { x: 0, z: 5 }), 0);
    assert.ok(Math.abs(angleVers({ x: 0, z: 0 }, { x: -3, z: 0 }) + Math.PI / 2) < 1e-9);
});

/** Suit un chemin avec la vraie logique de déplacement (collisions comprises) ; rend la position d'arrivée. */
function suivre(depart, etapes, obs) {
    let etat = { ...depart, angle: 0 };
    for (const etape of etapes) {
        for (let n = 0; n < 2000 && Math.hypot(etape.x - etat.x, etape.z - etat.z) > 0.3; n++) {
            etat = pasPersonnage(etat, commandeVers(etat, etape), { lacet: 0, course: false, dt: 1 / 30, obstacles: obs, limites });
        }
    }
    return etat;
}

test('lieux proches : depuis le départ, un chemin praticable mène à portée de chacun des 3 points', () => {
    const obs = sansObjetsRamasses(obstacles, []);
    for (const point of points) {
        const etapes = chemin(plan.depart, point, { obstacles: obs, limites, portee: PORTEE });
        assert.ok(etapes && etapes.length > 0, point.id);
        let depuis = plan.depart;
        for (const e of etapes) {
            assert.ok(ligneLibre(depuis, e, obs, limites), `${point.id} : segment bloqué`);
            depuis = e;
        }
        const arrivee = suivre(plan.depart, etapes, obs);
        assert.equal(aPortee(arrivee, [point])?.id, point.id, `${point.id} : pas à portée à l’arrivée`);
    }
});

test('trajet : contourne la fontaine, rien à faire si l’on est déjà à portée, null si la cible est inaccessible', () => {
    const obs = sansObjetsRamasses(obstacles, []);
    // Du sud au nord de la fontaine : la ligne droite est bloquée, le chemin passe à côté
    const etapes = chemin({ x: 0, z: 2 }, { x: 0, z: -8 }, { obstacles: obs, limites, portee: 1 });
    assert.ok(!ligneLibre({ x: 0, z: 2 }, { x: 0, z: -8 }, obs, limites));
    assert.ok(etapes.length >= 2);
    assert.deepEqual(chemin({ x: 9, z: 3.5 }, { x: 9, z: 2.4 }, { obstacles: obs, limites, portee: PORTEE }), []);
    const enferme = [{ nom: 'boite', min: [-3, 0, -3], max: [3, 2, -1] }, { nom: 'b2', min: [-3, 0, 1], max: [3, 2, 3] },
        { nom: 'b3', min: [-3, 0, -3], max: [-1, 2, 3] }, { nom: 'b4', min: [1, 0, -3], max: [3, 2, 3] }];
    assert.equal(chemin({ x: 10, z: 10 }, { x: 0, z: 0 }, { obstacles: enferme, limites, portee: 0.5 }), null);
});

test('commandeVers : la commande fait avancer vers l’étape avec la caméra ignorée (lacet 0)', () => {
    const c = commandeVers({ x: 0, z: 0 }, { x: 3, z: 4 });
    const p = avancer({ x: 0, z: 0 }, { x: 0, z: 0 }, [], limites);
    assert.deepEqual(p, { x: 0, z: 0 });
    const pas = pasPersonnage({ x: 0, z: 0, angle: 0 }, c, { lacet: 0, course: false, dt: 0.1, obstacles: [], limites });
    assert.ok(Math.abs(pas.x / pas.z - 3 / 4) < 1e-9 && pas.z > 0);
    assert.equal(commandeVers({ x: 1, z: 1 }, { x: 1, z: 1 }).intensite, 0);
});

test('carnet : mémoire vide ou abîmée → carnet vide, première destination et réglages par défaut', () => {
    for (const m of [null, 'texte', 42, { carnet: 'x', options: [] }, { version: 2, carnet: 'x', destination: 7 }]) {
        assert.deepEqual(lireMemoire(m, voyage), {
            missions: { reussies: [], enCours: null }, carnet: { lieux: [], objets: [], decouverts: [] }, destination: 0, options: OPTIONS_PAR_DEFAUT,
            dernierNiveau: null, carnetPartie: null, position: null, autresVilles: {},
        });
    }
    const lu = lireMemoire({ version: 2, carnet: { lieux: ['0/marche', 'lune'], objets: ['0/marche/pres-fontaine', '0/marche/pres-fontaine', 'tresor', 7] },
        options: { qualite: 'ultra', sensibilite: 9, inverser: 'oui', reduit: true, couleur: 6 } }, voyage);
    assert.deepEqual(lu.carnet, { lieux: ['0/marche'], objets: ['0/marche/pres-fontaine'], decouverts: [] });
    assert.deepEqual(lu.options, { ...OPTIONS_PAR_DEFAUT, reduit: true, couleur: 6 });
});

test('carnet : ramasser et visiter sans doublon, relu à l’identique après écriture (rechargement)', () => {
    let carnet = { lieux: [], objets: [], decouverts: [] };
    carnet = visiter(visiter(carnet, destination, voyage), destination, voyage);
    carnet = ramasser(ramasser(carnet, destination, AMPHORE, voyage), destination, CITRONS, voyage);
    carnet = ramasser(carnet, destination, AMPHORE, voyage);
    assert.deepEqual(carnet, { lieux: ['0/marche'], objets: ['0/marche/devant-citrons', '0/marche/pres-fontaine'], decouverts: [] });
    assert.equal(compteObjets(carnet, destination), '2/2');
    assert.deepEqual(objetsDe(carnet, destination), { faites: 2, total: 2 }); // capsule des compteurs (#513)
    const options = { ...OPTIONS_PAR_DEFAUT, qualite: 'basse', sensibilite: 5, inverser: true, reduit: false, couleur: 1 };
    const ecrit = JSON.parse(JSON.stringify(memoireAEcrire({ carnet, destination: 0, options, voyage })));
    assert.deepEqual(lireMemoire(ecrit, voyage), { missions: { reussies: [], enCours: null }, carnet, destination: 0, options, dernierNiveau: null, carnetPartie: null, position: null, autresVilles: {} });
    assert.ok(JSON.stringify(ecrit).length < 4096);
});

test('réglages : mouvements réduits de l’appareil sauf choix du joueur ; vitesse de caméra', () => {
    assert.equal(mouvementsReduits({ reduit: null }, true), true);
    assert.equal(mouvementsReduits({ reduit: false }, true), false);
    assert.equal(mouvementsReduits({ reduit: true }, false), true);
    assert.equal(radiansParPixel(3), 0.005);
    assert.ok(radiansParPixel(1) < radiansParPixel(5));
});

test('configuration : chaque texte de Rosa et des deux objets a une valeur dans le voyage du lot 1', () => {
    const rosa = points[0].donnees;
    for (const cle of ['nom', 'metier', 'replique']) assert.ok(rosa[cle], `pnj.${cle}`);
    assert.equal(rosa.dialogue.length, 2);
    for (const p of points.slice(1)) assert.ok(p.donnees.nom && p.donnees.texte, p.id);
});
