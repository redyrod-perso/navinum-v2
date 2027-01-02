/*
 * Essai de la cathédrale de Strasbourg (#883) : le vrai monde du jeu (personnage, Lou, caméra, passants, lumière, crans de qualité) autour
 * d'une scène jetable. À part du catalogue des scènes ; rien ici n'est repris par le jeu.
 *
 * ?qualite=basse|moyenne|haute   cran (téléphone : « basse », qui ne descend pas tout seul, pour mesurer)
 * ?vue=ponts|quai|parvis|rue     départ      ?version=proche|moyenne|lointaine   une seule version
 * ?lisse=0                       bords non lissés et 30 images par seconde au plus, comme le jeu sur téléphone
 * ?sansvie, ?reduites=non        essais : sans passants ; réductions ordinaires du moteur (comparaison du scintillement)
 */
import '../../src/styles.css';
import './essai.css';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Material } from '@babylonjs/core/Materials/material';

import { ecouterCommandes } from '../../src/interface/commandes.js';
import { cameraDepart } from '../../src/logique/camera.js';
import { creerMonde } from '../../src/scene/monde.js';
import planBordeaux from '../../src/scenes/bordeaux/plan.json';
import { sonnerLeQuart } from './cloches.js';
import place from './modeles/place.json';

const parametres = new URLSearchParams(window.location.search);
const choix = (nom, permis, defaut) => (permis.includes(parametres.get(nom)) ? parametres.get(nom) : defaut);
const prefere = (q) => window.matchMedia(q).matches;
const mobile = prefere('(pointer: coarse)');
/** Bords lissés par la carte (MSAA) : le jeu ne l'active pas sur téléphone, l'essai si (trois fois moins de scintillement) ; ?lisse=0 : comme le jeu. */
const lisse4 = parametres.get('lisse') !== '0';
const reduit = prefere('(prefers-reduced-motion: reduce)');
const $ = (id) => document.getElementById(id);

// Repère de la cathédrale (cathedrale.py) : u le long de la nef, v le long de la façade
const ANGLE = (28.95 * Math.PI) / 180;
const local = (x, z) => ({ u: x * Math.cos(ANGLE) - z * Math.sin(ANGLE), v: x * Math.sin(ANGLE) + z * Math.cos(ANGLE) });
const monde2 = (u, v) => [u * Math.cos(ANGLE) + v * Math.sin(ANGLE), -u * Math.sin(ANGLE) + v * Math.cos(ANGLE)];
const PIED = Math.PI / 2 + ANGLE; // regard vers la façade
/** Milieu du monument, et distances (m) où l'on passe d'une version à l'autre, avec 8 % de marge pour ne pas hésiter à la limite. */
const TOUR = monde2(-9, -8);
const SEUILS = [['proche', 170], ['moyenne', 480], ['lointaine', Infinity]];

const gens = (id, u, v, liste) => ({
    id, objets: [],
    gens: liste.map(([du, dv, angle, apparence]) => { const [x, z] = monde2(u + du, v + dv); return { x, z, angle: angle + ANGLE, apparence, pose: 'debout' }; }),
});
const trajet = (id, ...points) => ({ id, points: points.map(([u, v]) => monde2(u, v)) });
const plan = {
    id: 'essai-cathedrale', titre: 'Strasbourg, mai 1880 (essai)', texte: '', modele: './essai/sol.glb', vue: 7,
    brume: { haute: [900, 1900], moyenne: [900, 1900], basse: [900, 1900], minimale: [700, 1400] },
    couleurs: { ciel: [158, 204, 237], eau: [104, 128, 122] },
    ambiances: {
        ...planBordeaux.ambiances,
        // Fin de matinée de mai : soleil au sud-sud-est, façade encore à l'ombre, mais très éclairée par le ciel
        mai: {
            titre: 'Matin de mai', soleil: { direction: [-0.28, -0.72, -0.64], couleur: [1, 0.95, 0.86], intensite: 3 }, hemisphere: 1.15, environnement: 1.35,
            ciel: { teinte: [1, 1, 1], clarte: 0.3, nuages: 0.35 }, brume: 1, ombres: { obscurite: 0.3 }, tons: { exposition: 1.25, contraste: 1.12, saturation: 4 },
        },
    },
    ambiance: 'mai',
    limites: { minX: -950, maxX: 320, minZ: -200, maxZ: 360 },
    obstacles: place.obstacles,
    depart: place.vues[choix('vue', Object.keys(place.vues), 'parvis')],
    emplacements: [],
    vie: {
        ecart: 11, portee: 120,
        trajets: [
            trajet('parvis', [-30, -28], [-34, -4], [-29, 26]), trajet('rue', [-112, -4], [-70, -4], [-36, -8]),
            trajet('place', [-46, 24], [-48, -12], [-38, -34]), trajet('sud', [-28, 30], [0, 31], [34, 38]),
        ],
        postes: [
            gens('devant', -33, 8, [[0, 0, 0.4, 'dame1880'], [0.5, 1.2, 2.6, 'officier'], [-1, 0.9, 1.4, 'marchande1880'], [-0.6, -0.9, 0.2, 'portefaix']]),
            gens('nord', -36, -15, [[0, 0, 1.2, 'portefaix'], [0.9, 0.9, -2.2, 'cordier'], [-0.4, 1.5, 2.4, 'poissonniere'], [1.2, -0.5, -1, 'dame1880']]),
        ],
    },
};

