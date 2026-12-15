/*
 * Repères du journal temps réel (#440) : où en était le joueur, pour lire la chronologie d'une partie
 * (`bin/console app:temps-reel:chronologie <code>`). La librairie note déjà l'entrée, les étapes (salon, départ avec
 * retard, fin), les relectures et les attentes ; le jeu y ajoute les salles, les énigmes et les validations à deux.
 * Jamais de donnée personnelle : ni nom de coéquipier, ni réponse saisie, seulement des rangs et des identifiants
 * de salle.
 */

/** Note un repère ; sans journal (bac à sable, tests), ne fait rien. @returns {boolean} noté */
export function reperer(api, evenement, donnees) {
    return api?.tempsReel?.journal?.noter(evenement, donnees) === true;
}

/** Salle chargée : première (début de la partie ou retour après un rechargement) ou porte franchie. */
export const repereSalle = (api, { salle, premiere }) => reperer(api, 'salle.entree', { salle, premiere });

/** Réponse à une énigme vérifiée par le serveur : `ton` du message (succes, erreur…), ou le code d'erreur. */
export const repereVerdict = (api, { enigme, ton = null, code = null }) => reperer(api, 'enigme.verdict', { enigme, ...(code ? { code } : { ton }) });

/** Énigmes résolues reçues du serveur (`moi` : par ce joueur), et ouvertes : quand ce téléphone l'apprend. */
export function repereNouveautes(api, { resolues, ouvertes, moi }) {
    if (!resolues.length && !ouvertes.length) return false;
    return reperer(api, 'enigmes.recues', {
        resolues: resolues.map(({ enigme, joueur }) => ({ enigme: enigme.rang, moi: joueur === moi })),
        ouvertes: ouvertes.map((enigme) => enigme.rang),
    });
}

/** Un coéquipier attend un second joueur pour une énigme à deux. */
export const repereAttenteConjointe = (api, { enigme, prets, requis }) => reperer(api, 'enigme.attente-conjointe', { enigme, prets, requis });
