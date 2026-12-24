/*
 * Portraits des personnages (tutoriel, #581) : un buste par apparence de src/logique/voyage.js (APPARENCES), rendu depuis
 * le modèle 3D du jeu → public/images/portraits/<apparence>.webp (288 × 288, fond transparent). À relancer quand une apparence
 * ou un modèle change ; il faut les modèles de ressources/ (README) et Google Chrome.
 *
 *   node outils/portraits/portraits.mjs [port, 5199 par défaut]
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const racine = fileURLToPath(new URL('../../', import.meta.url));
const sortie = path.join(racine, 'public/images/portraits');
const port = Number(process.argv[2] ?? 5199);
mkdirSync(sortie, { recursive: true });

const serveur = await createServer({ root: racine, configFile: false, server: { port, strictPort: true }, logLevel: 'warn' });
await serveur.listen();
const profil = mkdtempSync(path.join(tmpdir(), 'portraits-'));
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

try {
    const page = (await envoyer('Target.getTargets')).result.targetInfos.find((t) => t.type === 'page');
    sessionId = (await envoyer('Target.attachToTarget', { targetId: page.targetId, flatten: true })).result.sessionId;
    await envoyer('Page.navigate', { url: `http://localhost:${port}/outils/portraits/index.html` });
    for (let i = 0; i < 120 && !(await evaluer('window.pret === true')); i += 1) await new Promise((r) => { setTimeout(r, 500); });
    for (const nom of await evaluer('window.apparences')) {
        const image = Buffer.from((await evaluer(`window.portrait(${JSON.stringify(nom)})`)).split(',')[1], 'base64');
        writeFileSync(path.join(sortie, `${nom}.webp`), image);
        console.log(`${nom}.webp : ${image.length} octets`);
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
