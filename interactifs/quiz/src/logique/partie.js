/*
 * Déroulé d'une question (#234) : minuteur, réponse, verdict du serveur, question suivante, scores. Logique pure,
 * sans React ni DOM : App.jsx ne garde que l'état et l'affichage.
 */

/** Délai entre le verdict et la question suivante (ms). */
export const DELAI_SUIVANTE = 2000;
/** Délai quand le serveur révèle une anecdote : le temps de la lire (ms). */
export const DELAI_ANECDOTE = 7000;

/** Délai avant la question suivante : plus long s'il y a une anecdote à lire. */
export const delaiSuivante = (anecdote) => (anecdote ? DELAI_ANECDOTE : DELAI_SUIVANTE);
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

/** Anecdote révélée par le serveur avec le verdict (champ secret `anecdote`, `x-navinum.revele`), ou null. */
export const anecdoteRevelee = (verdict) => {
    const anecdote = verdict?.revele?.anecdote;
    return typeof anecdote === 'string' && anecdote.trim() ? anecdote.trim() : null;
};

/**
 * Secondes restantes pour une question commencée depuis `ecoule` ms (#566, mesuré par le serveur) : 0 si le temps est
 * passé, jamais plus que le temps de la question.
 */
export const tempsRestant = (tempsParQuestion, ecoule) =>
    Math.min(tempsParQuestion, Math.max(0, Math.ceil(tempsParQuestion - Math.max(0, Number(ecoule) || 0) / 1000)));

/**
 * Secondes par question (#586) : celles que le serveur a fixées au démarrage de la partie (`etat.epreuve.limite`, la même
 * règle pour le jeu et le serveur) ; à défaut (manifeste pas encore à jour dans Navinum), la configuration.
 */
export const dureeQuestion = (epreuve, config) => epreuve?.limite ?? config?.tempsParQuestion ?? 0;

/** Secondes à afficher avant l'heure `fin` (ms), jamais négatives. */
export const secondesAvant = (fin, maintenant) => Math.max(0, Math.ceil((fin - maintenant) / 1000));

/**
 * Que faire quand l'envoi d'une réponse échoue (#586), selon le code d'erreur : `temps-ecoule` (arrivée trop tard, même
 * résultat que sans réponse), `renvoyer` (réseau coupé : la question n'est pas perdue), `fin` (partie finie), `fermee` (la
 * partie n'existe plus, #609) ou `erreur`.
 */
export const suiteEchec = (code) => ({ TEMPS_ECOULE: 'temps-ecoule', RESEAU: 'renvoyer', PARTIE_TERMINEE: 'fin', SESSION_INTROUVABLE: 'fermee' })[code] ?? 'erreur';

/** Délai avant de renvoyer une réponse que le réseau a perdue (ms). */
export const DELAI_RENVOI = 1000;

