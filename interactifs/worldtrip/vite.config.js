import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

/** Ambiances de lumière de Bordeaux : une ville prend là celles qui sont les mêmes chez elle (src/scenes/index.js). */
const { ambiances: AMBIANCES } = JSON.parse(readFileSync(new URL('./src/scenes/bordeaux/plan.json', import.meta.url), 'utf8'));
/**
 * Plaques de rue : chaque nom écrit une seule fois (27 Ko de moins, #697), avec ses 0 à 2 directions (#809) dans le même nombre :
 * rang × 1369 + (première + 1) × 37 + (seconde + 1), en dizaines de degrés ; relues par lirePlaques(), src/logique/carte.js.
 */
function plaquesCourtes({ plaques }) {
    const noms = [...new Set(plaques.flatMap((p) => p.noms))];
    return { noms, plaques: plaques.map((p) => [p.x, p.z, ...p.noms.map((n, i) => {
        const [a = -10, b = -10] = p.vers?.[i] ?? [];
        return noms.indexOf(n) * 1369 + (a / 10 + 1) * 37 + b / 10 + 1;
    })]) };
}
/**
 * `description` en tête des plans, des plaques et des lueurs : notice pour qui les modifie, que le jeu ne lit pas ; pas dans le navigateur. Ni les
 * ambiances répétées d'une ville à l'autre.
 */
const sansNotice = {
    name: 'worldtrip-sans-notice',
    enforce: 'pre',
    transform(code, id) {
        if (!/\/src\/scenes\/[^/]+\/(plan|plaques|lueurs)\.json$/.test(id)) return null;
        const { description, ...reste } = JSON.parse(code);
        if (reste.ambiances && !/\/bordeaux\/plan\.json$/.test(id)) {
            reste.ambiances = Object.fromEntries(Object.entries(reste.ambiances)
                .filter(([nom, a]) => JSON.stringify(a) !== JSON.stringify(AMBIANCES[nom])));
        }
        return { code: JSON.stringify(reste.plaques ? plaquesCourtes(reste) : reste), map: null };
    },
};

// Build dans le dossier hébergé par Navinum (public/interactifs/<id du manifeste>, servi sur le sous-domaine des
// interactifs) ; chemins relatifs à la page. La librairie @navinum/api, le thème et /config.js ne sont PAS embarqués :
// Navinum les sert (/build, /theme, /config.js), toujours dans leur dernière version.
export default defineConfig({
    base: './',
    plugins: [sansNotice],
    build: {
        outDir: '../../public/interactifs/321b5d33-b5da-446b-9b93-089f113df25a',
        emptyOutDir: true,
        assetsDir: 'assets',
        // Pas de polyfill modulepreload : il utilise fetch, or un interactif ne parle à Navinum que par la librairie
        modulePreload: { polyfill: false },
        // Un son reste un fichier, même petit : la CSP des interactifs refuse les médias en data:
        assetsInlineLimit: (fichier) => (fichier.endsWith('.mp3') ? false : undefined),
        // Moteur 3D isolé dans un seul fichier, assets/vendor-babylon-<hash>.js (kit : « Babylon.js pour la 3D »)
        rollupOptions: {
            // Deux pages : le jeu, et l'aperçu du tutoriel ouvert par l'admin (#580, x-navinum.apercu du manifeste) ; à côté de
            // index.html pour que les images livrées aient le même chemin dans les deux
            input: { jeu: 'index.html', apercu: 'apercu.html' },
            output: {
                manualChunks(id) {
                    if (id.includes('/node_modules/@babylonjs/')) return 'vendor-babylon';
                    // L'aide de Vite aux import() ne doit pas tomber dans le moteur : la page le chargerait d'emblée
                    if (id.includes('vite/preload-helper')) return 'chargement';
                },
            },
        },
        chunkSizeWarningLimit: 3500, // Ko : Babylon.js dépasse l'avertissement de Vite, son plafond est vérifié par la CI
    },
    server: {
        // `npm run dev` : la librairie, le thème et la configuration viennent du Navinum local
        proxy: {
            '/build': 'http://interactif.localhost:8002',
            '/theme': 'http://interactif.localhost:8002',
            '/config.js': 'http://interactif.localhost:8002',
        },
    },
});
