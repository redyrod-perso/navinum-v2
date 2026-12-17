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

/**
 * Points d'un joueur à l'écran de fin (#453) : même barème que la règle d'XP du manifeste (10 par différence trouvée,
 * -2 par mauvais clic, -5 par indice, jamais négatif). Le serveur reste seul juge des gains.
 */
export function pointsJoueur(joueur) {
    const n = (v) => Math.max(0, Math.floor(v || 0));
    return Math.max(0, n(joueur?.score) * 10 - n(joueur?.erreurs) * 2 - n(joueur?.indices) * 5);
}

/**
 * Bilan de l'écran de fin (#453) : titre, points du joueur, différences trouvées (les siennes en course à plusieurs,
 * celles du groupe sinon), durée de la partie
 * (heures du serveur `debut` et `epreuve.fin`), classement (points ajoutés) et phrase annoncée aux lecteurs d'écran.
 * `moi` : le joueur de cette page ; `gagnant`, `victoire` : ceux de l'état de la partie.
 */
export function bilanFin({ joueurs = [], epreuve = {}, debut = null, gagnant = null, victoire = false }) {
    const moi = joueurs.find((j) => j.moi) || { score: 0, erreurs: 0, indices: 0 };
    const total = epreuve.total || 7;
    const cooperatif = epreuve.mode === 'cooperatif';
    const plusieurs = joueurs.length > 1;
    // Course à plusieurs : les trouvailles du joueur ; sinon celles du groupe
    const trouvees = !cooperatif && plusieurs ? Math.max(0, Math.floor(moi.score || 0)) : (Array.isArray(epreuve.resolus) ? epreuve.resolus.length : 0);
    const titre = cooperatif
        ? (epreuve.resultat === 'gagne' ? (plusieurs ? 'Toutes les différences trouvées ensemble !' : 'Toutes les différences trouvées !') : 'Temps écoulé : il en restait à trouver…')
        : (!plusieurs ? (moi.score >= total ? 'Toutes les différences trouvées !' : 'Temps écoulé : il en restait à trouver…')
            : gagnant ? (victoire ? 'Vous avez gagné la course !' : `${gagnant} gagne la course`) : 'Égalité !');
    const duree = Number.isFinite(debut) && Number.isFinite(epreuve.fin) && epreuve.fin >= debut ? formatDuree(epreuve.fin - debut) : null;
    const points = pointsJoueur(moi);
    const classes = classement(joueurs).map((j) => ({ ...j, points: pointsJoueur(j) }));
    const annonce = `${titre}${/[!.…]$/.test(titre) ? '' : '.'} ${trouvees} différence${trouvees > 1 ? 's' : ''} sur ${total}, ${points} point${points > 1 ? 's' : ''}`
        + (duree ? `, en ${duree}` : '') + '.';
    return { titre, succes: cooperatif ? epreuve.resultat === 'gagne' : (plusieurs ? Boolean(victoire) : moi.score >= total), points, trouvees, total, duree, plusieurs, classement: classes, annonce };
}