/** Part du temps restant (0 à 1), pour le minuteur circulaire. */
export function partRestante(restant, total) {
    if (!total || total <= 0) return 0;
    return Math.min(1, Math.max(0, restant / total));
}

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
 * Question où reprend un joueur revenu dans la partie après un rechargement (#505) : chaque question reçoit une seule
 * réponse, juste (+1 au score) ou fausse ou hors délai (+1 aux erreurs), dans l'ordre ; le serveur garde les deux.
 * Rend le rang de la première question sans réponse, ou `total` si le joueur a répondu à toutes.
 */
export function questionDeReprise(joueur, total) {
    const repondues = Math.max(0, Number(joueur?.score) || 0) + Math.max(0, Number(joueur?.erreurs) || 0);
    return Math.min(repondues, Math.max(0, total));
}

/**
 * Annonce aux lecteurs d'écran après le verdict : juste, faux (avec la bonne réponse si le serveur l'a révélée), ou
 * temps écoulé ; puis l'anecdote éventuelle.
 */
export function annonceVerdict({ choisie, juste, bonne, reponses, anecdote = null }) {
    const laBonne = bonne !== null && reponses?.[bonne] != null ? ` La bonne réponse était : ${reponses[bonne]}.` : '';
    const leSavaisTu = anecdote ? ` Le savais-tu ? ${anecdote}` : '';
    if (choisie === null) return `Temps écoulé.${laBonne}${leSavaisTu}`;
    return (juste ? 'Bonne réponse !' : `Mauvaise réponse.${laBonne}`) + leSavaisTu;
}

/** Annonce d'une nouvelle question : son numéro, l'énoncé et le temps. */
export function annonceQuestion({ index, total, question, tempsParQuestion }) {
    const temps = tempsParQuestion > 0 ? ` Tu as ${tempsParQuestion} seconde${tempsParQuestion > 1 ? 's' : ''}.` : '';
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

// Clé React d'un bouton de réponse : neuve à chaque question, pour qu'aucun état du bouton touché (survol
// « collant » des écrans tactiles, transition) ne passe sur la réponse au même emplacement à la question suivante
export const cleReponse = (question, index) => `${question}-${index}`;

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

/**
 * Détail des XP quand ils viennent de plusieurs typologies (« Joueur 80, En équipe 20 », #502), sinon null : le total suffit.
 */
export function detailXp(gains) {
    const parTypologie = new Map();
    for (const { typologie, points } of gains?.xp ?? []) {
        if (points > 0) parTypologie.set(typologie, (parTypologie.get(typologie) ?? 0) + points);
    }
    return parTypologie.size > 1 ? [...parTypologie].map(([typologie, points]) => `${typologie} ${points}`).join(', ') : null;
}

/** Des gains à montrer ? (XP ou médailles) */
export const aDesGains = (gains) => Boolean(gains) && ((gains.xp?.length ?? 0) > 0 || (gains.medailles?.length ?? 0) > 0);

/**
 * Classement de fin (#234, podium) : joueurs triés par score décroissant, puis par nom ; `rang` partagé en cas
 * d'égalité (1, 1, 3…). Le tri ne modifie pas la liste reçue.
 */
export function classement(joueurs) {
    const tries = [...(joueurs ?? [])].sort((a, b) => (b.score - a.score) || String(a.name).localeCompare(String(b.name), 'fr'));
    return tries.map((joueur) => ({
        ...joueur,
        rang: tries.findIndex((j) => j.score === joueur.score) + 1,
    }));
}

/** Rang du joueur `nom` et nombre de joueurs (`null` s'il n'est pas dans la partie). */
export function rangDe(joueurs, nom) {
    const liste = classement(joueurs);
    const moi = liste.find((j) => j.name === nom);
    return moi ? { rang: moi.rang, sur: liste.length } : null;
}

/** Unité des points : « pt » jusqu'à 1, « pts » au-delà. */
export const unitePoints = (n) => (Math.abs(n) > 1 ? 'pts' : 'pt');

/** Rang écrit : « 1er », « 2e »… */
export const ordinal = (rang) => (rang === 1 ? '1er' : `${rang}e`);

/** Initiale d'un nom, pour l'avatar du podium. */
export const initiale = (nom) => (String(nom ?? '').trim().charAt(0) || '?').toLocaleUpperCase('fr');

/** Nombre à largeur fixe, complété par des zéros (score arcade : `deuxChiffres(4)` → `04`). */
const enChiffres = (n, largeur) => String(Math.max(0, Math.floor(Number(n) || 0))).padStart(largeur, '0');

/**
 * Compteur façon arcade de la partie (#427, partie 3/4) : score (bonnes réponses), question en cours et, à plusieurs,
 * le rang, en chiffres à largeur fixe (la largeur ne bouge pas d'une question à l'autre). `libelle` est la phrase lue
 * par les lecteurs d'écran.
 */
export function compteurArcade({ score, index, total, rang = null }) {
    const largeur = String(Math.max(1, total)).length;
    return {
        score: enChiffres(score, 3),
        question: `${enChiffres(index + 1, largeur)}/${total}`,
        rang: rang ? `${enChiffres(rang.rang, String(rang.sur).length)}/${rang.sur}` : null,
        libelle: `Score : ${score} ${unitePoints(score)}, question ${index + 1} sur ${total}`
            + (rang ? `, ${ordinal(rang.rang)} sur ${rang.sur}` : ''),
    };
}

/**
 * Verdict écrit dans la zone de retour (place réservée sous les réponses) : temps écoulé, bonne réponse ou erreur ;
 * null tant que le serveur n'a pas répondu.
 */
export function verdictAffiche({ choisie, juste }) {
    if (choisie === null) return { classe: 'faux', titre: 'Temps écoulé' };
    if (juste === true) return { classe: 'juste', titre: 'Bonne réponse ! + 1 pt' };
    if (juste === false) return { classe: 'faux', titre: 'Raté' };
    return null;
}
