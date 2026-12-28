/*
 * Parcours de mesure fixe de WorldTrip (#520), rejoué à l'identique avant et après chaque changement du rendu.
 *
 * Lance un Chrome sans tête sur la vraie carte graphique et le pilote par le protocole DevTools, sur un tube
 * (`--remote-debugging-pipe` : ni réseau ni dépendance ; Chrome est toujours refermé à la fin), sur la grande scène
 * « Marseille vers 1880 » (ou `--scene bordeaux`, #551 ; `nantes`, #659 ; `la-rochelle`, #717 ; `paris`, #750) avec `?scene=<scène>&debug&perf=1` : quai des Belges en marchant, Canebière en courant,
 * halles de Noailles en marchant, traversée du ferry, puis recul de la caméra au maximum au quai des Belges. Un
 * premier passage, non mesuré, charge d'abord le détail de tous les quartiers : chaque mesure trouve le même décor.
 * Puis, pour chaque étape : quartier chargé, 8 s de mesure (outil `?perf=1`, src/scene/perf.js) et deux captures (vue
 * du jeu et vue presque à l'horizontale, pour le ciel). Écrit le tableau (JSON) sur la sortie standard, les captures
 * dans le dossier donné. Le jeu doit être servi (Vite, `npm run dev`, ou Navinum) à l'adresse `--url`.
 *
 *   node outils/mesure/parcours.mjs --url http://localhost:8013/ --sortie /tmp/mesures/ordi
 *   node outils/mesure/parcours.mjs --url … --largeur 812 --hauteur 375 --densite 3 --mobile --qualite basse
 *   … --libre               sans le plafond de l'écran : ce que la carte graphique peut donner (#683)
 *   … --plus '&lointain=0'   paramètres de la page en plus (ici : quartiers éloignés en allégé)
 *
 * Vérifiez le champ `rendu` du résultat : la carte graphique qui a rendu (jamais SwiftShader, le rendu logiciel ;
 * docs/projet/kit-developpeur.md, « Mesurer un rendu 3D »).
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values: o } = parseArgs({
    options: {
        chrome: { type: 'string', default: 'google-chrome' },
        url: { type: 'string', default: 'http://localhost:8013/' },
        sortie: { type: 'string', default: '/tmp/mesures' },
        largeur: { type: 'string', default: '1920' },
        hauteur: { type: 'string', default: '1080' },
        densite: { type: 'string', default: '1' },
        mobile: { type: 'boolean', default: false },
        qualite: { type: 'string', default: '' },
        mesure: { type: 'string', default: '8' },
        ambiance: { type: 'string', default: '' },
        scene: { type: 'string', default: 'marseille' }, // grande scène mesurée (une clé de PARCOURS)
        angle: { type: 'string', default: 'vulkan' }, // « gl » si Chrome dit « WebGL not supported » avec Vulkan (#551)
        libre: { type: 'boolean', default: false }, // sans le plafond de l'écran (60 i/s) : ce que la carte peut donner (#683)
        plus: { type: 'string', default: '' }, // paramètres de la page en plus : '&lointain=0' (#683)
        tangage: { type: 'string', default: '0.3' }, // hauteur et recul de la caméra pendant la mesure (#713 : 0.24 et 6, la vue par défaut)
        distance: { type: 'string', default: '8' },
        etapes: { type: 'string', default: '' }, // essais : quelques étapes seulement (noms séparés par des virgules)
    },
});
mkdirSync(o.sortie, { recursive: true });

// Chrome sur la carte graphique (ANGLE sur Vulkan), piloté par le tube : on écrit sur le descripteur 3, on lit le 4
const profil = mkdtempSync(path.join(tmpdir(), 'mesure-worldtrip-'));
const chrome = spawn(o.chrome, [
    '--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profil}`, '--no-first-run',
    '--ignore-gpu-blocklist', '--enable-gpu', `--use-angle=${o.angle}`,
    ...(o.libre ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []),
    ...(o.angle === 'vulkan' ? ['--enable-features=Vulkan'] : []), 'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
const ferme = new Promise((r) => chrome.on('exit', r));
/** Referme Chrome (proprement, sinon de force), efface son profil, puis quitte avec `code`. */
async function terminer(code) {
    chrome.stdio[3].write(`${JSON.stringify({ id: 0, method: 'Browser.close' })}\0`);
    const tue = setTimeout(() => chrome.kill('SIGKILL'), 5000);
    await ferme;
    clearTimeout(tue);
    rmSync(profil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    process.exit(code);
}
process.on('uncaughtException', (e) => {
    console.error(e);
    terminer(1);
});
let id = 0;
const attente = new Map();
let sansWebgl = false;
let ressourceAbsente = false; // inutile d'attendre : le jeu ne démarrera pas
let tampon = '';
chrome.stdio[4].on('data', (morceau) => {
    tampon += morceau.toString();
    for (let fin = tampon.indexOf('\0'); fin >= 0; fin = tampon.indexOf('\0')) {
        const m = JSON.parse(tampon.slice(0, fin));
        tampon = tampon.slice(fin + 1);
        if (m.method === 'Runtime.consoleAPICalled' && JSON.stringify(m.params.args).includes('WebGL not supported')) sansWebgl = true;
        if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console.error('console', m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 400));
        if (m.method === 'Runtime.consoleAPICalled' && JSON.stringify(m.params.args).includes('Unable to load')) ressourceAbsente = true;
        if (m.method === 'Runtime.exceptionThrown') console.error('exception', JSON.stringify(m.params.exceptionDetails).slice(0, 400));
        if (m.id && attente.has(m.id)) { attente.get(m.id)(m); attente.delete(m.id); }
    }
});
const commande = (method, params = {}, sessionId = undefined) => new Promise((r) => {
    id += 1;
    attente.set(id, r);
    chrome.stdio[3].write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
});
const { result: { targetInfos } } = await commande('Target.getTargets');
const { result: { sessionId } } = await commande('Target.attachToTarget', {
    targetId: targetInfos.find((c) => c.type === 'page').targetId, flatten: true,
});
const envoyer = (method, params = {}) => commande(method, params, sessionId);
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const evaluer = async (expression) => {
    const r = await envoyer('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    return r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description;
};
const capture = async (nom) => {
    const r = await envoyer('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`${o.sortie}/${nom}.png`, Buffer.from(r.result.data, 'base64'));
};

await envoyer('Runtime.enable');
await envoyer('Emulation.setDeviceMetricsOverride', { width: +o.largeur, height: +o.hauteur, deviceScaleFactor: +o.densite, mobile: o.mobile });
await envoyer('Emulation.setTouchEmulationEnabled', { enabled: o.mobile, maxTouchPoints: o.mobile ? 5 : 0 });
await envoyer('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: o.mobile ? 'coarse' : 'fine' }] });
// Niveau le plus complet (#574) : les mesures restent comparables à celles d'avant le choix du niveau
const parametres = `scene=${o.scene}&niveau=explorateur&tutoriel=non&debug&perf=1${o.qualite ? `&qualite=${o.qualite}` : ''}${o.ambiance ? `&ambiance=${o.ambiance}` : ''}${o.plus}`;
await envoyer('Page.navigate', { url: `${o.url}?${parametres}` });

// « Entrer » (accueil), puis encore « Entrer » une fois le décor chargé : on clique tant que le jeu n'a pas démarré
for (let i = 0; i < 60 && !sansWebgl && !ressourceAbsente && !(await evaluer('!!window.worldtrip?.jeu?.monde?.perf')); i += 1) {
    await evaluer(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Entrer' && b.offsetParent && !b.disabled)?.click()`);
    await dormir(1000);
}
if (!(await evaluer('!!window.worldtrip?.jeu?.monde?.perf'))) {
    await capture('erreur');
    console.error(`jeu non lancé (capture ${o.sortie}/erreur.png)`);
    await terminer(1);
}
await dormir(3000);

const jeu = 'window.worldtrip.jeu';
/** Le personnage avance tout droit (vers où regarde la caméra), en marchant ou en courant ; null : il s'arrête. */
const avancer = (allure) => evaluer(`(() => {
    const c = ${jeu}.commandes;
    c.direction = ${allure ? '() => ({ x: 0, y: 1, intensite: 1 })' : '() => ({ x: 0, y: 0, intensite: 0 })'};
    c.course = () => ${allure === 'course'};
    return 1;
})()`);
const camera = (reglage) => evaluer(`(Object.assign(window.worldtrip.camera.etat(), ${JSON.stringify(reglage)}), 1)`);

/** Étapes par grande scène ; « ferry » (route du plan) et « recul » (caméra au plus loin) à part ; `lacet` : vers
 * où regarde la caméra (0 : sud, π/2 : est). */
const PARCOURS = { marseille: [
    { nom: 'quai-des-belges', lieu: { x: 6, z: 0, angle: -1.5708 }, allure: 'marche' },
    { nom: 'canebiere', lieu: { x: 91, z: -56, angle: 1.0 }, allure: 'course' },
    { nom: 'halles-de-noailles', lieu: { x: 301, z: -156, angle: 1.0 }, allure: 'marche' },
    { nom: 'ferry', ferry: true },
    { nom: 'recul-maximal', lieu: { x: 6, z: 0, angle: -1.5708 }, recul: true },
], bordeaux: [
    { nom: 'quai-de-la-bourse', lieu: { x: 30, z: 0, angle: -1.5708 }, lacet: -1.5708, allure: 'marche' },
    { nom: 'quinconces', lieu: { x: -380, z: -420, angle: 1.5708 }, lacet: 1.5708, allure: 'course' },
    { nom: 'chartrons', lieu: { x: -20, z: -900, angle: 2.9 }, lacet: 2.9, allure: 'marche' },
    { nom: 'pont-de-pierre', lieu: { x: 350, z: 482.6, angle: 2.317 }, lacet: 2.317, allure: 'course' },
    { nom: 'saint-michel', lieu: { x: 180, z: 560, angle: 0.75 }, lacet: 0.75, allure: 'marche' },
    { nom: 'saint-andre', lieu: { x: -500, z: 440, angle: -1.6 }, lacet: -1.6, allure: 'marche' },
    { nom: 'la-bastide', lieu: { x: 740, z: 170, angle: -1.7 }, lacet: -1.7, allure: 'marche' },
    { nom: 'recul-maximal', lieu: { x: 30, z: 0, angle: -1.5708 }, lacet: -1.5708, recul: true },
], nantes: [
    { nom: 'place-du-commerce', lieu: { x: -8, z: -14, angle: 0.6 }, lacet: 0.6, allure: 'marche' },
    { nom: 'pont-de-la-bourse', lieu: { x: 3, z: 16, angle: 0.35 }, lacet: 0.35, allure: 'marche' },
    { nom: 'bras-et-ile', lieu: { x: 235, z: -112, angle: -1.1 }, lacet: -1.1, allure: 'marche' },
    { nom: 'quai-de-la-fosse', lieu: { x: -420, z: 335, angle: -0.8 }, lacet: -0.8, allure: 'course' },
    { nom: 'gare-de-la-bourse', lieu: { x: -206, z: 186, angle: 0.95 }, lacet: 0.95, allure: 'marche' },
    { nom: 'salorges', lieu: { x: -1150, z: 790, angle: -0.7 }, lacet: -0.7, allure: 'marche' },
    { nom: 'graslin', lieu: { x: -347, z: 2, angle: 1.6 }, lacet: 1.6, allure: 'marche' },
    { nom: 'chateau', lieu: { x: 560, z: -205, angle: 2.0 }, lacet: 2.0, allure: 'marche' },
    { nom: 'recul-maximal', lieu: { x: -8, z: -14, angle: 0.6 }, lacet: 0.6, recul: true },
], 'la-rochelle': [
    { nom: 'quai-duperre', lieu: { x: 20, z: 36, angle: 0.1 }, lacet: 0.1, allure: 'marche' },
    { nom: 'havre', lieu: { x: 120, z: 0, angle: -0.4 }, lacet: -0.4, allure: 'marche' },
    { nom: 'cours-richard', lieu: { x: -28, z: 180, angle: 0.25 }, lacet: 0.25, allure: 'marche' },
    { nom: 'bassin-a-flot', lieu: { x: 150, z: 170, angle: 1.2 }, lacet: 1.2, allure: 'marche' },
    { nom: 'ecluse', lieu: { x: 146, z: 210, angle: 3 }, lacet: 3, allure: 'marche' },
    { nom: 'chantier', lieu: { x: -150, z: 360, angle: -1 }, lacet: -1, allure: 'course' },
    { nom: 'recul-maximal', lieu: { x: 20, z: 36, angle: 0.1 }, lacet: 0.1, recul: true },
], paris: [
    { nom: 'pont-neuf', lieu: { x: -560, z: -418, angle: 1.15 }, lacet: 1.15, allure: 'marche' },
    { nom: 'horloge', lieu: { x: -190, z: -322, angle: 1.95 }, lacet: 1.95, allure: 'marche' },
    { nom: 'parvis', lieu: { x: -78, z: -26, angle: 1.3 }, lacet: 1.3, allure: 'marche' },
    { nom: 'hotel-de-ville', lieu: { x: 172, z: -352, angle: 1.3 }, lacet: 1.3, allure: 'marche' },
    { nom: 'chatelet', lieu: { x: -108, z: -462, angle: 2.6 }, lacet: 2.6, allure: 'marche' },
    { nom: 'tuileries', lieu: { x: -1388, z: -866, angle: -0.9 }, lacet: -0.9, allure: 'course' },
    { nom: 'champ-de-mars', lieu: { x: -4050, z: -688, angle: 0.75 }, lacet: 0.75, allure: 'course' },
    { nom: 'recul-maximal', lieu: { x: -560, z: -418, angle: 1.15 }, lacet: 1.15, recul: true },
] };
const ETAPES = PARCOURS[o.scene];
if (!ETAPES) {
    console.error(`scène sans parcours : ${o.scene} (connues : ${Object.keys(PARCOURS).join(', ')})`);
    await terminer(1);
}
/** Attend la fin du chargement d'un quartier (écran de chargement du quartier fermé), 60 s au plus. */
const quartierCharge = async () => {
    for (let i = 0; i < 120 && (await evaluer(`!!${jeu}.quartierAttendu`)); i += 1) await dormir(500);
};
// Préchauffage : un premier passage par chaque lieu charge le détail de tous les quartiers traversés ; le passage
// mesuré trouve ainsi le même décor à chaque fois (sinon, les mesures dépendent de ce qui a fini de se charger)
for (const e of ETAPES.filter((x) => x.lieu && (!o.etapes || o.etapes.split(',').includes(x.nom)))) {
    await evaluer(`(${jeu}.monde.teleporter(${JSON.stringify(e.lieu)}), 1)`);
    await dormir(1000);
    await quartierCharge();
}
await dormir(3000);

const resultats = [];
for (const e of ETAPES.filter((x) => !o.etapes || o.etapes.split(',').includes(x.nom))) {
    await avancer(null);
    if (e.ferry) {
        await evaluer(`(async () => {
            const f = await import('/src/logique/ferry.js');
            const plan = (await import('/src/scenes/${o.scene}/plan.json')).default;
            const ferry = f.lireFerry(plan);
            ${jeu}.monde.teleporter(ferry.embarcaderes[0].arrivee);
            await new Promise((r) => setTimeout(r, 4000));
            const tr = f.traversee(ferry, ferry.embarcaderes[0].id);
            ${jeu}.traversee = tr; ${jeu}.monde.traverser(tr, () => {});
            return 1;
        })()`);
        await camera({ lacet: 0, tangage: 0.3, distance: 10 });
        await dormir(1500);
    } else {
        await evaluer(`(${jeu}.monde.passerTraversee(), 1)`); // descendu du ferry de l'étape précédente
        await evaluer(`(${jeu}.monde.teleporter(${JSON.stringify(e.lieu)}), 1)`);
        await camera({ lacet: e.lacet ?? 0, tangage: Number(o.tangage), distance: e.recul ? 99 : Number(o.distance) });
        await dormir(1000);
        await quartierCharge();
        await dormir(3000);
        if (e.recul) await camera({ distance: await evaluer(`${jeu}.monde.reculMax`), tangage: 0.5 });
        await avancer(e.allure ?? null);
    }
    await evaluer(`(${jeu}.monde.perf.reprendre(), 1)`);
    await dormir(+o.mesure * 1000);
    const r = await evaluer(`JSON.stringify(${jeu}.monde.perf.releve())`);
    await capture(e.nom);
    // Même lieu, caméra presque à l'horizontale : le ciel et le lointain (captures seulement, hors mesure)
    if (!e.recul) {
        await camera({ tangage: 0.08 });
        await dormir(800);
        await capture(`${e.nom}-horizon`);
    }
    const releve = JSON.parse(r);
    resultats.push({ etape: e.nom, ...releve });
    console.error(`${e.nom} : ${releve.ips?.toFixed(1)} i/s, 1 % lent ${releve.lent1?.toFixed(1)} ms, ${releve.appels} appels, `
        + `${Math.round(releve.triangles / 1000)} k triangles, textures ${(releve.textures / 1048576).toFixed(1)} Mo, `
        + `processeur ${releve.cpu?.toFixed(1)} ms, carte ${releve.gpu?.toFixed(1) ?? '–'} ms (${releve.cran})`);
}
await avancer(null);
console.log(JSON.stringify({ parametres, largeur: +o.largeur, hauteur: +o.hauteur, densite: +o.densite, resultats }, null, 1));
await terminer(0);
