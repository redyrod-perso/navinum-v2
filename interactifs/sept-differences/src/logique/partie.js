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

/**
 * Compteur façon arcade de la partie (#427, partie 3/4) : différences trouvées, temps restant (horloge commune, null
 * sans chrono) et mauvais clics, en chiffres à largeur fixe. `urgent` : moins de 20 s. `libelle` est la phrase lue par
 * les lecteurs d'écran.
 */
export function compteurArcade({ trouvees, total, restant = null, erreurs = 0, termine = false }) {
    const largeur = String(Math.max(1, total)).length;
    const n = Math.max(0, Math.floor(trouvees || 0));
    const e = Math.max(0, Math.floor(erreurs || 0));
    const temps = restant === null ? null : formatDuree(restant);
    return {
        trouvees: `${String(n).padStart(largeur, '0')}/${total}`,
        temps,
        erreurs: String(e).padStart(2, '0'),
        urgent: restant !== null && restant < 20000 && !termine,
        libelle: `${n} différence${n > 1 ? 's' : ''} trouvée${n > 1 ? 's' : ''} sur ${total}`
            + (temps ? `, temps restant ${temps}` : '')
            + `, ${e} mauvais clic${e > 1 ? 's' : ''}`,
    };
}