/** Dentelle : ses versions réduites soignées (textures.py) remplacent celles du moteur, qui effacent les colonnettes ou les font clignoter. */
async function poserReduites(engine, texture) {
    const image = new Image();
    image.src = './essai/dentelle-reduites.png';
    await image.decode();
    const gl = engine._gl;
    const interne = texture.getInternalTexture();
    const niveaux = 6;
    let x = 0;
    const images = [];
    for (let k = 1; k <= niveaux; k++) {
        const c = 1024 >> k;
        images.push(await createImageBitmap(image, x, 0, c, c, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
        x += c;
    }
    engine._bindTextureDirectly(gl.TEXTURE_2D, interne, true);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    images.forEach((im, k) => gl.texSubImage2D(gl.TEXTURE_2D, k + 1, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, im));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, niveaux);
    engine._bindTextureDirectly(gl.TEXTURE_2D, null);
}

const texture = (scene, nom) => new Promise((ok, non) => {
    const t = new Texture(`./essai/${nom}`, scene, false, false, Texture.TRILINEAR_SAMPLINGMODE, () => ok(t), (m) => non(new Error(m ?? nom)));
    t.anisotropicFilteringLevel = 4;
});

async function decor(scene) {
    const [gres, dentelle] = await Promise.all([texture(scene, 'gres.jpg'), texture(scene, 'dentelle.png')]);
    dentelle.hasAlpha = true;
    if (parametres.get('reduites') !== 'non') await poserReduites(scene.getEngine(), dentelle).catch((e) => console.error('versions réduites', e));
    const habiller = (matieres) => {
        for (const m of matieres) {
            m.unfreeze();
            if (m.name === 'cathedrale-gres') m.albedoTexture = gres;
            if (m.name === 'cathedrale-dentelle') {
                m.albedoTexture = dentelle;
                m.useAlphaFromAlbedoTexture = true;
                m.transparencyMode = Material.MATERIAL_ALPHATEST;
                m.alphaCutOff = lisse4 ? 0.3 : 0.5;
            }
            m.freeze();
        }
    };
    habiller(scene.materials.filter((m) => m.name === 'cathedrale-gres')); // le sol, déjà là
    const noms = ['eau', ...Array.from({ length: 8 }, (_, i) => `ville-${i - 1}`), 'cathedrale-lointaine', 'cathedrale-moyenne', 'cathedrale-proche'];
    const charges = await Promise.all(noms.map((n) => LoadAssetContainerAsync(`./essai/${n}.glb`, scene)));
    const versions = {};
    charges.forEach((c, i) => {
        c.addAllToScene();
        habiller(c.materials);
        for (const m of c.meshes) {
            m.isPickable = false;
            m.computeWorldMatrix(true);
            m.freezeWorldMatrix();
            m.doNotSyncBoundingInfo = true;
            if (lisse4 && m.material?.name === 'cathedrale-dentelle') { // la transparence choisit combien d'échantillons du pixel sont pleins
                const gl = scene.getEngine()._gl;
                m.onBeforeRenderObservable.add(() => gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE));
                m.onAfterRenderObservable.add(() => gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE));
            }
        }
        if (noms[i].startsWith('cathedrale-')) versions[noms[i].slice(11)] = c.meshes;
    });
    return versions;
}

