/* Scène dans l'admin (#604) : noms des places, rang d'un objet dans les noms de ses champs, aperçu. */
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { enPourcentage, renumeroter } from '../../assets/admin/scene.js';
import { PARTIES, cadrageDe, decrire, sceneSaisie, tracerApercu } from '../../assets/admin/scene-apercu.js';
import { cadrer, cadrerPartie, placerCamera, projeter } from '../../assets/portail/chemin/camera.js';
import { ECART_TEXTE, largeurEtiquette } from '../../assets/portail/chemin/etiquette.js';
import { tracerChemin } from '../../assets/portail/chemin/trace.js';
import { EMPLACEMENTS, cadrerSol, nomDePlace } from '../../assets/portail/chemin/scene.js';

test('chaque place a son nom, celui de sa position dans le moteur', () => {
    const noms = EMPLACEMENTS.map((places) => places.map((_, rang) => nomDePlace(rang, places.length)));
    assert.deepEqual(noms, [
        ['au centre'],
        ['devant à gauche', 'derrière à droite'],
        ['devant', 'derrière à gauche', 'derrière à droite'],
        ['devant à gauche', 'devant à droite', 'derrière à gauche', 'derrière à droite'],
        ['devant', 'à gauche', 'à droite', 'derrière à gauche', 'derrière à droite'],
    ]);
    assert.equal(nomDePlace(0, 9), 'au centre', 'trop d\'objets : pas d\'erreur');
});

test('un objet déplacé ou ajouté prend le rang de sa place', () => {
    assert.equal(renumeroter('scene[objets][2][image]', 0), 'scene[objets][0][image]');
    assert.equal(renumeroter('scene[objets][__name__][taille]', 4), 'scene[objets][4][taille]');
    assert.equal(renumeroter('scene_objets_2_image_erreur', 1), 'scene_objets_1_image_erreur');
    assert.equal(renumeroter('scene_objets___name___image', 3), 'scene_objets_3_image');
    assert.equal(renumeroter('scene_objets_3', 1), 'scene_objets_1');
    assert.equal(renumeroter('scene[sol][image]', 1), 'scene[sol][image]');
});

test('valeur d\'un curseur', () => {
    assert.equal(enPourcentage('1.15', '100'), '115 %');
    assert.equal(enPourcentage('45', '1'), '45 %');
});

/* ---------------------------------------------------------------- Aperçu */
const lire = (nom) => JSON.parse(readFileSync(new URL(nom, import.meta.url), 'utf8'));
const MEDIAS = '/medias/';
const AUTO = { origine: 'image', sol: { image: 'https://musee.example/medias/a.jpg', cadrage: null }, objets: [] };
const contexte = (plus = {}) => ({ automatique: AUTO, sol: null, medias: MEDIAS, taille: () => [40, 20], ...plus });
function saisie(valeurs) {
    const donnees = new FormData();
    const tout = { mode: 'composee', 'sol][image': '', 'sol][zoom': '1', 'sol][x': '50', 'sol][y': '50', forme: 'plat', couleur: '', ...valeurs };
    for (const [nom, valeur] of Object.entries(tout)) donnees.set(`scene[${nom}]`, valeur);
    return donnees;
}

test('aperçu : le cadrage du sol est celui que le serveur enregistrera (mêmes cas que AdminSceneTest)', () => {
    for (const { image, curseurs, cadrage } of lire('./cadrages.json')) assert.deepEqual(cadrageDe(curseurs, ...image), cadrage, JSON.stringify([image, curseurs]));
});

test('aperçu : au premier cran de zoom, le sol garde les proportions et le centre que le portail lui donne', () => {
    for (const [l, h] of [[1600, 1200], [1920, 1080], [900, 1600], [1000, 1000], [6000, 1000]]) {
        const [avant, apres] = [cadrerSol(l, h), cadrerSol(l, h, cadrageDe({ zoom: 1.05, x: 50, y: 50 }, l, h))];
        for (const cote of ['largeur', 'hauteur']) assert.ok(Math.abs(avant[cote] / apres[cote] - 1.05) < 0.002, `${l} × ${h}, ${cote}`);
        assert.ok(Math.abs(apres.x + apres.largeur / 2 - l / 2) < l / 1000 && Math.abs(apres.y + apres.hauteur / 2 - h / 2) < h / 1000, `${l} × ${h}, centre`);
    }
});

