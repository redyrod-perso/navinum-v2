/*
 * Partie solo d'une mission (#392), par la librairie @navinum/api (`api.multijoueur.partie`) : le serveur juge chaque
 * réponse, compte les indices et tient le score ; le jeu n'en connaît que les verdicts. Un groupe privé par mission,
 * créé à « Accepter » et quitté à la fin (ou au départ de la destination). Une page rechargée revient dans la partie
 * (`reprendre()`, délais `x-navinum.retour` du manifeste : des heures pour une mission faite seul, #809).
 */
import { api, erreurs } from './etat.js';
import { cleEpreuve } from './logique/missions.js';
import { repereFin, repereMission, repereReprise, repereVerdict } from './logique/reperes.js';

let partie = null;

/**
 * L'épreuve de la partie est-elle finie ? La partie est terminée, ou (épreuves enchaînées, `x-navinum.partie.enchainement`)
 * l'épreuve est close (`epreuve.fin`) alors que la partie reste en cours.
 */
export const epreuveFinie = (etat) => etat?.etape === 'terminee' || (etat?.etape === 'en_cours' && Boolean(etat.epreuve?.fin));

/** Prépare la partie de cet interactif (identifiant du manifeste), une fois pour la page. */
export function preparerPartie(interactif) {
    partie ??= api.multijoueur.partie({ interactif });
    return partie;
}

/**
 * Partie retrouvée après un rechargement (état), ou null. Une erreur réseau est levée. `seul` : une mission était en cours ; sa partie
 * attend des heures (`x-navinum.retour.seul`, #809), on y revient sans rien demander.
 */
export async function reprendrePartie({ seul = false } = {}) {
    let etat = partie ? await partie.reprendre() : null;
    if (!etat && seul && partie?.repriseEnAttente()?.seul) etat = await partie.reprendre({ forcer: true, conduire: false }); // partie d'une autre ville : on reste ici
    if (etat) repereReprise(api, { etape: etat.etape });
    return etat;
}

/**
 * Démarre la partie solo de la mission (groupe privé), pour le joueur `pseudo`, au `niveau` de difficulté joué (#574 : le
 * serveur juge `mission.terminee` au niveau de la partie, figé au départ). Rend l'état de la partie.
 */
export async function commencerMission(mission, pseudo, niveau = null) {
    await partie.creer(pseudo || 'Voyageur');
    await reglerNiveauSolo(niveau);
    await partie.demarrer(mission.id, { epreuve: cleEpreuve(mission) });
    repereMission(api, { mission: mission.id });
    return partie.etat();
}

/** Niveau de la partie solo, s'il n'est pas déjà celui par défaut. Un niveau que le musée ne propose plus n'empêche pas de jouer. */
async function reglerNiveauSolo(niveau) {
    const actuel = partie.etat().difficulte;
    if (!niveau || !actuel || actuel.id === niveau) return;
    try {
        await partie.regler({ difficulte: niveau });
    } catch (e) {
        if (!erreurs.est(e, 'DIFFICULTE_INVALIDE')) throw e;
        console.warn('Niveau non proposé, la mission compte au niveau par défaut :', e);
    }
}

/**
 * Réponse à l'étape `rang` : le numéro du choix (1 à 4) ou l'objet donné (« scène/emplacement »), jugé par le serveur → { juste, explication }. Une étape déjà
 * réussie (`deja` : la réponse précédente est passée mais sa confirmation s'est perdue) l'est toujours ; partie déjà
 * terminée (même cas à la dernière étape) : toutes les étapes sont réussies.
 */
export async function repondre(rang, valeur) {
    let r;
    try {
        r = await partie.verifier(String(valeur), { element: rang });
    } catch (e) {
        // Épreuve finie (partie terminée, ou épreuve close d'une partie qui enchaîne ses épreuves, #406)
        if (erreurs.est(e, 'PARTIE_TERMINEE') && epreuveFinie(partie.etat())) return { juste: true, explication: '' };
        throw e;
    }
    repereVerdict(api, { etape: rang, juste: r.juste || r.deja });
    return { juste: r.juste || r.deja, explication: typeof r.revele?.explication === 'string' ? r.revele.explication : '' };
}

