/*
 * Un entrepôt en cours (section 3 des règles) : verdict de chaque caisse, annulations, vote pour recommencer, caisses
 * coincées, temps limite ; et la suite des entrepôts d'une partie. Fonctions pures : chaque appel rend un nouvel état.
 *
 * Le verdict vient du serveur (`partie.verifier()`, #348) ; à l'entraînement (sans objets, ou hors ligne),
 * `verdictLocal()` le donne avec la table élément → étiquette des caisses d'entraînement.
 */
import { agir, aJuger as aJugerMonde, copierMonde, dockerAppuye, HAUTEUR, LARGEUR, libreDocker, librePourCaisse, stabiliserMonde } from './monde.js';
import { lirePlan, miroir } from './plan.js';
import { coincee, replacement, resoudre } from './solveur.js';

/** Annulations par entrepôt pour toute l'équipe (réglable). */
export const ANNULATIONS = 3;
/** Temps limite par défaut selon la difficulté (secondes ; 0 = sans limite). */
export const TEMPS_LIMITE = { facile: 180, moyen: 300, difficile: 420 };
/** Dernières secondes signalées dans l'en-tête. */
export const ALERTE = 30;
/** Durée d'un vote pour recommencer l'entrepôt (ms). */
export const DUREE_VOTE = 20000;

/**
 * Nouvel entrepôt.
 * @param {Object} options
 * @param {string|string[]} options.plan - Plan (section 7), déjà retourné s'il le faut
 * @param {number} [options.nbDockers=1]
 * @param {Array<*>} [options.elements] - Élément (rang de l'épreuve) de chaque caisse, dans l'ordre du plan
 * @param {string[]} [options.etiquettes] - Étiquette de chaque zone, dans l'ordre du plan
 * @param {number} [options.annulations=ANNULATIONS]
 * @param {number} [options.debut=0] - Heure de départ (ms, serveur)
 * @param {number} [options.limite=0] - Temps limite (s ; 0 = sans limite)
 */
export function creerEntrepot({ plan, nbDockers = 1, elements = [], etiquettes = [], annulations = ANNULATIONS, debut = 0, limite = 0 }) {
    const lu = lirePlan(plan, nbDockers);
    const monde = { grille: lu.grille, caisses: lu.caisses.map(c => ({ ...c, element: elements[c.id] ?? c.id })), dockers: lu.dockers };
    return {
        monde,
        zones: lu.zones.map((z, i) => ({ ...z, etiquette: etiquettes[i] ?? null })),
        annulations, annulationsMax: annulations,
        historique: [], lourdes: [], erreurs: 0,
        debut, limite, vote: null,
    };
}

/** Étiquette de la zone en (x, y), ou null. */
export function etiquetteEn(entrepot, x, y) {
    const zone = entrepot.zones.find(z => z.x === x && z.y === y);
    return zone ? zone.etiquette : null;
}

/**
 * Action d'un docker. Une poussée entre dans l'historique (pour annuler) ; `aJuger` : caisses immobilisées dans une
 * zone, à faire juger (`{ caisse, element, etiquette }`).
 */
export function jouer(entrepot, dockerId, sens, maintenant = 0) {
    const r = agir(entrepot.monde, dockerId, sens, { maintenant, lourdes: entrepot.lourdes });
    const suivant = { ...entrepot, monde: r.monde, lourdes: r.lourdes };
    if (r.mouvement) suivant.historique = [...entrepot.historique, r.mouvement];
    return { entrepot: suivant, evenement: r.evenement, mouvement: r.mouvement, aJuger: aJugerDe(entrepot, r.monde, r.aJuger) };
}

/** Caisses `ids` à juger, avec leur élément et l'étiquette de la zone où elles reposent. */
function aJugerDe(entrepot, monde, ids) {
    return ids.map((id) => {
        const c = monde.caisses.find(k => k.id === id);
        return { caisse: id, element: c.element, etiquette: etiquetteEn(entrepot, c.x, c.y) };
    });
}

/** Caisses tombées pendant une stabilisation et immobilisées dans une zone : à juger elles aussi. */
function tombeesAJuger(entrepot, monde, chutes) {
    return aJugerDe(entrepot, monde, aJugerMonde(monde, chutes.map(c => c.id)));
}

/** Verdict de l'entraînement : `table` élément → bonne étiquette. */
export function verdictLocal(table, element, etiquette) {
    return etiquette !== null && table[element] === etiquette;
}

/**
 * Applique le verdict d'une caisse. Juste : fixée. Fausse : une erreur, la caisse retourne à son départ (ou à la case
 * de repos libre la plus proche d'où elle peut encore atteindre une zone libre, `replacement()`). Dans les deux cas,
 * ses mouvements sortent de l'historique (un verdict ne s'annule pas).
 *
 * @returns {{ entrepot, aJuger: Array<{caisse: number, element: *, etiquette: (string|null)}> }} `aJuger` : caisses qui
 *   reposaient sur la caisse renvoyée, tombées et immobilisées dans une zone (à faire juger à leur tour)
 */
