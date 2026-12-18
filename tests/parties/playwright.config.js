// Parties automatiques à 2 joueurs (#456) : lancées à la demande par bin/parties-test, jamais en CI.
import { defineConfig } from '@playwright/test';
import { verifierAdresses } from './lib/adresses.js';

verifierAdresses(); // refuse toute adresse qui n'est ni locale ni de test

export default defineConfig({
    testDir: './specs',
    // Un dossier par lancement : relancer n'efface pas les traces d'un échec intermittent
    // (heure fixée une fois dans l'environnement : les processus de test relisent cette configuration)
    outputDir: `./resultats/traces/${(process.env.NAVINUM_LANCEMENT ??= new Date().toISOString().slice(0, 16).replace(/[-:T]/g, ''))}`,
    timeout: 180_000,
    expect: { timeout: 10_000 }, // un écran « en attente » plus de 10 s : échec
    fullyParallel: false,
    workers: 1, // un seul serveur d'essai : les parties se jouent l'une après l'autre
    retries: 0,
    reporter: [['list'], ['./lib/rapport.js']],
    use: {
        // Chrome du système (aucun téléchargement à l'exécution) ; NAVINUM_CHROME pour un autre exécutable
        ...(process.env.NAVINUM_CHROME ? {} : { channel: 'chrome' }),
        // WebGL sans carte graphique (rendu logiciel SwiftShader) : jeux en 3D (WorldTrip)
        launchOptions: {
            ...(process.env.NAVINUM_CHROME ? { executablePath: process.env.NAVINUM_CHROME } : {}),
            args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
        },
        // Une action (clic, saisie) qui n'aboutit pas échoue vite, au lieu d'attendre la fin de la partie
        actionTimeout: 15_000,
        screenshot: 'only-on-failure',
        trace: 'retain-on-failure',
    },
});