async function ouvrir() {
    const canvas = $('toile');
    const monde = await creerMonde(canvas, {
        mobile: mobile && !lisse4, reduit, qualite: choix('qualite', ['basse', 'moyenne', 'haute', 'minimale'], mobile ? 'basse' : 'auto'), perf: true, sansVie: parametres.has('sansvie'), scene: plan, couleur: [40, 110, 190],
        contenu: async () => ({ points: [], ramasses: [], fermes: [], vehicule: null }), compagnon: { couleur: [40, 170, 160] },
        ressource: (chemin) => `./${chemin}`,
        onProgres: (f) => { $('attente').textContent = `Chargement : ${Math.round(f * 90)} %`; },
    });
    const versions = await decor(monde.scene);
    const forcee = choix('version', Object.keys(versions), null);
    let montree = null;
    const montrer = (nom) => {
        montree = nom;
        for (const [v, maillages] of Object.entries(versions)) for (const m of maillages) m.setEnabled(v === nom);
    };
    montrer(forcee ?? 'lointaine');

    // Mise en scène : sortie de la rue sur le parvis, la caméra recule, s'élargit et lève les yeux ; le quart sonne
    const portrait = () => window.innerHeight > window.innerWidth;
    const regard = () => (portrait() ? { tangage: -0.5, distance: 9, champ: 1.42 } : { tangage: -0.55, distance: 7, champ: 1.42 });
    const scenario = { part: 0, actif: false, fait: false, depuis: null, attente: 0, vers: null };
    const lisse = (t) => t * t * (3 - 2 * t);
    const interne = new NavinumAPI().commandes.ecouter({ joystick: $('joystick'), actif: () => true, touchesAction: [] });
    const commandes = ecouterCommandes({
        zone: $('zone'), deplacement: interne, joystick: $('joystick'), camera: cameraDepart(plan.depart.angle), options: () => ({ reculMax: monde.reculMax }),
    });
    const camera = {
        ...commandes.camera,
        incliner: (t) => { if (!scenario.actif) commandes.camera.incliner(t); },
        tenue: () => commandes.camera.tenue() || scenario.actif,
    };
    const CHAMP = 0.9;
    let champ = CHAMP;
    const regler = (dt) => {
        const { u, v } = local(monde.etat.x, monde.etat.z);
        const devant = u > -60 && u < -24 && Math.abs(v + 2) < 34;
        if (commandes.camera.tenue()) scenario.actif = false; // le joueur reprend la main
        if (devant && !scenario.fait) {
            scenario.fait = true;
            scenario.actif = true;
            scenario.part = 0;
            scenario.attente = 2.5;
            scenario.vers = regard();
            scenario.depuis = { ...commandes.camera.etat() };
            sonnerLeQuart();
        }
        if (u < -85) scenario.fait = false;
        if (scenario.actif) {
            scenario.part = Math.min(1, reduit ? 1 : scenario.part + dt / 3.5);
            const k = lisse(scenario.part);
            const r = scenario.vers;
            commandes.camera.incliner(scenario.depuis.tangage + (r.tangage - scenario.depuis.tangage) * k);
            commandes.camera.etat().distance = scenario.depuis.distance + (r.distance - scenario.depuis.distance) * k;
            // Yeux levés tant qu'il regarde ; s'il repart, ils redescendent doucement, jusqu'à voir le sol et la façade
            if (scenario.part === 1 && monde.etat.allure !== 'repos') {
                scenario.attente -= dt;
                if (scenario.vers.fin) scenario.actif = false;
                else if (scenario.attente < 0) Object.assign(scenario, { part: 0, depuis: { ...commandes.camera.etat() }, vers: { tangage: -0.12, distance: 8, fin: true } });
            }
        }
        const vise = devant ? regard().champ : CHAMP;
        champ += reduit ? vise - champ : (vise - champ) * Math.min(1, dt * 1.1);
    };
    let avant = performance.now();
    monde.scene.onBeforeRenderObservable.add(() => {
        const t = performance.now();
        regler(Math.min(0.1, (t - avant) / 1000));
        avant = t;
        const c = monde.scene.activeCamera;
        if (Math.abs(champ - CHAMP) > 0.002) c.fov = champ;
        if (forcee) return;
        const d = Math.hypot(c.position.x - TOUR[0], c.position.z - TOUR[1]);
        const marge = (nom) => (nom === montree ? 1.08 : 1);
        const nom = SEUILS.find(([n, s]) => d < s * marge(n))[0];
        if (nom !== montree) montrer(nom);
    });
    const aller = (nom) => {
        const p = place.vues[nom];
        monde.teleporter(p);
        scenario.fait = nom !== 'parvis' ? false : scenario.fait;
        if (nom === 'parvis') scenario.fait = false;
        scenario.actif = false;
        Object.assign(commandes.camera.etat(), cameraDepart(p.angle), nom === 'rue' || nom === 'parvis' ? {} : { tangage: 0.1, distance: 5 });
        champ = CHAMP;
    };
    for (const b of document.querySelectorAll('[data-vue]')) b.addEventListener('click', () => { aller(b.dataset.vue); b.blur(); });
    monde.demarrer(commandes, camera);
    $('attente').remove();
    window.essai = { monde, commandes, aller, place, PIED, local, monde2, get version() { return montree; }, scenario };
}

ouvrir().catch((e) => {
    console.error(e);
    $('attente').textContent = `L'essai ne s'ouvre pas : ${e.message}`;
});