export function juger(entrepot, caisseId, juste) {
    const monde = copierMonde(entrepot.monde);
    const caisse = monde.caisses.find(c => c.id === caisseId);
    const historique = entrepot.historique.filter(m => m.caisse !== caisseId);
    if (juste) {
        caisse.fixee = true;
        return { entrepot: { ...entrepot, monde, historique }, aJuger: [] };
    }
    const place = replacement(entrepot.monde, caisseId) || caisse.depart;
    caisse.x = place.x;
    caisse.y = place.y;
    const chutes = stabiliserMonde(monde);
    return { entrepot: { ...entrepot, monde, historique, erreurs: entrepot.erreurs + 1 }, aJuger: tombeesAJuger(entrepot, monde, chutes) };
}

/** Case libre la plus proche de (x, y) où un docker tient debout. */
function caseLibreProche(monde, x, y) {
    let meilleure = null;
    for (let j = 0; j < HAUTEUR; j++) {
        for (let i = 0; i < LARGEUR; i++) {
            if (!libreDocker(monde, i, j) || !dockerAppuye(monde, i, j)) continue;
            const distance = Math.abs(i - x) + Math.abs(j - y);
            if (!meilleure || distance < meilleure.distance) meilleure = { x: i, y: j, distance };
        }
    }
    return meilleure;
}

/**
 * Annule le dernier mouvement de caisse non fixée (poussée + chute) : la caisse revient où elle était ; un docker dans
 * cette case est posé sur la case libre la plus proche. Null : plus d'annulation, rien à annuler, ou case reprise.
 * `aJuger` : caisses tombées (elles reposaient sur la caisse déplacée) et immobilisées dans une zone.
 *
 * @returns {{ entrepot, aJuger: Object[] }|null}
 */
export function annuler(entrepot) {
    if (entrepot.annulations <= 0 || entrepot.historique.length === 0) return null;
    const dernier = entrepot.historique[entrepot.historique.length - 1];
    const monde = copierMonde(entrepot.monde);
    const caisse = monde.caisses.find(c => c.id === dernier.caisse);
    if (!caisse || caisse.fixee || caisse.x !== dernier.a.x || caisse.y !== dernier.a.y) return null;
    const sans = { ...monde, caisses: monde.caisses.filter(c => c.id !== caisse.id) };
    if (!librePourCaisse(sans, dernier.de.x, dernier.de.y)) return null;
    caisse.x = dernier.de.x;
    caisse.y = dernier.de.y;
    for (const docker of monde.dockers) {
        if (docker.x === caisse.x && docker.y === caisse.y) {
            const libre = caseLibreProche(monde, caisse.x, caisse.y);
            if (libre) {
                docker.x = libre.x;
                docker.y = libre.y;
            }
        }
    }
    const chutes = stabiliserMonde(monde);
    return {
        entrepot: { ...entrepot, monde, historique: entrepot.historique.slice(0, -1), annulations: entrepot.annulations - 1 },
        aJuger: tombeesAJuger(entrepot, monde, chutes),
    };
}

/**
 * Remet les caisses non fixées à leur départ et les annulations au maximum (vote accepté). `aJuger` : caisses tombées
 * et immobilisées dans une zone (cas limite d'un plan où une caisse repose au départ sur une autre).
 * @returns {{ entrepot, aJuger: Object[] }}
 */
export function recommencer(entrepot) {
    const monde = copierMonde(entrepot.monde);
    for (const caisse of monde.caisses) {
        if (!caisse.fixee) {
            caisse.x = caisse.depart.x;
            caisse.y = caisse.depart.y;
        }
    }
    const chutes = stabiliserMonde(monde);
    return {
        entrepot: { ...entrepot, monde, historique: [], lourdes: [], annulations: entrepot.annulationsMax, vote: null },
        aJuger: tombeesAJuger(entrepot, monde, chutes),
    };
}

/** Un joueur propose de recommencer (s'il n'y a pas déjà un vote) ; il vote oui. */
export function proposer(entrepot, joueur, maintenant) {
    if (entrepot.vote) return entrepot;
    return { ...entrepot, vote: { par: joueur, a: maintenant, oui: [joueur] } };
}

/** Vote d'un joueur : un non refuse tout de suite (vote effacé). */
export function voter(entrepot, joueur, oui) {
    if (!entrepot.vote) return entrepot;
    if (!oui) return { ...entrepot, vote: null };
    return { ...entrepot, vote: { ...entrepot.vote, oui: [...new Set([...entrepot.vote.oui, joueur])] } };
}

