/*
 * Captures des costumes de 1880 de la photo souvenir (#653), rendues par le moteur du jeu avec la tête d'avatars du
 * catalogue. Il faut les modèles de ressources/ (outils/blender/costumes1880.py) et Google Chrome.
 *
 *   node outils/costumes/costumes.mjs [dossier de sortie, /tmp/costumes-1880 par défaut] [vues…]
 *
 * Vues : `visages` (les six avatars du catalogue, de près, dans les deux costumes), `formes` (chaque visage, chaque paire
 * d'yeux et chaque bouche), `coupes` (chaque coupe sous le canotier), `lou`, `groupe` (ordinateur et téléphone), `mains`.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const racine = fileURLToPath(new URL('../../', import.meta.url));
const [sortie = path.join(tmpdir(), 'costumes-1880'), ...vues] = process.argv.slice(2);
const port = 5198;
mkdirSync(sortie, { recursive: true });

const serveur = await createServer({ root: racine, configFile: false, server: { port, strictPort: true, fs: { strict: false } }, logLevel: 'warn' });
await serveur.listen();
const profil = mkdtempSync(path.join(tmpdir(), 'costumes-'));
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

const COSTUMES = ['costume', 'jupe'];
const MODELES = ['boussole', 'vague', 'etoile', 'soleil', 'feuille', 'couronne'];
const voulue = (vue) => !vues.length || vues.includes(vue);
const poser = (personnes) => evaluer(`window.poser(${JSON.stringify(personnes)})`);
const capturer = async (nom, cadre, largeur, hauteur) => {
    const image = await evaluer(`window.photographier(${JSON.stringify({ cadre, largeur, hauteur })})`);
    writeFileSync(path.join(sortie, `${nom}.jpg`), Buffer.from(image.split(',')[1], 'base64'));
    console.log(`${nom}.jpg`);
};
/** Rangée de bustes, tous dans la même image. */
const bustes = async (nom, personnes, ecart = 0.62) => {
    const milieu = (personnes.length - 1) / 2;
    const { yeux } = await evaluer(`window.costumes[${JSON.stringify(personnes[0].costume)}]`);
    await poser(personnes.map((p, i) => ({ ...p, x: (i - milieu) * ecart, angle: 0.15 - Math.atan(((i - milieu) * ecart) / 6) })));
    const hauteur = 460;
    await capturer(nom, { oeil: [0, yeux, 6], cible: [0, yeux - 0.03, 0], angle: 2 * Math.atan(0.27 / 6) }, Math.round((hauteur * ecart * personnes.length) / 0.54), hauteur);
};

try {
    const page = (await envoyer('Target.getTargets')).result.targetInfos.find((t) => t.type === 'page');
    sessionId = (await envoyer('Target.attachToTarget', { targetId: page.targetId, flatten: true })).result.sessionId;
    await envoyer('Page.navigate', { url: `http://localhost:${port}/outils/costumes/index.html` });
    for (let i = 0; i < 120 && !(await evaluer('window.pret === true')); i += 1) await new Promise((r) => { setTimeout(r, 500); });
    for (const costume of COSTUMES) {
        if (voulue('visages')) await bustes(`visages-${costume}`, MODELES.map((avatar) => ({ costume, avatar })));
        if (voulue('formes')) {
            const de = (cle, valeurs) => valeurs.map((v) => ({ costume, avatar: { [cle]: v, coupe: 'courts', bouche: cle === 'bouche' ? v : 'neutre' } }));
            await bustes(`formes-visage-${costume}`, de('visage', ['ovale', 'rond', 'carre', 'long']));
            await bustes(`formes-yeux-${costume}`, de('yeux', ['ronds', 'amande', 'rieurs', 'grands']));
            await bustes(`formes-bouche-${costume}`, de('bouche', ['sourire', 'rire', 'neutre', 'surprise']));
        }
        if (voulue('coupes')) {
            await bustes(`coupes-${costume}`, ['rase', 'courts', 'herisses', 'frange', 'mi-longs', 'longs', 'boucles', 'chignon'].map((coupe, i) => ({
                costume, avatar: { coupe, cheveux: ['noir', 'brun', 'chatain', 'roux', 'blond', 'platine', 'gris', 'bleu'][i] },
            })));
        }
    }
    if (voulue('lou')) await bustes('lou', [{ costume: 'casquette' }]);
    const groupes = {
        seul: [{ costume: 'costume', avatar: 'soleil', x: -0.3 }, { costume: 'casquette', x: 0.34, z: 0.12, angle: -0.08 }],
        equipe: [
            { costume: 'costume', avatar: 'boussole', x: -0.95, angle: 0.1 }, { costume: 'jupe', avatar: 'etoile', x: -0.28 },
            { costume: 'costume', avatar: 'vague', x: 0.38 }, { costume: 'jupe', avatar: 'feuille', x: 1.05, angle: -0.1 },
        ],
    };
    if (voulue('groupe')) {
        for (const [nom, personnes] of Object.entries(groupes)) {
            await poser(personnes);
            await capturer(`groupe-${nom}-ordinateur`, { oeil: [0, 1.25, 6], cible: [0, 0.95, 0], angle: 0.36 }, 1280, 720);
            await capturer(`groupe-${nom}-telephone-paysage`, { oeil: [0, 1.25, 6], cible: [0, 0.95, 0], angle: 0.36 }, 812, 375);
            await capturer(`groupe-${nom}-telephone-portrait`, { oeil: [0, 1.25, nom === 'seul' ? 6 : 12.5], cible: [0, 0.95, 0], angle: 0.5 }, 375, 812);
        }
    }
    if (voulue('mains')) {
        await poser([{ costume: 'costume', avatar: 'boussole', x: -0.35 }, { costume: 'jupe', avatar: 'feuille', x: 0.35 }]);
        await capturer('mains', { oeil: [0.2, 1, 3], cible: [0, 0.93, 0], angle: 0.32 }, 1280, 720);
        await capturer('mains-profil', { oeil: [3, 1.2, 2], cible: [0.3, 0.8, 0], angle: 0.5 }, 1000, 720);
        await capturer('dos', { oeil: [1.5, 1.4, -4], cible: [0, 0.8, 0], angle: 0.5 }, 1000, 720);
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
