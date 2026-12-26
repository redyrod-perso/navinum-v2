/*
 * Page de l'outil photographe.mjs (hors du build) : le photographe de 1880 et sa chambre (#654), rendus par le moteur, le ciel
 * et les ombres du jeu. `window.montrer({ geste, instant, cacher, groupe })` pose la scène ; `window.photographier({ cadre,
 * largeur, hauteur })` → image JPEG (data:).
 */
import '@babylonjs/loaders/glTF/2.0/glTFLoader';
import '@babylonjs/loaders/glTF/glTFFileLoader';
import { Engine } from '@babylonjs/core/Engines/engine';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera';
import { Scene } from '@babylonjs/core/scene';
import { habiller } from '../../src/scene/photo.js';
import { creerCiel } from '../../src/scene/ciel.js';
import { reglagesCiel } from '../../src/logique/ciel.js';
import { cadreDuGroupe, placesDuGroupe } from '../../src/logique/photo.js';
import COSTUMES from '../../src/costumes1880.json';
import PHOTOGRAPHE from '../../src/photographe1880.json';

const canvas = document.getElementById('vue');
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true });
const lineaire = (rgb) => Color3.FromInts(...rgb).toLinearSpace();
const scene = new Scene(engine);
scene.useRightHandedSystem = true;
const ciel = new HemisphericLight('ciel', new Vector3(0, 1, 0), scene);
ciel.intensity = 0.35;
ciel.groundColor = new Color3(0.55, 0.5, 0.45);
const soleil = new DirectionalLight('soleil', new Vector3(-0.55, -0.75, -0.6), scene);
soleil.position = new Vector3(5, 7, 6);
soleil.intensity = 3;
const ombres = new ShadowGenerator(4096, soleil);
ombres.usePercentageCloserFiltering = true;
ombres.bias = 0.002;
ombres.normalBias = 0.01;
creerCiel(scene, reglagesCiel({ horizon: [0.8, 0.85, 0.9], bleu: [0.45, 0.62, 0.85], soleil: [0.55, 0.75, 0.6], couleurSoleil: [1, 0.95, 0.85], sol: [0.55, 0.5, 0.45], nuages: 0.4 }));
scene.environmentIntensity = 0.9;
const sol = CreateGround('sol', { width: 60, height: 60 }, scene);
sol.material = new PBRMaterial('sol', scene);
sol.material.albedoColor = lineaire([176, 162, 138]);
sol.material.metallic = 0;
sol.material.roughness = 1;
sol.receiveShadows = true;
const camera = new TargetCamera('camera', new Vector3(0, 1, 5), scene);
camera.minZ = 0.05;

const modeles = {};
const poser = (conteneur) => {
    conteneur.addAllToScene();
    for (const m of conteneur.meshes) {
        m.receiveShadows = true;
        m.alwaysSelectAsActiveMesh = true;
        if (m.getTotalVertices?.()) ombres.addShadowCaster(m, false);
    }
    for (const g of conteneur.animationGroups) g.stop();
};
for (const nom of ['photographe', 'chambre']) {
    modeles[nom] = await LoadAssetContainerAsync(`/ressources/${PHOTOGRAPHE[nom].fichier}`, scene);
    poser(modeles[nom]);
}
let groupe = null;

/** Image du geste `geste` à `instant` s ; `cacher` : noms de matières ou de pièces ; `groupe` : les joueurs, devant l'objectif. */
window.montrer = async ({ geste, instant = 0, cacher = [], groupe: avecGroupe = false }) => {
    const { place, coiffe, pieces } = PHOTOGRAPHE.gestes[geste];
    const racine = modeles.photographe.meshes[0];
    racine.position.set(...place);
    for (const { animationGroups } of Object.values(modeles)) {
        for (const g of animationGroups) g.stop();
        const g = animationGroups.find((a) => a.name === geste);
        g.start(false);
        g.goToFrame(g.from + instant * (g.to - g.from) / PHOTOGRAPHE.gestes[geste].duree);
        g.pause();
    }
    const montrees = ['chambre', 'molette', 'depoli', ...pieces, ...(pieces.includes('chassis') ? ['tirette'] : [])];
    for (const [modele, garder] of [
        [modeles.photographe, (noms) => coiffe || !noms.some((n) => ['coiffe', 'ruban'].includes(n))],
        [modeles.chambre, (noms) => noms.some((n) => montrees.includes(n))],
    ]) {
        for (const m of modele.meshes) {
            // Une pièce de plusieurs matières est un nœud dont les maillages sont les enfants
            const noms = [m.name, m.parent?.name, m.material?.name].filter(Boolean);
            m.isVisible = garder(noms) && !noms.some((n) => cacher.includes(n));
        }
    }
    if (avecGroupe && !groupe) {
        groupe = [];
        const tenues = ['costume', 'casquette', 'jupe'];
        for (const [i, p] of placesDuGroupe(3).entries()) {
            const c = await LoadAssetContainerAsync(`/ressources/${COSTUMES[tenues[i]].fichier}`, scene);
            habiller(c, {}, lineaire);
            poser(c);
            c.animationGroups[0].start(true);
            const r = c.meshes[0];
            r.rotationQuaternion = null;
            r.position.set(-p.cote, 0, PHOTOGRAPHE.chambre.objectif[2] + cadreDuGroupe(3).recul - p.avant);
            r.rotation.y = Math.PI + p.angle;
            groupe.push(r);
        }
    }
    for (const r of groupe ?? []) r.setEnabled(avecGroupe);
    await scene.whenReadyAsync();
};

/** cadre : { oeil, cible, angle } (repère de la chambre : l'objectif regarde vers +Z) */
window.photographier = ({ cadre, largeur, hauteur }) => {
    engine.setSize(largeur, hauteur);
    camera.position.set(...cadre.oeil);
    camera.fov = cadre.angle ?? 0.5;
    camera.setTarget(new Vector3(...cadre.cible));
    scene.render();
    scene.render();
    return canvas.toDataURL('image/jpeg', 0.9);
};
window.gestes = PHOTOGRAPHE.gestes;
window.matieresHomme = Object.keys(PHOTOGRAPHE.photographe.triangles);
window.pret = true;
