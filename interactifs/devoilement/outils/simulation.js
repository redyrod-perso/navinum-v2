/*
 * Parties simulées sans écran (#334) : le moteur et le cerveau du bot, en Node, image par image comme dans le
 * navigateur. Sert aux tests (`npm test`) et au tournoi (`npm run tournoi`).
 */
import { readFileSync } from 'node:fs';
import { VITESSES, creerNiveau, enTrace, pas, pourcentageDe } from '../src/logique/moteur.js';
import { normaliserNiveaux } from '../src/logique/niveaux.js';
import { creerBot, decider } from '../src/logique/bot.js';

/** Niveaux par défaut du jeu (ceux du manifeste, réglés dans l'admin par défaut). */
export function niveauxParDefaut() {
    const manifeste = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url), 'utf8'));
    return normaliserNiveaux(manifeste.configSchema.properties.niveaux.default);
}

/**
 * Une manche jouée par un bot seul contre les ennemis (moteur actuel, un seul mineur).
 * @param {Object} niveau - niveau normalisé
 * @param {{bot?: string, graine?: number, vies?: number, dureeMax?: number, image?: number, suivi?: Function}} [options]
 *        `image` : durée d'une image en secondes (1/60 par défaut) ; `dureeMax` : la manche s'arrête là si elle ne
 *        finit pas (niveau sans temps limite) ; `suivi(etat, direction)` : appelé à chaque image
 * @returns {{reussi: boolean, fin: string, pourcentage: number, viesPerdues: number, immobile: number, duree: number,
 *          pas: number, exces: number, causes: Object<string, number>}}
 */
export function jouerManche(niveau, options = {}) {
    const graine = options.graine ?? 1;
    const image = options.image ?? 1 / 60;
    const dureeMax = options.dureeMax ?? 300;
    const etat = creerNiveau(niveau, { joueurs: 1, vies: options.vies ?? 3, graine });
    const bot = creerBot(options.bot ?? 'facile', graine * 7919 + 13);
    const j = etat.joueurs[0];
    let immobile = 0;
    let deplacements = 0;
    let budget = 0; // cases que la vitesse du mineur permet de parcourir pendant les images où une direction est tenue
    const causes = {};
    while (!etat.fini && etat.temps < dureeMax) {
        const direction = decider(bot, etat, 0, image);
        if (!direction && enTrace(j)) immobile += image;
        const avant = { ...j.curseur };
        if (direction) budget += VITESSES.curseur * (j.effets.pinceau ? 1.6 : 1) * (j.effets.ralenti ? 0.5 : 1) * Math.min(image, 0.1);
        for (const e of pas(etat, image, [direction])) if (e.type === 'vie-perdue') causes[e.cause] = (causes[e.cause] ?? 0) + 1;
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
