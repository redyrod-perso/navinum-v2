// Page d'essai (#883), à part du jeu : `npx vite build --config outils/essai-cathedrale/vite.config.mjs` → var/essai-cathedrale (hors Git)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url));
const jeu = path.resolve(ici, '../..');
const depot = path.resolve(jeu, '../..');
const sortie = path.join(depot, 'var/essai-cathedrale');
const manifeste = JSON.parse(fs.readFileSync(path.join(jeu, 'public/navinum.json'), 'utf8'));

/** Fichiers à côté de la page : modèles de l'essai, personnages et objets du jeu, thème et librairie de Navinum. */
function fichiers() {
    const liste = { 'modeles/objets.glb': path.join(jeu, 'public/modeles/objets.glb'), 'build/navinum-api.js': path.join(depot, 'public/build/navinum-api.js'), theme: path.join(depot, 'public/theme') };
    for (const f of fs.readdirSync(path.join(ici, 'modeles'))) liste[`essai/${f}`] = path.join(ici, 'modeles', f);
    for (const nom of ['personnage', 'homme', 'femme', 'femme1880', 'ancien', 'compagnon']) {
        const cle = `modeles/${nom}.glb`;
        const r = (function chercher(o) { // où que soient les ressources dans le manifeste
            if (!o || typeof o !== 'object') return null;
            if (o[cle]?.fichier) return o[cle];
            for (const v of Object.values(o)) { const t = chercher(v); if (t) return t; }
            return null;
        })(manifeste);
        liste[cle] = path.join(depot, 'public/ressources', manifeste.id, r.fichier);
    }
    return liste;
}

export default {
    root: ici,
    base: './',
    build: { outDir: sortie, emptyOutDir: true, modulePreload: { polyfill: false }, chunkSizeWarningLimit: 4000 },
    plugins: [{
        name: 'essai-fichiers',
        closeBundle() {
            for (const [nom, source] of Object.entries(fichiers())) fs.cpSync(source, path.join(sortie, nom), { recursive: true });
        },
    }],
};
