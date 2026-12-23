// Parties automatiques à 2 joueurs (#456) : lancées à la demande par bin/parties-test, jamais en CI.
import { defineConfig } from '@playwright/test';
import { adresses } from './lib/adresses.js';

const { reel } = adresses(); // refuse toute adresse qui n'est ni locale ni de test (serveur réel : voir lib/adresses.js)

/** Parties sur les vraies étapes du portail (#449, `bin/parties-test --etapes` et `--ensemble`), sinon scripts par jeu. */
const etapes = process.env.NAVINUM_PARTIES === 'etapes';
if (reel && !etapes) throw new Error('Serveur réel : seulement les parties sur les vraies étapes (--etapes, --ensemble).');

export default defineConfig({
    testDir: etapes ? './etapes' : './specs',
    // Un dossier par lancement : relancer n'efface pas les traces d'un échec intermittent
    // (heure fixée une fois dans l'environnement : les processus de test relisent cette configuration)
    outputDir: `./resultats/traces/${(process.env.NAVINUM_LANCEMENT ??= new Date().toISOString().slice(0, 16).replace(/[-:T]/g, ''))}`,
    timeout: 180_000,
    expect: { timeout: 10_000 }, // un écran « en attente » plus de 10 s : échec
    // Un seul serveur d'essai : les parties se jouent l'une après l'autre, sauf avec --ensemble (toutes en même temps)
    fullyParallel: etapes,
    workers: etapes ? Number(process.env.NAVINUM_ENSEMBLE || 1) : 1,
    retries: 0,
    reporter: [['list'], ['./lib/rapport.js']],
    use: {
        // Chrome du système (aucun téléchargement à l'exécution) ; NAVINUM_CHROME pour un autre exécutable
        // (vraies étapes : chaque joueur a son navigateur, lib/navigateurs.js)
        ...(etapes ? {} : process.env.NAVINUM_CHROME ? { launchOptions: { executablePath: process.env.NAVINUM_CHROME } } : { channel: 'chrome' }),
        // Une action (clic, saisie) qui n'aboutit pas échoue vite, au lieu d'attendre la fin de la partie
        actionTimeout: 15_000,
        screenshot: 'only-on-failure',
        // Vraies étapes : pas de film ni de copie de la page dans la trace, 14 pages filmées satureraient le PC
        trace: etapes ? { mode: 'retain-on-failure', screenshots: false, snapshots: false } : 'retain-on-failure',
    },
});
