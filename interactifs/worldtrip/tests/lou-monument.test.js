// En découverte, Lou mène au monument de la ligne « À faire » : quand la flèche passe à un autre monument, elle y va aussi (#792).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { arreterGuide, choisirCible, guider, nouveauCompagnon, pasCompagnon, rediriger } from '../src/logique/compagnon.js';
import { indexer } from '../src/logique/grille.js';
import { autreMonument, choisirMonument, objectifCourant } from '../src/logique/objectif.js';
import { distance } from '../src/logique/proximite.js';

const limites = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };
const monument = (id, x, z = 0) => ({ id, x, z, nom: `Le ${id}`, lieuNom: `Lieu ${id}` });
const FORT = monument('fort', 60);
const PHARE = monument('phare', -60);
/** Le phare dans une cour fermée : aucun chemin n'y mène. */
const COUR = [[-66, -6, -65, 6], [-55, -6, -54, 6], [-66, -6, -54, -5], [-66, 5, -54, 6]].map(([x0, z0, x1, z1]) => ({ min: [x0, 0, z0], max: [x1, 3, z1] }));
const IMAGE = 1000 / 30;

const objectifDe = (choix) => objectifCourant({ destination: { missions: [], points: [] }, suivi: { reussies: [], enCours: null }, marques: { offres: new Set() }, monument: choix });

/**
 * Le joueur part de (`x`, 0) avec Lou qui guide, et marche vers `versX` ; à chaque image, comme src/main.js : objectif, guide redirigé, pas de Lou.
 * `restants(joueur)` : monuments à découvrir ; `mene` : où Lou mène au départ, si ce n'est pas à l'objectif. `calcul` : ms de recherche par image.
 */
function promenade({ x = 5, versX = -50, obstacles = [], restants = () => [FORT, PHARE], mene = null, duree = 25000, calcul = Infinity }) {
    const contexte = { obstacles: indexer(obstacles), limites };
    const joueur = { x, z: 0, angle: Math.sign(versX - x) * (Math.PI / 2), allure: 'marche', vitesse: 2.2 };
    let choix = choisirMonument(restants(joueur), joueur);
    let objectif = objectifDe(choix);
    let guide = mene ?? choisirCible({ position: joueur, points: [], objectif }).point;
    const sur = objectif.cle;
    const c = nouveauCompagnon(joueur, contexte);
    assert.ok(guider(c, guide, { ...contexte, maintenant: 0, calcul: Infinity }));
    const images = [];
    for (let t = 0; t < duree; t += IMAGE) {
        joueur.x += Math.sign(versX - joueur.x) * Math.min(Math.abs(versX - joueur.x), (2.2 * IMAGE) / 1000);
        choix = choisirMonument(restants(joueur), joueur, { actuel: choix?.monument?.id });
        objectif = objectifDe(choix);
        const change = autreMonument(guide, sur, objectif);
        if (change) guide = objectif.cible && rediriger(c, objectif.cible, { ...contexte, maintenant: t, calcul }) ? objectif.cible : null;
        const evenements = pasCompagnon(c, joueur, { ...contexte, dt: IMAGE / 1000, maintenant: t, calcul, lacet: joueur.angle });
        if (evenements.includes('fin') || evenements.includes('perdu')) guide = null;
        images.push({ t, change, evenements, objectif, mode: c.mode, but: c.guide?.cible.monument ?? c.guide?.cible.id ?? null, lou: { x: c.x, z: c.z } });
    }
    return images;
}

