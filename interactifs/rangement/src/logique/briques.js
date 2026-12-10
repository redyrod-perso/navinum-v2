/*
 * Briques d'équipe de la librairie (#369) : arbitre et vote d'équipe, fonctions pures de `NavinumAPI.equipe`. Elles
 * sont servies par Navinum avec la librairie, jamais embarquées dans le build : lues à l'appel sur `NavinumAPI`
 * (global de la page). Les tests (`npm test`) posent ce global avant, depuis les sources de la librairie
 * (`tests/navinum.js`).
 */
const equipe = () => globalThis.NavinumAPI.equipe;

/** Joueurs humains présents, dans l'ordre de la partie (le joueur de la page compte toujours, jamais un bot). */
export const presentsDe = (joueurs, presents = [], moi = null) => equipe().presentsDe(joueurs, presents, moi);
/** Arbitre : le premier joueur humain présent dans l'ordre de la partie, le même sur tous les appareils. */
export const arbitre = (joueurs, presents = [], moi = null) => equipe().arbitre(joueurs, presents, moi);
export const voteOuvert = (vote) => equipe().voteOuvert(vote);
export const ouvrirVote = (vote, options) => equipe().ouvrirVote(vote, options);
export const voter = (vote, options) => equipe().voter(vote, options);
export const issueVote = (vote, options) => equipe().issueVote(vote, options);
export const cloreVote = (vote, options) => equipe().cloreVote(vote, options);
