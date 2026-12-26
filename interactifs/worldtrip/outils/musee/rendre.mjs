/*
 * Rendus de l'essai « musée » (#672) : images comparées, vidéos image par image et mesures, dans var/worldtrip-musee/.
 * La page doit être servie (npx vite --config outils/musee/vite.config.mjs). Un seul rendu à la fois : la carte graphique est partagée.
 *
 *   node outils/musee/rendre.mjs images [--vue bourse] [--serie actuel,musee,rasant] [--effets ombres,ssr] [--suffixe=-ssr]
 *   node outils/musee/rendre.mjs video --vue bourse --serie musee [--densite 2]     (24 s à 30 i/s, 1080p, H.264)
 *   node outils/musee/rendre.mjs mesures [--vue …] [--serie …] [--effets …]        (page en direct, 1080p, 5 s par cas)
 */
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const depot = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const { chromium } = await import(path.join(depot, 'tests/parties/node_modules/playwright/index.mjs'));
const { values: o, positionals: [tache = 'images'] } = parseArgs({
    allowPositionals: true,
    options: {
        url: { type: 'string', default: 'http://localhost:8013/' },
        sortie: { type: 'string', default: path.join(depot, 'var/worldtrip-musee') },
        vue: { type: 'string', default: 'bourse,quinconces' },
        serie: { type: 'string', default: 'actuel,musee,rasant' },
        effets: { type: 'string' },
        densite: { type: 'string' },
        plus: { type: 'string', default: '' }, // paramètres de la page en plus : '&brume=700,2600&cran=basse'
        angles: { type: 'string' },
        suffixe: { type: 'string', default: '' },
        ips: { type: 'string', default: '30' },
        carte: { type: 'string', default: 'nvidia' },
    },
});
const SERIES = {
    actuel: 'mode=actuel&lumiere=actuelle', musee: 'mode=musee&lumiere=actuelle',
    rasant: 'mode=musee&lumiere=rasante', 'actuel-rasant': 'mode=actuel&lumiere=rasante',
};
const env = { ...process.env, ...(o.carte === 'nvidia' ? { __NV_PRIME_RENDER_OFFLOAD: '1', __GLX_VENDOR_LIBRARY_NAME: 'nvidia', VK_LOADER_DRIVERS_SELECT: '*nvidia*' } : {}) };
const navigateur = await chromium.launch({
    executablePath: '/usr/bin/google-chrome', env,
    args: ['--ignore-gpu-blocklist', '--enable-gpu', ...(o.carte === 'nvidia' ? ['--use-angle=vulkan', '--enable-features=Vulkan'] : ['--use-angle=gl']), '--disable-gpu-vsync', '--disable-frame-rate-limit'],
});
const dossier = (nom) => { const d = path.join(o.sortie, nom); mkdirSync(d, { recursive: true }); return d; };

async function ouvrir(vue, serie, plus = '') {
    const page = await navigateur.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.addInitScript(() => performance.setResourceTimingBufferSize(5000)); // sinon le poids s'arrête à 250 fichiers
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.error(`[${m.type()}]`, m.text().slice(0, 500)); });
    page.on('pageerror', (e) => console.error('[page]', e.message));
    const densite = o.densite ?? (tache === 'mesures' ? '' : '2');
    await page.goto(`${o.url}?vue=${vue}&${SERIES[serie]}${o.effets === undefined ? '' : `&effets=${o.effets}`}${densite ? `&densite=${densite}` : ''}${plus}${o.plus}`);
    await page.waitForFunction(() => document.documentElement.dataset.pret, null, { timeout: 90000 });
    await page.waitForTimeout(2500); // détail des quartiers voisins, monuments lointains
    return page;
}

