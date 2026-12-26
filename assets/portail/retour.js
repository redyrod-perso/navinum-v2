/*
 * Retour d'une partie (#602) : le portail note, dans l'onglet, le jeu qu'il lance. La page de l'exposition qui le montre
 * ensuite (« Autres jeux », Précédent, rechargement) sait ainsi devant quelle scène revenir, et quels gains demander.
 * Rien n'est ajouté à l'adresse du jeu : le contrat de lancement ne change pas.
 */
const CLE = 'navinum.portail.partie';

/** Rangement de l'onglet ; null si le navigateur le refuse. */
function onglet() {
    try {
        return window.sessionStorage;
    } catch {
        return null;
    }
}

function lire(stockage) {
    try {
        const partie = JSON.parse(stockage.getItem(CLE));
        return typeof partie?.etape === 'string' && typeof partie.lancement === 'string' ? partie : null;
    } catch {
        return null;
    }
}

/**
 * Note le jeu lancé.
 * @param {string} etape - identifiant de l'étape
 * @param {?string} lancement - jeton `?nv=` de son adresse
 */
export function noterPartie(etape, lancement, stockage = onglet()) {
    try {
        stockage.setItem(CLE, JSON.stringify({ etape, lancement: lancement ?? '' }));
    } catch {
        // Rangement refusé ou plein : au retour, la page s'ouvre comme d'habitude
    }
}

/** Le jeu noté reprend sous un nouveau lancement, après une connexion (#681) : ses gains seront ceux de ce lancement. */
export function suivrePartie(etape, lancement, stockage = onglet()) {
    if (etape && lire(stockage)?.etape === etape) noterPartie(etape, lancement, stockage);
}

/** Vrai si un jeu a été lancé depuis cet onglet, et que son retour n'a pas encore été montré. */
export const partieAttendue = (stockage = onglet()) => lire(stockage) !== null;

/**
 * Partie dont on revient, oubliée une fois lue : un rechargement ne montre pas deux fois ses gains.
 * @param {(etape: string) => boolean} estIci - le jeu est-il sur cette page ? Sinon, la partie reste notée
 * @param {?string} [ouverte] - jeu que l'adresse de la page présente : si c'en est un autre, le visiteur est passé à autre chose
 * @returns {?{etape: string, lancement: string}}
 */
export function reprendrePartie(estIci, ouverte = null, stockage = onglet()) {
    const partie = lire(stockage);
    if (!partie || !estIci(partie.etape)) return null;
    stockage.removeItem(CLE);
    return ouverte && ouverte !== partie.etape ? null : partie;
}

let retour;
/** Partie dont on revient sur cette page d'exposition, la même pour tous ses contrôleurs ; null : aucune. */
export function partieDeRetour() {
    if (retour === undefined) {
        const ouverte = document.querySelector('[data-ouverte]')?.dataset.ouverte;
        retour = reprendrePartie((etape) => document.getElementById(`jeu-${etape}`) !== null, ouverte);
    }
    return retour;
}
