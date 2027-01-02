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
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_mesh_quantization'; // modèles des grandes scènes (#487)
import { Tools } from '@babylonjs/core/Misc/tools';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Material } from '@babylonjs/core/Materials/material';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';

import { placeLibre } from '../logique/position.js';
import { PAS_MAX, RAYON, VITESSE_COURSE, degager, obstaclesAuSol, sansObjetsRamasses } from '../logique/deplacement.js';
import {
    DISTANCE_MAX, PLAN_PROCHE, RECUL_JOUEUR, TANGAGE_MIN, cameraDepart, leverDesYeux, lisserZoom, obstaclesPourCamera, partDessus, tangageVue,
} from '../logique/camera.js';
import { creerCadre, creerYeux } from '../logique/cadre.js';
import { clarteEn, creerCadrePassage, creerSuiviPassage, opaciteCoequipier } from '../logique/passage.js';
import { distancePassage } from '../logique/couloirs.js';
import {
    brumeDe, dallesDe, decalageBrume, niveauEchelle, plafondIps, reculMaximal, reglagesRendu, surveillerDebit,
} from '../logique/qualite.js';
import { angleVers, distance } from '../logique/proximite.js';
import { allureDeSuite, creerSuite } from '../logique/suite.js';
import { chemin, commandeVers, ligneLibre, nouveauTrajet, suivreTrajet } from '../logique/trajet.js';
import { progresModeles } from '../logique/chargement.js';
import { departDuRang, pointPres } from '../logique/equipe.js';
import { APPARENCES, APPARENCE_PAR_DEFAUT, obstaclesDeDestination, pieceVisible } from '../logique/voyage.js';
import { casesDuRelief, fusionnerReliefs, hauteurAffichee, lireRampes, lireTerrain } from '../logique/terrain.js';
import { avecObstacle, indexer } from '../logique/grille.js';
import { estCache } from '../logique/vue.js';
import { RECUL_DRONE, RACCORD_MAX, cercleDuTour, creerDrone, creerRaccord, creerTour, versLeDrone, vueDeDrone, vueDegagee } from '../logique/drone.js';
import { VITESSE_ELAN, pasElan, sansElan, voieLibre } from '../logique/elan.js';
import {
    ASSISE, GABARITS, aBord, assiette, capALArrivee, finDeTraversee, placeABord, positionBateau, toitDuBateau, traversee as trajetEntre,
} from '../logique/ferry.js';
import { champHorizontal } from '../logique/dalles.js';
import { eclat, homothetie, monumentDeSilhouette, opacitePied, silhouette } from '../logique/lointain.js';
import {
    DELAI_LOINTAIN, PART_VISIBLE, ajouterLointain, limiterLointain, lireQuartiers, obstaclesFermes, passagesVers, planAffichage, quartierDe, quartiersEnDetail, tropPetit,
} from '../logique/quartiers.js';
import {
    HAUTEUR_TETE, VITESSE as VITESSE_LOU, arreterGuide, faireGeste, guider, montrerDirection, nouveauCompagnon, pasCompagnon, rediriger,
} from '../logique/compagnon.js';
import { PORTEE_ATTENTE, RECUL_DEMI_TOUR, nouvelleRonde, pasRonde, positionRonde, premierArret } from '../logique/ronde.js';
import { pasParmi } from '../logique/mobiles.js';
import { creerVie } from './vie.js';
import { imageVue, souffler } from './souffle.js';
import { creerFigurants } from './figurants.js';
import { creerOmbresDouces, rayonDisque } from './ombres.js';
import { construireVehicule } from './vehicule.js';
import { creerCiel } from './ciel.js';
import { creerDalles } from './dalles.js';
import { creerRendu } from './rendu.js';
import { creerPhoto } from './photo.js';
import { reglagesCiel } from '../logique/ciel.js';
import { choisirAmbiance, couleursCiel } from '../logique/ambiance.js';
import { creerEau } from './eau.js';
import { reglagesEau } from '../logique/eau.js';
import { estDisqueOmbre } from '../logique/qualite.js';
import {
    PIECES_RETIREES, cadence, distanceDetail, equipeEnDetail, estEnScene, horsDeVue, modeleDe, modelesNecessaires, niveauDetail,
} from '../logique/personnages.js';
import { FORMES_CIRCUIT, lireVie, obstaclesDesPostes } from '../logique/vie.js';
import { estCoiffure, pieceDuJoueur, teinteAvatar } from '../logique/avatar3d.js';
import PERSONNAGES from '../personnages.json';

const MODELES = ['modeles/objets.glb'];

/** Maillage de la version allégée d'un humain (#519, nœud `loin` de outils/blender/humains.py) ? */
const estLoin = (m) => m.name.includes('loin') || Boolean(m.parent?.name.includes('loin'));

const lineaire = (rgb) => Color3.FromInts(...rgb).toLinearSpace();

/**
 * Crée le moteur et charge la scène. `scene` : plan d'une scène du catalogue (src/scenes/) ; `points` et `vehicules` :
 * ses PNJ, ses objets (src/logique/voyage.js) et son véhicule **à tous les niveaux de difficulté** (#574), pour charger
 * tous les modèles possibles ; `contenu()` : appelée une fois tout chargé, promesse de ce qui est posé, une fois le niveau
 * choisi : { points, ramasses, fermes, vehicule, depart } ; `depart` : celui du niveau coché à l'ouverture (#760), autour duquel charger d'abord ; `presse()` : le joueur a-t-il déjà touché « Entrer » (#689) ? ; `couleurs` : couleurs du thème (main.js, variables --nv-*) : l'eau et
 * les barrières le suivent, à défaut celles de la scène ; le ciel, lui, vient de la scène, le thème ne servant que de
 * repli (#616). L'horizon et la brume ont la même couleur (au loin, le décor se fond dans le ciel).
 * `onProgres(fraction)` suit le téléchargement des modèles (src/logique/chargement.js) ; `ramasses` : objets déjà dans le
 * carnet (absents de la place) ; `onImage()` est appelée après chaque image rendue (repères, bouton d'action) ; `rang` :
 * rang du joueur dans la partie à plusieurs (#406), qui décale son point de départ. `compagnon` (#484) : { couleur,
 * fleche() (ce que montre la flèche, guidage.js, #792) } du compagnon de voyage, ou null ; `onCompagnon(evenements)` reçoit ses événements
 * (src/logique/compagnon.js : 'reapparu', 'attend', 'arrive', 'fin', 'perdu').
 *
 * Grande scène (#487) : `plan.quartiers` liste, par quartier, son modèle détaillé et son terrain (relief et obstacles,
 * src/logique/terrain.js), ressources hors du build dont `ressource(chemin)` donne l'adresse (api.ressources.url) ;
 * le personnage suit alors le relief et la mer l'arrête. `plan.vue` multiplie la distance d'affichage des crans.
 *
 * Quartiers (#488, src/logique/quartiers.js) : celui du joueur et ses voisins en détail, les autres en version
 * allégée ; au départ, seuls ceux-là sont chargés (écran de chargement), les autres versions à la demande, en arrière-
 * plan, et montrées une fois prêtes (matières compilées d'avance : bascule sans saccade). Entré dans un quartier dont
 * le détail n'est pas encore là (premier passage), le personnage attend : `onQuartier({ nom, recus, total })` (écran
 * de chargement du quartier, octets), puis `onQuartier(null)`. Crans à `lointain` (#683 ; `lointain` : true ou false l'emporte) :
 * les quartiers éloignés passent eux aussi en détail, chargés un à un une fois le joueur entré. `fermes` : quartiers fermés (quartiersFermes()),
 * obstacles pour le personnage, entrées barrées (couleur `couleurs.barriere`) ; `fermerQuartiers()` les change.
 * `vehicule` : ferry-boat ou ligne de la scène (src/logique/ferry.js lireVehicule()), ou null.
 */
/** Champ de la caméra (radians), et ce que la super course y ajoute à pleine vitesse (rien en mouvements réduits). */
const CHAMP = 0.9;
const CHAMP_ELAN = 0.15;
/** Images préparées derrière l'écran de chargement : au plus ce temps (ms), même sur un appareil lent. */
const CHAUFFE_MAX = 1500;
/** Image dessinée sans peine (ms) : la ville répond. */
const IMAGE_CALME = 100;
/** Dessin par lots avant l'entrée : maillages par lot, et masque qui les isole. */
const PAR_LOT = 12;
const LOT = 0x10000000;
/** Intérieur d'un passage couvert : sa lumière est cuite dans ses couleurs, le soleil n'y ajoute qu'un peu de relief. */
const PASSAGE_SOLEIL = 0.35;

