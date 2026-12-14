/*
 * Repères du journal temps réel (#440) : où en était le joueur, pour lire la chronologie d'une partie
 * (`bin/console app:temps-reel:chronologie <code>`). La librairie note déjà l'entrée, les étapes (salon, départ avec
 * retard, fin), les relectures et les attentes ; le jeu y ajoute ses clics et les trouvailles reçues. Jamais de
 * donnée personnelle : ni nom, ni position du clic, seulement des compteurs et des verdicts.
 */

/** Note un repère ; sans journal (bac à sable, tests), ne fait rien. @returns {boolean} noté */
export function reperer(api, evenement, donnees) {
    return api?.tempsReel?.journal?.noter(evenement, donnees) === true;
}

/** Clic vérifié par le serveur : `type` = trouve | deja | rate (voir resultatVerification). */
export const repereClic = (api, { type, index = null }) => reperer(api, 'clic.verdict', { type, ...(type === 'trouve' ? { difference: index } : {}) });

/**
 * Différences trouvées par le groupe, reçues du serveur (par soi ou par un autre joueur) : notées seulement quand le
 * nombre change, pour voir dans la chronologie quand chaque téléphone l'a appris.
 */
export function repereTrouvees(api, { avant, apres, total }) {
    if (avant === apres) return false;
    return reperer(api, 'differences.recues', { trouvees: apres, total });
}