/**
 * Issue du vote : `accepte` quand tous les présents ont dit oui (le bot dit toujours oui), `annule` après 20 s,
 * `en_cours` sinon ; `aucun` sans vote (jamais proposé, ou refusé).
 */
export function issueDuVote(entrepot, presents, maintenant, bots = []) {
    const vote = entrepot.vote;
    if (!vote) return 'aucun';
    if (presents.filter(j => !bots.includes(j)).every(j => vote.oui.includes(j))) return 'accepte';
    if (maintenant - vote.a >= DUREE_VOTE) return 'annule';
    return 'en_cours';
}

/** États au plus explorés pour confirmer qu'une caisse est coincée (au-delà : on ne la signale pas). */
export const ETATS_COINCEES = 20000;

/**
 * Caisses non fixées qui ne peuvent plus atteindre aucune zone libre (contour pointillé). Une caisse bloquée quand on
 * la déplace seule (`coincee()`) peut encore être libérée par la poussée d'une autre (plans à fosses : elle attend
 * que la fosse soit remplie) : elle n'est signalée que si l'entrepôt ne peut plus être rangé du tout. Dans le doute
 * (recherche arrêtée à `ETATS_COINCEES` ou à l'`echeance`, ms selon `horloge()`), rien n'est signalé : mieux vaut
 * se taire que dire à tort « annulez ou recommencez ».
 */
export function coincees(entrepot, { echeance = null, horloge = Date.now } = {}) {
    const seules = entrepot.monde.caisses.filter(c => !c.fixee && coincee(entrepot.monde, c.id)).map(c => c.id);
    if (!seules.length) return [];
    const r = resoudre(entrepot.monde, { etatsMax: ETATS_COINCEES, echeance, horloge });
    return r.soluble || r.depasse ? [] : seules;
}

/** Toutes les caisses sont fixées. */
export function range(entrepot) {
    return entrepot.monde.caisses.every(c => c.fixee);
}

/** Temps restant (ms) d'après l'heure du serveur ; null sans limite. */
export function restant(entrepot, maintenant) {
    if (!entrepot.limite) return null;
    return Math.max(0, entrepot.debut + entrepot.limite * 1000 - maintenant);
}

/** Dans les 30 dernières secondes. */
export function alerte(entrepot, maintenant) {
    const r = restant(entrepot, maintenant);
    return r !== null && r > 0 && r <= ALERTE * 1000;
}

export function ecoule(entrepot, maintenant) {
    return restant(entrepot, maintenant) === 0;
}

/** Éléments des caisses non fixées : à passer quand le temps est écoulé (`partie.passer`). */
export function aPasser(entrepot) {
    return entrepot.monde.caisses.filter(c => !c.fixee).map(c => c.element);
}

/** Suite des entrepôts d'une partie (une difficulté chacun). */
export function creerPartie(difficultes) {
    return { difficultes: [...difficultes], entrepot: 0, fin: difficultes.length === 0 };
}

/** Entrepôt réglé (rangé, ou temps écoulé) : le suivant, ou la fin après le dernier. */
export function entrepotSuivant(partie) {
    const entrepot = partie.entrepot + 1;
    return entrepot >= partie.difficultes.length ? { ...partie, fin: true } : { ...partie, entrepot };
}

/**
 * Fin d'un entrepôt : rangé, ou temps écoulé. Rend null tant qu'il continue ; sinon `{ cause, passer, partie }` :
 * éléments à passer (temps écoulé) et partie à l'entrepôt suivant (ou finie).
 */
export function finDEntrepot(entrepot, partie, maintenant) {
    if (range(entrepot)) return { cause: 'range', passer: [], partie: entrepotSuivant(partie) };
    if (ecoule(entrepot, maintenant)) return { cause: 'temps', passer: aPasser(entrepot), partie: entrepotSuivant(partie) };
    return null;
}

/** Plans de la difficulté voulue dans la bibliothèque `[{ id, difficulte, plan }]`. */
export function plansDe(bibliotheque, difficulte) {
    return bibliotheque.filter(p => p.difficulte === difficulte);
}

/**
 * Tire un plan de la difficulté voulue, retourné en miroir une fois sur deux. `hasard()` : nombre dans [0, 1[.
 * @returns {{ id: string, miroir: boolean, plan: string[] }|null}
 */
export function tirerPlan(bibliotheque, difficulte, hasard = Math.random) {
    const choix = plansDe(bibliotheque, difficulte);
    if (!choix.length) return null;
    const p = choix[Math.floor(hasard() * choix.length)];
    const retourne = hasard() < 0.5;
    return { id: p.id, miroir: retourne, plan: retourne ? miroir(p.plan) : [...p.plan] };
}

