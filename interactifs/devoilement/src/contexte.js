/*
 * État commun aux modules de la page : la librairie, la racine de l'application, l'état du jeu (`jeu`), le rang du
 * joueur de cette page (`MOI`) et quelques fonctions de main.js appelées par les autres modules (`rappels`, pour ne
 * pas les importer en boucle).
 */
import { Sons } from './affichage/sons.js';

const { NavinumAPI } = window;
export const api = new NavinumAPI({
    debug: /[?&]debug\b/.test(window.location.search),
    mercureHub: window.APP_CONFIG?.MERCURE_PUBLIC_URL,
});
export const { erreurs } = NavinumAPI;
export const app = document.getElementById('app');
export const reduit = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export const jeu = {
    nom: '',
    config: null,
    defauts: {},
    /** Déclaration du bot (`x-navinum.bot` du manifeste) : noms, niveaux, défaut, champ de la configuration. */
    bot: null,
    niveaux: [],
    joueur: null,
    /** En place sur l'écran du musée, venu du portail (#5) : jamais déconnecté par le jeu. */
    joueurDuPoste: false,
    memoire: { niveau: 1, record: 0 },
    partie: null, // { numero, vies, score }
    etat: null,
    /** Cerveaux des bots de la manche, par rang (null pour un humain). */
    cerveaux: [],
    /**
     * Partie en réseau (#335) : { partie (api.multijoueur), commencee, hote, manches (départ de chaque manche, heure
     * du serveur), fins (cause, annoncée par l'hôte), debut, emetteur, suiveurs, dernierEnnemis, attente }.
     */
    reseau: null,
    /** Écran hors jeu affiché (accueil, rejoindre, salon). */
    ecran: null,
    pause: false,
    /** Compte à rebours du quiz du cartel en attente d'une réponse (null sinon) : la pause l'arrête. */
    quiz: null,
    boucle: null,
    sons: new Sons(),
    commandes: null,
    plateau: null,
    vues: null,
};

/** Rang du joueur de cette page dans la manche (0 seul avec son bot ; son rang dans le groupe en réseau). */
export let MOI = 0;
export const moi = () => jeu.etat.joueurs[MOI];

export function fixerMoi(rang) {
    MOI = rang;
}

/** Fonctions de main.js utiles aux autres modules (lancerNiveau, annoncer, traiter, arreterBoucle, regles, niveauDuBot). */
export const rappels = {};
