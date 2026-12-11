/*
 * Partie solo d'une mission (#392), par la librairie @navinum/api (`api.multijoueur.partie`) : le serveur juge chaque
 * réponse, compte les indices et tient le score ; le jeu n'en connaît que les verdicts. Un groupe privé par mission,
 * créé à « Accepter » et quitté à la fin (ou au départ de la destination). Une page rechargée revient dans la partie
 * (`reprendre()`, délai `x-navinum.retour` du manifeste).
 */
import { api, erreurs } from './etat.js';
import { cleEpreuve } from './logique/missions.js';

let partie = null;

/** Prépare la partie de cet interactif (identifiant du manifeste), une fois pour la page. */
export function preparerPartie(interactif) {
    partie ??= api.multijoueur.partie({ interactif });
    return partie;
}

/** Partie retrouvée après un rechargement (état), ou null. Une erreur réseau est levée. */
export async function reprendrePartie() {
    return partie ? partie.reprendre() : null;
}

/** Démarre la partie solo de la mission (groupe privé), pour le joueur `pseudo`. Rend l'état de la partie. */
export async function commencerMission(mission, pseudo) {
    await partie.creer(pseudo || 'Voyageur');
    await partie.demarrer(mission.id, { epreuve: cleEpreuve(mission) });
    return partie.etat();
}

/**
 * Réponse à l'étape `rang` : le numéro du choix (1 à 4), jugé par le serveur → { juste, explication }. Une étape déjà
 * réussie (`deja` : la réponse précédente est passée mais sa confirmation s'est perdue) l'est toujours ; partie déjà
 * terminée (même cas à la dernière étape) : toutes les étapes sont réussies.
 */
export async function repondre(rang, numero) {
    let r;
    try {
        r = await partie.verifier(String(numero), { element: rang });
    } catch (e) {
        if (erreurs.est(e, 'PARTIE_TERMINEE') && partie.etat().etape === 'terminee') return { juste: true, explication: '' };
        throw e;
    }
    return { juste: r.juste || r.deja, explication: typeof r.revele?.explication === 'string' ? r.revele.explication : '' };
}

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

/** Quitte la partie (mission finie ou abandonnée) : plus de reprise possible. Sans erreur. */
export async function quitterPartie() {
    if (!partie || partie.etat().etape === 'hors') return;
    await partie.quitter().catch((e) => console.warn('Partie non quittée :', e));
}
