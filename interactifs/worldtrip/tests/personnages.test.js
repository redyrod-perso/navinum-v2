// Personnages réalistes (#519) : animations, foulées sans glissement, matières neutres, budget de triangles.
// src/personnages.json est écrit par outils/blender/humains.py ; le modèle lui-même est une ressource hors du build
// (ressources/modeles/), vérifiée seulement s'il est généré sur cette machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { GABARITS } from '../src/logique/ferry.js';
import {
    MARGE_VUE, horsDeVue,
    CADENCE_MAX, CADENCE_MIN, DISTANCES_DETAIL, HYSTERESIS, MODELES_HUMAINS, cadence, distanceDetail, estEnScene, modeleDe,
    modelesNecessaires, niveauDetail, vitesseAuSol,
} from '../src/logique/personnages.js';
import { CRANS } from '../src/logique/qualite.js';
import { SILHOUETTES, VITESSE_MAX, VITESSE_MIN } from '../src/logique/vie.js';
import { GESTES, VITESSE as VITESSE_LOU } from '../src/logique/compagnon.js';
import { VITESSE_COURSE, VITESSE_MARCHE } from '../src/logique/deplacement.js';
import { APPARENCES, APPARENCE_PAR_DEFAUT } from '../src/logique/voyage.js';

const PERSONNAGES = JSON.parse(readFileSync(new URL('../src/personnages.json', import.meta.url), 'utf8'));
const joueur = PERSONNAGES.personnage;
/** Animations attendues de tout personnage humain (mêmes noms que le personnage low poly d'avant). */
const ANIMATIONS = ['repos', 'marche', 'course', 'interaction'];
const MATIERES = ['peau', 'cheveux', 'sourcils', 'yeux', 'vetement', 'pantalon', 'chaussures', 'ombre-personnage'];
const lou = PERSONNAGES.compagnon;

function lireGlb(chemin) {
    const glb = readFileSync(chemin);
    return JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
}

test('le personnage a les animations attendues par le jeu, la marche et la course avec leur foulée', () => {
    for (const nom of ANIMATIONS) assert.ok(joueur.animations[nom]?.duree > 0, nom);
    assert.equal(joueur.animations.repos.duree, 2);
    assert.equal(joueur.animations.interaction.duree, 1);
    for (const nom of ['marche', 'course']) {
        const a = joueur.animations[nom];
        assert.ok(a.foulee > 0.8 && a.foulee < 3.5, `${nom} : foulée ${a.foulee} m`);
        assert.ok(a.duree > 0.4 && a.duree < 1.6, `${nom} : cycle de ${a.duree} s`);
        assert.match(a.capture, /^CMU \d\d_\d\d/); // captures libres de la base CMU (README)
    }
    assert.ok(vitesseAuSol('course', joueur.animations) > vitesseAuSol('marche', joueur.animations));
    assert.ok(joueur.hauteur > 1.55 && joueur.hauteur < 1.95, `hauteur ${joueur.hauteur} m`);
});

test('pieds sans glissement : l’animation avance au sol à la vitesse du personnage, joystick à moitié compris', () => {
    for (const [allure, nominale] of [['marche', VITESSE_MARCHE], ['course', VITESSE_COURSE]]) {
        for (const vitesse of [nominale, nominale * 0.7, nominale * 0.45]) {
            const auSol = cadence(allure, vitesse, joueur.animations) * vitesseAuSol(allure, joueur.animations);
            assert.ok(Math.abs(auSol - vitesse) < 0.01, `${allure} à ${vitesse} m/s : les pieds avancent à ${auSol} m/s`);
        }
        // Sans vitesse (autres joueurs, passants) : celle de l'allure ; à la vitesse du jeu, pas de cadence absurde
        assert.equal(cadence(allure, 0, joueur.animations), cadence(allure, nominale, joueur.animations));
        const r = cadence(allure, nominale, joueur.animations);
        assert.ok(r > 0.7 && r < 1.5, `${allure} : lue à ${r} fois sa vitesse d'origine`);
    }
    assert.equal(cadence('repos', 3, joueur.animations), 1);
    assert.equal(cadence('interaction', 0, joueur.animations), 1);
    assert.equal(cadence('marche', 0.01, joueur.animations), CADENCE_MIN);
    assert.equal(cadence('course', 50, joueur.animations), CADENCE_MAX);
    assert.equal(cadence('marche', 2, {}), 1); // modèle sans foulée : vitesse d'origine
});