/** Étape à jouer (mini-jeu, #850) : un essai commence. Perdu en route : la librairie rattrape à la réussite. */
export const commencerActivite = (rang) => partie.commencerElement(rang).catch((e) => console.warn('Début du mini-jeu non noté :', e));

/** Mini-jeu de l'étape `rang` réussi → { juste: true, explication } ; déjà réglée, ou épreuve finie entre-temps : pareil. Le serveur contrôle son tour et sa durée. */
export const reussirActivite = (rang) => reglerActivite(rang, true, async () => (await partie.reussirActivite(rang)).revele);

/** Mini-jeu de l'étape `rang` passé : la mission continue, sans point → { juste: false, explication }. */
export const passerActivite = (rang) => reglerActivite(rang, false, async () => (await partie.passer([rang])).revele[rang]);

async function reglerActivite(rang, juste, envoyer) {
    let revele;
    try {
        revele = await envoyer();
    } catch (e) {
        if (!erreurs.est(e, 'PARTIE_TERMINEE') || !epreuveFinie(partie.etat())) throw e;
    }
    repereVerdict(api, { etape: rang, juste });
    return { juste, explication: typeof revele?.explication === 'string' ? revele.explication : '' };
}

/** Une étape de la mission a-t-elle été passée ? D'après le serveur : vrai aussi après un rechargement, avant de quitter la partie. */
export const etapePassee = () => Boolean(partie?.etat().epreuve?.passes?.length);

/** Indice suivant de l'étape `rang` → { texte, reste }, ou null s'il n'y en a plus (ou aucun). */
export async function demanderIndice(rang) {
    try {
        const { texte, reste } = await partie.indice(rang);
        return { texte: String(texte ?? ''), reste: Number.isInteger(reste) ? reste : 0 };
    } catch (e) {
        if (erreurs.est(e, 'CONFLIT')) return null;
        throw e;
    }
}

/**
 * Mission réussie (partie terminée) : l'événement `mission.terminee` de la gamification, AVANT de quitter le groupe (le
 * serveur y reprend le résultat de la partie : étapes, indices, règle `scoreSession` du manifeste). Rend les gains
 * (`{ xp, medailles, totalXp }`), ou null (sans joueur, mode autonome, erreur : jamais bloquant).
 * `rang` : rang de l'épreuve de la mission à plusieurs (`epreuveRang`, #481) ; l'envoi arrivé en retard, quand le
 * leader a déjà lancé la mission suivante, est ainsi jugé sur la bonne mission.
 */
export async function signalerFin(mission, rang = null) {
    const etat = partie?.etat();
    if (!etat?.groupe) return null;
    repereFin(api, { mission: mission.id });
    const donnees = { groupe: etat.groupe, joueur: etat.moi, mission: mission.id };
    if (Number.isInteger(rang)) donnees.epreuveRang = rang;
    return api.gamification.evenement('mission.terminee', donnees).catch(() => null);
}

/**
 * À plusieurs (#770) : j'ai trouvé l'objet cherché à `objet` (« scène/emplacement » de l'étape). Le serveur ne donne le bonus qu'au premier
 * de la partie, une fois par objet (`x-navinum.decouvertes`, `premier`). Rend les gains, ou null.
 */
export async function signalerTrouvaille(objet) {
    const etat = partie?.etat();
    if (!etat?.groupe) return null;
    return api.gamification.evenement('objet.trouve', { groupe: etat.groupe, objet }).catch(() => null);
}

/** La partie est-elle commencée ? Seul : la mission en cours a toujours la sienne. */
export const partieEnCours = () => partie?.etat().etape === 'en_cours';

/**
 * La partie de la mission en cours attend pendant que le joueur choisit s'il joue à plusieurs (#786) : quittée seulement une fois entré dans
 * une autre. `mettreEnReserve(false)` : il y revient.
 */
export const mettreEnReserve = (oui) => partie?.mettreEnReserve(oui) ?? false;

/** Quitte la partie (mission finie ou abandonnée) : plus de reprise possible. Sans erreur. */
export async function quitterPartie() {
    if (!partie || partie.etat().etape === 'hors') return;
    await partie.quitter().catch((e) => console.warn('Partie non quittée :', e));
}
