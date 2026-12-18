// Parties automatiques à 2 joueurs (#456) : lancées à la demande par bin/parties-test, jamais en CI.
import { defineConfig } from '@playwright/test';
import { verifierAdresses } from './lib/adresses.js';

verifierAdresses(); // refuse toute adresse qui n'est ni locale ni de test

export default defineConfig({
    testDir: './specs',
    outputDir: './resultats/traces',
    timeout: 180_000,
    expect: { timeout: 10_000 }, // un écran « en attente » plus de 10 s : échec
    fullyParallel: false,
    workers: 1, // un seul serveur d'essai : les parties se jouent l'une après l'autre
    retries: 0,
    reporter: [['list'], ['./lib/rapport.js']],
    use: {
        // Chrome du système (aucun téléchargement à l'exécution) ; NAVINUM_CHROME pour un autre exécutable
        ...(process.env.NAVINUM_CHROME ? { launchOptions: { executablePath: process.env.NAVINUM_CHROME } } : { channel: 'chrome' }),
        screenshot: 'only-on-failure',
        trace: 'retain-on-failure',
    },
});
