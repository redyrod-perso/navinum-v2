/*
 * Repères du journal temps réel (#440) : où en était le joueur, pour lire la chronologie d'une partie
 * (`bin/console app:temps-reel:chronologie <code>`). La librairie note déjà l'entrée, les étapes (salon, départ avec
 * retard, fin), les relectures et les attentes ; le quiz y ajoute ses questions. Jamais de donnée personnelle : ni
 * nom, ni texte de question ou de réponse, seulement des numéros et des verdicts.
 */

/** Note un repère ; sans journal (bac à sable, tests), ne fait rien. @returns {boolean} noté */
export function reperer(api, evenement, donnees) {
    return api?.tempsReel?.journal?.noter(evenement, donnees) === true;
}

/** Question affichée (numérotée à partir de 1) ; `temps` : secondes pour répondre (0 : sans limite). */
export const repereQuestion = (api, { index, total, temps }) => reperer(api, 'question.debut', { question: index + 1, total, temps });

/** Réponse envoyée et verdict du serveur ; `temps` : secondes mises à répondre (null sans limite). */
export const repereReponse = (api, { index, juste, temps }) => reperer(api, 'question.reponse', { question: index + 1, juste, temps });
