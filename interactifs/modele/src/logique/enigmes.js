/*
 * Logique du jeu « Énigmes » : des fonctions pures, sans DOM, testées par `npm test` (tests/). De la librairie,
 * seulement ses briques d'équipe (`briques.js`, fonctions pures elles aussi).
 * Un nouveau jeu garde cette séparation : la logique ici (testable), l'affichage dans src/affichage/ et src/main.js.
 */
import { ecranDe as ecranDeLaPartie } from './briques.js';

/**
 * Écran à montrer pour un état de partie (`api.multijoueur.partie().etat()`) : celui de l'étape (brique `ecranDe()`
 * de la librairie, le salon s'appelant ici `lobby`), et la fin dès que le serveur l'a décidée.
 */
export function ecranDe(etat) {
    const ecran = ecranDeLaPartie(etat, { lobby: 'lobby' });
    // Fin décidée par le serveur (tout résolu par chacun, ou chrono écoulé)
    return ecran === 'jeu' && etat.epreuve && etat.epreuve.fin != null ? 'fin' : ecran;
}

/**
 * Suite à donner au verdict du serveur pour l'énigme `enigme` (0 = la première) sur `total`.
 * `revele` arrive quand l'énigme est réglée pour ce joueur : trouvée, ou essais épuisés.
 *
 * @returns {{ retour: { type: 'succes'|'erreur', texte: string }, suivante: number, terminer: boolean }}
 */
export function suiteDuVerdict(verdict, { enigme, total }) {
    const retour = verdict.juste
        ? { type: 'succes', texte: 'Bonne réponse !' }
        : { type: 'erreur', texte: verdict.revele ? `Raté : la solution était « ${verdict.revele.solution} ».` : 'Ce n’est pas ça, réessaie.' };
    const passer = Boolean(verdict.juste || verdict.revele || verdict.deja);
    const suivante = passer ? enigme + 1 : enigme;
    return { retour, suivante, terminer: passer && suivante >= total };
}

/**
 * Réponse envoyée quand une énigme à badge est réglée : la solution à saisir dans l'admin. Ni le jeu ni le serveur ne
 * reconnaissent un badge précis : l'énigme montre comment réagir à un passage, elle ne prouve rien.
 */
export const REPONSE_BADGE = 'badge';

/** Cette énigme se règle-t-elle en passant un badge (`badge` dans la configuration), au lieu d'une réponse saisie ? */
export const attendBadge = (enigme) => enigme?.badge === true;

/** Le joueur a fini sa part, d'autres jouent encore : ni gagnant ni gains définitifs pour l'instant. */
export const resteAJouer = (etat) => etat.etape === 'terminee' && etat.epreuve?.fin === null;

/** Titre de l'écran de fin, selon le mode de l'épreuve. */
export function titreDeFin(etat) {
    if (resteAJouer(etat)) return 'Tu as fini ! Les autres jouent encore…';
    if (etat.epreuve?.mode === 'cooperatif') {
        return etat.epreuve.resultat === 'gagne' ? 'Bravo, le groupe a tout résolu !' : 'Partie terminée : il restait des énigmes…';
    }
    if (etat.victoire) return 'Tu as gagné !';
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
        record: Number.isFinite(m.record) && m.record > 0 ? Math.floor(m.record) : 0,
    };
}

/** Mémoire après une partie : le record ne baisse jamais. */
export function memoireApresPartie(memoire, score) {
    const battu = Number.isFinite(score) && score > memoire.record;
    return { memoire: { ...memoire, record: battu ? score : memoire.record }, battu };
}
