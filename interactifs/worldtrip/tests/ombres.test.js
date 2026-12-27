/*
 * Ombre douce sous les personnages dans les crans sans ombres portées (#714) : elle assombrit tous les sols, se couche sur
 * leur pente, et ne coûte qu'un appel de dessin. Dans une scène sans affichage pour ce qui touche au moteur.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { OMBRE_DOUCE, appuiOmbre, geometrieOmbre, opaciteOmbre, poserOmbre } from '../src/logique/ombres.js';
import { hauteurAffichee, hauteurSol } from '../src/logique/terrain.js';
import { estDisqueOmbre } from '../src/logique/qualite.js';

register(`data:text/javascript,${encodeURIComponent(`export const resolve = (nom, contexte, suite) =>
    suite(nom.startsWith('@babylonjs/') && !nom.endsWith('.js') ? nom + '.js' : nom, contexte);`)}`);
const { NullEngine } = await import('@babylonjs/core/Engines/nullEngine');
const { Scene } = await import('@babylonjs/core/scene');
const { FreeCamera } = await import('@babylonjs/core/Cameras/freeCamera');
const { DirectionalLight } = await import('@babylonjs/core/Lights/directionalLight');
const { Matrix, Vector3 } = await import('@babylonjs/core/Maths/math.vector');
const { Mesh } = await import('@babylonjs/core/Meshes/mesh');
const { CreateBox } = await import('@babylonjs/core/Meshes/Builders/boxBuilder');
const { CreateDisc } = await import('@babylonjs/core/Meshes/Builders/discBuilder');
const { PBRMaterial } = await import('@babylonjs/core/Materials/PBR/pbrMaterial');
const { creerOmbresDouces, rayonDisque } = await import('../src/scene/ombres.js');
const { creerRendu } = await import('../src/scene/rendu.js');
const { lireAmbiance } = await import('../src/logique/ambiance.js');

function monde(t) {
    const moteur = new NullEngine();
    t.after(() => moteur.dispose());
    const scene = new Scene(moteur);
    const camera = new FreeCamera('camera', new Vector3(0, 2, -5), scene);
    const soleil = new DirectionalLight('soleil', new Vector3(0, -1, 0), scene);
    return { scene, camera, rendu: creerRendu(scene, { camera, soleil, figees: new Set(), ciel: null, ambiance: lireAmbiance('essai') }) };
}
function personnage(scene, nom = 'ombre-personnage') {
    const racine = new Mesh('racine', scene);
    const corps = CreateBox('corps', {}, scene);
    const disque = CreateDisc('disque', { radius: 0.38 }, scene);
    disque.bakeTransformIntoVertices(Matrix.RotationX(Math.PI / 2)); // couché, comme dans les modèles
    for (const [m, matiere] of [[corps, 'vetement'], [disque, nom]]) {
        m.parent = racine;
        m.material = new PBRMaterial(matiere, scene);
    }
    return { racine, corps, disque };
}

test('l’ombre assombrit tous les sols, du pavé sombre à la chaux, et son bord se fond', () => {
    for (const sol of [[62, 58, 54], [120, 110, 96], [180, 157, 120], [90, 120, 60], [232, 224, 204]]) {
        for (const [i, s] of sol.entries()) {
            const f = opaciteOmbre(0);
            assert.ok(s * (1 - f) + OMBRE_DOUCE.teinte[i] * f < s * 0.7, `sol ${sol}`);
        }
    }
    assert.equal(opaciteOmbre(1), 0);
    for (let t = 0; t < 1; t += 0.05) assert.ok(opaciteOmbre(t) >= opaciteOmbre(t + 0.05));
});

test('géométrie : un disque d’un mètre, opaque au centre, transparent au bord', () => {
    const g = geometrieOmbre();
    const n = g.positions.length / 3;
    assert.equal(g.couleurs.length, n * 4);
    assert.ok(Math.max(...g.indices) < n);
    for (let i = 0; i < n; i += 1) {
        const r = Math.hypot(g.positions[3 * i], g.positions[3 * i + 2]);
        assert.ok(r <= 1 + 1e-9);
        assert.ok(Math.abs(g.couleurs[4 * i + 3] - opaciteOmbre(r)) < 1e-9);
    }
});

test('couchée sur la pente du sol ; à plat au bord d’un quai ; sur le plancher du véhicule qui porte le personnage', () => {
    const cote = (x, z) => 0.2 * x - 0.1 * z;
    const { y, pente: p } = appuiOmbre({ x: 3, y: cote(3, 4), z: 4 }, { sol: cote });
    assert.equal(y, cote(3, 4));
    assert.ok(Math.abs(p.x - 0.2) < 1e-9 && Math.abs(p.z + 0.1) < 1e-9);
    const quai = (x) => (x > 0.1 ? -2 : 1);
    assert.deepEqual(appuiOmbre({ x: 0, y: 1, z: 0 }, { sol: quai }), { y: 1, pente: { x: 0, z: 0 } });
    const { y: plancher, pente: aBord } = appuiOmbre({ x: 0, y: 1, z: 0 }, { sol: () => 0, support: { pente: 0.05, angle: Math.PI / 2 } });
    assert.equal(plancher, 1);
    assert.ok(Math.abs(aBord.x - 0.05) < 1e-9 && Math.abs(aBord.z) < 1e-9);
    assert.deepEqual(appuiOmbre({ x: 0, y: 1, z: 0 }, { sol: () => 0 }), { y: 1, pente: { x: 0, z: 0 } });

    const m = new Float32Array(32);
    poserOmbre(m, 1, { x: 3, y: 0.2, z: 4 }, 0.4, { y: 0.2, pente: { x: 0.2, z: -0.1 } });
    assert.ok(m.slice(0, 16).every((v) => v === 0));
    // Un point du bord suit le sol en pente, `hauteur` au-dessus
    const r = 0.4 * OMBRE_DOUCE.etendue;
    const bord = [m[16] + m[28], m[17] + m[29], m[18] + m[30]];
    assert.ok(Math.abs(bord[0] - 3 - r) < 1e-6);
    assert.ok(Math.abs(bord[1] - (0.2 + OMBRE_DOUCE.hauteur + 0.2 * r)) < 1e-6);
});

test('rue en pente : posée sur le sol dessiné, coupé en triangles, et non sur le sol lissé où elle disparaîtrait', () => {
    const relief = { x0: 0, z0: 0, pas: 10, nx: 2, nz: 2, altitudes: [10, 12, 12, 11] }; // diagonale la plus courte en hauteur : 12 – 12
    assert.equal(hauteurSol(relief, 5, 5), 11.25);
    assert.equal(hauteurAffichee(relief, 5, 5), 12);
    assert.ok(Math.abs(hauteurAffichee({ ...relief, altitudes: [10, 12, 14, 10] }, 5, 5) - 10) < 1e-9); // l'autre
    for (const [x, z] of [[0, 0], [9.999, 0], [0, 9.999]]) assert.ok(Math.abs(hauteurAffichee(relief, x, z) - hauteurSol(relief, x, z)) < 0.01);
    assert.equal(hauteurAffichee({ ...relief, altitudes: [-3, 12, 12, 11] }, 5, 5), 8); // bord de l'eau : modèle affiné
    assert.equal(hauteurAffichee(relief, -5, 50), hauteurSol(relief, -5, 50)); // hors de la grille
    assert.equal(hauteurAffichee(null, 1, 2), 0);
    const sol = (x, z) => hauteurAffichee(relief, x, z);
    assert.equal(appuiOmbre({ x: 5, y: sol(5, 5), z: 5 }, { sol }).y, 12);
});

test('disque couleur sable du modèle, personnage ou objet : jamais montré, à aucun cran ; l’ombre douce prend sa taille', (t) => {
    for (const nom of ['ombre-personnage', 'pnj-3-ombre-personnage', 'ombre-compagnon', 'ombre', 'objet-pain-ombre']) assert.ok(estDisqueOmbre(nom));
    const { scene, rendu } = monde(t);
    const [p, objet] = [personnage(scene), personnage(scene, 'ombre')];
    rendu.porter([p.corps, p.disque, objet.corps, objet.disque]);
    rendu.regler({ ombres: null, post: null });
    assert.deepEqual([p.disque.isVisible, objet.disque.isVisible], [false, false], 'cran léger');
    assert.equal(p.corps.isVisible, true);
    for (const { corps, disque } of [p, objet]) assert.equal(rayonDisque([corps, disque]).toFixed(2), '0.38');
    // Objet au dessin rectangulaire et décalé (cagette, billet)
    const dalle = CreateBox('dalle', { width: 0.9, height: 0.02, depth: 0.65 }, scene);
    dalle.bakeTransformIntoVertices(Matrix.Translation(0.05, 0, 0.07));
    dalle.material = objet.disque.material;
    assert.equal(rayonDisque([dalle]).toFixed(2), '0.39');
    const monde3d = readFileSync(new URL('../src/scene/monde.js', import.meta.url), 'utf8');
    assert.match(monde3d, /ombrager\(copie, copie\.getChildMeshes\(\)\)/, 'chaque objet à ramasser a son ombre douce');
});

test('un seul maillage pour toutes les ombres, sous les seuls porteurs affichés ; rien sans porteur', (t) => {
    const { scene } = monde(t);
    const porteurs = Array.from({ length: 40 }, (_, i) => {
        const { racine } = personnage(scene);
        racine.position.set(i, 0, 2 * i);
        return { racine, rayon: 0.38, estompe: i === 1 };
    });
    porteurs[0].racine.setEnabled(false);
    const ombres = creerOmbresDouces(scene, { sol: () => 0, porteurs: () => porteurs });
    scene.render();
    assert.equal(ombres.maillage.thinInstanceCount, 39); // plus que les places du départ
    const m = ombres.maillage.thinInstanceGetWorldMatrices();
    assert.deepEqual([m[0].m[12], m[0].m[14]], [1, 2]);
    assert.ok(ombres.maillage.material.needAlphaBlendingForMesh(ombres.maillage), 'mélangée au sol');
    assert.ok(ombres.maillage.material.unlit, 'même ombre dans les deux lumières');
    for (const p of porteurs) p.racine.setEnabled(false);
    scene.render();
    assert.equal(ombres.maillage.isVisible, false, 'personne : pas de disque oublié au milieu de la scène');
});

test('crans à vraies ombres : les passants ont l’ombre douce, les autres leur ombre portée ; plus de disque couleur sable', () => {
    const lire = (f) => readFileSync(new URL(`../src/scene/${f}`, import.meta.url), 'utf8');
    assert.match(lire('monde.js'), /porteurs: \(\) => \[\.\.\.\(rendu\.ombres \? \[\] : ombrages\), \.\.\.\(vieVille\?\.ombrages \?\? \[\]\)\]/);
    assert.match(lire('vie.js'), /if \(estDisqueOmbre\(m\.material\.name\)\) \{\s+rayon \|\|= rayonDisque\(\[m\]\);\s+m\.setEnabled\(false\);\s+continue;/, 'le disque n’entre pas dans la silhouette');
});
