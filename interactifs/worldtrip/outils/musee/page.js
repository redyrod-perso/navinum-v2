/*
 * Page d'essai du rendu « musée » (#672) : tour de drone à 360° autour de deux places de Bordeaux 1880, dans le rendu du jeu
 * (« Actuel », cran « haute ») ou dans celui de l'essai (« Musée », rendu-musee.js), au même endroit et au même angle.
 *
 * Chaque rendu a son propre monde (celui du jeu, src/scene/monde.js, sans aucune modification) et son canvas ; un seul est
 * calculé à la fois, le second est chargé au premier changement. Adresse : `?vue=bourse|quinconces`, `&mode=actuel|musee`,
 * `&lumiere=actuelle|rasante`, `&effets=ombres,occlusion…`, `&densite=2`, `&perf` ; `window.musee` sert à rendre.mjs.
 */
import './page.css';
import { creerMonde } from '../../src/scene/monde.js';
import { TANGAGE_MAX, obstaclesPourCamera } from '../../src/logique/camera.js';
import { choisirAmbiance } from '../../src/logique/ambiance.js';
import { fusionnerReliefs, hauteurSol, lireTerrain } from '../../src/logique/terrain.js';
import { indexer } from '../../src/logique/grille.js';
import { lireVehicule } from '../../src/logique/ferry.js';
import { SCENES } from '../../src/scenes/index.js';
import { Tools } from '@babylonjs/core/Misc/tools';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { DUREE_TOUR, HAUTEUR_OEIL, LUMIERES, RASANTE, VUES, lacetDuTour, obstaclesDuTour, oeilDuTour } from './vues.js';
import { EFFETS, LOINTAIN, appliquerMusee } from './rendu-musee.js';

const params = new URLSearchParams(location.search);
const choix = (cle, liste, defaut) => (liste.includes(params.get(cle)) ? params.get(cle) : defaut);
const app = document.getElementById('app');
const attente = document.querySelector('.mu-attente');
const plan = { ...SCENES.bordeaux, ambiances: { ...SCENES.bordeaux.ambiances, rasante: RASANTE } };
/** « Musée » : tous les quartiers en détail ; dans le jeu, ceux à plus d'une centaine de mètres du joueur n'ont ni fenêtres ni matières. */
const planDetaille = { ...plan, quartiers: plan.quartiers.map((q) => ({ ...q, allege: q.modele })) };
const ressource = (chemin) => `./ressources/${chemin}`;

const etat = {
    vue: choix('vue', Object.keys(VUES), 'bourse'),
    mode: choix('mode', ['actuel', 'musee'], 'musee'),
    lumiere: choix('lumiere', Object.keys(LUMIERES), 'actuelle'),
    effets: new Set(params.has('effets') ? params.get('effets').split(',').filter((e) => EFFETS[e])
        : Object.keys(EFFETS).filter((e) => EFFETS[e].defaut)),
    homme: false, pause: matchMedia('(prefers-reduced-motion: reduce)').matches,
    lacet: 0, tangage: VUES.bourse.tangage, recul: VUES.bourse.recul,
};
/** Essai #683 : `?brume=debut,fin` (m) repousse la brume du rendu « Actuel » ; `?cran=haute|moyenne|basse` ; `?detail=1` : tous les quartiers en détail. */
const brume = params.get('brume')?.split(',').map(Number);
const cran = params.get('cran') ?? 'haute';
const ambiance = () => choisirAmbiance(plan, LUMIERES[etat.lumiere]);

// Sol et obstacles du jeu : la caméra ne traverse aucun bâtiment, même tournée à la main
const terrains = (await Promise.all(plan.quartiers.map((q) => Tools.LoadFileAsync(ressource(q.terrain), true)))).map(lireTerrain);
const relief = fusionnerReliefs(terrains.map((t) => t.relief));
const sol = (x, z) => hauteurSol(relief, x, z);
const tous = obstaclesPourCamera(terrains.flatMap((t) => t.obstacles), sol, plan.toits);
const obstacles = Object.fromEntries(Object.entries(VUES).map(([nom, vue]) => [nom, indexer(obstaclesDuTour(vue, tous))]));

