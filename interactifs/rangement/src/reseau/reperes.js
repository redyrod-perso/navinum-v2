/*
 * Repères du journal temps réel (#440) : où en était le joueur, pour lire la chronologie d'une partie
 * (`bin/console app:temps-reel:chronologie <code>`). La librairie note déjà l'entrée, les étapes (salon, départ avec
 * retard, fin), les relectures et les attentes (`attente.*`, dont les annonces d'entrepôt) ; le jeu y ajoute les
 * tâches de l'arbitre et les annonces reçues dans l'état partagé. Jamais de donnée personnelle : ni nom, seulement
 * des numéros d'entrepôt, des délais et des issues.
 */

/** Note un repère ; sans journal (bac à sable, tests), ne fait rien. @returns {boolean} noté */
export function reperer(api, evenement, donnees) {
    return api?.tempsReel?.journal?.noter(evenement, donnees) === true;
}

/** Tâche que l'arbitre (ce joueur) exécute : depart, passer, clore, finir, orphelins. */
export const repereTache = (api, { tache, entrepot = null }) => reperer(api, 'arbitre.tache', { tache, entrepot });

/**
 * Ce qui compte dans l'état partagé reçu : un entrepôt annoncé (départ ou suivant ; `dans` : ms avant son ouverture,
 * négatif s'il est déjà ouvert à la réception), la fin de la partie, l'issue d'un vote.
 * @returns {number} repères notés
 */
export function reperesEtat(api, avant, apres, maintenant) {
    if (!apres) return 0;
    let notes = 0;
    if (!avant || avant.entrepot !== apres.entrepot || avant.debut !== apres.debut) {
        notes += reperer(api, 'entrepot.annonce-recue', { entrepot: apres.entrepot, dans: Math.round(apres.debut - maintenant) });
    }
    if (apres.fin && !avant?.fin) notes += reperer(api, 'partie.fin-recue', { entrepot: apres.entrepot, score: apres.score ?? null });
    const vote = apres.vote;
    if (vote?.issue && (!avant?.vote?.issue || avant.vote.a !== vote.a)) notes += reperer(api, 'vote.issue', { issue: vote.issue });
    return notes;
}
