/*
 * Le monde en 3D (Babylon.js) : moteur, scène d'une destination (catalogue src/scenes/), personnage, PNJ, objets,
 * caméra, boucle de rendu.
 *
 * Ce module est chargé à la demande (import() depuis main.js) : le fichier du moteur (vendor-babylon, 3 Mo) ne bloque
 * pas l'écran de chargement. Toute la logique (déplacement, collisions, trajets, caméra, qualité) est dans
 * src/logique/, sans Babylon.js, et testée ; ici, seulement l'affichage. Imports ciblés (kit : « Babylon.js pour la
 * 3D ») ; aucune physique ni modèle compressé (WebAssembly interdit par la CSP).
 */
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import '@babylonjs/loaders/glTF/2.0/glTFLoader';

import { obstaclesAuSol, pasPersonnage, sansObjetsRamasses } from '../logique/deplacement.js';
import { lisserRecul, placerCamera, reculLibre, visee, directionRecul } from '../logique/camera.js';
import { niveauEchelle, plafondIps, surveillerDebit } from '../logique/qualite.js';
import { angleVers, distance } from '../logique/proximite.js';
import { ATTEINT, commandeVers } from '../logique/trajet.js';
import { progresModeles } from '../logique/chargement.js';
import { obstaclesDeDestination } from '../logique/voyage.js';

const MODELES = ['modeles/personnage.glb', 'modeles/objets.glb'];
/** T-shirt des PNJ : un bleu du modèle, comme les couleurs des .glb (apparences des PNJ : lot 2, partie 2). */
const VETEMENT_PNJ = [47, 109, 181];
/** Temps sans avancer (ms) au bout duquel un trajet « Autour de moi » est abandonné (personnage coincé). */
const TRAJET_BLOQUE = 1500;

const lineaire = (rgb) => Color3.FromInts(...rgb).toLinearSpace();

/**
 * Crée le moteur et charge la scène. `scene` : plan d'une scène du catalogue (src/scenes/) ; `points` : ses PNJ et ses
 * objets posés sur ses emplacements (src/logique/voyage.js) ; `couleurs` : ciel et eau du thème (main.js, variables
 * --nv-*), à défaut ceux de la scène ; le ciel et la brume ont la même couleur (au loin, le décor se fond dans le
 * ciel). `onProgres(fraction)` suit le téléchargement des modèles (src/logique/chargement.js) ; `ramasses` : objets déjà dans le
 * carnet (absents de la place) ; `onImage()` est appelée après chaque image rendue (repères, bouton d'action).
 */
