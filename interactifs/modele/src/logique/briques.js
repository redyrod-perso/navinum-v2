/*
 * Briques d'équipe de la librairie (#369) : fonctions pures de `NavinumAPI.equipe`, servies par Navinum avec la
 * librairie (jamais embarquées dans le build), lues à l'appel sur `NavinumAPI` (global de la page). `npm test` pose ce
 * global avant les tests, depuis les sources de la librairie (`tests/navinum.js`).
 *
 * Un jeu d'équipe ajoute ici celles dont il se sert : `arbitre()` (un seul appareil fait les tâches communes), vote
 * d'équipe (`ouvrirVote()`, `voter()`, `cloreVote()`) ; et, branchées sur la partie, `partie.positions()` et
 * `partie.arbitre()`. Voir `docs/projet/kit-developpeur.md`, « Briques d'équipe ».
 */
const equipe = () => globalThis.NavinumAPI.equipe;

/** Écran selon l'étape de la partie : `accueil`, `salon`, `jeu`, `fin` (`ecrans` : autres noms, par étape). */
export const ecranDe = (etat, ecrans = {}) => equipe().ecranDe(etat, ecrans);