try {
    for (const vue of o.vue.split(',')) {
        for (const serie of o.serie.split(',')) {
            const debut = Date.now();
            const page = await ouvrir(vue, serie, tache === 'mesures' ? '&perf' : '');
            if (tache === 'images') {
                const angles = o.angles ? o.angles.split(',') : [...await page.evaluate((v) => window.musee.VUES[v].angles, vue), 'homme'];
                await page.evaluate(() => { window.pilote = window.musee.piloter(); });
                for (const angle of angles) {
                    const image = await page.evaluate((a) => {
                        const { etat, cadrer } = window.musee;
                        cadrer(a === 'homme' || a === 'pont');
                        if (a === 'pont') Object.assign(etat, { lacet: Math.atan2(506, 340), tangage: -0.06 }); // à pied, vers le pont de pierre
                        else if (a !== 'homme') etat.lacet = (Number(a) * Math.PI) / 180;
                        for (let i = 0; i < 12; i += 1) window.pilote.image(33, false);
                        return window.pilote.image(33);
                    }, angle);
                    await ffmpeg(['-i', '-', '-c', 'copy', '-y', path.join(dossier('images'), `${vue}-${angle}-${serie}${o.suffixe}.jpg`)], [image]);
                }
            } else if (tache === 'video') {
                await page.evaluate(() => { window.pilote = window.musee.piloter(); window.musee.cadrer(false); });
                const ips = Number(o.ips);
                const total = ips * await page.evaluate(() => window.musee.DUREE_TOUR);
                const images = (async function* () {
                    for (let i = 0; i < total; i += 1) {
                        yield page.evaluate(([part, ms, chauffe]) => {
                            window.musee.etat.lacet = 2 * Math.PI * part;
                            for (let k = 0; k < chauffe; k += 1) window.pilote.image(ms, false);
                            return window.pilote.image(ms);
                        }, [i / total, 1000 / ips, i ? 0 : 12]);
                    }
                }());
                await ffmpeg(['-f', 'image2pipe', '-framerate', String(ips), '-c:v', 'mjpeg', '-i', '-', '-vf', 'format=yuv420p',
                    '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-movflags', '+faststart', '-y', path.join(dossier('videos'), `${vue}-${serie}${o.suffixe}.mp4`)], images);
            } else {
                if (o.angles) await page.evaluate((a) => { Object.assign(window.musee.etat, { pause: true, lacet: (Number(a) * Math.PI) / 180 }); }, o.angles);
                await page.waitForTimeout(500);
                await page.evaluate(() => window.musee.mondes[window.musee.etat.mode].monde.perf.reprendre());
                await page.waitForTimeout(5000);
                const r = await page.evaluate(() => window.musee.mondes[window.musee.etat.mode].monde.perf.releve());
                const poids = await page.evaluate(() => performance.getEntriesByType('resource').filter((e) => e.name.includes('/ressources/') || e.name.includes('/modeles/'))
                    .reduce((s, e) => s + e.decodedBodySize, 0));
                const ligne = { vue, serie, cas: o.suffixe || 'defaut', densite: o.densite ?? '1', poids, vram: await memoireCarte(), ...r };
                appendFileSync(path.join(dossier('.'), 'mesures.jsonl'), `${JSON.stringify(ligne)}\n`);
                console.log(`${vue} ${serie} ${ligne.cas} : ${r.ips?.toFixed(1)} i/s, 1 % lent ${r.lent1?.toFixed(1)} ms, processeur ${r.cpu?.toFixed(1)} ms, carte ${r.gpu?.toFixed(1)} ms, `
                    + `${r.appels} appels, ${Math.round(r.triangles / 1000)} k triangles, textures ${(r.textures / 1048576).toFixed(0)} Mo, mémoire carte ${ligne.vram} Mo, chargé ${(poids / 1e6).toFixed(0)} Mo, ${r.rendu}`);
            }
            console.log(`${tache} ${vue} ${serie} : ${((Date.now() - debut) / 1000).toFixed(0)} s`);
            await page.close();
        }
    }
} finally {
    await navigateur.close();
}

/** Envoie les images (data:) à ffmpeg. */
async function ffmpeg(args, images) {
    const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', ...args], { stdio: ['pipe', 'inherit', 'inherit'] });
    const fin = new Promise((ok, non) => { p.on('exit', (c) => (c ? non(new Error(`ffmpeg ${c}`)) : ok())); });
    for await (const image of images) {
        const octets = Buffer.from(image.slice(image.indexOf(',') + 1), 'base64');
        if (!p.stdin.write(octets)) await new Promise((r) => { p.stdin.once('drain', r); });
    }
    p.stdin.end();
    await fin;
}
/** Mémoire de la carte graphique occupée (Mo), tout programme compris. */
async function memoireCarte() {
    return new Promise((ok) => {
        const p = spawn('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits']);
        let s = '';
        p.stdout.on('data', (d) => { s += d; });
        p.on('error', () => ok(null));
        p.on('close', () => ok(Number(s.trim()) || null));
    });
}