test('les six humains sont décrits, chacun avec ses animations, sa taille et le même squelette (celui de la robe à part)', () => {
    assert.deepEqual(Object.keys(PERSONNAGES).sort(), [...MODELES_HUMAINS].sort());
    for (const [cle, p] of Object.entries(PERSONNAGES)) {
        for (const nom of ANIMATIONS) assert.ok(p.animations[nom]?.duree > 0, `${cle} : ${nom}`);
        if (cle !== 'femme1880') assert.equal(p.os, joueur.os, `${cle} : squelette`);
        assert.equal(p.fichier, `modeles/${cle}.glb`);
        const matieres = MATIERES.map((n) => (cle === 'femme1880' && n === 'pantalon' ? 'jupe' : n));
        for (const m of matieres.filter((n) => cle !== 'compagnon' || n !== 'ombre-personnage')) assert.ok(m in p.triangles, `${cle} : matière ${m} absente`);
    }
    for (const cle of ['homme', 'femme', 'femme1880', 'ancien']) {
        assert.ok(PERSONNAGES[cle].hauteur > 1.5 && PERSONNAGES[cle].hauteur < 1.95, `${cle} : ${PERSONNAGES[cle].hauteur} m`);
    }
    assert.ok('sac' in joueur.triangles && 'sac' in lou.triangles, 'sac à dos du voyageur et de Lou');
});

test('robes d’époque (#728) : toutes les femmes de 1880 en jupe longue, de plusieurs couleurs, que les jambes ne traversent pas', () => {
    const femmes = Object.entries(APPARENCES).filter(([, a]) => /^femme/.test(a.modele) && a.libelle.startsWith('1880'));
    assert.ok(femmes.length >= 4);
    for (const [id, a] of femmes) assert.equal(a.modele, 'femme1880', id);
    assert.equal(new Set(femmes.map(([, a]) => String(a.jupe))).size, femmes.length, 'une couleur de jupe par apparence');
    assert.equal(new Set(femmes.map(([, a]) => String(a.vetement))).size, femmes.length, 'une couleur de corsage par apparence');
    assert.ok(femmes.filter(([id]) => SILHOUETTES.includes(id)).length >= 3, 'au moins trois robes parmi les passantes');
    const robe = PERSONNAGES.femme1880;
    assert.ok('jupe' in robe.triangles && !('pantalon' in robe.triangles));
    // Part des points des jambes hors de l'étoffe, mesurée à la fabrication sur toutes les images (outils/blender/robe.py)
    for (const allure of ['marche', 'course']) assert.ok(robe.animations[allure].traverse <= 0.01, `${allure} : ${robe.animations[allure].traverse}`);
    // Pas plus courts sous la jupe ; à la vitesse des passantes, les pieds ne glissent pas
    assert.ok(robe.animations.marche.foulee < PERSONNAGES.femme.animations.marche.foulee);
    for (const v of [VITESSE_MIN, VITESSE_MAX]) {
        assert.ok(Math.abs(cadence('marche', v, robe.animations) * vitesseAuSol('marche', robe.animations) - v) < 0.01, `${v} m/s`);
    }
    // Assise à bord d'une voiture : sa propre pose, la jupe pliée avec les cuisses (src/scene/figurants.js)
    assert.ok(robe.animations.assis);
});

