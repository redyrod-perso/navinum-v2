/*
 * Page de l'outil portraits.mjs (hors du build) : rend le buste de chaque apparence de personnage (APPARENCES) avec les
 * modèles et les teintes du jeu, sur fond transparent. `window.portrait(nom)` → image WebP (data:).
 */
import '@babylonjs/loaders/glTF/2.0/glTFLoader';
import '@babylonjs/loaders/glTF/glTFFileLoader';
import { Engine } from '@babylonjs/core/Engines/engine';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera';
import { Scene } from '@babylonjs/core/scene';
import { modeleDe } from '../../src/logique/personnages.js';
import { APPARENCES, pieceVisible } from '../../src/logique/voyage.js';
import personnages from '../../src/personnages.json';

const canvas = document.getElementById('vue');
const engine = new Engine(canvas, true, { alpha: true, preserveDrawingBuffer: true });

window.apparences = Object.keys(APPARENCES);
window.portrait = async (nom) => {
    const apparence = APPARENCES[nom];
    const { fichier, hauteur } = personnages[modeleDe(apparence)];
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    scene.clearColor = new Color4(0, 0, 0, 0);
    const ciel = new HemisphericLight('ciel', new Vector3(0, 1, 0.4), scene);
    ciel.intensity = 1.15;
    ciel.groundColor = new Color3(0.6, 0.55, 0.5);
    const soleil = new DirectionalLight('soleil', new Vector3(-0.6, -0.7, -1), scene);
    soleil.intensity = 1.7;
    const conteneur = await LoadAssetContainerAsync(`/ressources/${fichier}`, scene);
    conteneur.addAllToScene();
    for (const m of conteneur.meshes) {
        const matiere = m.material?.name.split('-').pop();
        if (Array.isArray(apparence[matiere])) m.material.albedoColor = Color3.FromInts(...apparence[matiere]).toLinearSpace();
        // Ni version de loin, ni ombre peinte ; accessoires de l'apparence seulement, comme dans le jeu
        m.setEnabled(!m.material || (!m.name.includes('loin') && !m.material.name.startsWith('ombre') && pieceVisible(apparence, matiere)));
    }
    for (const g of conteneur.animationGroups) if (g.name.endsWith('repos')) g.start(true); else g.stop();
    // Trois quarts face, cadré sur la tête et les épaules
    const visage = hauteur - 0.17;
    const camera = new TargetCamera('camera', new Vector3(0.32, visage + 0.05, 1.25), scene);
    camera.minZ = 0.05;
    camera.fov = 0.4;
    camera.setTarget(new Vector3(0, visage, 0));
    await scene.whenReadyAsync();
    scene.render();
    scene.render();
    const image = canvas.toDataURL('image/webp', 0.86);
    scene.dispose();
    return image;
};
window.pret = true;
