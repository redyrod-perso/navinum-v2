/*
 * Joueur du voyage (#677). On entre et on se promène sans joueur : un pseudo n'est demandé qu'à la première action à garder
 * (mission acceptée, objet ramassé), dans le jeu, puis cette action se fait aussitôt. Ce qui a été fait avant attend dans
 * l'onglet (`api.memoire.mettreEnAttente()`), le temps de choisir un pseudo ou de passer par la connexion du portail.
 *
 * Appareil partagé (mode borne, écran du musée) : rien n'est demandé ni gardé ici, le joueur vient du portail.
 */
import { api, etatLocal } from './etat.js';

/** Appareil partagé (mode borne, écran du musée) : d'autres visiteurs y passent ensuite. */
export const appareilPartage = () => Boolean(etatLocal.config?.modeBorne || api.poste?.actif);

/** Le jeu peut-il demander un pseudo ici ? */
export const pseudoPossible = () => !appareilPartage();

/** Objets de voyage : un pseudo neutre, sans rien demander à la personne. */
const NOMS = ['Boussole', 'Mappemonde', 'Longue-vue', 'Montgolfière', 'Escale', 'Hirondelle', 'Goéland', 'Vapeur'];

/** Pseudo proposé, modifiable : celui de l'appareil s'il en a un, sinon un nom de voyage et deux chiffres. */
export function pseudoPropose(hasard = Math.random) {
    return api.auth.joueur()?.pseudo ?? `${NOMS[Math.floor(hasard() * NOMS.length)]} ${10 + Math.floor(hasard() * 90)}`;
}

/** Pseudo saisi, sans les espaces autour ; null s'il ne convient pas (2 à 40 caractères, comme au portail). */
export function lirePseudo(saisie) {
    const pseudo = String(saisie ?? '').trim();
    return pseudo.length >= 2 && pseudo.length <= 40 ? pseudo : null;
}

/** Mémoire du joueur, ou null s'il n'en a pas. Réseau coupé : l'erreur est levée, pour ne pas écrire par-dessus sans la connaître. */
async function lireMemoireDe() {
    try {
        return await api.memoire.lire();
    } catch (e) {
        if (e?.code === 'INTROUVABLE') return null; // jeu inconnu de ce Navinum (essai) : rien à garder
        throw e;
    }
}

/**
 * Joueur retrouvé sur l'appareil (ou remis par le portail) → { joueur, memoire }, ou null s'il n'y en a pas.
 */
export async function retrouverJoueur() {
    const joueur = await api.auth.reprendre();
    return joueur ? { joueur, memoire: await lireMemoireDe() } : null;
}

/** « Jouer » : invité gardé sur cet appareil → { joueur, memoire }. Rejette (réseau, pseudo refusé) : à dire dans le panneau. */
export async function choisirPseudo(pseudo) {
    const joueur = await api.auth.connecter({ pseudo });
    return { joueur, memoire: await lireMemoireDe() };
}

/** Garde le voyage d'un visiteur sans joueur, dans l'onglet. */
export function garderEnAttente(etat) {
    if (pseudoPossible()) api.memoire.mettreEnAttente(etat);
}

/**
 * Remplace tout ce qui est gardé par `etat` (« Recommencer cette ville », #696). `garde` : dans la mémoire du joueur, sinon dans
 * l'onglet. `quitter()` : quitte la partie solo, seulement une fois Navinum joint : réseau coupé, rien n'a été touché. Rejette si
 * l'état n'est pas enregistré.
 */
export async function remplacerVoyage(etat, { garde, quitter }) {
    if (!garde) {
        // Joueur là, mais mémoire jamais lue (réseau coupé au chargement) : elle reviendrait au prochain passage
        if (api.auth.joueur()) throw new Error('Ton voyage n’a pas pu être lu. Recharge la page, puis réessaie.');
        garderEnAttente(etat);
        return;
    }
    await api.memoire.lire();
    await quitter();
    if (!await api.memoire.ecrire(etat)) throw new Error('Vérifie ta connexion, puis réessaie.');
}

/** Voyage qui attendait un joueur (mémoire brute), ou null. */
export const voyageEnAttente = () => (pseudoPossible() ? api.memoire.attente() : null);

/**
 * « J'ai déjà un compte » : connexion du portail, puis retour ici. `connexion` : au retour, on reprend dans cette ville, sans
 * repasser par l'écran d'entrée en partie.
 */
export function allerAuCompte(etat) {
    api.memoire.mettreEnAttente({ ...etat, connexion: true });
    api.auth.allerSeConnecter({ rubrique: 'compte' });
}