test('aperçu : scène automatique, ou celle que donnent les valeurs du formulaire', () => {
    assert.equal(sceneSaisie(saisie({ mode: 'automatique', couleur: '#112233' }), contexte()), AUTO);
    assert.deepEqual(sceneSaisie(saisie({
        'sol][image': ' /medias/sol.jpg ', 'sol][zoom': '2', 'sol][x': '0', 'sol][y': '100', forme: 'globe', couleur: '#E9a05a',
        'objets][0][image': '/medias/a.png', 'objets][0][taille': '1.15', 'objets][0][animation': 'flotte',
        'objets][1][image': '', 'objets][1][taille': '1', 'objets][1][animation': 'aucune',
    }), contexte()), {
        sol: { image: '/medias/sol.jpg', cadrage: { x: 0, y: 50, largeur: 39.76, hauteur: 50 } },
        forme: 'globe',
        couleur: '#E9a05a',
        objets: [{ image: '/medias/a.png', taille: 1.15, animation: 'flotte' }, { image: null, taille: 1, animation: 'aucune' }],
    });
});

test('aperçu : ce que le serveur refusera n\'est pas dessiné, ni demandé à un autre site', () => {
    const scene = sceneSaisie(saisie({
        'sol][image': 'https://exemple.org/sol.jpg', couleur: '#e9a',
        'objets][0][image': '//exemple.org/a.png', 'objets][0][taille': 'grand', 'objets][0][animation': 'aucune',
    }), contexte());
    assert.deepEqual([scene.sol, scene.couleur, scene.objets], [null, null, [{ image: null, taille: 1, animation: 'aucune' }]]);
});

test('aperçu : un cadrage écrit à la main reste tant que ni l\'image ni les curseurs ne bougent', () => {
    const cadrage = { x: 9.5, y: 52, largeur: 81, hauteur: 45 };
    const sol = { image: '/medias/sol.jpg', cadrage, zoom: 1.25, x: 50, y: 95 };
    const avec = (plus) => sceneSaisie(saisie({ 'sol][image': sol.image, 'sol][zoom': '1.25', 'sol][x': '50', 'sol][y': '95', ...plus }), contexte({ sol })).sol.cadrage;
    assert.deepEqual(avec({}), cadrage);
    assert.notDeepEqual(avec({ 'sol][x': '55' }), cadrage);
    assert.notDeepEqual(avec({ 'sol][image': '/medias/autre.jpg' }), cadrage);
    // Image pas encore arrivée : cadrée par le portail en attendant
    assert.equal(sceneSaisie(saisie({ 'sol][image': '/medias/b.jpg', 'sol][zoom': '3' }), contexte({ taille: () => null })).sol.cadrage, null);
});

test('aperçu en mots', () => {
    const objet = { image: '/medias/a.png' };
    assert.equal(decrire({ sol: null, objets: [] }), 'Aperçu de la scène : une boussole.');
    assert.equal(decrire(AUTO), 'Aperçu de la scène : une image au sol.');
    assert.equal(decrire({ sol: null, forme: 'globe', objets: [objet, { image: null }, objet] }),
        'Aperçu de la scène : un sol de la couleur de l\'anneau, sous un globe, 2 objets (devant à gauche, derrière à droite).');
});

test('aperçu : la scène, ses objets les plus hauts et son texte tiennent dans la toile, aux proportions du portail', () => {
    // Tailles de la toile : ordinateur, tablette, téléphones debout et couché
    const toiles = { ordinateur: [[660, 270], [494, 270], [369, 265], [268, 250], [308, 196]], telephone: [[234, 270], [369, 265], [268, 250], [308, 196], [700, 196]] };
    for (const [format, tailles] of Object.entries(toiles)) {
        for (const genre of ['exposition', 'jeu']) {
            const partie = PARTIES[format][genre];
            const vrai = tracerChemin(1, cadrer(...partie.ecran), { genre }).scenes[0];
            for (const [l, h] of tailles) {
                const cas = `${format} ${genre} ${l} × ${h}`;
                const cadre = cadrerPartie(l, h, partie);
                const plan = tracerApercu(1, cadre, { genre });
                const [scene] = plan.scenes;
                assert.deepEqual([scene.x, scene.rayon, scene.cote], [vrai.x, vrai.rayon, vrai.cote], cas);
                const vue = placerCamera(cadre, 0, 0);
                const { x, y, k } = projeter(vue, scene.x, 0, 0);
                const r = scene.rayon * k;
                assert.ok(x - r > 0 && x + r < l && y - 1.6 * r > 0 && y + 0.7 * r < h, `${cas} : scène entière`);
                const texte = largeurEtiquette(cadrer(...partie.ecran), scene) * cadre.facteur;
                assert.ok(projeter(vue, scene.x - scene.rayon - ECART_TEXTE, 0, 0).x - texte >= -1, `${cas} : texte entier`);
                assert.deepEqual([plan.fin, plan.scenes.length], [0, 1], 'le visiteur reste devant la scène');
                assert.ok(plan.lignes[0].points.some(({ v }) => v < 0) && plan.lignes[0].points.some(({ v }) => v > 0), 'le chemin passe par elle');
            }
        }
    }
});