test('Lou (#519) : un enfant d’environ 1,2 m, avec ses gestes et sa propre ombre, pieds sans glisser à sa vitesse', () => {
    assert.ok(lou.hauteur > 1.05 && lou.hauteur < 1.3, `${lou.hauteur} m`);
    // Les gestes durent ce que le jeu attend (src/logique/compagnon.js GESTES, en ms) : Lou reprend son allure à temps
    for (const [nom, ms] of Object.entries(GESTES)) assert.ok(Math.abs(lou.animations[nom]?.duree - ms / 1000) < 0.02, `geste ${nom}`);
    assert.ok('ombre-compagnon' in lou.triangles && !('ombre-personnage' in lou.triangles));
    for (const allure of ['marche', 'course']) {
        const auSol = cadence(allure, VITESSE_LOU[allure], lou.animations) * vitesseAuSol(allure, lou.animations);
        assert.ok(Math.abs(auSol - VITESSE_LOU[allure]) < 0.01, `${allure} : ${auSol} m/s`);
    }
    // Un enfant fait de plus petits pas : sa foulée est plus courte que celle du joueur
    assert.ok(lou.animations.marche.foulee < joueur.animations.marche.foulee);
});

test('apparences : chaque PNJ et passant a un modèle (femme, ancien, homme à défaut) qui porte ses couleurs et accessoires', () => {
    assert.equal(modeleDe(APPARENCES.poissonniere), 'femme1880');
    assert.equal(modeleDe(APPARENCES.ancien), 'ancien');
    assert.equal(modeleDe(APPARENCES.officier), 'homme');
    assert.equal(modeleDe(APPARENCES[APPARENCE_PAR_DEFAUT]), 'femme');
    assert.equal(modeleDe(undefined), 'homme');
    assert.equal(modeleDe({ modele: 'compagnon' }), 'homme'); // Lou n'est le modèle de personne d'autre
    assert.equal(modeleDe({ modele: 'inconnu' }), 'homme');
    for (const [id, a] of Object.entries(APPARENCES)) {
        const matieres = Object.keys(PERSONNAGES[modeleDe(a)].triangles);
        for (const cle of Object.keys(a).filter((k) => Array.isArray(a[k]) && !['accessoires', 'sans'].includes(k))) {
            assert.ok(matieres.includes(cle), `${id} teint « ${cle} », absente de ${modeleDe(a)}`);
        }
        for (const acc of a.accessoires ?? []) assert.ok(matieres.includes(acc), `${id} : ${acc} absent de ${modeleDe(a)}`);
    }
    // Le joueur porte les accessoires de son avatar (#519, partie 3 : chapeau, casquette, foulard ; tests/avatar3d.test.js)
    for (const acc of ['chapeau', 'casquette', 'foulard']) assert.ok(acc in joueur.triangles, acc);
});

test('modèles à charger : le joueur toujours, ceux des apparences présentes, Lou s’il est là, sans doublon', () => {
    assert.deepEqual(modelesNecessaires(), ['personnage']);
    assert.deepEqual(modelesNecessaires([APPARENCES.officier, APPARENCES.portefaix]), ['personnage', 'homme']);
    assert.deepEqual(modelesNecessaires(SILHOUETTES.map((n) => APPARENCES[n]), { compagnon: true }), ['personnage', 'homme', 'femme1880', 'compagnon']);
    assert.deepEqual(modelesNecessaires([APPARENCES.ancien, APPARENCES.marchande]), ['personnage', 'femme', 'ancien']);
});

test('niveaux de détail : version allégée plus tôt à un cran plus bas, sans clignoter à la limite', () => {
    const distances = CRANS.map((c) => distanceDetail(c));
    assert.deepEqual(distances, CRANS.map((c) => DISTANCES_DETAIL[c.nom]));
    for (let i = 1; i < distances.length; i++) assert.ok(distances[i] < distances[i - 1], CRANS[i].nom);
    assert.equal(distanceDetail('basse'), DISTANCES_DETAIL.basse);
    assert.equal(distanceDetail(undefined), DISTANCES_DETAIL.moyenne);
    const seuil = 20;
    assert.equal(niveauDetail(5, seuil), 'detail');
    assert.equal(niveauDetail(40, seuil), 'loin');
    // Autour du seuil, la version montrée est gardée
    assert.equal(niveauDetail(seuil * (1 + HYSTERESIS / 2), seuil, 'detail'), 'detail');
    assert.equal(niveauDetail(seuil * (1 - HYSTERESIS / 2), seuil, 'loin'), 'loin');
    assert.equal(niveauDetail(seuil * (1 + HYSTERESIS * 1.5), seuil, 'detail'), 'loin');
    assert.equal(niveauDetail(seuil * (1 - HYSTERESIS * 1.5), seuil, 'loin'), 'detail');
});