export async function creerMonde(canvas, {
    mobile, reduit, qualite, couleur, couleurs = {}, scene: plan, points = [], ramasses = [],
    onProgres, onQualite, onIps, onImage,
}) {
    // Anticrénelage seulement sur ordinateur ; le rendu suit la densité de l'écran, réglée ensuite par le cran
    const engine = new Engine(canvas, !mobile, { stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' }, true);
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true; // mêmes coordonnées que glTF, Blender (outils/blender) et src/logique
    const ciel = Color3.FromInts(...(couleurs.ciel ?? plan.couleurs.ciel));
    scene.clearColor = new Color4(ciel.r, ciel.g, ciel.b, 1);
    scene.ambientColor = new Color3(0.3, 0.3, 0.3);
    scene.fogMode = Scene.FOGMODE_LINEAR;
    scene.fogColor = ciel;
    // Commandes écoutées par le jeu (src/interface/commandes.js) : Babylon.js n'écoute ni souris ni toucher
    scene.detachControl();

    const lumiere = new HemisphericLight('ciel', new Vector3(0, 1, 0), scene);
    lumiere.intensity = 0.75;
    lumiere.groundColor = new Color3(0.55, 0.5, 0.45);
    const soleil = new DirectionalLight('soleil', new Vector3(-0.4, -1, 0.5), scene);
    soleil.intensity = 1.6;
    soleil.diffuse = new Color3(1, 0.95, 0.85);

    const camera = new TargetCamera('camera', new Vector3(0, 3, 15), scene);
    camera.minZ = 0.1;
    camera.fov = 0.9;

    // Modèles : octets reçus quand le serveur donne la taille, sinon (fichiers compressés) un pas par fichier terminé
    const modeles = [plan.modele, ...MODELES];
    const fichiers = modeles.map(() => ({ recus: 0, total: 0, termine: false }));
    let progres = 0;
    const signaler = () => {
        progres = Math.max(progres, progresModeles(fichiers)); // la barre ne recule jamais
        onProgres?.(progres);
    };
    const conteneurs = await Promise.all(modeles.map((url, i) => LoadAssetContainerAsync(url, scene, {
        onProgress: (e) => {
            fichiers[i].recus = e.loaded;
            fichiers[i].total = e.lengthComputable ? e.total : 0;
            signaler();
        },
    }).then((conteneur) => {
        fichiers[i].termine = true;
        signaler();
        return conteneur;
    })));
    for (const c of conteneurs) c.addAllToScene();
    const [decor, perso, objets] = conteneurs;

    // Objets à ramasser : une copie de la forme (un nœud de outils/blender/objets.py, avec un maillage enfant par
    // matière) sur l'emplacement de chaque objet, cachée une fois l'objet dans le carnet. Les formes d'origine restent
    // cachées.
    const formes = Object.fromEntries([...objets.transformNodes, ...objets.meshes].map((n) => [n.name, n]));
    for (const forme of objets.rootNodes.flatMap((racine) => racine.getChildren())) forme.setEnabled(false);
    for (const m of objets.meshes) m.isPickable = false;
    const noeudsObjets = {};
    for (const p of points.filter((point) => point.type === 'objet')) {
        const forme = formes[p.forme];
        if (!forme) continue;
        const copie = forme.clone(`objet-${p.id}`, forme.parent);
        copie.rotationQuaternion = null;
        copie.position.set(p.x, 0, p.z);
        copie.rotation.y = p.angle;
        copie.setEnabled(true);
        noeudsObjets[p.id] = copie;
    }
    const immobiles = [...decor.meshes, ...Object.values(noeudsObjets).flatMap((n) => [n, ...n.getChildMeshes()])];
    for (const m of immobiles) {
        m.isPickable = false;
        m.computeWorldMatrix(true);
        m.freezeWorldMatrix(); // décor immobile
        m.doNotSyncBoundingInfo = true;
    }
    for (const m of [...decor.materials, ...objets.materials]) m.freeze?.();

    const obstaclesScene = obstaclesDeDestination(plan, points);
    let obstacles = [];
    let obstaclesCamera = [];
    const retirerObjets = (liste) => {
        for (const id of liste) noeudsObjets[id]?.setEnabled(false);
        obstaclesCamera = sansObjetsRamasses(obstaclesScene, liste);
        obstacles = obstaclesAuSol(obstaclesCamera);
    };
    retirerObjets(ramasses);

    // PNJ : une copie du personnage chacun (squelette et animations compris), sur son emplacement
    for (const p of points.filter((point) => point.type === 'pnj')) {
        const pnj = perso.instantiateModelsToScene((nom) => `pnj-${p.id}-${nom}`, true);
        const racinePnj = pnj.rootNodes[0];
        racinePnj.rotationQuaternion = null;
        racinePnj.position.set(p.x, 0, p.z);
        racinePnj.rotation.y = p.angle;
        for (const m of racinePnj.getChildMeshes()) {
            m.isPickable = false;
            if (m.material?.name.endsWith('vetement')) m.material.albedoColor = lineaire(VETEMENT_PNJ);
        }
        for (const g of pnj.animationGroups) {
            if (g.name.endsWith('repos')) g.start(true, 0.8); else g.stop();
        }
    }

    // Personnage du joueur : racine glTF déplacée par le jeu, t-shirt à sa couleur, animations par allure
    const racine = perso.meshes[0];
    racine.rotationQuaternion = null;
    for (const m of perso.meshes) m.isPickable = false;
    const vetement = perso.materials.find((m) => m.name === 'vetement');
    const teindre = (rgb) => { if (vetement && rgb) vetement.albedoColor = lineaire(rgb); };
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

    // Eau qui scintille (effet du cran de qualité, jamais avec les mouvements réduits), teintée par le thème
    const eaux = decor.materials.filter((m) => m.name === 'eau' || m.name === 'mer-claire');
    for (const m of eaux) m.unfreeze?.();
    const teinteEau = lineaire(couleurs.eau ?? plan.couleurs.eau);

    // Qualité : résolution de rendu, distance d'affichage (brume), effets
    let mouvementsReduits = reduit;
    let debit = surveillerDebit({ reglage: qualite, mobile });
    let effets = true;
    const appliquer = (cran) => {
        engine.setHardwareScalingLevel(niveauEchelle(cran, window.devicePixelRatio));
        camera.maxZ = cran.distance;
        scene.fogStart = cran.distance * 0.45;
        scene.fogEnd = cran.distance;
        effets = cran.effets && !mouvementsReduits;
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
    /** Trajet « Autour de moi » en cours : { etapes, cible, fin(arrive), progres } ; occupe : dialogue ou fiche. */
    let trajet = null;
    let occupe = false;

    function placer() {
        racine.position.set(etat.x, 0, etat.z);
        racine.rotation.y = etat.angle;
        const cam = reglagesCamera.etat();
        const voulu = reculLibre(visee(etat), directionRecul(cam), cam.distance, obstaclesCamera);
        recul = lisserRecul(recul, voulu, precedente ?? 0, { reduit: mouvementsReduits });
        const { position, cible } = placerCamera(etat, cam, recul);
        camera.position.set(position.x, position.y, position.z);
        camera.setTarget(new Vector3(cible.x, cible.y, cible.z));
    }

    function finTrajet(arrive) {
        const t = trajet;
        trajet = null;
        if (arrive) etat.angle = angleVers(etat, t.cible);
        t.fin(arrive);
    }

    /** Commande de l'image : celle du joueur, ou celle du trajet en cours (que toute commande du joueur interrompt). */
    function commandeDeLImage(maintenant) {
        const joueur = commandes.direction();
        const cam = reglagesCamera.etat();
        if (!trajet) return { commande: joueur, lacet: cam.lacet, course: commandes.course() };
        if (joueur.intensite > 0) {
            finTrajet(false);
            return { commande: joueur, lacet: cam.lacet, course: commandes.course() };
        }
        while (trajet.etapes.length && distance(etat, trajet.etapes[0]) < ATTEINT) trajet.etapes.shift();
        if (!trajet.etapes.length) {
            finTrajet(true);
            return { commande: { x: 0, y: 0, intensite: 0 }, lacet: cam.lacet, course: false };
        }
        // Coincé (un autre obstacle, un pas de travers) : on abandonne plutôt que de marcher sur place
        const d = distance(etat, trajet.etapes[0]);
        if (d < trajet.progres.distance - 0.05) trajet.progres = { distance: d, depuis: maintenant };
        else if (maintenant - trajet.progres.depuis > TRAJET_BLOQUE) {
            finTrajet(false);
            return { commande: { x: 0, y: 0, intensite: 0 }, lacet: cam.lacet, course: false };
        }
        return { commande: commandeVers(etat, trajet.etapes[0]), lacet: 0, course: false };
    }

    function image() {
        const maintenant = performance.now();
        // 30 i/s au plus sur téléphone : on saute les rafraîchissements de l'écran en trop
        if (plafond && derniere !== null && maintenant - derniere < 1000 / plafond - 2) return;
        const dt = derniere === null ? 0 : (maintenant - derniere) / 1000;
        derniere = maintenant;
        precedente = dt;
        if (occupe) {
            jouer('interaction');
        } else {
            const { commande, lacet, course } = commandeDeLImage(maintenant);
            const pas = pasPersonnage(etat, commande, { lacet, course, dt, obstacles, limites: plan.limites });
            Object.assign(etat, pas);
            jouer(pas.allure);
        }
        placer();
        if (effets) {
            const v = 0.25 + 0.2 * Math.sin(maintenant / 600);
            for (const m of eaux) teinteEau.scaleToRef(v, m.emissiveColor);
        }
        scene.render();
        const nouveau = debit.image(maintenant);
        if (nouveau) appliquer(nouveau);
        if (debit.ips !== null) onIps?.(debit.ips, debit.cran);
        onImage?.();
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
    const ecran = { largeur: 0, hauteur: 0 };

    return {
        etat,
        teindre,
        /** Scène Babylon.js (essais : `window.worldtrip.jeu.monde.scene` avec `?debug`). */
        scene,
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
        /** Point { x, y, z } du monde → position à l'écran en pixels CSS du canvas, ou null s'il est derrière la caméra. */
        projeter(point) {
            ecran.largeur = canvas.clientWidth;
            ecran.hauteur = canvas.clientHeight;
            const p = Vector3.Project(new Vector3(point.x, point.y, point.z), Matrix.IdentityReadOnly,
                scene.getTransformMatrix(), camera.viewport.toGlobal(ecran.largeur, ecran.hauteur));
            return p.z > 0 && p.z < 1 ? { x: p.x, y: p.y } : null;
        },
        /** Marche jusqu'à `cible` par `etapes` (src/logique/trajet.js) ; `fin(arrive)` à l'arrivée ou à l'abandon. */
        allerVers(etapes, cible, fin) {
            if (trajet) finTrajet(false);
            trajet = { etapes: [...etapes], cible, fin, progres: { distance: Infinity, depuis: performance.now() } };
        },
        /** Dialogue ou fiche ouverts : le personnage se tourne vers `point` et fait son geste ; null : fin. */
        occuper(point) {
            // Un trajet lancé par « Autour de moi » continue après la fermeture du panneau (point null)
            if (point && trajet) finTrajet(false);
            occupe = Boolean(point);
            if (point) etat.angle = angleVers(etat, point);
        },
        /** Objets mis dans le carnet : ils quittent la place (modèle et obstacle). */
        retirerObjets,
        reglerQualite(reglage) {
            debit = surveillerDebit({ reglage, mobile });
            appliquer(debit.cran);
        },
        reduireMouvements(oui) {
            mouvementsReduits = oui;
            appliquer(debit.cran);
        },
        arreter() {
            document.removeEventListener('visibilitychange', surVisibilite);
            window.removeEventListener('resize', surTaille);
            engine.stopRenderLoop();
            engine.dispose();
        },
    };
}