function placeDeLaCamera() {
    const vue = VUES[etat.vue];
    if (!etat.homme) return oeilDuTour(vue, etat, obstacles[etat.vue]);
    const h = vue.homme;
    const oeil = { x: h.x, y: sol(h.x, h.z) + HAUTEUR_OEIL, z: h.z };
    const c = Math.cos(etat.tangage);
    return { oeil, cible: { x: oeil.x + Math.sin(etat.lacet) * c, y: oeil.y - Math.sin(etat.tangage), z: oeil.z + Math.cos(etat.lacet) * c } };
}
/** Vue de départ : le tour, ou à hauteur d'homme (regard vers le monument). */
function cadrer(homme) {
    const vue = VUES[etat.vue];
    etat.homme = homme;
    if (!homme) {
        Object.assign(etat, { tangage: vue.tangage, recul: vue.recul });
        return;
    }
    const { x, z, vers } = vue.homme;
    const y = sol(x, z) + HAUTEUR_OEIL;
    etat.lacet = Math.atan2(vers.x - x, vers.z - z);
    etat.tangage = -Math.atan2(vers.y - y, Math.hypot(vers.x - x, vers.z - z));
}

// Un monde par rendu
const mondes = {};
let ips = 0;
const densite = Number(params.get('densite')) || 0;
async function creer(mode) {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-label', 'Bordeaux vers 1880, vue en 3D');
    app.append(canvas);
    const vehicule = lireVehicule(plan, { niveau: 'explorateur' });
    const m = await creerMonde(canvas, {
        mobile: false, reduit: false, qualite: cran, perf: params.has('perf'), ambiance: LUMIERES[etat.lumiere],
        scene: (mode === 'musee' && etat.effets.has('lointain')) || params.has('detail') ? planDetaille : plan,
        vehicules: [vehicule], contenu: async () => ({ points: [], ramasses: [], fermes: [], vehicule }), ressource,
        onProgres: (f) => { attente.textContent = `Chargement du décor : ${Math.round(f * 100)} %`; },
        onIps: (v) => { ips = v; },
    });
    const { scene } = m;
    const camera = scene.activeCamera;
    const joueur = scene.rootNodes.find((n) => n.name === '__root__' && n.getChildMeshes().some((e) => e.material?.name === 'vetement'));
    // La caméra du jeu se place à la fin de son calcul par setTarget() : on y met celle de l'essai
    const viser = camera.setTarget.bind(camera);
    camera.setTarget = () => {
        const { oeil, cible } = placeDeLaCamera();
        camera.position.set(oeil.x, oeil.y, oeil.z);
        camera.minZ = 0.4;
        if (mode === 'musee' && etat.effets.has('lointain')) {
            camera.maxZ = LOINTAIN.distance;
            scene.fogStart = LOINTAIN.debut;
            scene.fogEnd = LOINTAIN.distance;
        }
        if (brume) {
            [scene.fogStart, scene.fogEnd] = brume;
            camera.maxZ = brume[1];
        }
        viser(new Vector3(cible.x, cible.y, cible.z));
    };
    if (mode === 'musee') appliquerMusee(m, { effets: etat.effets, ambiance: ambiance() });
    if (densite) scene.getEngine().setHardwareScalingLevel(1 / densite);
    joueur?.setEnabled(false);
    m.demarrer({ direction: () => ({ x: 0, y: 0, intensite: 0 }), course: () => false },
        { etat: () => ({ lacet: 0, tangage: 0.4, distance: 10 }), orienter() {} });
    return { monde: m, canvas, engine: scene.getEngine(), image: scene.getEngine().activeRenderLoops[0], scene };
}
let encours = null;
async function montrer() {
    if (encours) return encours;
    encours = (async () => {
        const mode = etat.mode;
        if (!mondes[mode]) {
            attente.hidden = false;
            mondes[mode] = await creer(mode);
            attente.hidden = true;
        }
        for (const [nom, m] of Object.entries(mondes)) {
            m.engine.stopRenderLoop();
            m.canvas.hidden = nom !== mode;
        }
        const m = mondes[mode];
        m.engine.resize();
        // Ombres du cran « haute » : 44 m autour du joueur, posé au centre de la vue comme dans le jeu
        const { x, z } = VUES[etat.vue].centre;
        m.monde.teleporter({ x: x + 9, z, angle: 0 });
        if (!pilote) m.engine.runRenderLoop(m.image);
    })();
    try { await encours; } finally { encours = null; }
    if (etat.mode !== Object.keys(mondes).find((n) => !mondes[n].canvas.hidden)) await montrer();
}
/** Autre lumière ou autres effets : les mondes sont refaits. */
async function refaire() {
    for (const [nom, m] of Object.entries(mondes)) {
        m.engine.stopRenderLoop();
        m.engine.dispose();
        m.canvas.remove();
        delete mondes[nom];
    }
    await montrer();
}

