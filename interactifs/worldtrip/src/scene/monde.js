/*
 * Le monde en 3D (Babylon.js) : moteur, scène du marché, personnage, caméra, boucle de rendu.
 *
 * Ce module est chargé à la demande (import() depuis main.js) : le fichier du moteur (vendor-babylon, 3 Mo) ne bloque
 * pas l'écran de chargement. Toute la logique (déplacement, collisions, caméra, qualité) est dans src/logique/, sans
 * Babylon.js, et testée ; ici, seulement l'affichage. Imports ciblés (kit : « Babylon.js pour la 3D ») ; aucune
 * physique ni modèle compressé (WebAssembly interdit par la CSP).
 */
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import '@babylonjs/loaders/glTF/2.0/glTFLoader';

import plan from '../logique/marche.json';
import { obstaclesAuSol, pasPersonnage } from '../logique/deplacement.js';
import { lisserRecul, placerCamera, reculLibre, visee, directionRecul } from '../logique/camera.js';
import { niveauEchelle, plafondIps, surveillerDebit } from '../logique/qualite.js';

const MODELES = ['modeles/marche.glb', 'modeles/personnage.glb'];
const CIEL = new Color4(0.62, 0.8, 0.93, 1);
const OBSTACLES_SOL = obstaclesAuSol(plan.obstacles);

/**
 * Crée le moteur et charge la scène. `onProgres(fraction)` suit le téléchargement des modèles (octets réels).
 * Rend { demarrer(commandes, camera), personnage, arreter() }.
 */
