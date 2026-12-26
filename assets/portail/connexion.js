/*
 * Écran de connexion (#688) : page où revenir, et invité transmis par un jeu. Sans DOM, testé dans tests/Portail.
 */
const CLE = 'navinum.portail.inviteDuJeu';

/** L'adresse est-elle une page du sous-domaine des interactifs (#118) ? `interactifs` : sa racine, vide s'il n'y en a pas. */
export function estInteractif(adresse, interactifs) {
    try {
        return Boolean(interactifs) && new URL(adresse).origin === new URL(interactifs).origin;
    } catch {
        return false;
    }
}

/**
 * Page désignée par `retour` : un chemin de ce site ou l'adresse d'un interactif, sinon « / ». L'écran de connexion n'est pas une
 * destination : une adresse qui y mène est remplacée par son propre `retour`. Même règle côté serveur : `App\Portail\Retour`.
 * @param {?string} retour
 * @param {{site: string, interactifs: string}} origines - `site` : origine de cette page
 */
export function cheminDeRetour(retour, { site, interactifs }) {
    let demande = retour;
    while (demande) {
        let url;
        try {
            url = new URL(demande, site);
        } catch {
            return '/';
        }
        if (url.origin !== site) return estInteractif(url.href, interactifs) ? url.href : '/';
        if (!/^\/connexion(\/|$)/.test(url.pathname)) {
            // « //ailleurs » serait lu comme un autre site
            return url.pathname.startsWith('//') ? '/' : url.pathname + url.search + url.hash;
        }
        demande = url.searchParams.get('retour');
    }
    return '/';
}

/** Rangement de l'onglet ; null si le navigateur le refuse. */
function onglet() {
    try {
        return window.sessionStorage;
    } catch {
        return null;
    }
}

/**
 * Le jeu ne remet son invité qu'une fois : il est gardé dans l'onglet, le temps d'un aller-retour chez un fournisseur (connexion
 * annulée puis recommencée) ou d'un rechargement.
 * @param {string} lancement - jeton `?nv=` du jeu d'où il vient
 */
export function garderInvite(lancement, joueur, stockage = onglet()) {
    try {
        stockage.setItem(CLE, JSON.stringify({ lancement, joueur }));
    } catch {
        // Rangement refusé : il faudra repasser par le jeu pour recommencer
    }
    return joueur;
}

/** L'invité gardé pour ce lancement, ou null. */
export function inviteGarde(lancement, stockage = onglet()) {
    try {
        const garde = JSON.parse(stockage.getItem(CLE));
        return garde && garde.lancement === lancement && garde.joueur?.id ? garde.joueur : null;
    } catch {
        return null;
    }
}

/** Connexion réussie : son jeton ne reste pas dans l'onglet. */
export function oublierInvite(stockage = onglet()) {
    try {
        stockage.removeItem(CLE);
    } catch {
        // rien n'était gardé
    }
}
