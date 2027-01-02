/*
 * Lumignons en 3D (#865), dans une scène sans affichage : la photo souvenir déplace la caméra et prend une seule image. Les lumignons allumés sont ceux
 * que cette image montre, pas ceux que la caméra regardait avant (#869 : photo de fin aux fenêtres éteintes).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// Les sources importent Babylon.js sans extension (résolues par Vite) : Node a besoin du « .js »
register(`data:text/javascript,${encodeURIComponent(`export const resolve = (nom, contexte, suite) =>
    suite(nom.startsWith('@babylonjs/') && !nom.endsWith('.js') ? nom + '.js' : nom, contexte);`)}`);
const { NullEngine } = await import('@babylonjs/core/Engines/nullEngine');
const { Scene } = await import('@babylonjs/core/scene');
const { TargetCamera } = await import('@babylonjs/core/Cameras/targetCamera');
const { Color3 } = await import('@babylonjs/core/Maths/math.color');
const { Matrix, Vector3 } = await import('@babylonjs/core/Maths/math.vector');
const { Mesh } = await import('@babylonjs/core/Meshes/mesh');
const { CreateBox } = await import('@babylonjs/core/Meshes/Builders/boxBuilder');
const { PBRMaterial } = await import('@babylonjs/core/Materials/PBR/pbrMaterial');
await import('@babylonjs/core/Meshes/instancedMesh');
const { creerLueurs } = await import('../src/scene/lueurs.js');

test('photo prise ailleurs, en une seule image : les lumignons devant l’appareil sont allumés, pas ceux d’avant', (t) => {
    const moteur = new NullEngine();
    t.after(() => moteur.dispose());
    const scene = new Scene(moteur);
    const camera = new TargetCamera('camera', new Vector3(0, 3, 0), scene);
    scene.activeCamera = camera;
    const viser = (x, cible) => {
        camera.position.set(x, 3, 0);
        camera.setTarget(new Vector3(cible, 3, 0));
    };
    // Une rangée de chaque côté de l'appareil de la photo (x = 200) ; le joueur est à 0
    const poses = [{ x: 220, z: 0, angle: 0 }, { x: 180, z: 1, angle: 0 }, { x: 180, z: -1, angle: 0 }];
    const lueurs = creerLueurs(scene, {
        plan: { vie: { lumignons: { allumes: [], poses } } }, sol: () => 0, lineaire: () => new Color3(1, 1, 1), babylon: { Matrix, CreateBox, Mesh, PBRMaterial, Vector3 },
    });
    lueurs.regler({ nom: 'basse' });
    viser(0, 20);
    camera.getViewMatrix(); // l'image d'avant, rendue : la caméra regarde vers x = 20
    lueurs.image();
    assert.equal(lueurs.compte.allumees, 0);
    viser(200, 260);
    lueurs.illuminer(true);
    assert.equal(lueurs.compte.allumees, 1, 'vers x = 260 : une seule rangée devant');
    viser(200, 140);
    lueurs.illuminer(true);
    assert.equal(lueurs.compte.allumees, 2, 'demi-tour : les deux autres');
    lueurs.illuminer(false);
    assert.equal(lueurs.compte.allumees, 0);
});
