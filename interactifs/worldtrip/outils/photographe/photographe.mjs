/*
 * Captures du photographe de 1880, de sa chambre en bois et de ses gestes (#654), rendues par le moteur du jeu. Il faut les
 * modèles de ressources/ (outils/blender/photographe.py, et ceux de costumes1880.py pour `ensemble`) et Google Chrome.
 *
 *   node outils/photographe/photographe.mjs [dossier de sortie, /tmp/photographe-1880 par défaut] [vues…]
 *
 * Vues : `homme` (en pied, de dos, de près), `materiel` (la chambre et chaque pièce), `gestes` (les cinq gestes, ordinateur et
 * téléphone), `planche` (chaque geste image par image, petit), `ensemble` (avec le groupe).
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const racine = fileURLToPath(new URL('../../', import.meta.url));
const [sortie = path.join(tmpdir(), 'photographe-1880'), ...vues] = process.argv.slice(2);
const port = 5197;
mkdirSync(sortie, { recursive: true });

const serveur = await createServer({ root: racine, configFile: false, server: { port, strictPort: true, fs: { strict: false } }, logLevel: 'warn' });
await serveur.listen();
const profil = mkdtempSync(path.join(tmpdir(), 'photographe-'));
const chrome = spawn('google-chrome', ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profil}`, '--no-first-run',
    '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
const arrete = new Promise((r) => { chrome.on('exit', r); });
const attentes = new Map();
let n = 0;
let recu = '';
chrome.stdio[4].on('data', (morceau) => {
    recu += morceau;
    for (let fin = recu.indexOf('\0'); fin >= 0; fin = recu.indexOf('\0')) {
        const message = JSON.parse(recu.slice(0, fin));
        recu = recu.slice(fin + 1);
        attentes.get(message.id)?.(message);
        attentes.delete(message.id);
    }
});
let sessionId;
const envoyer = (method, params = {}) => new Promise((r) => {
    n += 1;
    attentes.set(n, r);
    chrome.stdio[3].write(`${JSON.stringify({ id: n, method, params, sessionId })}\0`);
});
const evaluer = async (expression) => {
    const { result } = await envoyer('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result?.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? 'erreur dans la page');
    return result?.result?.value;
};

const voulue = (vue) => !vues.length || vues.includes(vue);
const montrer = (etat) => evaluer(`window.montrer(${JSON.stringify(etat)})`);
const capturer = async (nom, cadre, largeur = 1280, hauteur = 720) => {
    const image = await evaluer(`window.photographier(${JSON.stringify({ cadre, largeur, hauteur })})`);
    writeFileSync(path.join(sortie, `${nom}.jpg`), Buffer.from(image.split(',')[1], 'base64'));
    console.log(`${nom}.jpg`);
};
const FORMATS = { ordinateur: [1280, 720], paysage: [812, 375], portrait: [375, 812] };
/** Cadres des gestes : ceux des images validées par le porteur (#652) ; `portrait` : le même geste sur un téléphone tenu droit. */
const CADRES = {
    voile: { instant: 3.4, large: { oeil: [-2.5, 1.55, -2.1], cible: [0, 1.05, -0.25], angle: 0.5 }, portrait: { oeil: [-2.0, 1.5, -2.35], cible: [0, 1.0, -0.35], angle: 0.9 } },
    mise_au_point: { instant: 2, large: { oeil: [-0.3, 1.44, -0.6], cible: [-0.045, 1.3, -0.14], angle: 0.6 }, portrait: { oeil: [-0.2, 1.46, -0.62], cible: [-0.04, 1.31, -0.16], angle: 1.1 } },
    bouchon: { instant: 1.5, large: { oeil: [-0.75, 1.52, 1.2], cible: [0.12, 1.36, 0.22], angle: 0.5 }, portrait: { oeil: [-0.55, 1.5, 1.5], cible: [0.12, 1.38, 0.22], angle: 0.85 } },
    chassis: { instant: 3.6, large: { oeil: [-1.15, 1.62, -0.95], cible: [0, 1.5, -0.3], angle: 0.62 }, portrait: { oeil: [-1.15, 1.62, -1.1], cible: [0, 1.45, -0.34], angle: 1.0 } },
    pose: { instant: 2.4, large: { oeil: [-1.25, 1.42, 2.8], cible: [0.35, 1.27, 0.19], angle: 0.42 }, portrait: { oeil: [-0.75, 1.45, 3.05], cible: [0.36, 1.2, 0.19], angle: 0.72 } },
};

