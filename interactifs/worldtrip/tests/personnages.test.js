// Personnages réalistes (#519) : animations, foulées sans glissement, matières neutres, budget de triangles.
// src/personnages.json est écrit par outils/blender/humains.py ; le modèle lui-même est une ressource hors du build
// (ressources/modeles/), vérifiée seulement s'il est généré sur cette machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { ANIMATIONS, CADENCE_MAX, CADENCE_MIN, cadence, vitesseAuSol } from '../src/logique/personnages.js';
import { VITESSE_COURSE, VITESSE_MARCHE } from '../src/logique/deplacement.js';
import { ACCESSOIRES, APPARENCES } from '../src/logique/voyage.js';

const PERSONNAGES = JSON.parse(readFileSync(new URL('../src/personnages.json', import.meta.url), 'utf8'));
const joueur = PERSONNAGES.personnage;
const MATIERES = ['peau', 'cheveux', 'sourcils', 'yeux', 'vetement', 'pantalon', 'chaussures', 'sac', 'ombre-personnage'];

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

test('matières : celles que le jeu teint ou cache (apparences, accessoires de 1880) existent toutes', () => {
    const matieres = Object.keys(joueur.triangles);
    for (const m of [...MATIERES, ...ACCESSOIRES]) assert.ok(matieres.includes(m), `matière ${m} absente`);
    for (const [id, a] of Object.entries(APPARENCES)) {
        for (const cle of Object.keys(a).filter((k) => Array.isArray(a[k]) && !['accessoires', 'sans'].includes(k))) {
            assert.ok(matieres.includes(cle), `${id} teint « ${cle} », absente du personnage`);
        }
    }
});

test('budget : le personnage tel que vu (sans les accessoires cachés) tient sous 9 000 triangles', () => {
    const vus = Object.entries(joueur.triangles).filter(([m]) => !ACCESSOIRES.includes(m)).reduce((s, [, n]) => s + n, 0);
    assert.ok(vus <= 9000, `${vus} triangles`);
    assert.ok(joueur.os <= 64, `${joueur.os} os`);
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
