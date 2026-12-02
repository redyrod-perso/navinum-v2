/** Présentation des réponses du serveur, qui décide seul des trouvailles, des scores et du gagnant (#233). */

/** Résultat de `partie.verifier(point)` : `{ type: 'trouve' | 'deja' | 'rate', annonce }` (lue par `aria-live`). */
export function resultatVerification(reponse) {
    if (reponse?.juste && !reponse.deja) {
        return { type: 'trouve', annonce: `Trouvé : ${reponse.revele?.libelle ?? 'une différence'}.` };
    }
    if (reponse?.deja) return { type: 'deja', annonce: 'Cette différence a déjà été trouvée.' };
    return { type: 'rate', annonce: 'Raté : ce n’est pas une différence.' };
}

/** Classement : plus de différences trouvées d'abord, puis moins de mauvais clics. Ne modifie pas la liste reçue. */
export function classement(joueurs) {
    return [...joueurs].sort((a, b) => (b.score || 0) - (a.score || 0) || (a.erreurs || 0) - (b.erreurs || 0));
}

/** Durée restante en m:ss (arrondie à la seconde supérieure, jamais négative). */
export function formatDuree(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