try {
    const page = (await envoyer('Target.getTargets')).result.targetInfos.find((t) => t.type === 'page');
    sessionId = (await envoyer('Target.attachToTarget', { targetId: page.targetId, flatten: true })).result.sessionId;
    await envoyer('Page.navigate', { url: `http://localhost:${port}/outils/photographe/index.html` });
    for (let i = 0; i < 120 && !(await evaluer('window.pret === true')); i += 1) await new Promise((r) => { setTimeout(r, 250); });
    if (voulue('gestes')) {
        for (const [geste, { instant, large, portrait }] of Object.entries(CADRES)) {
            await montrer({ geste, instant, groupe: true });
            for (const [nom, taille] of Object.entries(FORMATS)) await capturer(`geste-${geste}-${nom}`, nom === 'portrait' ? portrait : large, ...taille);
        }
    }
    if (voulue('ensemble')) {
        await montrer({ geste: 'chassis', instant: 4.2 });
        await capturer('geste-chassis-main', { oeil: [-0.7, 1.95, 0.5], cible: [0, 1.72, -0.25], angle: 0.6 });
        await capturer('geste-chassis-dos', { oeil: [0.9, 1.7, -1.0], cible: [0, 1.6, -0.25], angle: 0.7 });
        await montrer({ geste: 'pose', instant: 2.4, groupe: true });
        await capturer('ensemble', { oeil: [-3.3, 2.0, -2.1], cible: [0, 0.95, 2], angle: 0.62 });
        await capturer('ensemble-profil', { oeil: [-8.5, 1.4, 2], cible: [0, 0.95, 2], angle: 0.4 });
    }
    if (voulue('homme')) {
        const pieces = ['chambre', 'molette', 'bouchon', 'chassis', 'tirette', 'loupe', 'voile', 'depoli'];
        await montrer({ geste: 'pose', instant: 5, cacher: pieces });
        const [x, , z] = await evaluer('window.gestes.pose.place');
        for (const [nom, dx, dz] of [['face', -0.6, 4.4], ['profil', -4.4, 0.4], ['dos', 1.4, -4.2]]) {
            await capturer(`homme-${nom}`, { oeil: [x + dx, 1.3, z + dz], cible: [x, 0.92, z], angle: 0.46 }, 720, 1000);
        }
        await capturer('homme-visage', { oeil: [x - 0.35, 1.68, z + 1.5], cible: [x, 1.62, z], angle: 0.32 }, 900, 900);
    }
    if (voulue('materiel')) {
        await montrer({ geste: 'chassis', instant: 0, cacher: ['corps', 'personnage', 'voile', 'chassis', 'tirette', ...await evaluer('window.matieresHomme')] });
        await capturer('materiel-chambre-avant', { oeil: [-1.4, 1.75, 1.9], cible: [0, 0.95, 0], angle: 0.72 }, 1000, 1000);
        await capturer('materiel-chambre-arriere', { oeil: [-0.75, 1.62, -0.95], cible: [0, 1.33, 0], angle: 0.6 });
        await capturer('materiel-objectif', { oeil: [-0.45, 1.5, 0.85], cible: [0, 1.34, 0.25], angle: 0.5 });
        await montrer({ geste: 'chassis', instant: 3.4, cacher: ['voile', ...await evaluer('window.matieresHomme')] });
        await capturer('materiel-chassis-tirette', { oeil: [-0.8, 1.7, -1.1], cible: [0, 1.45, -0.1], angle: 0.72 });
        await montrer({ geste: 'mise_au_point', instant: 0, cacher: ['voile', ...await evaluer('window.matieresHomme')] });
        await capturer('materiel-loupe-molette', { oeil: [-0.42, 1.5, -0.62], cible: [-0.05, 1.3, -0.12], angle: 0.62 });
        await montrer({ geste: 'chassis', instant: 0, cacher: ['chassis', 'tirette', ...await evaluer('window.matieresHomme')] });
        await capturer('materiel-voile', { oeil: [-1.1, 1.75, 1.2], cible: [0, 1.3, 0], angle: 0.62 });
    }
    if (voulue('planche')) {
        for (const [geste, { large }] of Object.entries(CADRES)) {
            const { duree } = await evaluer(`window.gestes.${geste}`);
            for (let i = 0; i < 8; i += 1) {
                await montrer({ geste, instant: (duree * i) / 7 });
                await capturer(`planche-${geste}-${i}`, large, 480, 270);
            }
        }
    }
} finally {
    sessionId = undefined;
    envoyer('Browser.close');
    const force = setTimeout(() => chrome.kill('SIGKILL'), 4000);
    await arrete;
    clearTimeout(force);
    rmSync(profil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    await serveur.close();
}
