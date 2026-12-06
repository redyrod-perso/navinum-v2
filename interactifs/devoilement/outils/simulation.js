/*
 * Parties simulées sans écran (#334) : le moteur et le cerveau du bot, en Node, image par image comme dans le
 * navigateur. Sert aux tests (`npm test`) et au tournoi (`npm run tournoi`).
 */
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { VITESSES, classement, creerNiveau, enTrace, pas, pourcentageDe } from '../src/logique/moteur.js';
import { normaliserNiveaux } from '../src/logique/niveaux.js';
import { creerBot, decider } from '../src/logique/bot.js';

/** Niveaux par défaut du jeu (ceux du manifeste, réglés dans l'admin par défaut). */
export function niveauxParDefaut() {
    const manifeste = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url), 'utf8'));
    return normaliserNiveaux(manifeste.configSchema.properties.niveaux.default);
}

/**
 * Une manche entre bots (et mineurs immobiles) : un mineur par entrée de `bots`, un niveau de bot ou null (immobile sur
 * son départ, un décor : il ne peut pas être éliminé).
 * @param {Object} niveau - niveau normalisé
 * @param {{bots: Array<string|null>, graine?: number, vies?: number, dureeMax?: number, image?: number,
 *          suivi?: Function}} options
 *        `image` : durée d'une image en secondes (1/60 par défaut) ; `dureeMax` : la manche s'arrête là si elle ne
 *        finit pas (niveau sans temps limite) ; `suivi(etat, directions)` : appelé à chaque image
 * @returns {{fin: string, duree: number, joueurs: Array<{bot: string|null, rang: number, pourcentage: number,
 *          viesPerdues: number, elimine: boolean, immobile: number, pas: number, exces: number,
 *          causes: Object<string, number>, attaques: number, touche: number}>}} `rang` : place au classement (surface) ;
 *          `attaques` : mèches allumées par lui sur les tracés des autres ; `touche` : mèches allumées sur le sien
 */
export function jouerPartie(niveau, options) {
    const { bots } = options;
    const graine = options.graine ?? 1;
    const image = options.image ?? 1 / 60;
    const dureeMax = options.dureeMax ?? 300;
    const etat = creerNiveau(niveau, { joueurs: bots.length, vies: options.vies ?? 3, graine });
    const cerveaux = bots.map((b, k) => (b ? creerBot(b, graine * 7919 + 13 + k * 104729) : null));
    const stats = bots.map(() => ({ immobile: 0, pas: 0, budget: 0, causes: {}, attaques: 0, touche: 0 }));
    etat.joueurs.forEach((j, k) => { if (!cerveaux[k]) j.vies = 99; });
    while (!etat.fini && etat.temps < dureeMax) {
        const avant = etat.joueurs.map((j) => ({ ...j.curseur }));
        const directions = etat.joueurs.map((j, k) => {
            if (!cerveaux[k]) return null;
            const direction = decider(cerveaux[k], etat, k, image);
            if (!direction && enTrace(j)) stats[k].immobile += image;
            if (direction) stats[k].budget += VITESSES.curseur * (j.effets.pinceau ? 1.6 : 1) * (j.effets.ralenti ? 0.5 : 1) * Math.min(image, 0.1);
            return direction;
        });
        for (const e of pas(etat, image, directions)) {
            if (e.type === 'vie-perdue') stats[e.joueur].causes[e.cause] = (stats[e.joueur].causes[e.cause] ?? 0) + 1;
            if (e.type === 'contact') {
                stats[e.par].attaques += 1;
                stats[e.joueur].touche += 1;
            }
        }
        etat.joueurs.forEach((j, k) => {
            // Un pas d'une case (pas un retour au départ après une vie perdue, ni un recalage après une capture)
            if (Math.abs(j.curseur.x - avant[k].x) + Math.abs(j.curseur.y - avant[k].y) === 1) stats[k].pas += 1;
        });
        options.suivi?.(etat, directions);
    }
    const rangs = classement(etat);
    return {
        fin: etat.fini ?? 'duree-max',
        duree: etat.temps,
        joueurs: etat.joueurs.map((j, k) => ({
            bot: bots[k],
            rang: rangs.find((c) => c.joueur === k).rang,
            pourcentage: pourcentageDe(etat, j),
            viesPerdues: j.viesPerdues,
            elimine: j.elimine,
            immobile: stats[k].immobile,
            pas: stats[k].pas,
            // Cases parcourues au-delà de ce que permet la vitesse du mineur (0 ou une fraction : jamais plus d'un pas)
            exces: stats[k].pas - stats[k].budget,
            causes: stats[k].causes,
            attaques: stats[k].attaques,
            touche: stats[k].touche,
        })),
    };
}

/**
 * Une manche jouée par un bot contre les ennemis : seul (`joueurs` = 1), ou dernier de `joueurs` mineurs, les autres
 * restant immobiles sur leur départ.
 * @param {Object} niveau - niveau normalisé
 * @param {{bot?: string, graine?: number, vies?: number, dureeMax?: number, image?: number, joueurs?: number,
 *          suivi?: Function}} [options] - voir `jouerPartie`
 * @returns {{reussi: boolean, fin: string, pourcentage: number, viesPerdues: number, immobile: number, duree: number,
 *          pas: number, exces: number, causes: Object<string, number>}}
 */
export function jouerManche(niveau, options = {}) {
    const joueurs = options.joueurs ?? 1;
    const bots = [...Array(joueurs - 1).fill(null), options.bot ?? 'facile'];
    const partie = jouerPartie(niveau, { ...options, bots });
    const { pourcentage, viesPerdues, immobile, pas: deplacements, exces, causes } = partie.joueurs[joueurs - 1];
    return { reussi: partie.fin === 'objectif', fin: partie.fin, pourcentage, viesPerdues, immobile, duree: partie.duree, pas: deplacements, exces, causes };
}

/**
 * Plusieurs manches jouées en parallèle, réparties sur les cœurs de la machine (tests, tournoi).
 * @param {Array<{rang: number, graine: number, bot?: string, joueurs?: number, bots?: Array<string|null>}>} travaux -
 *        `rang` : niveau par défaut (1 à 8) ; avec `bots`, une manche entre bots (`jouerPartie`), sinon `jouerManche`
 * @param {{image?: number, dureeMax?: number}} [options]
 * @returns {Promise<Object[]>} résultats, avec les champs du travail, dans l'ordre des travaux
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
    for (const travail of part) {
        const niveau = niveaux[travail.rang - 1];
        const resultat = travail.bots
            ? jouerPartie(niveau, { ...options, bots: travail.bots, graine: travail.graine })
            : jouerManche(niveau, { ...options, bot: travail.bot, graine: travail.graine, joueurs: travail.joueurs });
        parentPort.postMessage({ ...travail, ...resultat });
    }
}