export async function creerMonde(canvas, {
    mobile, reduit, qualite, lointain = null, sansVie = false, perf: avecPerf = false, ambiance: ambianceDemandee = null, couleur, avatar = null, couleurs = {}, scene: planDeBase, depart: departPossible = planDeBase.depart, points: pointsPossibles = [], vehicules = [], contenu, presse = () => false, rang = 0, compagnon = null,
    ressource, onProgres, onQualite, onIps, onImage, onCompagnon, onElan, onQuartier,
}) {
    const quartiers = lireQuartiers(planDeBase);
    // Terrains des quartiers (quelques centaines de Ko) : chargés pendant les modèles, par le moteur (pas de fetch)
    const terrains = Promise.all(quartiers.map(async (q) => lireTerrain(await Tools.LoadFileAsync(ressource(q.terrain), true))));
    terrains.catch(() => {}); // l'erreur remonte à l'attente, après les modèles
    // Anticrénelage seulement sur ordinateur ; le rendu suit la densité de l'écran, réglée ensuite par le cran
    const engine = new Engine(canvas, !mobile, { stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' }, true);
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true; // mêmes coordonnées que glTF, Blender (outils/blender) et src/logique
    // Ambiance de lumière (#520, partie 3) : celle du plan de la scène, ou `?ambiance=` pour la recette
    const ambiance = choisirAmbiance(planDeBase, ambianceDemandee);
    const { bleu, horizon } = couleursCiel(planDeBase, ambiance, couleurs.ciel);
    const ciel = Color3.FromArray(horizon);
    scene.clearColor = new Color4(ciel.r, ciel.g, ciel.b, 1);
    scene.ambientColor = new Color3(0.3, 0.3, 0.3);
    scene.fogMode = Scene.FOGMODE_LINEAR;
    scene.fogColor = ciel;
    // Commandes écoutées par le jeu (src/interface/commandes.js) : Babylon.js n'écoute ni souris ni toucher
    scene.detachControl();
    // Outil de mesure `?perf=1` (#520) : module à part, chargé seulement avec ce paramètre
    const perf = avecPerf ? (await import('./perf.js')).creerPerf(engine, scene) : null;

    // Lumière : le soleil, le ciel (lumière d'environnement des matières PBR, #520) et un reste de lumière
    // hémisphérique (les matières sans PBR, et un sol qui renvoie un peu de lumière chaude)
    const lumiere = new HemisphericLight('ciel', new Vector3(0, 1, 0), scene);
    lumiere.intensity = ambiance.hemisphere;
    lumiere.groundColor = new Color3(0.55, 0.5, 0.45);
    const soleil = new DirectionalLight('soleil', Vector3.FromArray(ambiance.soleil.direction), scene);
    soleil.intensity = ambiance.soleil.intensite;
    soleil.diffuse = Color3.FromArray(ambiance.soleil.couleur);
    // Ciel (#520) : dôme peint au chargement (dégradé accordé à la brume, soleil, nuages légers) et carte
    // d'environnement ; dans tous les crans, ils ne coûtent presque rien au rendu (src/scene/ciel.js)
    const leCiel = creerCiel(scene, reglagesCiel({
        horizon, bleu, soleil: soleil.direction.scale(-1).asArray(),
        couleurSoleil: soleil.diffuse.asArray(), sol: lumiere.groundColor.asArray(), nuages: ambiance.ciel.nuages,
    }));
    scene.environmentIntensity = ambiance.environnement;

    const camera = new TargetCamera('camera', new Vector3(0, 3, 15), scene);
    camera.minZ = PLAN_PROCHE;
    camera.fov = CHAMP;
    // Ombres portées et post-traitement selon le cran (#520, partie 2, src/scene/rendu.js) ; `figees` : matières
    // figées du décor, dégelées une image à chaque changement de réglage
    const figees = new Set();
    const rendu = creerRendu(scene, { camera, soleil, figees, ciel: leCiel.dome.material, ambiance });
    /** Point { x, y, z } du monde → { x, y } à l'écran en pixels CSS du canvas, et `derriere` (derrière la caméra). */
    const ecran = { largeur: 0, hauteur: 0 };
    const projeterBrut = (point) => {
        ecran.largeur = canvas.clientWidth;
        ecran.hauteur = canvas.clientHeight;
        const p = Vector3.Project(new Vector3(point.x, point.y, point.z), Matrix.IdentityReadOnly,
            scene.getTransformMatrix(), camera.viewport.toGlobal(ecran.largeur, ecran.hauteur));
        return { x: p.x, y: p.y, derriere: !(p.z > 0 && p.z < 1) };
    };

    // Modèles : octets reçus quand le serveur donne la taille, sinon (fichiers compressés) un pas par fichier terminé
    // Grande scène : au départ, le détail des quartiers voulus et l'allégé des autres
    let voulus = quartiersEnDetail(quartiers, departPossible);
    const versionDepart = (q) => (voulus.has(q.id) ? 'detail' : 'allege');
    const urlVersion = (q, version) => ressource(version === 'detail' ? q.modele : q.allege);
    const decors = quartiers.length ? quartiers.map((q) => urlVersion(q, versionDepart(q))) : [planDeBase.modele];
    // Humains réalistes (#519, ressources hors du build) : le joueur, le modèle de chaque PNJ et passant, le compagnon
    const apparenceDe = (p) => APPARENCES[p.type === 'ferry' ? p.apparence ?? 'passeur' : p.donnees?.apparence] ?? APPARENCES[APPARENCE_PAR_DEFAUT];
    const pnjsDe = (liste) => liste.filter((point) => point.type === 'pnj' || point.type === 'ferry');
    const voyageursDe = (v) => (sansVie || !v ? [] : (v.voyageurs ?? []).filter((n) => Object.hasOwn(APPARENCES, n))); // assis à bord (#558)
    const vieDuPlan = lireVie(planDeBase);
    const enCircuit = vieDuPlan.circuits.flatMap((c) => [FORMES_CIRCUIT[c.forme].homme, ...(FORMES_CIRCUIT[c.forme].voyageurs ?? [])]); // cochers, voyageurs et matelots (circulation.js)
    const aLeurPoste = vieDuPlan.postes.flatMap((p) => p.gens.map((g) => g.apparence)); // groupes immobiles (#666)
    const humains = modelesNecessaires([...pnjsDe(pointsPossibles).map(apparenceDe), ...vehicules.flatMap(voyageursDe).map((n) => APPARENCES[n]),
        ...(planDeBase.vie && !sansVie ? [...enCircuit, ...aLeurPoste].map((n) => APPARENCES[n]).concat(vieDuPlan.silhouettes) : [])],
        { compagnon: Boolean(compagnon) });
    const modeles = [...decors, ...MODELES, ...humains.map((h) => ressource(PERSONNAGES[h].fichier))];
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
    const [objets, ...conteneursHumains] = conteneurs.slice(decors.length);
    const modelesHumains = Object.fromEntries(humains.map((h, i) => [h, conteneursHumains[i]]));
    // Les modèles des PNJ et des passants (homme, femme, ancien) restent hors de la scène : seules leurs copies s'y voient
    for (const c of conteneurs) if (!conteneursHumains.includes(c) || estEnScene(humains[conteneursHumains.indexOf(c)])) c.addAllToScene();
    const perso = modelesHumains.personnage;
    const modeleCompagnon = modelesHumains.compagnon;
    const decor = {
        meshes: conteneurs.slice(0, decors.length).flatMap((c) => c.meshes),
        materials: conteneurs.slice(0, decors.length).flatMap((c) => c.materials),
    };
    // Décor de chaque quartier : { detail, allege } (conteneurs installés), version montrée, chargements en cours
    const decorQuartiers = Object.fromEntries(quartiers.map((q, i) => [q.id, {
        detail: null, allege: null, [versionDepart(q)]: conteneurs[i], montre: versionDepart(q), charge: {}, echec: {},
    }]));
    const lus = await terrains;
    // Tout est chargé : le joueur peut choisir son niveau et entrer. Pendant ce temps, on prépare ce qui n'en dépend pas, par
    // morceaux (#689) : son appui se voit aussitôt
    const choisi = contenu();
    choisi.catch(() => {}); // l'erreur remonte à l'attente
    await imageVue(); // « Entrer » s'ouvre d'abord
    const grille = fusionnerReliefs(lus.map((t) => t.relief));
    const relief = grille && { ...grille, rampes: lireRampes(planDeBase.rampes), cases: casesDuRelief(grille, planDeBase.releveRelief) };
    const plan = relief
        ? { ...planDeBase, obstacles: [...planDeBase.obstacles, ...lus.flatMap((t) => t.obstacles), { nom: 'mer', mer: relief }] }
        : planDeBase;
    /** Le sol tel qu'il est dessiné : personnages, objets, véhicules et caméra s'y posent, les pieds ne s'enfoncent pas dans une rue en pente. */
    const sol = (x, z) => hauteurAffichee(relief, x, z);

    /** Matières qui ne changent plus : sans cela, le moteur les revérifie toutes à chaque image (1 à 4 ms avec la foule, #666). */
    const figerMatieres = (liste) => {
        for (const m of liste) {
            m.freeze?.();
            figees.add(m);
        }
    };
    /** Personnages et véhicules figés eux aussi (#683, 1 à 3 ms par image) : seuls leurs os et leurs places changent. Pas leur disque d'ombre. */
    const figerPersonnage = (maillages) => figerMatieres(new Set(maillages.map((m) => m.material).filter((m) => m && !estDisqueOmbre(m.name))));
    /** Sa couleur a changé : dégelée le temps d'une image. */
    const raviver = (m) => {
        if (!figees.has(m)) return;
        m.unfreeze();
        scene.onAfterRenderObservable.addOnce(() => { if (figees.has(m)) m.freeze(); });
    };
    /** Maillages immobiles, une fois pour toutes. */
    const immobiliserMaillages = (liste) => {
        for (const m of liste) {
            m.isPickable = false;
            m.computeWorldMatrix(true);
            m.freezeWorldMatrix();
            m.doNotSyncBoundingInfo = true;
        }
    };
    immobiliserMaillages(decor.meshes);
    figerMatieres([...decor.materials, ...objets.materials]);
    rendu.recevoir(decor.meshes);
    await souffler();

    // Humains vus de loin (#519) : PNJ et autres joueurs passent à leur version allégée au-delà d'une distance qui
    // dépend du cran (distanceDetail()), avec une marge pour ne pas clignoter à la limite (niveauDetail())
    let seuilDetail = distanceDetail(qualite);
    /** Cran en cours (appliquer()). */
    let cranCourant = null;
    const detaillables = []; // { racine, detail: [maillages], loin: [maillages], niveau, visible(m) }
    const montrerNiveau = (h, niveau) => {
        h.niveau = niveau;
        for (const m of h.detail) m.setEnabled(niveau === 'detail' && h.visible(m));
        for (const m of h.loin) m.setEnabled(niveau === 'loin' && h.visible(m));
    };
    /** PNJ et véhicule (#555) : éteints quand ils sont entièrement dans la brume (horsDeVue()). */
    const eloignables = [];
    const niveauxDetail = () => {
        const c = camera.position;
        for (const n of eloignables) {
            const p = n.position;
            const enVue = !horsDeVue(Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z), porteeProche());
            if (enVue !== n.isEnabled(false)) n.setEnabled(enVue);
        }
        const enVue = detaillables.filter((h) => h.racine.isEnabled(false));
        const aLaCamera = (h) => {
            const p = h.racine.parent ? h.racine.getAbsolutePosition() : h.racine.position; // conducteur : dans la voiture
            return Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z);
        };
        // À plusieurs, crans légers : seuls les coéquipiers les plus proches en détail (#691)
        const equipe = enVue.filter((h) => h.equipe);
        const enDetail = equipeEnDetail(equipe.map((h) => ({ distance: aLaCamera(h), niveau: h.niveau })), cranCourant?.nom);
        const loinDeForce = new Set(equipe.filter((_, i) => !enDetail[i]));
        for (const h of enVue) {
            const niveau = loinDeForce.has(h) ? 'loin' : niveauDetail(aLaCamera(h), seuilDetail, h.niveau);
            if (niveau !== h.niveau) montrerNiveau(h, niveau);
        }
    };
    const detaillable = (racine, visible) => {
        const maillages = racine.getChildMeshes();
        const h = { racine, detail: maillages.filter((m) => !estLoin(m)), loin: maillages.filter(estLoin), niveau: null, visible };
        montrerNiveau(h, 'detail');
        if (h.loin.length) detaillables.push(h);
        return h;
    };

    // Personnages et objets à ramasser qui ont une ombre douce dans les crans légers (#714) : { racine, rayon, estompe }
    const ombrages = [];
    const ombrager = (racine, maillages) => ombrages.push({ racine, rayon: rayonDisque(maillages), estompe: false }) && ombrages.at(-1);

    // Vie de la ville (#494, src/scene/vie.js) : passants, bateaux qui tanguent, pavillons, vapeurs, mouettes
    // `sansVie` (`?sansvie`, essais) : sans elle, pour mesurer son coût
    const vieVille = plan.vie && !sansVie ? await creerVie(scene, {
        plan, modeles: modelesHumains, sol, lineaire, decors: conteneurs.slice(0, decors.length), babylon: { Matrix, CreateBox, Mesh, PBRMaterial, Vector3 },
    }) : null;
    if (vieVille) figerMatieres(vieVille.matieres);
    await souffler();

    // Tête de l'avatar (#519, partie 3, src/logique/avatar3d.js) : peau, cheveux et sourcils à ses couleurs (sinon
    // celles du modèle, gardées avant toute teinte : les coéquipiers sont des copies du personnage du joueur), sa coupe
    // et ses accessoires seuls visibles. `nom(m)` : matière d'un maillage (préfixe des copies ôté).
    const teintesModele = new Map(perso.materials.map((m) => [m.name, m.albedoColor.clone()]));
    const teindreAvatar = (maillages, apparence, nom) => {
        for (const m of maillages) {
            const matiere = m.material && nom(m);
            if (!matiere || !(estCoiffure(matiere) || ['peau', 'sourcils'].includes(matiere))) continue;
            const rgb = teinteAvatar(apparence, matiere);
            if (rgb) m.material.albedoColor = lineaire(rgb);
            else if (teintesModele.has(matiere)) m.material.albedoColor = teintesModele.get(matiere).clone();
            raviver(m.material);
        }
    };

    // Personnage du joueur : racine glTF déplacée par le jeu, t-shirt à sa couleur, animations par allure
    const racine = perso.meshes[0];
    racine.rotationQuaternion = null;
    rendu.porter(perso.meshes);
    ombrager(racine, perso.meshes);
    for (const m of perso.meshes) {
        m.isPickable = false;
        // Sa coupe et ses accessoires (#519), jamais le tablier (#493), ni la version allégée (le joueur est toujours
        // près de la caméra)
        if (m.material) m.setEnabled(pieceDuJoueur(avatar, m.material.name) && !estLoin(m));
    }
    teindreAvatar(perso.meshes, avatar, (m) => m.material.name);
    const vetement = perso.materials.find((m) => m.name === 'vetement');
    const teindre = (rgb) => {
        if (!vetement || !rgb) return;
        vetement.albedoColor = lineaire(rgb);
        raviver(vetement);
    };
    teindre(couleur);
    figerPersonnage(perso.meshes);
    const animations = Object.fromEntries(perso.animationGroups.map((g) => [g.name, g]));
    for (const g of perso.animationGroups) g.stop();
    let allureJouee = null;
    // Lecture à la vitesse du personnage (#519) : les pieds ne glissent pas, même joystick à moitié poussé
    const jouer = (allure, vitesse) => {
        if (!animations[allure]) return;
        const ratio = cadence(allure, vitesse, PERSONNAGES.personnage.animations);
        if (allure === allureJouee) {
            animations[allure].speedRatio = ratio;
            return;
        }
        animations[allureJouee]?.stop();
        animations[allure].start(true, ratio);
        allureJouee = allure;
    };

    // Autres joueurs du voyage (#406) : une copie du personnage chacun (matières clonées : t-shirt à sa couleur),
    // créée à sa première position, placée à chaque image par la source donnée par le jeu (positions interpolées)
    const autres = new Map();
    let sourceAutres = null;
    /** Coéquipiers arrêtés à la dernière image : le compagnon ne reste pas sur eux (#691). */
    let voisins = [];
    /** Cran « minimale » : pièces trop petites pour s'y voir, retirées aux coéquipiers et à Lou quand il y en a (#691). */
    const enMoins = (nom) => cranCourant?.nom === 'minimale' && PIECES_RETIREES.includes(nom);
    let equipeLa = false;
    const allegerCompagnon = () => {
        for (const m of lou?.petites ?? []) m.setEnabled(!(equipeLa && enMoins(m.material.name)));
    };
    const nomCopie = (m) => m.material?.name.split('-').pop();
    const autre = (nom, rgb, apparence) => {
        if (!autres.has(nom)) {
            const copie = perso.instantiateModelsToScene((n) => `autre-${autres.size}-${n}`, true);
            const racineAutre = copie.rootNodes[0];
            racineAutre.rotationQuaternion = null;
            const maillages = racineAutre.getChildMeshes();
            rendu.porter(maillages);
            const ombrage = ombrager(racineAutre, maillages);
            for (const m of maillages) {
                m.isPickable = false;
                m.material?.unfreeze(); // copie d'une matière figée : sa couleur, son avatar et son estompe changent
                if (m.material?.name.split('-').pop() === 'vetement' && rgb) m.material.albedoColor = lineaire(rgb);
            }
            // Son avatar (#519) : relu à chaque image, il peut arriver après sa première position (état partagé)
            const a = { racine: racineAutre, maillages, ombrage, groupes: null, allure: null, estompe: false, apparence: null, cle: 'null' };
            a.detail = detaillable(racineAutre, (m) => Boolean(m.material) && !enMoins(nomCopie(m)) && pieceDuJoueur(a.apparence, nomCopie(m)));
            a.detail.equipe = true;
            a.groupes = Object.fromEntries(copie.animationGroups.map((g) => [g.name.split('-').pop(), g]));
            for (const g of copie.animationGroups) g.stop();
            autres.set(nom, a);
        }
        const a = autres.get(nom);
        const cle = JSON.stringify(apparence ?? null);
        if (cle !== a.cle) {
            a.cle = cle;
            a.apparence = apparence ?? null;
            teindreAvatar(a.maillages, a.apparence, nomCopie);
            montrerNiveau(a.detail, a.detail.niveau ?? 'detail');
        }
        return a;
    };
    const placerAutres = (maintenant) => {
        const vus = new Set();
        const presents = sourceAutres?.(maintenant) ?? [];
        voisins = presents.filter((p) => p.allure === 'repos');
        if (equipeLa !== presents.length > 0) {
            equipeLa = !equipeLa;
            allegerCompagnon();
        }
        for (const p of presents) {
            const a = autre(p.nom, p.couleur, p.apparence);
            vus.add(p.nom);
            a.racine.setEnabled(true);
            a.racine.position.set(p.x, p.y ?? sol(p.x, p.z), p.z); // `y` : à bord du ferry-boat (#527)
            a.racine.rotation.y = p.angle;
            if (p.allure !== a.allure && a.groupes[p.allure]) {
                a.groupes[a.allure]?.stop();
                a.groupes[p.allure].start(true, cadence(p.allure, 0, PERSONNAGES.personnage.animations));
                a.allure = p.allure;
            }
            if (Boolean(p.estompe) !== a.estompe) {
                a.estompe = Boolean(p.estompe);
                a.ombrage.estompe = a.estompe;
                for (const m of a.maillages) m.visibility = a.estompe ? 0.4 : 1;
            }
        }
        for (const [nom, a] of autres) if (!vus.has(nom)) a.racine.setEnabled(false);
    };

    // Compagnon de voyage (#484, enfant réaliste #519) : sa racine glTF, déplacée par src/logique/compagnon.js ; veste à
    // la couleur du thème
    let lou = null;
    if (modeleCompagnon) {
        const racineLou = modeleCompagnon.meshes[0];
        racineLou.rotationQuaternion = null;
        for (const m of modeleCompagnon.meshes) m.isPickable = false;
        rendu.porter(modeleCompagnon.meshes);
        ombrager(racineLou, modeleCompagnon.meshes);
        const veste = modeleCompagnon.materials.find((m) => m.name === 'vetement');
        if (veste && compagnon.couleur) veste.albedoColor = lineaire(compagnon.couleur);
        figerPersonnage(modeleCompagnon.meshes);
        const gestes = Object.fromEntries(modeleCompagnon.animationGroups.map((g) => [g.name, g]));
        for (const g of modeleCompagnon.animationGroups) g.stop();
        lou = { racine: racineLou, gestes, joue: null, etat: null, petites: modeleCompagnon.meshes.filter((m) => PIECES_RETIREES.includes(m.material?.name)) };
    }
    const jouerLou = (nom) => {
        if (nom === lou.joue || !lou.gestes[nom]) return;
        lou.gestes[lou.joue]?.stop();
        // Les gestes se jouent une fois (le compagnon reprend son allure à leur fin) ; marche, course et repos en boucle,
        // marche et course à sa vitesse (pieds sans glisser, #519)
        lou.gestes[nom].start(['repos', 'marche', 'course'].includes(nom), cadence(nom, VITESSE_LOU[nom] ?? 0, PERSONNAGES.compagnon.animations));
        lou.joue = nom;
    };

    // Eau qui scintille (effet du cran de qualité, jamais avec les mouvements réduits), teintée par le thème
    const estEau = (m) => m.name === 'eau' || m.name === 'mer-claire';
    const eaux = decor.materials.filter(estEau);
    // `refletEau` du plan (#616) : teinte du reflet ; un fleuve limoneux reste ocre sous un ciel bleu, à tous les crans
    const teinterReflet = (matieres) => {
        if (plan.couleurs.refletEau) for (const m of matieres.filter(estEau)) m.reflectionColor = lineaire(plan.couleurs.refletEau);
    };
    teinterReflet(eaux);
    for (const m of eaux) {
        m.unfreeze?.();
        figees.delete(m);
    }
    // `eauPropre` du plan (#552) : la scène garde sa couleur (un fleuve limoneux n'est pas turquoise)
    const teinteEau = lineaire((plan.couleurs.eauPropre ? null : couleurs.eau) ?? plan.couleurs.eau);
    // Eau riche du cran « haute » (#520, partie 3) : reflets, vagues, écume au pied des quais (src/scene/eau.js)
    const eau = creerEau(scene, { estEau });
    eau.ajouter(decor.meshes);

    // Monuments lointains (#490, src/logique/lointain.js) : modèle à part, chargé en arrière-plan (un décor : son
    // absence ne bloque rien), rapproché de la caméra à chaque image, sans brume (ses couleurs sont déjà voilées par la
    // distance) ; la statue dorée (matière « or ») brille par éclats avec les effets. Le même modèle porte la silhouette
    // des monuments de la ville qu'on voit de loin (#554) : chacune a son nœud, éteint quand le vrai monument se voit, et la
    // brume du jeu ; elle se dessine au fond de la profondeur, derrière les maisons.
    let lointains = [];
    /** Pied d'un monument hors de la ville fondu dans l'horizon (#593) : opacité des sommets, opacitePied(). */
    const fondrePied = (maillages, pied) => {
        for (const m of maillages) {
            const couleurs = m.getVerticesData(VertexBuffer.ColorKind);
            const places = m.getVerticesData(VertexBuffer.PositionKind);
            if (!couleurs || !m.material) continue;
            const monde = m.computeWorldMatrix(true);
            const n = places.length / 3;
            const taille = couleurs.length / n; // 3 (sans opacité) ou 4
            const v = new Vector3();
            const teintes = new Float32Array(n * 4);
            let fondu = false;
            for (let i = 0; i < n; i++) {
                Vector3.TransformCoordinatesFromFloatsToRef(places[i * 3], places[i * 3 + 1], places[i * 3 + 2], monde, v);
                const opacite = opacitePied(v.y, pied);
                fondu ||= opacite < 1;
                teintes.set([couleurs[i * taille], couleurs[i * taille + 1], couleurs[i * taille + 2], opacite], i * 4);
            }
            if (!fondu) continue; // tout entier au-dessus (la statue)
            m.setVerticesData(VertexBuffer.ColorKind, teintes, false, 4);
            m.hasVertexAlpha = true;
            m.material = m.material.clone(`${m.material.name}-pied`);
            m.material.transparencyMode = Material.MATERIAL_ALPHABLEND;
            m.material.forceDepthWrite = true; // le monument se cache lui-même
            m.material.backFaceCulling = true; // sinon le versant caché se voit à travers le fondu
        }
    };
    /** Intérieur des passages couverts (#864) : un modèle à part, un maillage par passage et par matière, dessiné de près seulement. */
    const DE_PRES = 45;
    let interieurs = [];
    if (plan.modelePassages && plan.couloirs) {
        LoadAssetContainerAsync(ressource(plan.modelePassages), scene).then((conteneur) => {
            if (arrete) return;
            conteneur.addAllToScene();
            immobiliserMaillages(conteneur.meshes);
            for (const m of conteneur.materials) m.directIntensity = PASSAGE_SOLEIL;
            figerMatieres(conteneur.materials);
            const ids = new Set(plan.couloirs.map((c) => c.id));
            interieurs = [...ids].map((id) => ({ id, maillages: conteneur.meshes.filter((m) => m.getTotalVertices() && m.name.startsWith(`passage-${id}-`)) }));
            for (const m of conteneur.meshes) m.isVisible = false; // montrerInterieurs() les allume
        }).catch((e) => console.error(e));
    }
    const montrerInterieurs = () => {
        for (const { id, maillages } of interieurs) {
            const visible = distancePassage(etat, plan.couloirs, id) < DE_PRES;
            for (const m of maillages) if (m.isVisible !== visible) m.isVisible = visible;
        }
    };
    if (plan.lointain) {
        LoadAssetContainerAsync(ressource(plan.lointain), scene).then((conteneur) => {
            if (arrete) return;
            conteneur.addAllToScene();
            const groupes = new Map(); // monument (null : hors de la ville) → maillages
            for (const m of conteneur.meshes) {
                m.isPickable = false;
                const monument = monumentDeSilhouette(m.name);
                m.applyFog = !!monument;
                if (!m.getTotalVertices()) continue;
                groupes.set(monument, [...(groupes.get(monument) ?? []), m]);
            }
            lointains = [...groupes].map(([monument, maillages]) => {
                // Centre à l'échelle réelle : boîtes des seuls maillages qui ont des sommets
                const min = new Vector3(Infinity, Infinity, Infinity);
                const max = new Vector3(-Infinity, -Infinity, -Infinity);
                for (const m of maillages) {
                    m.computeWorldMatrix(true); // met aussi à jour sa boîte dans le monde
                    const boite = m.getBoundingInfo().boundingBox;
                    Vector3.CheckExtends(boite.minimumWorld, min, max);
                    Vector3.CheckExtends(boite.maximumWorld, min, max);
                }
                if (!monument) fondrePied(maillages, min.y);
                figerMatieres(new Set(maillages.map((m) => m.material).filter((m) => m && m.name !== 'or'))); // la statue brille par éclats
                const racine = new Mesh(monument ? `lointain-${monument}` : 'lointain', scene); // nœud parent vide (sans géométrie)
                const ors = [...new Set(maillages.map((m) => m.material))].filter((m) => m?.name === 'or');
                const lointain = { racine, monument, centre: min.add(max).scale(0.5), ors, recul: 0 };
                for (const m of maillages) {
                    m.setParent(racine);
                    if (!monument) continue;
                    m.onBeforeDrawObservable.add(() => engine._gl.depthRange(lointain.recul, 1));
                    m.onAfterRenderObservable.add(() => engine._gl.depthRange(0, 1));
                }
                return lointain;
            });
        }).catch(() => {});
    }
    const placerLointain = (maintenant) => {
        for (const lointain of lointains) {
            const { racine, monument, centre, ors } = lointain;
            const { k, position, visible = true, recul = 0 } = monument
                ? silhouette(camera.position, centre, { debut: scene.fogStart, fin: scene.fogEnd }, { proche: PLAN_PROCHE, distance: camera.maxZ })
                : homothetie(camera.position, centre, camera.maxZ);
            if (racine.isEnabled() !== visible) racine.setEnabled(visible);
            if (!visible) continue;
            racine.scaling.setAll(k);
            racine.position.set(position.x, position.y, position.z);
            lointain.recul = recul;
            for (const m of ors) m.emissiveIntensity = eclat(maintenant, effets);
        }
    };

    // Décor d'un quartier arrivé en cours de partie (#488) : caché, immobile, matières compilées avant d'être montré
    // (pas d'image figée à la bascule), figées sauf l'eau
    const installer = async (conteneur) => {
        for (const n of conteneur.rootNodes) n.setEnabled(false);
        conteneur.addAllToScene();
        for (const m of conteneur.meshes) {
            m.isPickable = false;
            m.computeWorldMatrix(true);
            m.freezeWorldMatrix();
            m.doNotSyncBoundingInfo = true;
        }
        rendu.recevoir(conteneur.meshes);
        teinterReflet(conteneur.materials);
        eau.ajouter(conteneur.meshes);
        // Quelques maillages par image (#683) : tout d'un coup, un quartier figeait l'image une cinquantaine de millisecondes
        const aCompiler = conteneur.meshes.filter((m) => m.material && m.getTotalVertices() > 0);
        for (let i = 0; i < aCompiler.length; i += PAR_LOT) {
            await Promise.all(aCompiler.slice(i, i + PAR_LOT).map((m) => m.material.forceCompilationAsync(m).catch(() => {})));
            if (arrete) return;
            await souffler();
        }
        if (arrete) return;
        for (const m of conteneur.materials) {
            if (!estEau(m)) {
                m.freeze?.();
                figees.add(m);
                continue;
            }
            eaux.push(m);
            if (!effets) m.emissiveColor = Color3.Black();
        }
        vieVille?.ajouterDecor(conteneur); // ses barques et voiliers tanguent aussi
    };
    /** Rend la mémoire du détail d'un quartier (#683) : maillages, matières et textures. Son allégé est à l'écran. */
    const libererDetail = (d) => {
        const conteneur = d.detail;
        d.detail = null;
        for (const m of conteneur.materials) {
            figees.delete(m);
            if (eaux.includes(m)) eaux.splice(eaux.indexOf(m), 1);
        }
        eau.retirer(conteneur.meshes);
        vieVille?.retirerDecor(conteneur);
        conteneur.dispose();
    };
    /**
     * Petits objets des quartiers en détail (#683, tropPetit()) : invisibles de loin, un appel de dessin de moins chacun. `d.voir` (#715,
     * reglerDalles()) : maillages des deux versions du quartier à montrer ou non, carreau par carreau.
     */
    const trierPetits = () => {
        const c = camera.position;
        for (const [id, d] of Object.entries(decorQuartiers)) {
            if (d.montre !== 'detail' || !d.detail) continue;
            const part = voulus.has(id) ? PART_VISIBLE.proche : PART_VISIBLE.loin;
            for (const m of d.voir ? [...d.detail.meshes, ...d.allege.meshes] : d.detail.meshes) {
                if (!m.getTotalVertices()) continue;
                const { centerWorld, radiusWorld } = m.getBoundingInfo().boundingSphere;
                const visible = (d.voir?.get(m) ?? true) && !tropPetit(radiusWorld, Vector3.Distance(centerWorld, c), part);
                if (m.isVisible !== visible) m.isVisible = visible;
            }
        }
    };
    const montrerVersion = (id, version) => {
        const d = decorQuartiers[id];
        for (const v of ['detail', 'allege']) for (const n of d[v]?.rootNodes ?? []) n.setEnabled(v === version);
        d.montre = version;
        oublierDalles(id);
    };
    // Carreaux en détail ou en allégé, dans le budget du cran « basse » (#715)
    const dalles = creerDalles();
    /** Le quartier n'est plus partagé entre ses deux versions : l'allégé est de nouveau entier, et caché si le détail est montré. */
    const oublierDalles = (id) => {
        const d = decorQuartiers[id];
        dalles.oublier(id);
        if (!d.voir) return;
        d.voir = null;
        for (const m of d.allege.meshes) m.isVisible = true;
        if (d.montre === 'detail') for (const n of d.allege.rootNodes) n.setEnabled(false);
    };
    const reglerDalles = () => {
        const budget = dallesDe(plan, cranCourant);
        const montres = quartiers.map((q) => ({ id: q.id, d: decorQuartiers[q.id] })).filter(({ d }) => d[d.montre]);
        const partage = ({ d }) => d.montre === 'detail' && d.detail && d.allege;
        if (!budget) {
            for (const { id, d } of montres) if (d.voir) oublierDalles(id);
            return;
        }
        dalles.regler({
            mixtes: montres.filter(partage).map(({ id, d }) => ({
                id, detail: d.detail, allege: d.allege, proche: voulus.has(id),
                poser: (voir) => {
                    if (!d.voir) for (const n of d.allege.rootNodes) n.setEnabled(true);
                    d.voir = voir;
                },
            })),
            entiers: montres.filter((m) => !partage(m)).map(({ id, d }) => ({ id, version: d.montre, conteneur: d[d.montre] })),
            position: etat, champ: champHorizontal(CHAMP, engine.getAspectRatio(camera)), budget,
        });
    };
    /** Après un échec de chargement, nouvel essai au bout de ESSAI ms. */
    const ESSAI = 10000;
    const vientDEchouer = (d, version, maintenant) => maintenant - (d.echec[version] ?? -Infinity) < ESSAI;
    let arrete = false;
    const lancer = (q, version, maintenant) => {
        const d = decorQuartiers[q.id];
        if (d.charge[version] || vientDEchouer(d, version, maintenant)) return;
        const suivi = { recus: 0, total: 0 };
        d.charge[version] = suivi;
        LoadAssetContainerAsync(urlVersion(q, version), scene, {
            onProgress: (e) => {
                suivi.recus = e.loaded;
                suivi.total = e.lengthComputable ? e.total : 0;
            },
        }).then(async (conteneur) => {
            if (arrete) return;
            // Détail d'un quartier éloigné, abandonné en route (l'image ralentit, #683)
            if (version === 'detail' && !voulus.has(q.id) && !loin.has(q.id)) {
                conteneur.dispose();
                return;
            }
            await installer(conteneur);
            d[version] = conteneur;
            delete d.echec[version];
        }).catch((e) => {
            console.error(e);
            d.echec[version] = performance.now();
        }).finally(() => {
            delete d.charge[version];
        });
    };
    /** Quartier du joueur dont le détail est attendu (premier passage) : le personnage ne bouge pas. */
    let attente = null;
    let prochaineMaj = 0;
    /** Quartiers éloignés à montrer en détail (#683), et l'heure à partir de laquelle les charger. */
    let loin = new Set();
    let debutLointain = null;
    const majQuartiers = (maintenant) => {
        if (!quartiers.length || maintenant < prochaineMaj) return;
        prochaineMaj = maintenant + 250;
        voulus = quartiersEnDetail(quartiers, etat, voulus);
        const prets = {};
        const montres = {};
        for (const q of quartiers) {
            const d = decorQuartiers[q.id];
            prets[q.id] = {
                detail: Boolean(d.detail), allege: Boolean(d.allege),
                echec: { detail: vientDEchouer(d, 'detail', maintenant), allege: vientDEchouer(d, 'allege', maintenant) },
            };
            montres[q.id] = d.montre;
        }
        debutLointain ??= maintenant + DELAI_LOINTAIN;
        const portee = Math.min(affichage.debut, cranCourant.porteeLointain ?? Infinity);
        loin = cranCourant.lointain
            ? limiterLointain(quartiers, quartiersEnDetail(quartiers, etat, loin, portee), voulus, etat, cranCourant.quartiersMax, loin) : new Set();
        const enCours = Object.values(decorQuartiers).some((d) => Object.keys(d.charge).length);
        const p = ajouterLointain(planAffichage(quartiers, voulus, prets, montres, quartierDe(quartiers, etat)),
            quartiers, loin, prets, etat, enCours || maintenant < debutLointain);
        // Budget par carreau (#715) : il faut aussi l'allégé des quartiers proches, demandé avant le détail des autres, un à la fois
        const sansAllege = cranCourant.lointain && cranCourant.dalles && !enCours && !p.charger.length && maintenant >= debutLointain
            && quartiers.find(({ id }) => prets[id].detail && !prets[id].allege && !prets[id].echec.allege);
        if (sansAllege) p.charger.push([sansAllege.id, 'allege']);
        else if (p.fond) p.charger.push([p.fond, 'detail']);
        for (const [id, version] of p.charger) lancer(quartiers.find((q) => q.id === id), version, maintenant);
        for (const [id, version] of Object.entries(p.montrer)) if (version !== decorQuartiers[id].montre) montrerVersion(id, version);
        // Détail au loin retiré : sa mémoire est rendue, un quartier à la fois
        if (lointainRetire && !cranCourant.lointain) {
            const d = quartiers.map((q) => decorQuartiers[q.id]).find((x) => x.detail && x.montre === 'allege');
            if (d) libererDetail(d);
            else if (!enCours && !p.charger.length) lointainRetire = false; // les quartiers visités ensuite restent en mémoire
        }
        // Téléphone (#715) : le détail d'un quartier laissé loin derrière est rendu aussi, la mémoire reste bornée
        if (cranCourant.lointain && cranCourant.porteeLointain) {
            const d = quartiers.filter((q) => !loin.has(q.id) && !voulus.has(q.id)).map((q) => decorQuartiers[q.id]).find((x) => x.detail && x.montre === 'allege');
            if (d) libererDetail(d);
        }
        reglerDalles();
        trierPetits();
        montrerInterieurs();
        const avant = attente;
        attente = p.attente;
        if (attente) {
            const d = decorQuartiers[attente];
            const suivi = d.charge.detail ?? { recus: 0, total: 0 };
            onQuartier?.({
                nom: quartiers.find((q) => q.id === attente).nom, recus: suivi.recus, total: suivi.total,
                echec: !d.charge.detail && d.echec.detail !== undefined,
            });
        } else if (avant) {
            onQuartier?.(null);
        }
    };

    // Qualité : résolution de rendu, distance d'affichage (brume), effets
    let mouvementsReduits = reduit;
    const reglageLointain = quartiers.length ? lointain : false; // une petite scène n'a pas de quartier
    let debit = surveillerDebit({ reglage: qualite, mobile, lointain: reglageLointain });
    /** Le détail au loin a été retiré en cours de jeu (l'image ralentissait, ou autre réglage du menu). */
    let lointainRetire = false;
    /**
     * Dessine une fois ce qui est posé, quelques maillages à la fois (#689) : programmes, textures et géométries partent vers la carte
     * graphique par petits morceaux, au lieu d'arriver ensemble à la première image de la ville. Rien n'en est visible. Le joueur entre déjà
     * (`presse()`) : on arrête là, seul ce qu'il verra sera dessiné (chauffer()).
     */
    const dessinerParLots = async () => {
        const [maillages, masque] = [scene.meshes.filter((m) => m.getTotalVertices() > 0 && m.layerMask !== LOT), camera.layerMask];
        for (const lot of [[], ...Array.from({ length: Math.ceil(maillages.length / PAR_LOT) }, (_, i) => maillages.slice(i * PAR_LOT, (i + 1) * PAR_LOT))]) {
            if (presse()) return;
            const avant = lot.map((m) => [m, m.layerMask, m.alwaysSelectAsActiveMesh]);
            for (const m of lot) Object.assign(m, { layerMask: LOT, alwaysSelectAsActiveMesh: true });
            camera.layerMask = LOT;
            scene.render();
            camera.layerMask = masque;
            for (const [m, layerMask, alwaysSelectAsActiveMesh] of avant) Object.assign(m, { layerMask, alwaysSelectAsActiveMesh });
            await souffler();
        }
    };
    // Avant l'appui aussi (#689) : post-traitement, reflets et foule du cran, matières compilées ; appliquer() les retrouve faits
    await souffler();
    rendu.regler(reglagesRendu(debit.cran, mouvementsReduits));
    let supportOmbres = null; // véhicule qui porte des personnages, une fois posé
    // Crans à ombres portées : les passants seulement, qui n'en portent pas
    creerOmbresDouces(scene, {
        sol, porteurs: () => [...(rendu.ombres ? [] : ombrages), ...(vieVille?.ombrages ?? [])], support: () => supportOmbres?.() ?? null,
    });
    await souffler();
    eau.regler(reglagesEau(debit.cran, mouvementsReduits));
    await souffler();
    vieVille?.regler(debit.cran, mouvementsReduits);
    await dessinerParLots();

    // Ce qui dépend du niveau de difficulté est posé une fois le niveau choisi (#574)
    const { points, ramasses, fermes: fermesDeDepart, vehicule: ferry, depart = departPossible } = await choisi.catch((e) => {
        engine.dispose(); // écran de chargement quitté (#786), ou niveau en erreur : personne ne recevra ce monde
        throw e;
    });
    const pnjs = pnjsDe(points);
    const voyageurs = voyageursDe(ferry);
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
        copie.position.set(p.x, sol(p.x, p.z), p.z); // posé sur le relief d'une grande scène (#493)
        copie.rotation.y = p.angle;
        copie.setEnabled(true);
        noeudsObjets[p.id] = copie;
        ombrager(copie, copie.getChildMeshes());
    }
    const immobiles = Object.values(noeudsObjets).flatMap((n) => [n, ...n.getChildMeshes()]);
    immobiliserMaillages(immobiles);
    rendu.porter(Object.values(noeudsObjets).flatMap((n) => n.getChildMeshes()));
    await souffler();

    const obstaclesScene = [...obstaclesDeDestination(plan, points), ...(sansVie ? [] : obstaclesDesPostes(vieDuPlan))];
    // Pour la caméra, les obstacles posés (étals, réverbères…) sont mis à l'altitude du relief (#523)
    const obstaclesSceneCamera = obstaclesPourCamera(obstaclesScene, sol, plan.toits);
    let obstacles = [];
    let obstaclesCamera = [];
    let retires = ramasses;
    let fermes = fermesDeDepart;
    const retirerObjets = (liste) => {
        retires = liste;
        for (const id of liste) noeudsObjets[id]?.setEnabled(false);
        // Rangés dans une grille (#488) : à chaque pas, seuls les obstacles voisins sont testés. Un quartier fermé
        // arrête le personnage, pas la caméra (elle reste libre de regarder par-dessus la barrière).
        obstaclesCamera = indexer(sansObjetsRamasses(obstaclesSceneCamera, liste));
        obstacles = indexer([...obstaclesAuSol(sansObjetsRamasses(obstaclesScene, liste)), ...obstaclesFermes(quartiers, fermes)]);
        obstaclesFixes = { obstacles, obstaclesCamera };
        poserEmprise();
    };
    /**
     * Voiture à l'arrêt (#555) : un obstacle pour le personnage et pour la caméra, retiré quand elle roule. `emprise` :
     * { sol, camera } (le même prisme, compté depuis le sol ou à l'altitude du monde), ou null.
     */
    let obstaclesFixes = null;
    let emprise = null;
    const poserEmprise = () => {
        obstacles = emprise ? avecObstacle(obstaclesFixes.obstacles, emprise.sol) : obstaclesFixes.obstacles;
        obstaclesCamera = emprise ? avecObstacle(obstaclesFixes.obstaclesCamera, emprise.camera) : obstaclesFixes.obstaclesCamera;
    };
    retirerObjets(ramasses);
    await souffler();

    // Entrées des quartiers fermés : une barrière d'octroi (poteaux et deux lisses) en travers de chaque passage libre
    // de leur bord (src/logique/quartiers.js), fusionnée en un seul maillage
    const solTerrain = quartiers.length ? indexer(obstaclesAuSol(plan.obstacles)) : [];
    const matiereBarriere = new PBRMaterial('barriere', scene);
    matiereBarriere.albedoColor = lineaire(couleurs.barriere ?? plan.couleurs.barriere ?? plan.couleurs.ciel);
    matiereBarriere.metallic = 0;
    matiereBarriere.roughness = 0.85;
    let barrieres = null;
    const poserBarrieres = () => {
        barrieres?.dispose();
        barrieres = null;
        const morceaux = [];
        for (const f of fermes) {
            for (const p of passagesVers(quartiers, f.id, fermes, { obstacles: solTerrain, limites: plan.limites })) {
                const ux = Math.sin(p.angle);
                const uz = Math.cos(p.angle);
                const y = sol(p.x, p.z);
                for (const [haut, epaisseur] of [[1, 0.12], [0.55, 0.08]]) {
                    const lisse = CreateBox('barriere-lisse', { width: epaisseur, height: epaisseur, depth: p.largeur }, scene);
                    lisse.position.set(p.x, y + haut, p.z);
                    lisse.rotation.y = p.angle;
                    morceaux.push(lisse);
                }
                const n = Math.max(1, Math.ceil(p.largeur / 3));
                for (let k = 0; k <= n; k++) {
                    const s = -p.largeur / 2 + (k * p.largeur) / n;
                    const x = p.x + ux * s;
                    const z = p.z + uz * s;
                    const poteau = CreateBox('barriere-poteau', { width: 0.14, height: 1.2, depth: 0.14 }, scene);
                    poteau.position.set(x, sol(x, z) + 0.6, z);
                    morceaux.push(poteau);
                }
            }
        }
        if (!morceaux.length) return;
        barrieres = Mesh.MergeMeshes(morceaux, true, true);
        barrieres.material = matiereBarriere;
        barrieres.isPickable = false;
        barrieres.freezeWorldMatrix();
        rendu.recevoir([barrieres]);
    };
    poserBarrieres();
    await souffler();

    // PNJ : une copie du modèle de son apparence chacun (squelette, animations et matières compris, src/personnages.json),
    // sur son emplacement, teinte selon son apparence (matières de outils/blender/humains.py : vetement, pantalon, peau,
    // cheveux), avec les accessoires de son costume de 1880 s'il en a un (#493 : chapeau, tablier…, pieceVisible())
    // (le passeur du ferry-boat, #492, est un marin de 1880)
    const poserHumain = (p) => {
        const apparence = apparenceDe(p);
        const pnj = modelesHumains[modeleDe(apparence)].instantiateModelsToScene((nom) => `pnj-${p.id}-${nom}`, true);
        const racinePnj = pnj.rootNodes[0];
        racinePnj.rotationQuaternion = null;
        rendu.porter(racinePnj.getChildMeshes());
        ombrager(racinePnj, racinePnj.getChildMeshes());
        for (const m of racinePnj.getChildMeshes()) {
            m.isPickable = false;
            const matiere = m.material?.name.split('-').pop();
            if (Array.isArray(apparence[matiere])) m.material.albedoColor = lineaire(apparence[matiere]);
        }
        figerPersonnage(racinePnj.getChildMeshes());
        detaillable(racinePnj, (m) => pieceVisible(apparence, m.material?.name.split('-').pop()));
        for (const g of pnj.animationGroups) {
            if (g.name.endsWith('repos')) g.start(true, 0.8); else g.stop();
        }
        return racinePnj;
    };
    for (const p of pnjs) {
        const racinePnj = poserHumain(p);
        racinePnj.position.set(p.x, sol(p.x, p.z), p.z); // debout sur le relief, pas enterré (#493)
        racinePnj.rotation.y = p.angle;
        eloignables.push(racinePnj);
        await souffler();
    }

    await souffler();

    // Véhicule de la scène (src/logique/ferry.js, src/scene/vehicule.js) : ferry-boat (#492) ou voiture d'une ligne
    // (#555), au premier embarcadère, puis là où il s'est arrêté
    const gabarit = GABARITS[ferry?.forme] ?? null; // aucun pour un aller-retour (#866) : rien à dessiner
    const teinte = (nom, defaut) => lineaire(plan.couleurs[nom] ?? defaut);
    const vehicule3d = gabarit ? construireVehicule(scene, ferry.forme, {
        coque: teinte('ferry', [72, 58, 46]), toile: teinte('tendelet', [232, 224, 204]),
        caisse: teinte('voiture', [122, 48, 40]), bois: teinte('voitureBois', [176, 136, 92]), toit: teinte('voitureToit', [214, 204, 182]),
        fer: teinte('voitureFer', [44, 42, 42]), reservoir: teinte('voitureReservoir', [104, 108, 106]), robe: teinte('cheval', [112, 72, 46]), crin: teinte('crin', [38, 30, 26]),
    }, { CreateBox, Mesh, PBRMaterial, RawTexture }) : null;
    const bateau = vehicule3d?.noeud ?? null;
    /** Où il attend quand la scène s'ouvre (#756). */
    const arretDeDepart = ferry ? premierArret(ferry, depart) : null;
    /** Altitude et pente du véhicule (assiette()) : 0 sur l'eau. */
    let assise = { y: 0, pente: 0 };
    /** Pose le véhicule en `b` { x, z, angle } : à plat sur l'eau, sur le relief à terre. */
    const placerBateau = (b) => {
        if (!bateau) return;
        if (gabarit.aTerre) assise = assiette(b, sol, gabarit.aTerre.demi);
        bateau.position.set(b.x, assise.y, b.z);
        bateau.rotation.set(-Math.atan(assise.pente), b.angle, 0);
    };
    /** Voiture à l'arrêt là où elle est : obstacle ; `false` : elle roule. */
    const immobiliser = (oui) => {
        if (!gabarit?.aTerre) return;
        const ici = { x: bateau.position.x, z: bateau.position.z, angle: bateau.rotation.y };
        const { emprise: e } = gabarit.aTerre;
        emprise = oui ? {
            sol: { ...toitDuBateau(ici, e), id: 'voiture' }, camera: { ...toitDuBateau({ ...ici, y: assise.y }, e), id: 'voiture' },
        } : null;
        poserEmprise();
        if (oui) vehicule3d.animer(null);
        conducteur?.setEnabled(!oui);
    };
    /** Conducteur de la voiture (#555) : le même personnage que les cochers des arrêts, à son poste, en route seulement. */
    let conducteur = null;
    if (bateau) {
        const a = ferry.embarcaderes.find((e) => e.id === arretDeDepart);
        const b = ferry.embarcaderes.find((e) => e !== a);
        eloignables.push(bateau);
        supportOmbres = () => ({ pente: assise.pente, angle: bateau.rotation.y });
        figerPersonnage(bateau.getChildMeshes());
        rendu.porter(bateau.getChildMeshes());
        rendu.recevoir(bateau.getChildMeshes()); // le pont reçoit l'ombre des passagers et du tendelet
        if (vehicule3d.loin.length) {
            const h = { racine: bateau, detail: vehicule3d.detail, loin: vehicule3d.loin, niveau: null, visible: () => true };
            montrerNiveau(h, 'detail');
            detaillables.push(h);
        }
        if (gabarit.conducteur) {
            conducteur = poserHumain({ id: 'conducteur', type: 'ferry', apparence: ferry.apparence });
            conducteur.parent = bateau;
            conducteur.position.set(gabarit.conducteur.cote, gabarit.plancher, gabarit.conducteur.avant);
        }
        await souffler();
        // Voyageurs assis dans la caisse (#558), jamais aux places des joueurs ; allégés de loin, comme les PNJ
        const assis = voyageurs.slice(0, gabarit.banquettes.length);
        if (assis.length) {
            const banc = new Mesh('voyageurs', scene);
            banc.parent = bateau;
            const groupe = creerFigurants(scene, assis.map((apparence, i) => {
                const { cote, avant, angle } = gabarit.banquettes[i];
                return { apparence, pose: 'assis', x: cote, y: gabarit.plancher + ASSISE, z: avant, angle };
            }), { nom: 'voyageurs', parent: banc, modeles: modelesHumains, lineaire, babylon: { Mesh, PBRMaterial, Vector3 } });
            rendu.recevoir([...groupe.detail, ...groupe.loin]);
            figerMatieres(new Set([...groupe.detail, ...groupe.loin].map((m) => m.material)));
            const h = { racine: banc, ...groupe, niveau: null, visible: () => true };
            montrerNiveau(h, 'loin');
            detaillables.push(h);
        }
        placerBateau({ x: a.bateau.x, z: a.bateau.z, angle: trajetEntre(ferry, a.id, b.id).angle });
        immobiliser(true);
    }
    /**
     * Traversée en cours : { tr (traversee()), debut (ms, performance.now() ; plus tard : le bateau attend à quai), fin(),
     * place (rang à bord, placeABord()), passager (le personnage et le compagnon sont à bord ; sinon, à plusieurs, le
     * bateau part sans lui, avec les autres passagers, #527), equipe (à plusieurs : le compagnon laisse leurs places aux joueurs, #691) }.
     */
    let traversee = null;
    /** Ronde de la voiture d'une ligne quand aucun joueur n'est à bord (#558, src/logique/ronde.js) ; null : un ferry, ou `sansVie`. */
    let ronde = ferry?.trace && !sansVie ? nouvelleRonde(ferry, arretDeDepart) : null;
    /** Le personnage est-il à bord du ferry-boat ? */
    const aBordIci = () => Boolean(traversee?.passager);
    /** Position { x, z, angle } du bateau. */
    const bateauIci = () => ({ x: bateau.position.x, y: assise.y, z: bateau.position.z, angle: bateau.rotation.y });
    /** Position { x, y, z } d'une place { cote, avant } à bord, sur le plancher (penché avec la voiture). */
    const surLePont = (place) => ({ ...aBord(bateauIci(), place), y: assise.y + gabarit.plancher + assise.pente * place.avant });
    /** Place du personnage à bord. */
    const maPlace = () => placeABord(traversee.place, gabarit.places);

    await souffler();

    let effets = true;
    /** Recul maximal de la caméra pour le cran en cours (#521, vue de dessus #525), borné par la taille de la scène. */
    let reculMax = DISTANCE_MAX;
    const etendue = Math.max(plan.limites.maxX - plan.limites.minX, plan.limites.maxZ - plan.limites.minZ);
    /** Distance d'affichage et début de la brume sans décalage (#525 : décalés quand on recule loin). */
    let affichage = { distance: 0, debut: 0, proche: 0, decalage: -1 };
    /** Jusqu'où se montrent personnes, véhicules et repères des lieux (m, brumeDe()). */
    const porteeProche = () => affichage.proche + affichage.decalage;
    const poserBrume = (decalage) => {
        if (Math.abs(decalage - affichage.decalage) < 0.05) return;
        affichage.decalage = decalage;
        camera.maxZ = affichage.distance + decalage;
        scene.fogStart = affichage.debut + decalage;
        scene.fogEnd = affichage.distance + decalage;
    };
    const appliquer = (cran) => {
        lointainRetire ||= Boolean(cranCourant?.lointain) && !cran.lointain;
        cranCourant = cran;
        reculMax = reculMaximal(cran, etendue);
        engine.setHardwareScalingLevel(niveauEchelle(cran, window.devicePixelRatio));
        affichage = { ...brumeDe(plan, cran, ambiance.brume), decalage: -1 };
        poserBrume(0);
        effets = cran.effets && !mouvementsReduits;
        if (!effets) for (const m of eaux) m.emissiveColor = Color3.Black();
        rendu.regler(reglagesRendu(cran, mouvementsReduits));
        eau.regler(reglagesEau(cran, mouvementsReduits));
        seuilDetail = distanceDetail(cran); // humains allégés plus près à un cran plus bas (#519)
        for (const h of detaillables) if (h.equipe) montrerNiveau(h, h.niveau); // pièces retirées ou remises (#691)
        allegerCompagnon();
        vieVille?.regler(cran, mouvementsReduits); // passants et mouettes selon le cran, arrêtés en mouvements réduits
        onQualite?.(cran);
    };
    appliquer(debit.cran);

    // À plusieurs (#406), chacun part à côté du départ selon son rang dans la partie
    const etat = { ...departDuRang(depart, rang, obstacles, plan.limites), allure: 'repos' };
    // Visible par la caméra : à l'écran (dans le cadre et devant elle)
    const visible = (point) => {
        const p = projeterBrut({ x: point.x, y: 0.6, z: point.z });
        return !p.derriere && p.x >= 0 && p.y >= 0 && p.x <= canvas.clientWidth && p.y <= canvas.clientHeight;
    };
    if (lou) {
        lou.etat = nouveauCompagnon(etat, { obstacles, limites: plan.limites, visible: () => false, voisins });
        lou.racine.position.set(lou.etat.x, sol(lou.etat.x, lou.etat.z), lou.etat.z);
    }
    /** Où est la caméra et ce qu'elle regarde, d'une image à l'autre (murs, rues étroites, yeux levés : src/logique/cadre.js). */
    // Passages couverts (#864) : seulement si la scène en a ; sinon la caméra habituelle, telle quelle
    const passage = plan.couloirs ? creerCadrePassage(creerCadre(RECUL_JOUEUR), plan.couloirs) : null;
    const cadre = passage ?? creerCadre(RECUL_JOUEUR);
    const suiviPassage = passage && creerSuiviPassage(plan.couloirs);
    /** Personnages assombris dans un passage : intensité de la lumière sur leurs matières, par étapes de 2 %. */
    const clartes = new Map();
    const assombrir = (cle, maillages, p, dt) => {
        const c = clartes.get(cle) ?? { vue: 1, posee: null }; // null : la copie d'un joueur déjà assombri l'est aussi
        clartes.set(cle, c);
        const voulue = clarteEn(p, plan);
        c.vue = mouvementsReduits ? voulue : c.vue + (voulue - c.vue) * Math.min(1, dt * 4);
        if (c.posee !== null && Math.abs(c.vue - c.posee) <= 0.02 && !(voulue === 1 && c.posee !== 1 && c.vue > 0.99)) return;
        c.posee = c.vue > 0.99 ? 1 : c.vue;
        for (const m of new Set(maillages().map((n) => n.material).filter(Boolean))) {
            m.directIntensity = c.posee;
            m.environmentIntensity = c.posee;
            raviver(m);
        }
    };
    const eclairerPassage = (dt) => {
        assombrir('moi', () => perso.meshes, etat, dt);
        if (lou) assombrir('lou', () => modeleCompagnon.meshes, lou.etat, dt);
        for (const [nom, a] of autres) {
            const p = a.racine.position;
            assombrir(nom, () => a.maillages, p, dt);
            const visible = a.estompe ? 0.4 : 1;
            const voile = passage.part > 0 ? Math.min(visible, opaciteCoequipier(Math.hypot(p.x - camera.position.x, p.z - camera.position.z))) : visible;
            for (const m of a.maillages) if (m.visibility !== voile) m.visibility = voile;
        }
    };
    const yeux = creerYeux();
    /** Recul voulu par le joueur, lissé (#517) : la molette et le pincement par à-coups donnent un zoom fluide. */
    let zoom = RECUL_JOUEUR;
    let commandes = null;
    let reglagesCamera = null;
    let derniere = null;
    let precedente = null;
    const plafond = plafondIps(mobile);
    /** Trajet vers un lieu proche (#709) en cours : { etapes, cible, fin(arrive), progres } ; occupe : dialogue ou fiche. */
    let trajet = null;
    let occupe = false;
    /** Suivre un lead (#781) : `guide.lead(maintenant)` → { x, z, rang } ou null (libre), `guide.rejoindre()` ; null : jamais. */
    let guide = null;
    const suite = creerSuite();
    /** Ce que dit la suite pour cette image (src/logique/suite.js), ou null : le joueur se déplace lui-même. */
    let suivre = null;
    /** Super course (src/logique/elan.js) ; `onElan('debut' | 'fin')` : le son. */
    let elan = sansElan();
    /** Caméra derrière le personnage en course, et plan de drone de la super course (src/logique/drone.js) ; `partDrone` : 0 (vue du joueur) à 1. */
    let drone = creerDrone();
    let partDrone = 0;
    /** À bord (#670) : réglages de la caméra du joueur en montant, gardés le temps du retour ; null sinon. */
    let reglageABord = null;
    /** Montée ou descente d'un véhicule : la caméra rejoint le personnage en douceur. `suivi` : sa position à l'image d'avant. */
    const raccord = creerRaccord();
    let aRaccorder = false;
    let suivi = null;
    /** Tour d'arrivée (#670), ou null : { tour, libre(), cercle, geste, vue: { ecart, part } }. */
    let arrivee = null;
    const avancerTour = (dt) => {
        if (!arrivee) return;
        const geste = arrivee.geste || commandes.direction().intensite > 0;
        arrivee.vue = arrivee.tour.pas({ dt: Math.min(dt, PAS_MAX), libre: !attente && arrivee.libre(), geste, reduit: mouvementsReduits });
        arrivee.geste = false;
        if (arrivee.vue.fini) arrivee = null;
    };
    const suivreDrone = (commande, dt, court = false) => {
        const { lacet, tangage, distance: recul } = reglagesCamera.etat();
        const passager = aBordIci();
        if (passager) reglageABord ??= { tangage: Math.max(TANGAGE_MIN, tangage), distance: Math.min(recul, reculMax) };
        else if (partDrone === 0) reglageABord = null;
        const calme = passage?.part > 0; // sous les maisons, la vue ne tourne jamais seule, même en courant
        const pas = drone.pas({
            reste: calme ? 0 : elan.reste, court: court && !calme, aBord: passager, commande, lacet, angle: etat.angle, dt, reduit: mouvementsReduits,
            degagee: () => vueDegagee(etat, obstaclesCamera, Math.min(RECUL_DRONE, reculMax)),
        });
        partDrone = pas.part;
        if (pas.lacet !== lacet && !guide?.actif()) reglagesCamera.orienter(pas.lacet); // qui suit un lead tourne seul sa vue, même à bord
    };
    const avancerElan = (contexte) => {
        const pas = pasElan(elan, contexte);
        elan = pas.elan;
        etat.elan = elan.facteur;
        camera.fov = CHAMP + (mouvementsReduits ? 0 : (CHAMP_ELAN * (elan.facteur - 1)) / (VITESSE_ELAN / VITESSE_COURSE - 1));
        if (pas.evenement) onElan?.(pas.evenement);
    };

    function placer() {
        etat.y = aBordIci() && bateau ? surLePont(maPlace()).y : sol(etat.x, etat.z);
        racine.position.set(etat.x, etat.y, etat.z);
        racine.rotation.y = etat.angle;
        if (aRaccorder && suivi && !mouvementsReduits) raccord.sauter(suivi, etat);
        aRaccorder = false;
        suivi = { x: etat.x, y: etat.y, z: etat.z };
        const joueur = reglagesCamera.etat();
        zoom = lisserZoom(zoom, Math.min(joueur.distance, reculMax), precedente ?? 0, { reduit: mouvementsReduits });
        // Dézoomer garde l'angle du joueur ; près du recul maximal du cran, la caméra monte vers la vue de dessus
        // Yeux levés (#810) : la caméra ne descend pas sous TANGAGE_MIN, c'est le regard qui monte
        const auSol = { ...joueur, tangage: Math.max(TANGAGE_MIN, joueur.tangage) };
        const vue = { ...auSol, lacet: joueur.lacet + (arrivee?.vue.ecart ?? 0), tangage: tangageVue(auSol.tangage, zoom, reculMax) };
        const lever = leverDesYeux(joueur.tangage) * (1 - partDessus(zoom, reculMax)) * (1 - (arrivee ? arrivee.vue.part : reglageABord ? 0 : partDrone));
        const plane = arrivee ? versLeDrone(vue, zoom, arrivee.cercle, arrivee.vue.part)
            : vueDeDrone(vue, zoom, partDrone, Math.min(RECUL_DRONE, reculMax), reglageABord && { avant: reglageABord, joueur: auSol, max: reculMax });
        vue.tangage = plane.tangage;
        // À bord du ferry-boat, le tendelet arrête aussi la caméra (#521)
        const mobiles = aBordIci() && bateau ? [toitDuBateau(bateauIci(), gabarit.toit)] : [];
        const dt = precedente ?? 0;
        const glisse = raccord.pas(dt);
        const vise = { x: etat.x + glisse.x, y: etat.y + glisse.y, z: etat.z + glisse.z };
        const { position, cible, proche, recul } = cadre.pas({
            vise, vue, plane, lever, sol: aBordIci() && bateau ? null : sol, obstacles: obstaclesCamera, mobiles, dt, reduit: mouvementsReduits,
        });
        camera.minZ = proche;
        // Vue de dessus (#525) : la brume et la distance d'affichage reculent avec la caméra au-delà du recul net
        poserBrume(decalageBrume(recul, cranCourant, plan.vue ?? 1, ambiance.brume));
        camera.position.set(position.x, position.y, position.z);
        camera.setTarget(new Vector3(cible.x, cible.y, cible.z));
    }

    function finTrajet(arrive) {
        const t = trajet;
        trajet = null;
        if (arrive) etat.angle = angleVers(etat, t.cible);
        t.fin(arrive);
    }

    /** Une image du suivi : où aller, ou le saut près du lead demandé au jeu. */
    function suivreLeLead(maintenant) {
        const lead = guide && !attente && !arrivee ? guide.lead() : null;
        suivre = null;
        if (aBordIci()) suite.oublier(maintenant);
        else if (lead) {
            if (trajet) finTrajet(false);
            suivre = suite.pas({ moi: etat, lead, rang: lead.rang, maintenant, occupe, degage: (a, b) => ligneLibre(a, b, obstacles, plan.limites, 0) });
            if (!suivre.rejoindre) return;
            suivre = { commande: { x: 0, y: 0, intensite: 0 }, vitesse: 0 };
            guide.rejoindre();
        }
    }

    /** Passants et attelages à contourner (#784) ; aucun pendant le tour d'arrivée. */
    const mobilesAutour = (p) => (arrivee ? [] : vieVille?.autour(p) ?? []);

    /** Commande de l'image : celle du joueur, ou celle du trajet en cours (que toute commande du joueur interrompt). */
    function commandeDeLImage(maintenant) {
        if (suivre) return allureDeSuite(suivre);
        const joueur = commandes.direction();
        const cam = reglagesCamera.etat();
        const lacet = drone.lacetDeCourse(joueur, cam.lacet);
        if (!trajet) return { commande: joueur, lacet, course: commandes.course() };
        if (joueur.intensite > 0) {
            finTrajet(false);
            return { commande: joueur, lacet, course: commandes.course() };
        }
        // Arrivé, ou coincé (un autre obstacle, un pas de travers) : on abandonne plutôt que de marcher sur place
        const suite = suivreTrajet(trajet, etat, maintenant, { mobiles: mobilesAutour(etat), obstacles, limites: plan.limites, rayon: RAYON, gene: etat.gene });
        if (suite.etape) return { commande: commandeVers(etat, suite.etape), lacet: 0, course: false };
        finTrajet(suite.fin);
        return { commande: { x: 0, y: 0, intensite: 0 }, lacet: cam.lacet, course: false };
    }

    function image() {
        const maintenant = performance.now();
        // 30 i/s au plus sur téléphone : on saute les rafraîchissements de l'écran en trop
        if (plafond && derniere !== null && maintenant - derniere < 1000 / plafond - 2) return;
        const dt = derniere === null ? 0 : (maintenant - derniere) / 1000;
        derniere = maintenant;
        precedente = dt;
        perf?.debut();
        majQuartiers(maintenant);
        const passager = aBordIci();
        if (traversee) {
            // Le bateau attend à quai, puis avance (#492) ; à bord, le personnage et le compagnon avec lui, les commandes
            // de marche attendent (#527 : chacun à sa place)
            const b = positionBateau(traversee.tr, (maintenant - traversee.debut) / 1000);
            placerBateau(b);
            if (gabarit?.aTerre && !mouvementsReduits) vehicule3d.animer(distance(b, traversee.tr.de));
            if (passager && !bateau) Object.assign(etat, { vitesse: 0, allure: 'repos' }); // aller-retour (#866) : il ne bouge pas, l'écran est noir
            else if (passager) Object.assign(etat, aBord(b, maPlace()), { angle: b.angle, vitesse: 0, allure: 'repos' });
            if (b.fini) finTraversee();
        }
        if (!traversee) avancerRonde(dt);
        suivreLeLead(maintenant);
        if (passager || occupe || attente) {
            avancerElan({ court: false, dt });
            suivreDrone({ x: 0, y: 0, intensite: 0 }, dt);
        }
        if (passager) {
            jouer('repos');
        } else if (occupe) {
            jouer('interaction');
        } else if (attente) {
            jouer('repos');
        } else {
            const { commande, lacet, course, elan: vitesse = elan.facteur } = commandeDeLImage(maintenant);
            const pas = pasParmi(etat, commande, { lacet, course, dt, obstacles, limites: plan.limites, elan: vitesse, mobiles: mobilesAutour(etat) });
            Object.assign(etat, pas);
            const court = course && pas.allure === 'course' && !suivre;
            avancerElan({
                court,
                dt: Math.min(dt, PAS_MAX),
                degage: (longueur) => voieLibre(etat, etat.angle, longueur, obstacles, plan.limites),
            });
            suivreDrone(suivre ? { x: 0, y: 0, intensite: 0 } : commande, dt, court);
            jouer(pas.allure, pas.vitesse);
        }
        if (lou && aBordIci() && bateau) {
            const place = surLePont(traversee.equipe ? gabarit.compagnonEquipe : gabarit.compagnon);
            Object.assign(lou.etat, { x: place.x, z: place.z });
            lou.racine.position.set(place.x, place.y, place.z);
            lou.racine.rotation.y = etat.angle;
            jouerLou('repos');
        } else if (lou) {
            const lacet = reglagesCamera.etat().lacet + (arrivee?.vue.ecart ?? 0); // ce que montre la caméra, tour d'arrivée compris
            const evenements = suiviPassage?.pas(lou.etat, etat, { dt, lacet, obstacles, limites: plan.limites }) ? [] : pasCompagnon(lou.etat, etat, { dt, maintenant, obstacles, limites: plan.limites, visible, voisins, lacet, mobiles: mobilesAutour(lou.etat), fleche: compagnon.fleche?.() });
            lou.racine.position.set(lou.etat.x, sol(lou.etat.x, lou.etat.z), lou.etat.z);
            lou.racine.rotation.y = lou.etat.angle;
            jouerLou(lou.etat.allure);
            if (evenements.length) onCompagnon?.(evenements);
        }
        avancerTour(dt);
        const { tangage } = reglagesCamera.etat();
        const baisse = yeux.pas({ tangage, enMarche: !aBordIci() && etat.allure !== 'repos', tenu: reglagesCamera.tenue?.(), dt, reduit: mouvementsReduits });
        if (baisse !== tangage) reglagesCamera.incliner(baisse);
        placer();
        const prise = photo.image(dt); // séquence du photographe (#655) : sa caméra prend la place de celle du joueur
        if (prise) viser(prise);
        else if (camera.fov !== champ) camera.fov = champ;
        placerLointain(maintenant);
        placerAutres(maintenant);
        if (passage) eclairerPassage(dt);
        niveauxDetail();
        vieVille?.image(maintenant / 1000, camera.position, porteeProche());
        vieVille?.illuminer(Boolean(prise));
        if (effets) {
            const v = 0.25 + 0.2 * Math.sin(maintenant / 600);
            for (const m of eaux) teinteEau.scaleToRef(v, m.emissiveColor);
        }
        rendu.image(prise?.chambre ?? etat);
        eau.image(maintenant / 1000);
        const remettre = prise && cacherPourPhoto({ oeil: prise.chambre, centre: prise.centre, autour: 5 });
        scene.render();
        remettre?.();
        perf?.fin(maintenant, debit.cran.nom);
        const nouveau = debit.image(maintenant);
        if (nouveau) appliquer(nouveau);
        if (debit.ips !== null) onIps?.(debit.ips, debit.cran);
        onImage?.();
    }

    /**
     * La voiture circule sans les joueurs (#558) : elle attend celui qui est à l'arrêt, et ne se retourne au terminus que
     * hors de sa vue. Mouvements réduits : elle ne bouge pas ; en route quand on les demande, elle est mise à son arrêt.
     */
    function avancerRonde(dt) {
        if (!ronde || (mouvementsReduits && !ronde.trajet)) return;
        if (mouvementsReduits) {
            ronde = nouvelleRonde(ferry, ronde.trajet.arrivee.id, ronde.sens);
            placerBateau(positionRonde(ronde, ferry));
            immobiliser(true);
            Object.assign(etat, degager(etat, obstacles, plan.limites));
            return;
        }
        const enRoute = ronde.trajet;
        const ici = bateauIci();
        const loin = Math.hypot(ici.x - camera.position.x, ici.z - camera.position.z) > porteeProche() + 10;
        const pas = pasRonde(ronde, ferry, dt, {
            retenue: !enRoute && distance(etat, ferry.embarcaderes[ronde.arret].passeur) < PORTEE_ATTENTE,
            vue: distance(etat, ici) < RECUL_DEMI_TOUR || (!loin && voitureVisible(ici)),
        });
        ronde = pas.ronde;
        if (!enRoute && !pas.evenement) return;
        const p = positionRonde(ronde, ferry);
        placerBateau(p);
        if (pas.evenement === 'part') immobiliser(false);
        if (ronde.trajet) {
            if (!loin) vehicule3d.animer(distance(p, ronde.trajet.de));
            return;
        }
        immobiliser(true);
        Object.assign(etat, degager(etat, obstacles, plan.limites)); // elle s'arrête là où il est
    }

    /** Une partie de la voiture en `b` est-elle dans le cadre de la caméra (même derrière un mur) ? */
    function voitureVisible(b) {
        const { emprise: e } = gabarit.aTerre ?? gabarit;
        const { clientWidth: l, clientHeight: h } = canvas;
        return [e.arriere, 0, e.avant].some((avant) => {
            const p = projeterBrut({ ...aBord(b, { avant }), y: b.y + 1.5 });
            return !p.derriere && p.x > -0.1 * l && p.x < 1.1 * l && p.y > -0.3 * h && p.y < 1.3 * h;
        });
    }

    /**
     * Fin de la traversée (accostage ou « Passer ») : le bateau à quai en face, le passager posé sur le quai d'arrivée
     * (src/logique/ferry.js finDeTraversee()).
     */
    function finTraversee() {
        const t = traversee;
        traversee = null;
        const { bateau: quai, lieu } = finDeTraversee(t.tr);
        placerBateau({ ...quai, angle: capALArrivee(t.tr) });
        if (ronde) ronde = nouvelleRonde(ferry, t.tr.arrivee.id, t.tr.course.sens); // elle repart d'ici
        immobiliser(true);
        // Descente près du véhicule (accostage) : la vue de drone revient à celle du joueur sans saut ; plus loin, on coupe
        const pres = Math.hypot(etat.x - lieu.x, etat.z - lieu.z) <= RACCORD_MAX - 2;
        if (t.passager) poser(lieu, { raccorder: pres });
        else if (gabarit?.aTerre) Object.assign(etat, degager(etat, obstacles, plan.limites)); // resté là où elle s'arrête
        t.fin?.();
    }

    /** Pose le personnage sur `lieu` { x, z, angle } (à côté, selon son rang), le compagnon à côté de lui ; `raccorder` : la caméra le suit. */
    function poser(lieu, { raccorder = false } = {}) {
        const p = departDuRang({ x: lieu.x, z: lieu.z, angle: lieu.angle ?? etat.angle }, rang, obstacles, plan.limites);
        Object.assign(etat, { x: p.x, z: p.z, angle: p.angle, vitesse: 0, allure: 'repos' });
        if (lou) lou.etat = nouveauCompagnon(etat, { obstacles, limites: plan.limites, visible: () => false, voisins });
        derniere = null; // pas de grand pas de temps à l'image suivante
        aRaccorder = raccorder;
        if (raccorder) return;
        drone = creerDrone();
        partDrone = 0;
        reglageABord = null;
    }

    /** Champ de la caméra du joueur (radians). */
    const champ = camera.fov;
    /** Caméra sur `prise` { oeil, cible, champ, proche } ; `proche` absent : le plan proche en cours. */
    const viser = ({ oeil, cible, champ: angle, proche = camera.minZ }) => {
        camera.position.set(oeil.x, oeil.y, oeil.z);
        camera.setTarget(new Vector3(cible.x, cible.y, cible.z));
        camera.fov = angle;
        camera.minZ = proche;
    };
    /** Une image hors de la boucle : depuis `prise` { oeil, cible, champ, centre } (photo souvenir, #653), ou la vue du joueur. */
    const rendreDepuis = (prise) => {
        const avant = { oeil: camera.position.clone(), cible: camera.getTarget().clone(), champ: camera.fov };
        if (prise) viser(prise);
        placerLointain(performance.now());
        niveauxDetail();
        rendu.image(prise?.centre ?? etat);
        vieVille?.illuminer(Boolean(prise));
        scene.render();
        if (prise) viser(avant);
    };
    /**
     * Hors du champ de la photo : le joueur, son compagnon et les autres joueurs (ils y sont en costume), et ce qui passe entre
     * l'appareil et le groupe ou tout contre lui, ou à moins de `autour` m de l'appareil. Rend la fonction qui les remet.
     */
    const cacherPourPhoto = ({ oeil, centre, autour = 0 }) => {
        const v = { x: centre.x - oeil.x, z: centre.z - oeil.z };
        const l = Math.hypot(v.x, v.z);
        const gene = (p) => {
            const d = ((p.x - oeil.x) * v.x + (p.z - oeil.z) * v.z) / l;
            const ecart = Math.abs((p.x - oeil.x) * v.z - (p.z - oeil.z) * v.x) / l;
            return (d > -1 && d < l + 2.5 && ecart < 4) || Math.hypot(p.x - oeil.x, p.z - oeil.z) < autour;
        };
        const noeuds = [racine, lou?.racine, ...[...autres.values()].map((a) => a.racine),
            ...[...(vieVille?.mobiles ?? []), bateau].filter((n) => n && gene(n.position))].filter((n) => n?.isEnabled(false));
        for (const n of noeuds) n.setEnabled(false);
        return () => { for (const n of noeuds) n.setEnabled(true); };
    };
    const photo = creerPhoto({
        scene, engine, canvas, rendu, lineaire, mobile,
        charger: (chemin) => LoadAssetContainerAsync(ressource(chemin), scene),
        disque: perso.meshes.find((m) => estDisqueOmbre(m.material?.name) && !estLoin(m)) ?? null,
        lieu: () => ({
            obstacles, vue: obstaclesCamera, sol, limites: plan.limites, soleil: { x: soleil.direction.x, z: soleil.direction.z },
        }),
        cacher: cacherPourPhoto,
        rendre: rendreDepuis,
        // Le temps de la photo n'est pas de la lenteur : ni grand pas du personnage, ni baisse de qualité
        finir: () => {
            derniere = null;
            debit.reprendre();
        },
        arrete: () => arrete,
    });

    let suspendu = false; // un mini-jeu couvre la ville (#850)
    const surVisibilite = () => {
        if (document.hidden || suspendu) {
            engine.stopRenderLoop();
        } else {
            derniere = null;
            debit.reprendre();
            perf?.reprendre();
            engine.runRenderLoop(image);
        }
    };
    const surTaille = () => engine.resize();

    return {
        etat,
        teindre,
        /** Scène Babylon.js (essais : `window.worldtrip.jeu.monde.scene` avec `?debug`). */
        scene,
        /** Photo souvenir de fin de mission (#653) et séquence du photographe (#655) : src/scene/photo.js. */
        photo,
        /** Outil de mesure (#520, `?perf=1`) : `perf.releve()`, `perf.reprendre()` (outils/mesure/) ; null sinon. */
        perf,
        /** Vie de la ville (#494), pour les essais (`?debug`) : `vie.compte` ; null sans `vie` dans le plan. */
        vie: vieVille,
        /** Voiture de la ligne qui circule sans les joueurs (#558), pour les essais : { arret, sens, enRoute, x, z } ; null sinon. */
        get ronde() { return ronde && { arret: ferry.embarcaderes[ronde.arret].id, sens: ronde.sens, enRoute: Boolean(ronde.trajet), ...bateauIci() }; },
        /**
         * Avant demarrer(), derrière l'écran de chargement (#689) : dessine la ville depuis le départ jusqu'à une image sans peine,
         * au plus CHAUFFE_MAX ms. La première image du jeu n'est plus figée.
         */
        async chauffer(angle) {
            engine.resize();
            reglagesCamera = { etat: () => cameraDepart(angle) };
            const fin = performance.now() + CHAUFFE_MAX;
            for (let duree = Infinity; duree > IMAGE_CALME && performance.now() < fin && !document.hidden;) {
                const debut = performance.now();
                cadre.recommencer(RECUL_JOUEUR);
                placer();
                vieVille?.image(debut / 1000, camera.position, porteeProche());
                eau.image(debut / 1000);
                rendreDepuis(null);
                await souffler();
                duree = performance.now() - debut;
            }
            cadre.recommencer(RECUL_JOUEUR);
        },
        /**
         * Lance la boucle de rendu : `commandes` = { direction(), course() }, `cameraJoueur` = { etat(), orienter(lacet), incliner(tangage), tenue() }.
         * `tour` (#670) : { libre() } pour commencer par le tour de drone, une fois `libre()` (aucun écran devant) ; null : sans.
         */
        demarrer(sourceCommandes, cameraJoueur, { tour = null } = {}) {
            commandes = sourceCommandes;
            reglagesCamera = cameraJoueur;
            zoom = Math.min(cameraJoueur.etat().distance, reculMax);
            if (tour && !mouvementsReduits) {
                const cercle = cercleDuTour({ ...etat, y: sol(etat.x, etat.z) }, obstaclesCamera, { recul: Math.min(RECUL_DRONE, reculMax), sol });
                arrivee = { tour: creerTour(), libre: tour.libre, cercle, geste: false, vue: { ecart: 0, part: 1 } };
            }
            cadre.recommencer(arrivee?.cercle.distance ?? zoom);
            jouer('repos');
            placer();
            engine.resize();
            document.addEventListener('visibilitychange', surVisibilite);
            window.addEventListener('resize', surTaille);
            if (!document.hidden) engine.runRenderLoop(image);
        },
        /** La ville s'arrête (rien n'est dessiné) tant qu'un mini-jeu la couvre (#850), puis repart où elle en était. */
        suspendre(oui) {
            if (arrete || oui === suspendu) return;
            suspendu = oui;
            surVisibilite();
        },
        /** Avant demarrer() : le personnage là où il était (#687, `position` gardée, revérifiée ici). Rend sa place, ou null : il est au départ. */
        reprendre(position) {
            const place = placeLibre(position, obstacles, plan.limites);
            if (place) poser(place);
            return place;
        },
        /** Un geste du joueur : le tour d'arrivée, s'il est en cours, est passé. */
        passerTour() {
            if (arrivee) arrivee.geste = true;
        },
        /** Tour d'arrivée en cours (essais) : { ecart, part, cercle }, ou null. */
        get tour() { return arrivee && { ...arrivee.vue, cercle: arrivee.cercle }; },
        /** Point { x, y, z } du monde → position à l'écran en pixels CSS du canvas, ou null s'il est derrière la caméra ou trop loin (porteeProche()). */
        projeter(point) {
            const p = projeterBrut(point);
            const c = camera.position;
            const tropLoin = Math.hypot(point.x - c.x, point.z - c.z) > porteeProche(); // la brume repoussée n'ajoute pas de repères (#683)
            return p.derriere || tropLoin ? null : { x: p.x, y: p.y };
        },
        /** Un bâtiment cache-t-il ce point { x, y, z } à la caméra ? (src/logique/vue.js) */
        cache: (point) => estCache(camera.position, point, obstaclesCamera),
        /**
         * Compagnon de voyage (#484), ou null (absent) : `etat` (src/logique/compagnon.js), `guider(cible)` (« Où
         * aller ? », faux si la cible est inaccessible), `rediriger(cible)` (en route, sans un mot, #792), `arreterGuide()`, `geste(nom)`, `montrer(cible)` (tourné vers elle, avec un signe), `tete()` (position de sa tête
         * à l'écran, { x, y, derriere }, pour sa bulle).
         */
        compagnon: lou ? {
            get etat() { return lou.etat; },
            guider: (cible) => guider(lou.etat, cible, { obstacles, limites: plan.limites, maintenant: performance.now() }),
            rediriger: (cible) => rediriger(lou.etat, cible, { obstacles, limites: plan.limites, maintenant: performance.now() }),
            arreterGuide: () => arreterGuide(lou.etat),
            geste: (nom) => faireGeste(lou.etat, nom, performance.now(), { reduit: mouvementsReduits }),
            montrer: (cible) => montrerDirection(lou.etat, cible, performance.now(), { reduit: mouvementsReduits }),
            tete: () => projeterBrut({ x: lou.etat.x, y: lou.racine.position.y + HAUTEUR_TETE + 0.25, z: lou.etat.z }),
        } : null,
        /**
         * Chemin (src/logique/trajet.js) du personnage jusqu'à `portee` m de `cible`, entre les obstacles de la scène
         * (terrains des quartiers compris) et les PNJ et objets encore là ; null si c'est impossible.
         */
        cheminVers: (cible, portee) => chemin(etat, cible, { obstacles, limites: plan.limites, portee }),
        /** Ce qu'il faut au guide (#779, src/logique/guidage.js) ; `version` change avec la scène (objet ramassé, quartier ouvert), pas avec une voiture à l'arrêt. */
        get passages() { return { obstacles, limites: plan.limites, version: obstaclesFixes }; },
        /** Hauteur du sol (m) en { x, z } : relief d'une grande scène, 0 sur une petite (plaques de rue, #492). */
        sol: (x, z) => sol(x, z),
        /**
         * Voyage rapide (#492) : le personnage est posé sur `lieu` { x, z, angle } (à côté, selon son rang, à
         * plusieurs), le compagnon à côté de lui ; un trajet en cours est abandonné. Le quartier d'arrivée se charge
         * s'il le faut (écran de chargement du quartier, le personnage attend).
         */
        teleporter(lieu) {
            if (trajet) finTrajet(false);
            poser(lieu);
        },
        /**
         * « Aller près de <joueur> » (#529) : le personnage est posé près de `cible` { x, z, angle } sur un point
         * marchable (src/logique/equipe.js pointPres()), tourné vers lui ; le compagnon à côté. Rend false (rien
         * ne bouge) s'il n'y a aucun point libre près de lui (sur l'eau, à bord).
         */
        teleporterPres(cible, ecart) {
            const p = pointPres(cible, obstacles, plan.limites, ecart);
            if (!p) return false;
            if (trajet) finTrajet(false);
            Object.assign(etat, { x: p.x, z: p.z, angle: p.angle, vitesse: 0, allure: 'repos' });
            if (lou) lou.etat = nouveauCompagnon(etat, { obstacles, limites: plan.limites, visible: () => false, voisins });
            derniere = null;
            return true;
        },
        /**
         * Ferry-boat (#492) : traversée `tr` (src/logique/ferry.js traversee()), le personnage et le compagnon à bord ;
         * `fin()` à l'accostage ou quand on la passe. Le bateau vient d'abord au quai de départ s'il était en face.
         * À plusieurs (#527) : `debut` (ms, performance.now()) plus tard que maintenant, le bateau attend à quai jusque-là ;
         * `place` : rang du passager à bord (placeABord()) ; `passager: false` : le bateau part sans le personnage (il
         * voit les autres passagers partir) ; `equipe` : le bateau de l'équipe. Une traversée où il est à bord n'est jamais remplacée.
         */
        traverser(tr, fin, { debut = performance.now(), place = 0, passager = true, equipe = false } = {}) {
            if ((!bateau && !tr.noir) || aBordIci()) return;
            if (passager && trajet) finTrajet(false);
            if (passager) occupe = false;
            // L'avant du bateau dans le sens de la traversée (#521) : au retour, le passager reste à l'arrière, hors
            // du tendelet (sinon la caméra, arrêtée par la toile, se collerait à lui)
            placerBateau({ ...tr.de, angle: tr.angle });
            immobiliser(false);
            traversee = { tr, debut, fin, place, passager, equipe };
            if (passager) aRaccorder = true;
        },
        /**
         * Trajet raccourci sur une ligne (#555, src/logique/ligne.js raccourci()) : même départ, un arrêt plus proche ; la
         * voiture continue là où elle est.
         */
        raccourcirTraversee(tr) {
            if (traversee) traversee.tr = tr;
        },
        /** Nouveau départ de la traversée en cours (ms, performance.now()) : « Partir » du lanceur (#527). */
        recalerTraversee(debut) {
            if (traversee) traversee.debut = debut;
        },
        /** Position { x, y, z, angle } de la place `index` à bord du bateau, là où il est (autres passagers, #527). */
        placeABord(index) {
            if (!bateau) return null;
            return { ...surLePont(placeABord(index, gabarit.places)), angle: bateau.rotation.y };
        },
        /** Le bateau est-il en route ou à quai pour une traversée (avec ou sans le personnage) ? */
        get bateauOccupe() { return traversee !== null; },
        /** « Passer la traversée » : on descend tout de suite en face. */
        passerTraversee() {
            if (traversee) finTraversee();
        },
        /** Recul maximal de la caméra pour le cran de qualité en cours (m, #521) : borne le zoom des commandes. */
        get reculMax() { return reculMax; },
        /**
         * Secondes écoulées depuis le départ de la traversée où le personnage est à bord (négatives : le bateau attend à
         * quai, #527), ou null (pas à bord).
         */
        get traversee() {
            return aBordIci() ? (performance.now() - traversee.debut) / 1000 : null;
        },
        /** Super course en cours (src/logique/elan.js) ? */
        get enElan() { return elan.reste > 0; },
        /** Le personnage marche-t-il seul vers un point (allerVers()) ? */
        get enMarche() { return trajet !== null; },
        /** Marche jusqu'à `cible` par `etapes` (src/logique/trajet.js) ; `fin(arrive)` à l'arrivée ou à l'abandon. */
        allerVers(etapes, cible, fin) {
            if (trajet) finTrajet(false);
            trajet = { ...nouveauTrajet(etapes, performance.now()), cible, fin };
        },
        /** Dialogue ou fiche ouverts : le personnage se tourne vers `point` et fait son geste ; null : fin. */
        occuper(point) {
            // Un trajet vers un lieu proche continue après la fermeture du panneau (point null)
            if (point && trajet) finTrajet(false);
            occupe = Boolean(point);
            if (point) etat.angle = angleVers(etat, point);
        },
        /**
         * Autres joueurs (#406) : `source(maintenant)` rend, à chaque image, ceux à montrer : [{ nom, couleur (rgb),
         * x, z, angle, allure, estompe }] ; un joueur absent de la liste est caché.
         */
        suivreAutres(source) {
            sourceAutres = source;
        },
        /**
         * Suivre un lead (#781) : `source` = { actif() (je suis un lead, même s'il n'est pas à l'écran), lead() → { x, z, rang } ou null
         * (à cet instant, le joueur se déplace librement), rejoindre() (à poser près de lui) }.
         */
        suivreLead(source) {
            guide = source;
        },
        /** Le personnage est-il mené par son lead à cet instant ? */
        get mene() { return suivre !== null; },
        /** Y a-t-il une place à `ecart` m de `cible` (teleporterPres()) ? */
        placePres: (cible, ecart) => pointPres(cible, obstacles, plan.limites, ecart) !== null,
        /** Objets mis dans le carnet : ils quittent la place (modèle et obstacle). */
        retirerObjets,
        /** Pour les essais (`?debug`) : version montrée de chaque quartier, et son détail en mémoire (#683). */
        get quartiers() { return Object.fromEntries(quartiers.map(({ id }) => [id, `${decorQuartiers[id].montre}${decorQuartiers[id].detail ? ' +' : ''}`])); },
        /** Pour les essais (`?debug`) : carreaux montrés en détail (#715). */
        get dalles() { return [...dalles.choix]; },
        /** Quartiers fermés posés (#488). */
        get fermes() { return fermes; },
        /** Quartiers fermés (#488, quartiersFermes()) : obstacles et barrières mis à jour (une mission réussie en ouvre). */
        fermerQuartiers(liste) {
            fermes = liste;
            retirerObjets(retires);
            poserBarrieres();
        },
        reglerQualite(reglage) {
            debit = surveillerDebit({ reglage, mobile, lointain: reglageLointain });
            appliquer(debit.cran);
        },
        reduireMouvements(oui) {
            mouvementsReduits = oui;
            appliquer(debit.cran);
        },
        /** Plus rien ne tourne ; `liberer()`, ensuite, rend la mémoire (long). */
        arreter() {
            arrete = true;
            document.removeEventListener('visibilitychange', surVisibilite);
            window.removeEventListener('resize', surTaille);
            engine.stopRenderLoop();
            perf?.arreter();
        },
        liberer: () => engine.dispose(),
    };
}
