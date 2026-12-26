/*
 * Page d'essai « musée » (#672), à part du jeu. `npx vite --config outils/musee/vite.config.mjs` : page servie sur le port 8013 avec
 * les ressources de `ressources/` ; `npx vite build --config …` : page construite dans var/worldtrip-musee/page (voir publier.sh).
 */
import { createReadStream, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url));
const jeu = path.join(ici, '../..');
const depot = path.join(jeu, '../..');
/** Adresse → dossier : ressources lourdes du jeu et thème de Navinum. */
const DOSSIERS = { '/ressources/': path.join(jeu, 'ressources/'), '/theme/': path.join(depot, 'public/theme/') };
const TYPES = { '.css': 'text/css' };

export default {
    root: ici,
    base: './',
    publicDir: path.join(jeu, 'public'),
    server: { port: 8013, strictPort: true, fs: { allow: [jeu] }, hmr: false },
    plugins: [{
        name: 'ressources',
        configureServer(serveur) {
            serveur.middlewares.use((requete, reponse, suite) => {
                const chemin = decodeURIComponent(requete.url.split('?')[0]);
                const debut = Object.keys(DOSSIERS).find((d) => chemin.startsWith(d));
                const fichier = debut && path.join(DOSSIERS[debut], chemin.slice(debut.length));
                if (!fichier || !fichier.startsWith(DOSSIERS[debut]) || !existsSync(fichier)) return suite();
                reponse.setHeader('content-type', TYPES[path.extname(fichier)] ?? 'application/octet-stream');
                return createReadStream(fichier).pipe(reponse);
            });
        },
    }],
    build: {
        outDir: path.join(depot, 'var/worldtrip-musee/page'), emptyOutDir: true, target: 'esnext',
        modulePreload: { polyfill: false }, chunkSizeWarningLimit: 6000,
    },
};
