/*
 * Déroulé d'une question (#234) : minuteur, réponse, verdict du serveur, question suivante, scores. Logique pure,
 * sans React ni DOM : App.jsx ne garde que l'état et l'affichage.
 */

/** Délai entre le verdict et la question suivante (ms). */
export const DELAI_SUIVANTE = 2000;
/** En dessous de ce nombre de secondes, le minuteur passe en alerte (et l'annonce aux lecteurs d'écran part une fois). */
export const SECONDES_URGENCE = 5;

/** Le minuteur tourne-t-il ? (partie en cours, limite de temps, question affichée et pas encore répondue) */
export const minuteurActif = ({ enCours, tempsParQuestion, repondu, nbQuestions }) =>
    Boolean(enCours) && tempsParQuestion > 0 && !repondu && nbQuestions > 0;

/** Texte du minuteur : secondes restantes, ou « Temps écoulé » quand le joueur n'a pas répondu à temps. */
export const texteMinuteur = (restant, { tempsEcoule = false } = {}) => (tempsEcoule ? '⏰ Temps écoulé !' : `⏱ ${Math.max(0, restant)} s`);

/** Le minuteur est-il en alerte ? */
export const minuteurUrgent = (restant) => restant <= SECONDES_URGENCE;

/** Secondes mises pour répondre (null sans limite de temps). */
export const tempsDeReponse = (tempsParQuestion, restant) => (tempsParQuestion > 0 ? tempsParQuestion - restant : null);

/** Bonne réponse révélée par le serveur une fois la question réglée (`x-navinum.revele`), ou null. */
export const bonneReponseRevelee = (verdict) => (verdict?.revele && Number.isInteger(verdict.revele.correcte) ? verdict.revele.correcte : null);

/**
 * État d'un bouton de réponse après le verdict : `correct` (la bonne), `incorrect` (la nôtre, fausse : seulement une
 * fois le verdict reçu), sinon rien.
 */
export function etatReponse(index, { repondu, choisie, bonne }) {
    if (!repondu) return null;
    if (index === bonne) return 'correct';
    if (index === choisie && bonne !== null) return 'incorrect';
    return null;
}

/** Après le verdict : question suivante, ou fin (toutes les questions posées). */
export const apresVerdict = (index, total) => (index < total - 1 ? 'suivante' : 'fin');

/**
 * Annonce aux lecteurs d'écran après le verdict : juste, faux (avec la bonne réponse si le serveur l'a révélée), ou
 * temps écoulé.
 */
export function annonceVerdict({ choisie, juste, bonne, reponses }) {
    const laBonne = bonne !== null && reponses?.[bonne] != null ? ` La bonne réponse était : ${reponses[bonne]}.` : '';
    if (choisie === null) return `Temps écoulé.${laBonne}`;
    return juste ? 'Bonne réponse !' : `Mauvaise réponse.${laBonne}`;
}

/** Annonce d'une nouvelle question : son numéro, l'énoncé et le temps. */
export function annonceQuestion({ index, total, question, tempsParQuestion }) {
    const temps = tempsParQuestion > 0 ? ` Vous avez ${tempsParQuestion} secondes.` : '';
    return `Question ${index + 1} sur ${total} : ${question}${temps}`;
}

/** Touche du clavier → réponse : 1 à 4, ou A à D (null sinon). */
export function reponseDeLaTouche(touche) {
    if (typeof touche !== 'string' || touche.length !== 1) return null;
    const i = '1234'.indexOf(touche);
    if (i >= 0) return i;
    const j = 'abcd'.indexOf(touche.toLowerCase());
    return j >= 0 ? j : null;
}

/** Lettre d'une réponse (A à D), affichée devant elle et rappelant la touche. */
export const lettreReponse = (index) => 'ABCD'[index] ?? '';

/** Progression du joueur (pourcentage de bonnes réponses, borné à 0–100). */
export function progression(score, total) {
    if (!total || total <= 0) return 0;
    return Math.min(100, Math.max(0, Math.round((score / total) * 100)));
}

/** Joueurs de la partie pour l'affichage : nom, score, leader, présent (tous présents si la présence n'est pas connue). */
export function joueursAffiches(etat) {
    const presents = Array.isArray(etat?.presents) ? etat.presents : [];
    return (etat?.joueurs ?? []).map((j) => ({
        name: j.nom,
        score: j.score ?? 0,
        isLeader: Boolean(j.leader),
        present: presents.length === 0 || presents.includes(j.nom),
    }));
}

/** Le joueur `nom` est-il le leader du groupe ? */
export const estLeader = (joueurs, nom) => Boolean(joueurs.find((p) => p.name === nom)?.isLeader);

/** XP gagnés dans la partie (somme des gains). */
export const xpGagnes = (gains) => (gains?.xp ?? []).reduce((total, gain) => total + (gain.points ?? 0), 0);

/** Des gains à montrer ? (XP ou médailles) */
export const aDesGains = (gains) => Boolean(gains) && ((gains.xp?.length ?? 0) > 0 || (gains.medailles?.length ?? 0) > 0);
