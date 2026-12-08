/*
 * Plans d'entrepôt (section 7 des règles) : 11 lignes de 8 caractères.
 * '.' vide, '#' plancher, 'B' brique, 'X' sol, 'H' échelle, 'z' zone, 'c' caisse, '=' caisse lourde, 'd' départ d'un
 * docker (4 au plus). Dernière ligne entièrement 'X' ; autant de 'z' que de caisses.
 */
import { HAUTEUR, LARGEUR } from './monde.js';

export const DIFFICULTES = ['facile', 'moyen', 'difficile'];
/** Nombre de caisses d'un plan selon sa difficulté. */
export const CAISSES_PAR_DIFFICULTE = { facile: 3, moyen: 4, difficile: 5 };
const CARACTERES = /^[.#BXHzc=d]+$/;

/** Lignes d'un plan donné en texte (une ligne par rangée) ou en liste. */
export function lignesDe(plan) {
    return Array.isArray(plan) ? [...plan] : String(plan).split('\n').map(l => l.trim()).filter(l => l !== '');
}

/** Plan retourné en miroir (gauche ↔ droite). */
export function miroir(plan) {
    return lignesDe(plan).map(l => [...l].reverse().join(''));
}

/** Plan allégé (#360) : ses caisses lourdes deviennent des caisses ordinaires (joueur seul avec le bot). */
export function alleger(plan) {
    return lignesDe(plan).map(l => l.replaceAll('=', 'c'));
}

function compter(lignes, caractere) {
    return lignes.reduce((n, l) => n + [...l].filter(c => c === caractere).length, 0);
}

/**
 * Erreurs de format d'un plan (liste vide : correct). Avec `difficulte`, vérifie aussi le nombre de caisses et les
 * règles de la difficulté : facile sans brique ni caisse lourde ; moyen, une caisse lourde au plus ; difficile, une ou
 * deux caisses lourdes et des briques.
 */
export function erreursDeFormat(plan, difficulte = null) {
    const lignes = lignesDe(plan);
    const erreurs = [];
    if (lignes.length !== HAUTEUR) erreurs.push(`${HAUTEUR} lignes attendues (${lignes.length} reçues)`);
    lignes.forEach((l, i) => {
        if (l.length !== LARGEUR) erreurs.push(`ligne ${i + 1} : ${LARGEUR} caractères attendus`);
        if (!CARACTERES.test(l)) erreurs.push(`ligne ${i + 1} : caractère inconnu`);
    });
    if (erreurs.length) return erreurs;
    if (lignes[HAUTEUR - 1] !== 'X'.repeat(LARGEUR)) erreurs.push('la dernière ligne doit être du sol (X)');
    const caisses = compter(lignes, 'c') + compter(lignes, '=');
    const zones = compter(lignes, 'z');
    const departs = compter(lignes, 'd');
    if (caisses === 0) erreurs.push('aucune caisse');
    if (zones !== caisses) erreurs.push(`autant de zones que de caisses (${zones} zones, ${caisses} caisses)`);
    if (departs < 1 || departs > 4) erreurs.push('de 1 à 4 départs de dockers');
    if (difficulte !== null) {
        if (!DIFFICULTES.includes(difficulte)) return [...erreurs, `difficulté inconnue : ${difficulte}`];
        if (caisses !== CAISSES_PAR_DIFFICULTE[difficulte]) erreurs.push(`${CAISSES_PAR_DIFFICULTE[difficulte]} caisses pour un plan ${difficulte}`);
        const lourdes = compter(lignes, '=');
        const briques = compter(lignes, 'B');
        if (difficulte === 'facile' && (lourdes > 0 || briques > 0)) erreurs.push('un plan facile n\'a ni brique ni caisse lourde');
        if (difficulte === 'moyen' && lourdes > 1) erreurs.push('un plan moyen a une caisse lourde au plus');
        if (difficulte === 'difficile' && (lourdes < 1 || lourdes > 2 || briques === 0)) erreurs.push('un plan difficile a une ou deux caisses lourdes et des briques');
    }
    return erreurs;
}

/**
 * Monde de départ d'un plan : grille fixe, caisses (dans l'ordre de lecture, `id` = rang, `depart` = case du plan),
 * zones (ordre de lecture) et dockers (`nbDockers`, sur les départs, partagés s'il y en a moins).
 */
export function lirePlan(plan, nbDockers = 1) {
    const lignes = lignesDe(plan);
    const caisses = [];
    const zones = [];
    const departs = [];
    const grille = lignes.map((ligne, y) => [...ligne].map((c, x) => {
        if (c === 'c' || c === '=') {
            caisses.push({ id: caisses.length, x, y, lourde: c === '=', fixee: false, depart: { x, y } });
            return '.';
        }
        if (c === 'd') {
            departs.push({ x, y });
            return '.';
        }
        if (c === 'z') zones.push({ x, y });
        return c;
    }).join(''));
    const dockers = Array.from({ length: nbDockers }, (_, i) => ({ id: i, ...departs[i % Math.max(1, departs.length)] }));
    return { grille, caisses, zones, departs, dockers };
}
