import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Build dans le dossier hébergé par Navinum (servi sur le sous-domaine des interactifs) ; chemins relatifs à la page.
// La librairie @navinum/api et le thème ne sont pas embarqués : ils sont servis par Navinum (/build, /theme).
export default defineConfig({
    plugins: [react()],
    base: './',
    build: {
        outDir: '../../public/interactifs/01a2240c-0aaa-7209-9a74-ca602ee32fd1',
        emptyOutDir: true,
        assetsDir: 'assets',
        // Pas de polyfill modulepreload (il utilise fetch) : un interactif ne parle à Navinum que par la librairie
        modulePreload: { polyfill: false },
        // Deux pages : le jeu, et son éditeur des zones ouvert par l'admin (#412, x-navinum.editeur du manifeste)
        rollupOptions: { input: { jeu: 'index.html', editeur: 'editeur/index.html' } },
    },
    server: {
        // En développement : la librairie et le thème viennent du Navinum local
        proxy: { '/build': 'http://interactif.localhost:8002', '/theme': 'http://interactif.localhost:8002' },
    },
});
