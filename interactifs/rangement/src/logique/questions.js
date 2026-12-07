/*
 * Logique du jeu « La malle à ranger » : des fonctions pures, sans DOM ni librairie, testées par `npm test` (tests/).
 * Un nouveau jeu garde cette séparation : la logique ici (testable), l'affichage dans src/affichage/ et src/main.js.
 */

/** Écran à montrer pour un état de partie (`api.multijoueur.partie().etat()`). */
export function ecranDe(etat) {
    if (etat.etape === 'hors') return 'accueil';
    if (etat.etape === 'lobby') return 'lobby';
    // Fin décidée par le serveur (tout résolu par chacun, ou chrono écoulé)
    if (etat.epreuve && etat.epreuve.fin != null) return 'fin';
    return 'jeu';
}

/**
 * Suite à donner au verdict du serveur pour la question `question` (0 = la première) sur `total`.
 * `revele` arrive quand la question est réglée pour ce joueur : trouvée, ou essais épuisés.
 *
 * @returns {{ retour: { type: 'succes'|'erreur', texte: string }, suivante: number, terminer: boolean }}
 */
export function suiteDuVerdict(verdict, { question, total }) {
    const retour = verdict.juste
        ? { type: 'succes', texte: 'Bonne réponse !' }
        : { type: 'erreur', texte: verdict.revele ? `Raté : la solution était « ${verdict.revele.solution} ».` : 'Ce n’est pas ça, réessayez.' };
    const passer = Boolean(verdict.juste || verdict.revele || verdict.deja);
    const suivante = passer ? question + 1 : question;
    return { retour, suivante, terminer: passer && suivante >= total };
}

/** Titre de l'écran de fin, selon le mode de l'épreuve. */
export function titreDeFin(etat) {
    if (etat.epreuve?.mode === 'cooperatif') {
        return etat.epreuve.resultat === 'gagne' ? 'Bravo, le groupe a tout résolu !' : 'Partie terminée : il restait des questions…';
    }
    if (etat.victoire) return 'Vous avez gagné !';
    return etat.gagnant ? `${etat.gagnant} gagne la partie` : 'Égalité !';
}

/** Joueurs du meilleur au moins bon score (copie : l'état reçu n'est jamais modifié). */
export function classement(joueurs) {
    return [...joueurs].sort((a, b) => b.score - a.score);
}

/** Mémoire du joueur (`api.memoire.lire()`) ramenée à une forme sûre : `null` au premier passage. */
export function memoireDepart(lue) {
    const m = lue && typeof lue === 'object' ? lue : {};
    return {
        groupe: typeof m.groupe === 'string' ? m.groupe.slice(0, 100) : '',
        record: Number.isFinite(m.record) && m.record > 0 ? Math.floor(m.record) : 0,
    };
}

/** Mémoire après une partie : le record ne baisse jamais. */
export function memoireApresPartie(memoire, score) {
    const battu = Number.isFinite(score) && score > memoire.record;
    return { memoire: { ...memoire, record: battu ? score : memoire.record }, battu };
}
