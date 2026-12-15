/*
 * Repères du journal temps réel (#440) : où en était le joueur, pour lire la chronologie d'une partie
 * (`bin/console app:temps-reel:chronologie <code>`). La librairie note d'office l'entrée dans la partie, chaque étape
 * (`partie.etape` : départ avec son retard, fin), les relectures et les attentes (`partie.attendre`). Un jeu y ajoute
 * ses moments clés, nommés `domaine.evenement` : début et fin de chaque manche ou question, annonce envoyée ou
 * reçue, verdict. Jamais de donnée personnelle : ni nom, ni texte saisi, seulement des numéros, des délais et des
 * verdicts. Voir `docs/projet/kit-developpeur.md`, « Repères du journal ».
 */

/** Note un repère ; sans journal (bac à sable, tests), ne fait rien. @returns {boolean} noté */
export function reperer(api, evenement, donnees) {
    return api?.tempsReel?.journal?.noter(evenement, donnees) === true;
}

/** Réponse à une énigme jugée par le serveur (numérotée à partir de 1 ; jamais la réponse saisie). */
export const repereVerdict = (api, { enigme, juste }) => reperer(api, 'enigme.verdict', { enigme: enigme + 1, juste: Boolean(juste) });
