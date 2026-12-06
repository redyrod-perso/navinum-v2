/*
 * Parties simulées sans écran (#334) : le moteur et le cerveau du bot, en Node, image par image comme dans le
 * navigateur. Sert aux tests (`npm test`) et au tournoi (`npm run tournoi`).
 */
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { VITESSES, creerNiveau, enTrace, pas, pourcentageDe } from '../src/logique/moteur.js';
import { normaliserNiveaux } from '../src/logique/niveaux.js';
import { creerBot, decider } from '../src/logique/bot.js';

/** Niveaux par défaut du jeu (ceux du manifeste, réglés dans l'admin par défaut). */
export function niveauxParDefaut() {
    const manifeste = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url), 'utf8'));
    return normaliserNiveaux(manifeste.configSchema.properties.niveaux.default);
}

/**
 * Une manche jouée par un bot contre les ennemis : seul (`joueurs` = 1), ou dernier de `joueurs` mineurs, les autres
 * restant immobiles sur leur départ.
 * @param {Object} niveau - niveau normalisé
 * @param {{bot?: string, graine?: number, vies?: number, dureeMax?: number, image?: number, joueurs?: number,
 *          suivi?: Function}} [options]
 *        `image` : durée d'une image en secondes (1/60 par défaut) ; `dureeMax` : la manche s'arrête là si elle ne
 *        finit pas (niveau sans temps limite) ; `suivi(etat, direction)` : appelé à chaque image
 * @returns {{reussi: boolean, fin: string, pourcentage: number, viesPerdues: number, immobile: number, duree: number,
 *          pas: number, exces: number, causes: Object<string, number>}}
 */
export function jouerManche(niveau, options = {}) {
    const graine = options.graine ?? 1;
    const image = options.image ?? 1 / 60;
    const dureeMax = options.dureeMax ?? 300;
    const joueurs = options.joueurs ?? 1;
    const etat = creerNiveau(niveau, { joueurs, vies: options.vies ?? 3, graine });
    const bot = creerBot(options.bot ?? 'facile', graine * 7919 + 13);
    const rang = joueurs - 1;
    const j = etat.joueurs[rang];
    // Les mineurs immobiles ne sont qu'un décor (les gardiens les touchent) : ils ne doivent pas finir la manche
    for (const autre of etat.joueurs) if (autre !== j) autre.vies = 99;
    let immobile = 0;
    let deplacements = 0;
    let budget = 0; // cases que la vitesse du mineur permet de parcourir pendant les images où une direction est tenue
    const causes = {};
    while (!etat.fini && etat.temps < dureeMax) {
        const direction = decider(bot, etat, rang, image);
        if (!direction && enTrace(j)) immobile += image;
        const avant = { ...j.curseur };
        if (direction) budget += VITESSES.curseur * (j.effets.pinceau ? 1.6 : 1) * (j.effets.ralenti ? 0.5 : 1) * Math.min(image, 0.1);
        const directions = etat.joueurs.map((m) => (m === j ? direction : null));
        for (const e of pas(etat, image, directions)) if (e.type === 'vie-perdue' && e.joueur === rang) causes[e.cause] = (causes[e.cause] ?? 0) + 1;
        const bouge = Math.abs(j.curseur.x - avant.x) + Math.abs(j.curseur.y - avant.y);
        // Un pas d'une case (pas un retour au départ après une vie perdue, ni un recalage après une capture)
        if (bouge === 1) deplacements += 1;
        options.suivi?.(etat, direction);
    }
    return {
        reussi: etat.fini === 'objectif',
        fin: etat.fini ?? 'duree-max',
        pourcentage: pourcentageDe(etat, j),
        viesPerdues: j.viesPerdues,
        immobile,
        duree: etat.temps,
        pas: deplacements,
        // Cases parcourues au-delà de ce que permet la vitesse du mineur (0 ou une fraction de case : jamais plus d'un pas)
        exces: deplacements - budget,
        causes,
    };
}

/**
 * Plusieurs manches jouées en parallèle, réparties sur les cœurs de la machine (tests, tournoi).
 * @param {Array<{rang: number, bot: string, graine: number, joueurs?: number}>} travaux - `rang` : niveau par défaut (1 à 8)
 * @param {{image?: number, dureeMax?: number}} [options]
 * @returns {Promise<Object[]>} résultats de `jouerManche`, avec `rang`, `bot`, `graine`, dans l'ordre des travaux
 */
export async function jouerEnParallele(travaux, options = {}) {
    const resultats = new Array(travaux.length);
    const nbWorkers = Math.max(1, Math.min(availableParallelism() - 1, travaux.length));
    await Promise.all(Array.from({ length: nbWorkers }, (_, w) => new Promise((fini, echec) => {
        const part = travaux.map((t, k) => ({ ...t, k })).filter(({ k }) => k % nbWorkers === w);
        const worker = new Worker(new URL(import.meta.url), { workerData: { part, options } });
        worker.on('message', (r) => { resultats[r.k] = r; });
        worker.on('error', echec);
        worker.on('exit', fini);
    })));
    return resultats;
}

// Dans un worker de `jouerEnParallele` : jouer sa part des manches
if (!isMainThread && workerData?.part) {
    const niveaux = niveauxParDefaut();
    const { part, options } = workerData;
    for (const { k, rang, bot, graine, joueurs } of part) {
        parentPort.postMessage({ k, rang, bot, graine, joueurs, ...jouerManche(niveaux[rang - 1], { ...options, bot, graine, joueurs }) });
    }
}