test('budget : chaque humain (tous accessoires, une seule coupe) tient sous 9 500 triangles, sa version allégée sous le quart (au plus 64 os)', () => {
    for (const [cle, p] of Object.entries(PERSONNAGES)) {
        const tous = Object.values(p.triangles).reduce((s, n) => s + n, 0); // accessoires compris, même cachés
        // Coupes de l'avatar (le joueur) : une seule se voit à la fois
        const coupes = Object.entries(p.triangles).filter(([m]) => m.startsWith('cheveux')).map(([, n]) => n);
        const vus = tous - coupes.reduce((s, n) => s + n, 0) + Math.max(...coupes);
        assert.ok(vus <= 9500, `${cle} : ${vus} triangles`);
        assert.ok(p.os <= 64, `${cle} : ${p.os} os`);
        if (cle !== 'compagnon') {
            const loin = p.loin ?? 0;
            assert.ok(loin > 0 && loin <= tous / 4 && (cle === 'personnage' || loin <= 2500), `${cle} : version allégée de ${loin} triangles`);
        }
    }
});

const fichier = new URL(`../ressources/${joueur.fichier}`, import.meta.url);
test('modèle généré : animations, matières neutres (sans éclairage cuit) et squelette conformes à personnages.json',
    { skip: !existsSync(fichier) && 'ressources/modeles/personnage.glb pas généré ici (outils/blender/humains.py)' }, () => {
        const gltf = lireGlb(fichier);
        const durees = Object.fromEntries(gltf.animations.map((a) => {
            const temps = a.samplers.map((s) => gltf.accessors[s.input]);
            return [a.name, Math.max(...temps.map((t) => t.max[0])) - Math.min(...temps.map((t) => t.min[0]))];
        }));
        assert.deepEqual(Object.keys(durees).sort(), [...ANIMATIONS].sort());
        for (const nom of ANIMATIONS) assert.ok(Math.abs(durees[nom] - joueur.animations[nom].duree) < 0.02, nom);
        const matieres = gltf.materials.map((m) => m.name).sort();
        assert.deepEqual(matieres, Object.keys(joueur.triangles).sort());
        for (const m of gltf.materials) {
            assert.equal(m.occlusionTexture, undefined, `${m.name} : occlusion cuite`);
            assert.equal(m.emissiveTexture, undefined, `${m.name} : émission`);
            assert.ok(!m.emissiveFactor || m.emissiveFactor.every((v) => v === 0), `${m.name} : émission`);
            assert.ok((m.pbrMetallicRoughness?.metallicFactor ?? 1) === 0, `${m.name} : métallique`);
        }
        assert.equal(gltf.skins.length, 1);
        assert.equal(gltf.skins[0].joints.length, joueur.os);
        assert.ok(!(gltf.extensionsUsed ?? []).some((e) => /draco|meshopt|basisu/i.test(e)), 'décodeur interdit par la CSP');
    });

test('modèles des PNJ et des passants hors de la scène : seuls le joueur et le compagnon s’y ajoutent tels quels', () => {
    assert.deepEqual(MODELES_HUMAINS.filter(estEnScene), ['personnage', 'compagnon']);
    for (const cle of ['homme', 'femme', 'femme1880', 'ancien']) assert.equal(estEnScene(cle), false, cle);
});

test('hors de vue : éteint seulement quand il est tout entier au-delà de la brume, voiture et attelage compris (#555)', () => {
    for (const d of [0, 160, 160 + MARGE_VUE]) assert.equal(horsDeVue(d, 160), false, `${d} m`);
    assert.equal(horsDeVue(160 + MARGE_VUE + 0.1, 160), true);
    const { arriere, avant } = GABARITS.voiture.aTerre.emprise;
    assert.ok(MARGE_VUE > Math.max(-arriere, avant));
});
