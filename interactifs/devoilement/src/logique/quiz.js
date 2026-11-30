/*
 * Quiz de fin de niveau (logique pure, testée par `npm test`) : une question sur l'image dévoilée (« Dans quelle ville
 * est ce monument ? »), trois propositions dans un ordre au hasard, 30 secondes pour répondre. Une bonne réponse
 * rapporte des points, d'autant plus qu'elle est rapide.
 */

/** Temps pour répondre, en secondes. */
export const DUREE_QUIZ = 30;
/** Points d'une bonne réponse, et en plus par seconde restante. */
export const POINTS_QUIZ = { base: 500, parSeconde: 25 };
export const QUESTION_PAR_DEFAUT = 'Dans quelle ville est ce monument ?';

/**
 * Quiz d'un niveau normalisé (voir `normaliserQuiz`), ou null s'il n'en a pas.
 * @param {{quiz: Object|null}} niveau
 * @param {function(): number} aleatoire - nombre entre 0 et 1 (Math.random, ou une graine dans les tests)
 * @returns {{question: string, choix: string[], reponse: string}|null}
 */
export function preparerQuiz(niveau, aleatoire = Math.random) {
    const quiz = niveau && niveau.quiz;
    if (!quiz) return null;
    const choix = [quiz.reponse, ...quiz.leurres];
    for (let i = choix.length - 1; i > 0; i -= 1) {
        const j = Math.floor(aleatoire() * (i + 1));
        [choix[i], choix[j]] = [choix[j], choix[i]];
    }
    return { question: quiz.question, choix, reponse: quiz.reponse };
}

/** Points d'une réponse : 0 si fausse ou hors délai. */
export function pointsQuiz(juste, secondesRestantes) {
    if (!juste) return 0;
    const restantes = Math.max(0, Math.min(DUREE_QUIZ, Math.floor(secondesRestantes)));
    return POINTS_QUIZ.base + POINTS_QUIZ.parSeconde * restantes;
}

/**
 * Quiz de la configuration d'un niveau, borné : une réponse et deux leurres non vides et tous différents, sinon pas de
 * quiz (le niveau se termine sur le cartel seul).
 * @returns {{question: string, reponse: string, leurres: string[]}|null}
 */
export function normaliserQuiz(brut) {
    if (!brut || typeof brut !== 'object') return null;
    const texte = (v) => (typeof v === 'string' ? v.trim() : '');
    const reponse = texte(brut.reponse);
    const leurres = (Array.isArray(brut.leurres) ? brut.leurres : []).map(texte).filter(Boolean);
    const tous = [reponse, ...leurres.slice(0, 2)];
    if (!reponse || leurres.length < 2 || new Set(tous.map((t) => t.toLowerCase())).size !== 3) return null;
    return { question: texte(brut.question) || QUESTION_PAR_DEFAUT, reponse, leurres: leurres.slice(0, 2) };
}