for (const [nom, calcul] of [['d’un coup', Infinity], ['étalé sur plusieurs images', 0]]) {
    test(`le monument le plus proche change en route : Lou suit la flèche sans cesser de guider (chemin trouvé ${nom})`, () => {
        const images = promenade({ calcul });
        assert.equal(images[0].but, 'fort');
        assert.equal(images.filter((i) => i.change).length, 1, 'redirigée une seule fois, sans va-et-vient');
        assert.ok(images.every((i) => i.mode === 'guider' && i.but === i.objectif.cible.monument), 'à chaque image, elle mène au monument de l’objectif');
        const fin = images.at(-1);
        assert.equal(fin.but, 'phare');
        assert.ok(distance(fin.lou, PHARE) < distance(images[0].lou, PHARE) - 30, 'elle marche vers le nouveau');
        const ensuite = images.slice(images.findIndex((i) => i.change)).flatMap((i) => i.evenements);
        assert.deepEqual(ensuite.filter((e) => e !== 'reapparu'), [], 'et ne dit rien de plus');
    });
}

test('la redirection ne relance pas la cadence de ses paroles', () => {
    const contexte = { obstacles: [], limites, maintenant: 90000 };
    const c = nouveauCompagnon({ x: 0, z: 0, angle: 0 }, contexte);
    guider(c, FORT, { ...contexte, maintenant: 0 });
    c.attenteDite = 80000;
    assert.equal(rediriger(c, PHARE, contexte), true);
    assert.equal(c.attenteDite, 80000);
});

test('pas de chemin vers le nouveau monument : elle ne guide plus, jamais vers l’ancien', () => {
    for (const calcul of [Infinity, 1]) { // d’un coup : refusé tout de suite ; étalé : appris en route
        const images = promenade({ obstacles: COUR, versX: -45, calcul });
        const k = images.findIndex((i) => i.change);
        assert.ok(k > 0);
        assert.ok(images.slice(k).every((i) => i.but !== 'fort'));
        assert.equal(images.at(-1).mode, 'suivre');
        if (calcul === 1) assert.equal(images.flatMap((i) => i.evenements).filter((e) => e === 'perdu').length, 1, 'le jeu le dit une fois');
    }
});

test('Lou menée ailleurs que vers le monument de l’objectif : rien ne change', () => {
    const images = promenade({ mene: { id: 'baril', type: 'objet', x: 40, z: 30 } });
    assert.ok(images.some((i) => i.objectif.cible.monument === 'phare'), 'la flèche change bien');
    assert.ok(images.every((i) => !i.change && i.but === 'baril'));
});

test('monument découvert, mission, quartiers fermés : une autre clé arrête le guide comme avant', () => {
    const [fort, phare] = [FORT, PHARE].map((m) => objectifDe({ reste: 2, monument: m }));
    assert.equal(fort.cle, phare.cle, 'la clé ne dépend pas du monument : l’annonce ne se répète pas');
    assert.equal(autreMonument(fort.cible, fort.cle, fort), false);
    assert.equal(autreMonument(fort.cible, fort.cle, phare), true);
    assert.equal(autreMonument(fort.cible, fort.cle, objectifDe({ reste: 1, monument: PHARE })), false, 'arrivée au monument');
    assert.equal(autreMonument(fort.cible, fort.cle, { cle: 'offre|m1', cible: { id: 'jules' } }), false);
    assert.equal(autreMonument(null, fort.cle, phare), false, 'elle ne guide pas');
    assert.equal(autreMonument(fort.cible, fort.cle, objectifDe({ reste: 2, monument: null })), true, 'tous fermés : pas de cible, elle s’arrête');
    const c = nouveauCompagnon({ x: 0, z: 0, angle: 0 }, { obstacles: [], limites });
    guider(c, FORT, { obstacles: [], limites, maintenant: 0 });
    arreterGuide(c);
    assert.equal(c.mode, 'suivre');
});

test('le jeu relie les deux : guide redirigé quand l’objectif change, arrêté quand sa clé change', () => {
    const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
    assert.match(main, /if \(autreMonument\(jeu\.compagnon\.guide, jeu\.compagnon\.guideSur, o\)\) redirigerLeGuide\(o\.cible\);/);
    assert.match(main, /jeu\.compagnon\.guide && jeu\.compagnon\.guideSur !== o\.cle\) arreterLeGuide\(\)/);
});
