/*
 * Décisions de l'arbitre (#347, #370) : le joueur présent de plus petit rang (`arbitre()` des briques d'équipe de la
 * librairie, #369) fait les tâches communes de l'équipe, une à la fois. Fonctions pures ; `src/jeu/arbitrage.js` les
 * exécute.
 */
import { DUREE_VOTE } from './entrepot.js';
import { issueVote, presentsDe } from './briques.js';
import { VERDICT_ORPHELIN, voteOuvert } from './equipe.js';

/** Joueurs présents (bots compris : ils disent toujours oui) et bots, pour un vote. */
export function presentsDuVote(joueurs, presents = [], moi = null) {
    const bots = joueurs.filter(j => j.bot).map(j => j.nom);
    return { presents: [...presentsDe(joueurs, presents, moi), ...bots], bots };
}

/**
 * Tâche de l'arbitre pour l'état partagé `p` à l'heure du serveur `maintenant`, par ordre de priorité :
 * - `depart` : pas encore d'état partagé ;
 * - `passer` : objets d'entrepôts réglés à passer au serveur (`aPasser`), si un essai refusé n'est pas trop récent
 *   (`passerPermis`) ;
 * - `clore` : vote ouvert, échu (`DUREE_VOTE`) ou auquel tous les joueurs présents ont dit oui ;
 * - `finir` : entrepôt ouvert tout rangé, ou temps écoulé ;
 * - `orphelins` : entrepôt ouvert, chercher les caisses restées sans verdict (`orphelins()`) ;
 * - null : rien à faire (partie finie, ou entrepôt pas encore ouvert).
 *
 * `presents` et `bots` : ceux de `presentsDuVote()`.
 */
export function tacheDeLArbitre(p, { maintenant, aPasser = [], passerPermis = true, presents = [], bots = [] }) {
    if (!p) return 'depart';
    if (aPasser.length && passerPermis) return 'passer';
    if (p.fin || maintenant < p.debut) return null;
    const vote = voteOuvert(p);
    const limite = p.plans[p.entrepot].limite;
    if (vote && ['accepte', 'annule'].includes(issueVote(vote, { presents, bots, maintenant, duree: DUREE_VOTE }))) return 'clore';
    if (p.caisses.every(c => c.fixee) || (limite && maintenant >= p.debut + limite * 1000)) return 'finir';
    return 'orphelins';
}

/**
 * Caisses dans une zone sans verdict depuis `VERDICT_ORPHELIN` ms (l'appareil qui a poussé est parti entre-temps).
 * `attentes` (clé → heure où la caisse a été vue en attente) est rendu à jour : une caisse qui n'attend plus en sort.
 * @param {Array<{element: number, x: number, y: number}>} attente - `enAttenteDeVerdict()` de l'état partagé
 * @returns {{attentes: Map<string, number>, orphelines: Array}}
 */
export function orphelins(attente, attentes, { entrepot, maintenant }) {
    const cle = (a) => `${entrepot}:${a.element}:${a.x},${a.y}`;
    const suivantes = new Map(attente.map(a => [cle(a), attentes.get(cle(a)) ?? maintenant]));
    return { attentes: suivantes, orphelines: attente.filter(a => maintenant - suivantes.get(cle(a)) >= VERDICT_ORPHELIN) };
}