export async function creerMonde(canvas, { mobile, reduit, qualite, couleur, onProgres, onQualite, onIps }) {
    // Anticrénelage seulement sur ordinateur ; le rendu suit la densité de l'écran, réglée ensuite par le cran
    const engine = new Engine(canvas, !mobile, { stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' }, true);
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true; // mêmes coordonnées que glTF, Blender (outils/blender) et src/logique
    scene.clearColor = CIEL;
    scene.ambientColor = new Color3(0.3, 0.3, 0.3);
    scene.fogMode = Scene.FOGMODE_LINEAR;
    scene.fogColor = new Color3(CIEL.r, CIEL.g, CIEL.b);
    // Commandes écoutées par le jeu (src/interface/commandes.js) : Babylon.js n'écoute ni souris ni toucher
    scene.detachControl();

    const ciel = new HemisphericLight('ciel', new Vector3(0, 1, 0), scene);
    ciel.intensity = 0.75;
    ciel.groundColor = new Color3(0.55, 0.5, 0.45);
    const soleil = new DirectionalLight('soleil', new Vector3(-0.4, -1, 0.5), scene);
    soleil.intensity = 1.6;
    soleil.diffuse = new Color3(1, 0.95, 0.85);

    const camera = new TargetCamera('camera', new Vector3(0, 3, 15), scene);
    camera.minZ = 0.1;
    camera.fov = 0.9;

    // Modèles : la progression additionne les octets reçus des deux fichiers
    const recus = MODELES.map(() => 0);
    const totaux = MODELES.map(() => 0);
    const conteneurs = await Promise.all(MODELES.map((url, i) => LoadAssetContainerAsync(url, scene, {
        onProgress: (e) => {
            recus[i] = e.loaded;
            if (e.lengthComputable) totaux[i] = e.total;
            const total = totaux.reduce((a, b) => a + b, 0);
            if (total > 0 && totaux.every((t) => t > 0)) onProgres?.(recus.reduce((a, b) => a + b, 0) / total);
        },
    })));
    for (const c of conteneurs) c.addAllToScene();
    const [marche, perso] = conteneurs;
    for (const m of marche.meshes) {
        m.isPickable = false;
        m.freezeWorldMatrix(); // décor immobile
        m.doNotSyncBoundingInfo = true;
    }
    for (const m of marche.materials) m.freeze?.();

    // Personnage : racine glTF déplacée par le jeu, t-shirt à la couleur du joueur, animations par allure
    const racine = perso.meshes[0];
    racine.rotationQuaternion = null;
    for (const m of perso.meshes) m.isPickable = false;
    const vetement = perso.materials.find((m) => m.name === 'vetement');
    const teindre = (rgb) => { if (vetement && rgb) vetement.albedoColor = Color3.FromInts(...rgb).toLinearSpace(); };
    teindre(couleur);
    const animations = Object.fromEntries(perso.animationGroups.map((g) => [g.name, g]));
    for (const g of perso.animationGroups) g.stop();
    let allureJouee = null;
    const jouer = (allure) => {
        if (allure === allureJouee || !animations[allure]) return;
        animations[allureJouee]?.stop();
        animations[allure].start(true, 1);
        allureJouee = allure;
    };

    // Eau qui scintille (effet du cran de qualité, jamais avec les mouvements réduits)
    const eaux = marche.materials.filter((m) => m.name === 'eau' || m.name === 'mer-claire');
    for (const m of eaux) m.unfreeze?.();

    // Qualité : résolution de rendu, distance d'affichage (brume), effets
    const debit = surveillerDebit({ reglage: qualite, mobile });
    let effets = true;
    const appliquer = (cran) => {
        engine.setHardwareScalingLevel(niveauEchelle(cran, window.devicePixelRatio));
        camera.maxZ = cran.distance;
        scene.fogStart = cran.distance * 0.45;
        scene.fogEnd = cran.distance;
        effets = cran.effets && !reduit;
        if (!effets) for (const m of eaux) m.emissiveColor = Color3.Black();
        onQualite?.(cran);
    };
    appliquer(debit.cran);

    const etat = { x: plan.depart.x, z: plan.depart.z, angle: plan.depart.angle, allure: 'repos' };
    let recul = 5;
    let commandes = null;
    let reglagesCamera = null;
    let derniere = null;
    let precedente = null;
    const plafond = plafondIps(mobile);

    function placer() {
        racine.position.set(etat.x, 0, etat.z);
        racine.rotation.y = etat.angle;
        const cam = reglagesCamera.etat();
        const voulu = reculLibre(visee(etat), directionRecul(cam), cam.distance, plan.obstacles);
        recul = lisserRecul(recul, voulu, precedente ?? 0, { reduit });
        const { position, cible } = placerCamera(etat, cam, recul);
        camera.position.set(position.x, position.y, position.z);
        camera.setTarget(new Vector3(cible.x, cible.y, cible.z));
    }

    function image() {
        const maintenant = performance.now();
        // 30 i/s au plus sur téléphone : on saute les rafraîchissements de l'écran en trop
        if (plafond && derniere !== null && maintenant - derniere < 1000 / plafond - 2) return;
        const dt = derniere === null ? 0 : (maintenant - derniere) / 1000;
        derniere = maintenant;
        precedente = dt;
        const pas = pasPersonnage(etat, commandes.direction(), {
            lacet: reglagesCamera.etat().lacet, course: commandes.course(), dt, obstacles: OBSTACLES_SOL, limites: plan.limites,
        });
        Object.assign(etat, pas);
        jouer(pas.allure);
        placer();
        if (effets) {
            const v = 0.08 + 0.06 * Math.sin(maintenant / 600);
            for (const m of eaux) m.emissiveColor = new Color3(v, v, v);
        }
        scene.render();
        const nouveau = debit.image(maintenant);
        if (nouveau) appliquer(nouveau);
        if (debit.ips !== null) onIps?.(debit.ips, debit.cran);
    }

    const surVisibilite = () => {
        if (document.hidden) {
            engine.stopRenderLoop();
        } else {
            derniere = null;
            debit.reprendre();
            engine.runRenderLoop(image);
        }
    };
    const surTaille = () => engine.resize();

    return {
        etat,
        teindre,
        /** Lance la boucle de rendu : `commandes` = { direction(), course() }, `cameraJoueur` = { etat() }. */
        demarrer(sourceCommandes, cameraJoueur) {
            commandes = sourceCommandes;
            reglagesCamera = cameraJoueur;
            recul = cameraJoueur.etat().distance;
            jouer('repos');
            placer();
            engine.resize();
            document.addEventListener('visibilitychange', surVisibilite);
            window.addEventListener('resize', surTaille);
            if (!document.hidden) engine.runRenderLoop(image);
        },
        arreter() {
            document.removeEventListener('visibilitychange', surVisibilite);
            window.removeEventListener('resize', surTaille);
            engine.stopRenderLoop();
            engine.dispose();
        },
    };
}
