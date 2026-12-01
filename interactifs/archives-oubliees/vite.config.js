import { defineConfig } from 'vite';

// Build dans le dossier hébergé par Navinum (public/interactifs/<id du manifeste>, servi sur le sous-domaine des
// interactifs) ; chemins relatifs à la page. La librairie @navinum/api, le thème et /config.js ne sont PAS embarqués :
// Navinum les sert (/build, /theme, /config.js), toujours dans leur dernière version.
export default defineConfig({
    base: './',
    build: {
        outDir: '../../public/interactifs/2c8cd72a-9b69-4b47-a1aa-27bd0aaaba65',
        emptyOutDir: true,
        assetsDir: 'assets',
        // Pas de polyfill modulepreload : il utilise fetch, or un interactif ne parle à Navinum que par la librairie
        modulePreload: { polyfill: false },
        // Phaser isolé dans un seul fichier assets/vendor-phaser-<hash>.js (règle du kit : le garde-fou de la CI
        // l'ignore, le code du jeu reste vérifié ; son nom ne change pas tant que la version de Phaser ne change pas)
        chunkSizeWarningLimit: 2000,
        rollupOptions: {
            output: {
                manualChunks(id) {
                    if (id.includes('/node_modules/phaser/')) return 'vendor-phaser';
                },
            },
        },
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
