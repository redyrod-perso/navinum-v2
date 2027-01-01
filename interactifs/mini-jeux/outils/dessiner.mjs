/*
 * Images d'un mini-jeu pour le portail (logo, fiche, scène), dessinées par le jeu lui-même dans un vrai navigateur. Employé par
 * `outils/images.mjs` de chaque interactif ; demande Playwright (`npm ci` dans tests/parties) et Chrome.
 */
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const paquet = fileURLToPath(new URL('..', import.meta.url));

/**
 * Écrit dans `dossier` les images que rend `dessiner()` : { chemin: canvas en adresse `data:` }. `dessiner` s'exécute dans la page : il importe
 * les modules du paquet (`/src/…`) et dispose de `agrandir(toile, fois, [x, y, largeur, hauteur])`.
 */
export async function dessinerImages(dossier, dessiner) {
    const { chromium } = createRequire(`${paquet}../../tests/parties/`)('playwright');
    const serveur = createServer((q, r) => {
        const chemin = new URL(q.url, 'http://x').pathname;
        const js = /^\/src\/[a-z/-]+\.js$/.test(chemin);
        r.setHeader('content-type', js ? 'text/javascript' : 'text/html; charset=utf-8');
        r.end(js ? readFileSync(`${paquet}${chemin}`) : '<!doctype html><title>images</title>');
    }).listen(0, '127.0.0.1');
    await new Promise((pret) => { serveur.once('listening', pret); });
    const navigateur = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome' });
    try {
        const page = await navigateur.newPage();
        await page.goto(`http://127.0.0.1:${serveur.address().port}/`);
        await page.evaluate(() => {
            window.agrandir = (source, k, [x, y, l, h] = [0, 0, source.width, source.height]) => {
                const c = Object.assign(document.createElement('canvas'), { width: l * k, height: h * k });
                const g = c.getContext('2d');
                g.imageSmoothingEnabled = false;
                g.drawImage(source, x, y, l, h, 0, 0, l * k, h * k);
                return c.toDataURL('image/webp', 1);
            };
        });
        const images = await page.evaluate(dessiner);
        for (const [nom, donnees] of Object.entries(images)) {
            mkdirSync(dirname(`${dossier}/${nom}`), { recursive: true });
            writeFileSync(`${dossier}/${nom}`, Buffer.from(donnees.split(',')[1], 'base64'));
        }
        console.log(Object.keys(images).join('\n'));
    } finally {
        await navigateur.close();
        serveur.close();
    }
}
