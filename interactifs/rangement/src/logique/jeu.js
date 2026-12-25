/*
 * Entraînement (#348) : sans objets dans la configuration, ou hors ligne, le jeu n'a aucun savoir à vérifier. Chaque
 * caisse porte alors sa zone (« pour Brésil », marquée de la lettre de la zone) et le jeu fait lui-même ce que fait le
 * serveur en ligne (#345), en fonctions pures :
 * - tirage des objets de chaque entrepôt (sans remise, zones toutes différentes dans un entrepôt) et des étiquettes à
 *   poser, mélangées ;
 * - table élément → zone pour `verdictLocal()` (rien de secret : la zone est écrite sur la caisse) ;
 * - score d'équipe affiché (100 par caisse fixée, + 50 du premier coup, + bonus de rapidité : temps restant / 2, en
 *   secondes) et inventaire des fiches.
 */
import { CAISSES_PAR_DIFFICULTE } from './plan.js';
import { jouer, TEMPS_LIMITE } from './entrepot.js';
import { pas } from './monde.js';

export const POINTS_CAISSE = 100;
export const POINTS_PREMIER_COUP = 50;

/** Mélange (Fisher-Yates) avec `hasard()` dans [0, 1[ ; rend une copie. */
export function melanger(liste, hasard = Math.random) {
    const copie = [...liste];
    for (let i = copie.length - 1; i > 0; i--) {
        const j = Math.floor(hasard() * (i + 1));
        [copie[i], copie[j]] = [copie[j], copie[i]];
    }
    return copie;
}

/**
 * Tire les objets de chaque entrepôt : `lots[i]` objets (rangs dans `objets`), sans remise sur toute la partie, aux
 * zones toutes différentes dans un entrepôt ; et leurs étiquettes (zones), mélangées. Plusieurs essais si un tirage
 * glouton échoue ; rend null si les objets ne suffisent pas.
 *
 * @param {Array<{zone: string}>} objets
 * @param {number[]} lots - caisses de chaque entrepôt
 * @returns {Array<{elements: number[], etiquettes: string[]}>|null}
 */
export function tirerLots(objets, lots, hasard = Math.random, essais = 50) {
    for (let essai = 0; essai < essais; essai++) {
        const tirages = tirerUneFois(objets, lots, hasard);
        if (tirages) return tirages;
    }
    return null;
}

function tirerUneFois(objets, lots, hasard) {
    let restants = melanger(objets.map((_, i) => i), hasard);
    const tirages = [];
    for (const n of lots) {
        const elements = [];
        const zones = new Set();
        for (const rang of restants) {
            if (elements.length === n) break;
            if (zones.has(objets[rang].zone)) continue;
            elements.push(rang);
            zones.add(objets[rang].zone);
        }
        if (elements.length < n) return null;
        restants = restants.filter(r => !elements.includes(r));
        tirages.push({ elements, etiquettes: melanger(elements.map(r => objets[r].zone), hasard) });
    }
    return tirages;
}

/** Objets de l'entraînement, au moins : 6 entrepôts de 5 caisses, avec de la marge pour des zones différentes par entrepôt. */
const OBJETS_ENTRAINEMENT = 36;

/**
 * Objets de l'entraînement : `parZone` caisses par zone du thème (d'autant plus que le thème a peu de zones), chacune
 * marquée de sa zone. Aucune marchandise réelle :
 * le build ne contient aucune bonne réponse (les objets du musée et leurs zones secrètes sont dans la configuration).
 * @param {Array<{id: string, nom: string}>} zones
 * @returns {Array<{nom: string, zone: string}>}
 */
export function objetsEntrainement(zones, parZone = Math.ceil(OBJETS_ENTRAINEMENT / zones.length)) {
    return Array.from({ length: parZone }, () => zones.map(z => ({ nom: `pour ${z.nom}`, zone: z.id }))).flat();
}

/** Table élément → bonne zone, pour `verdictLocal()` (entraînement seulement : en ligne, le serveur juge, #348). */
export function tableDesZones(objets) {
    return Object.fromEntries(objets.map((o, i) => [i, o.zone]));
}

/** Réglages d'une partie d'après la configuration (valeurs par défaut du jeu pour ce qui manque). */
export function reglages(config = {}) {
    const difficultes = Array.isArray(config.difficultes) && config.difficultes.length ? config.difficultes : ['facile', 'moyen', 'difficile'];
    return {
        difficultes,
        caisses: difficultes.map(d => CAISSES_PAR_DIFFICULTE[d]),
        tempsLimite: { ...TEMPS_LIMITE, ...(config.tempsLimite || {}) },
        annulations: Number.isInteger(config.annulations) ? config.annulations : 3,
    };
}

/**
 * Score affiché d'un entrepôt réglé : `fixees` (éléments fixés), `erreurs` (élément → nombre d'erreurs), temps
 * restant (ms, ou null sans limite) compté seulement si l'entrepôt est rangé.
 */
export function scoreEntrepot({ fixees, erreurs = {}, range = false, restant = null }) {
    let score = 0;
    for (const element of fixees) {
        score += POINTS_CAISSE;
        if (!erreurs[element]) score += POINTS_PREMIER_COUP;
    }
    if (range && restant) score += Math.floor(restant / 2000);
    return score;
}

/**
 * Pas du docker `dockerId` en solo hors ligne, avec le coéquipier (le bot arrive avec #347) : devant une caisse lourde,
 * un autre docker **sur la même case** tente lui aussi (même sens, même instant), ce qui la pousse (règle 9) ; il
 * prend la place de la caisse et le joueur le rejoint s'il peut y **marcher** ou y grimper (jamais une poussée : une
 * caisse tombée entre-temps dans cette case reste où elle est).
 *
 * En réseau (#347), seuls les dockers de `aides` (les bots animés par cette page) poussent ainsi avec le joueur : un autre
 * joueur pousse lui-même, depuis son appareil.
 *
 * @param {Object} [options]
 * @param {number[]|null} [options.aides=null] - Dockers qui peuvent aider (null : tous)
 * @returns {{ entrepot, evenement: string, pousse: boolean, aJuger: Object[] }} `evenement` : 'tentative' si la caisse
 *   lourde n'a pas bougé (personne pour pousser avec le joueur)
 */
export function jouerAvecCoequipier(entrepot, dockerId, sens, maintenant, { aides = null } = {}) {
    const r = jouer(entrepot, dockerId, sens, maintenant);
    if (r.evenement !== 'tentative') {
        return { entrepot: r.entrepot, evenement: r.evenement, pousse: r.evenement === 'poussee', aJuger: r.aJuger };
    }
    const moi = r.entrepot.monde.dockers.find(d => d.id === dockerId);
    const autre = r.entrepot.monde.dockers.find(d => d.id !== dockerId && d.x === moi.x && d.y === moi.y && (!aides || aides.includes(d.id)));
    if (!autre) return { entrepot: r.entrepot, evenement: 'tentative', pousse: false, aJuger: [] };
    const aide = jouer(r.entrepot, autre.id, sens, maintenant);
    if (aide.evenement !== 'poussee') return { entrepot: r.entrepot, evenement: 'tentative', pousse: false, aJuger: [] };
    const suite = pas(aide.entrepot.monde, moi.x, moi.y, sens);
    const rejoindre = suite && (suite.type === 'marche' || suite.type === 'grimpe');
    const fin = rejoindre ? jouer(aide.entrepot, dockerId, sens, maintenant).entrepot : aide.entrepot;
    return { entrepot: fin, evenement: 'poussee', pousse: true, aJuger: aide.aJuger };
}
