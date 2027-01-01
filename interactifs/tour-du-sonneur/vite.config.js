import { defineConfig } from 'vite';

// Build dans le dossier hébergé par Navinum (public/interactifs/<id du manifeste>, servi sur le sous-domaine des
// interactifs) ; chemins relatifs à la page. La librairie @navinum/api, le thème et /config.js ne sont PAS embarqués :
// Navinum les sert (/build, /theme, /config.js), toujours dans leur dernière version.
export default defineConfig({
    base: './',
    build: {
        outDir: '../../public/interactifs/dac7d970-c870-4bad-8be6-35ef756c052a',
        emptyOutDir: true,
        assetsDir: 'assets',
        // Pas de polyfill modulepreload : il utilise fetch, or un interactif ne parle à Navinum que par la librairie
        modulePreload: { polyfill: false },
    },
    server: {
        fs: { allow: ['..'] },
        // `npm run dev` : la librairie, le thème et la configuration viennent du Navinum local
        proxy: {
            '/build': 'http://interactif.localhost:8002',
            '/theme': 'http://interactif.localhost:8002',
            '/config.js': 'http://interactif.localhost:8002',
        },
    },
});
