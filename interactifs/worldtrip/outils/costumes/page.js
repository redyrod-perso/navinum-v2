/*
 * Page de l'outil costumes.mjs (hors du build) : costumes de la photo souvenir (#653), avec la tête d'un avatar, rendus
 * par le moteur du jeu. `window.poser(personnes)` charge le groupe ; `window.photographier({ cadre, largeur, hauteur })`
 * → image JPEG (data:).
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
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera';
import { Scene } from '@babylonjs/core/scene';
import { avatar } from '../../../../assets/lib/navinum-api/src/modules/avatar/Avatar.js';
import { apparenceAvatar, formesVisage, pieceDuCostume, teinteCostume } from '../../src/logique/avatar3d.js';
import COSTUMES from '../../src/costumes1880.json';

const canvas = document.getElementById('vue');
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true });
const lineaire = (rgb) => Color3.FromInts(...rgb).toLinearSpace();
let scene;
let camera;

/** personnes : [{ costume, avatar (réglages, ou nom d'un modèle du catalogue), x, z, angle }] */
window.poser = async (personnes) => {
    scene?.dispose();
    scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    scene.clearColor = Color4.FromInts(196, 208, 216, 255);
    const ciel = new HemisphericLight('ciel', new Vector3(0, 1, 0.4), scene);
    ciel.intensity = 0.8;
    ciel.groundColor = new Color3(0.6, 0.55, 0.5);
    const soleil = new DirectionalLight('soleil', new Vector3(-0.55, -0.75, -0.9), scene);
    soleil.position = new Vector3(4, 6, 6);
    soleil.intensity = 1.7;
    const ombres = new ShadowGenerator(2048, soleil);
    ombres.usePercentageCloserFiltering = true;
    ombres.bias = 0.002;
    ombres.normalBias = 0.01;
    const sol = CreateGround('sol', { width: 30, height: 30 }, scene);
    sol.material = new PBRMaterial('sol', scene);
    sol.material.albedoColor = lineaire([186, 172, 148]);
    sol.material.metallic = 0;
    sol.material.roughness = 1;
    sol.receiveShadows = true;
    camera = new TargetCamera('camera', new Vector3(0, 1, 5), scene);
    camera.minZ = 0.05;
    for (const p of personnes) {
        const reglages = p.avatar ? avatar.reglagesDepuis(avatar.CATALOGUE.modeles[p.avatar] ?? p.avatar) : null;
        const apparence = reglages && apparenceAvatar(reglages, avatar.couleurs(reglages));
        const conteneur = await LoadAssetContainerAsync(`/ressources/${COSTUMES[p.costume].fichier}`, scene);
        conteneur.addAllToScene();
        const formes = formesVisage(reglages);
        for (const m of conteneur.meshes) {
            const matiere = m.material?.name;
            if (!matiere) continue;
            m.setEnabled(pieceDuCostume(apparence, matiere));
            const teinte = teinteCostume(apparence, matiere);
            if (teinte) m.material.albedoColor = lineaire(teinte);
            const cibles = m.morphTargetManager;
            for (let i = 0; i < (cibles?.numTargets ?? 0); i += 1) cibles.getTarget(i).influence = formes.includes(cibles.getTarget(i).name) ? 1 : 0;
            m.receiveShadows = true;
            m.alwaysSelectAsActiveMesh = true;
            ombres.addShadowCaster(m, false);
        }
        for (const g of conteneur.animationGroups) g.start(true);
        const racine = conteneur.meshes[0];
        racine.rotationQuaternion = null;
        racine.position.set(p.x ?? 0, 0, p.z ?? 0);
        racine.rotation.y = p.angle ?? 0;
    }
    await scene.whenReadyAsync();
};

/** cadre : { oeil: [x, y, z], cible: [x, y, z], angle } (repère du jeu : le groupe regarde vers +Z) */
window.photographier = ({ cadre, largeur, hauteur }) => {
    engine.setSize(largeur, hauteur);
    camera.position.set(...cadre.oeil);
    camera.fov = cadre.angle ?? 0.4;
    camera.setTarget(new Vector3(...cadre.cible));
    scene.render();
    scene.render();
    return canvas.toDataURL('image/jpeg', 0.9);
};
window.costumes = COSTUMES;
window.pret = true;
