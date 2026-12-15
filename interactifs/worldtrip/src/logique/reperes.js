/*
 * Repères du journal temps réel (#440) : où en était le joueur, pour lire la chronologie d'une partie
 * (`bin/console app:temps-reel:chronologie <code>`). La librairie note déjà l'entrée, les étapes (départ avec
 * retard, fin), les relectures et les attentes ; le jeu y ajoute ses missions (une partie solo par mission). Jamais de
 * donnée personnelle : ni nom, ni réponse donnée, seulement des identifiants de mission, des rangs et des verdicts.
 */

/** Note un repère ; sans journal (bac à sable, tests), ne fait rien. @returns {boolean} noté */
export function reperer(api, evenement, donnees) {
    return api?.tempsReel?.journal?.noter(evenement, donnees) === true;
}

/** Mission acceptée : sa partie solo vient de démarrer. */
export const repereMission = (api, { mission }) => reperer(api, 'mission.debut', { mission });

/** Réponse à une étape jugée par le serveur. */
export const repereVerdict = (api, { etape, juste }) => reperer(api, 'mission.verdict', { etape, juste: Boolean(juste) });

/** Partie de la mission retrouvée après un rechargement (`etape` : celle de la partie, en_cours ou terminee). */
export const repereReprise = (api, { etape }) => reperer(api, 'mission.reprise', { etape });

/** Mission réussie (avant de quitter le groupe). */
export const repereFin = (api, { mission }) => reperer(api, 'mission.fin', { mission });
