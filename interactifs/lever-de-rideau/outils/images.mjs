/*
 * Images du portail (logo, fiche, scène), dessinées par le jeu lui-même : à relancer si son dessin change.
 *   node outils/images.mjs      (dans interactifs/lever-de-rideau ; demande Playwright, `npm ci` dans tests/parties, et Chrome)
 */
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ici = fileURLToPath(new URL('..', import.meta.url));
const { chromium } = createRequire(`${ici}../../tests/parties/`)('playwright');
const serveur = createServer((q, r) => {
    const chemin = new URL(q.url, 'http://x').pathname;
    const js = /^\/src\/[a-z/-]+\.js$/.test(chemin);
    r.setHeader('content-type', js ? 'text/javascript' : 'text/html; charset=utf-8');
    r.end(js ? readFileSync(`${ici}../mini-jeux${chemin}`) : '<!doctype html><title>images</title>');
}).listen(0, '127.0.0.1');
await new Promise((pret) => { serveur.once('listening', pret); });
const navigateur = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome' });
try {
    const page = await navigateur.newPage();
    await page.goto(`http://127.0.0.1:${serveur.address().port}/`);
    const images = await page.evaluate(async () => {
        const [{ creerDessin, mesurerTerrain }, { creerImages }, { normaliser }, { creerPartie }, { creerEclats }, { creerVoyageur }] = await Promise.all([
            'lever-de-rideau/dessin', 'lever-de-rideau/images', 'lever-de-rideau/reglages', 'lever-de-rideau/regles', 'commun/dessin', 'commun/voyageur',
        ].map((m) => import(`/src/${m}.js`)));
        const agrandir = (source, k, [x, y, l, h] = [0, 0, source.width, source.height]) => {
            const c = Object.assign(document.createElement('canvas'), { width: l * k, height: h * k });
            const g = c.getContext('2d');
            g.imageSmoothingEnabled = false;
            g.drawImage(source, x, y, l, h, 0, 0, l * k, h * k);
            return c.toDataURL('image/webp', 1);
        };
        const reglages = normaliser();
        const scene = (largeur, hauteur, preparer) => {
            const c = Object.assign(document.createElement('canvas'), { width: largeur, height: hauteur });
            const terrain = mesurerTerrain(largeur, hauteur);
            const partie = creerPartie({ reglages, terrain, hasard: () => 0.5 });
            const dessin = creerDessin({ ctx: c.getContext('2d'), reglages, fournies: { decor: null, artistes: [], pieges: [] }, voyageur: creerVoyageur(), eclats: creerEclats(true), reduit: true });
            dessin.changerTerrain(terrain);
            preparer(partie, terrain);
            dessin.dessiner(partie, { debut: 0, fin: largeur });
            return c;
        };
        const tombe = (artiste, x, y, piege = null) => ({ artiste, piege, x, y, phase: 0 });
        const enJeu = (partie, { centre, sol, haut }) => {
            Object.assign(partie.joueur, { x: centre - 10, enMarche: 1, marche: 0.02 });
            Object.assign(partie.machiniste, { x: centre + 45, but: centre + 45 });
            partie.pris.splice(0, 4, 2, 1, 2, 0);
            partie.objets.push(tombe(0, centre - 10, sol - 34), tombe(1, centre + 38, haut + 62), tombe(null, centre + 62, sol - 22, 0));
        };
        const final = (partie) => {
            partie.pris.fill(partie.voulus);
            partie.final = { temps: 2.65, prets: 4, gagne: true, rideau: 0.86 };
        };
        const { objets } = creerImages();
        const jeu = scene(240, 180, enJeu);
        return {
            'logo.webp': agrandir(jeu, 5, [30, 20, 160, 160]),
            'fiche/affiche.webp': agrandir(scene(320, 180, final), 4),
            'fiche/panier.webp': agrandir(jeu, 5),
            'scene/sol.webp': agrandir(scene(320, 180, final), 3, [60, 60, 200, 86]),
            ...Object.fromEntries(['couronne', 'masque', 'eventail'].map((nom) => [`scene/${nom}.webp`, agrandir(objets[nom], 20)])),
        };
    });
    for (const dossier of ['fiche', 'scene']) mkdirSync(`${ici}public/${dossier}`, { recursive: true });
    for (const [nom, donnees] of Object.entries(images)) writeFileSync(`${ici}public/${nom}`, Buffer.from(donnees.split(',')[1], 'base64'));
    console.log(Object.keys(images).join('\n'));
} finally {
    await navigateur.close();
    serveur.close();
}