// Barre de commandes
const bouton = (texte, action, presse) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'nv-bouton nv-bouton--discret';
    b.addEventListener('click', async () => { await action(); dessiner(); });
    b.maj = () => {
        b.textContent = typeof texte === 'function' ? texte() : texte;
        if (presse) b.setAttribute('aria-pressed', String(presse()));
    };
    return b;
};
const barre = document.createElement('div');
barre.className = 'mu-barre';
const boutons = [
    ...Object.entries({ actuel: 'Actuel', musee: 'Musée' }).map(([m, t]) => bouton(t, () => { etat.mode = m; return montrer(); }, () => etat.mode === m)),
    ...Object.entries(VUES).map(([v, { titre }]) => bouton(titre, () => { etat.vue = v; cadrer(etat.homme); return montrer(); }, () => etat.vue === v)),
    bouton('Hauteur d’homme', () => cadrer(!etat.homme), () => etat.homme),
    bouton('Matin rasant', () => { etat.lumiere = etat.lumiere === 'rasante' ? 'actuelle' : 'rasante'; return refaire(); }, () => etat.lumiere === 'rasante'),
    bouton(() => (etat.pause ? 'Reprendre' : 'Pause'), () => { etat.pause = !etat.pause; }),
];
const affichageIps = document.createElement('span');
affichageIps.className = 'mu-ips nv-petit';
const details = document.createElement('details');
details.innerHTML = '<summary class="nv-petit">Effets</summary><div class="mu-effets"></div>';
for (const [cle, { titre }] of Object.entries(EFFETS)) {
    const l = document.createElement('label');
    const c = Object.assign(document.createElement('input'), { type: 'checkbox', checked: etat.effets.has(cle) });
    c.addEventListener('change', () => { etat.effets[c.checked ? 'add' : 'delete'](cle); etat.mode = 'musee'; refaire().then(dessiner); });
    l.append(c, titre);
    details.lastChild.append(l);
}
barre.append(...boutons, details, affichageIps);
app.append(barre);
const dessiner = () => boutons.forEach((b) => b.maj());

// Rotation à la main : glisser ; molette : recul
let tenu = null;
app.addEventListener('pointerdown', (e) => { if (e.target.tagName === 'CANVAS') tenu = { x: e.clientX, y: e.clientY }; });
addEventListener('pointerup', () => { tenu = null; });
addEventListener('pointermove', (e) => {
    if (!tenu) return;
    etat.lacet -= (e.clientX - tenu.x) * 0.004;
    etat.tangage = Math.min(etat.homme ? 0.6 : TANGAGE_MAX, Math.max(etat.homme ? -1 : 0.02, etat.tangage + (e.clientY - tenu.y) * 0.003));
    tenu = { x: e.clientX, y: e.clientY };
});
app.addEventListener('wheel', (e) => { etat.recul = Math.min(60, Math.max(VUES[etat.vue].reculMin, etat.recul * (e.deltaY > 0 ? 1.08 : 0.93))); }, { passive: true });

let avant = performance.now();
let pilote = false;
setInterval(() => { affichageIps.textContent = `${Math.round(ips)} i/s`; }, 1000);
const avancer = () => {
    const t = performance.now();
    if (!etat.pause && !tenu && !etat.homme && !pilote && !encours) etat.lacet += lacetDuTour(Math.min(0.1, (t - avant) / 1000));
    avant = t;
    requestAnimationFrame(avancer);
};
cadrer(false);
dessiner();
await montrer();
avancer();

/** Pilotage image par image (rendre.mjs) : l'horloge de la page est tenue à la main, le résultat ne dépend pas de la vitesse du PC. */
window.musee = {
    etat, mondes, montrer, cadrer, DUREE_TOUR, VUES,
    piloter() {
        pilote = true;
        barre.hidden = true;
        let horloge = performance.now();
        performance.now = () => horloge;
        const m = mondes[etat.mode];
        m.engine.stopRenderLoop();
        // Calculée en 4K (densité 2), réduite de moitié par la carte graphique : bien plus rapide à relire
        const reduite = Object.assign(document.createElement('canvas'), { width: 1920, height: 1080 });
        const dessin = reduite.getContext('2d', { alpha: false });
        dessin.imageSmoothingQuality = 'high';
        return {
            /** Une image `ms` après la précédente ; rend l'image 1080p en JPEG (data:) si `lire`. */
            image(ms, lire = true) {
                horloge += ms;
                m.engine.beginFrame();
                m.image();
                m.engine.endFrame();
                if (!lire) return null;
                dessin.drawImage(m.canvas, 0, 0, 1920, 1080);
                return reduite.toDataURL('image/jpeg', 0.97);
            },
        };
    },
};
document.documentElement.dataset.pret = '1';
