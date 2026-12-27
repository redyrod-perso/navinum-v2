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

/*
 * Jeux ouverts par ce navigateur (#703) : la fiche d'un jeu et sa scène ne comptent jamais le visiteur lui-même, même sans
 * joueur et juste après avoir quitté le jeu. Gardé : le repère du lancement (`api.presence`), qui ne permet pas de s'en servir.
 */
const CLE_OUVERTS = 'navinum.portail.jeux-ouverts';
/** Durée d'un lancement (ms) : au-delà, sa page ne compte plus pour l'étape. */
const DUREE = 12 * 3600 * 1000;
const OUVERTS_MAX = 20;

/** Rangement commun aux onglets ; null si le navigateur le refuse. */
function navigateur() {
    try {
        return window.localStorage;
    } catch {
        return null;
    }
}

function lireOuverts(stockage) {
    try {
        const jeux = JSON.parse(stockage.getItem(CLE_OUVERTS));
        if (!Array.isArray(jeux)) return [];
        const recents = jeux.filter((jeu) => typeof jeu?.repere === 'string' && jeu.le > Date.now() - DUREE);
        // Les repères périmés sont effacés, pas seulement ignorés : c'est ce que dit la page de confidentialité
        if (!recents.length) stockage.removeItem(CLE_OUVERTS);
        else if (recents.length < jeux.length) stockage.setItem(CLE_OUVERTS, JSON.stringify(recents));
        return recents;
    } catch {
        return [];
    }
}

/** Note le jeu que ce navigateur ouvre. */
export function noterOuvert(repere, stockage = navigateur()) {
    if (!repere) return;
    try {
        stockage.setItem(CLE_OUVERTS, JSON.stringify([{ repere, le: Date.now() }, ...lireOuverts(stockage)].slice(0, OUVERTS_MAX)));
    } catch {
        // Rangement refusé ou plein : un joueur connecté est reconnu sans lui
    }
}

/** Repères des jeux ouverts par ce navigateur, du plus récent au plus ancien. */
export const jeuxOuverts = (stockage = navigateur()) => lireOuverts(stockage).map(({ repere }) => repere);

let retour;
/** Partie dont on revient sur cette page d'exposition, la même pour tous ses contrôleurs ; null : aucune. */
export function partieDeRetour() {
    if (retour === undefined) {
        const ouverte = document.querySelector('[data-ouverte]')?.dataset.ouverte;
        retour = reprendrePartie((etape) => document.getElementById(`jeu-${etape}`) !== null, ouverte);
    }
    return retour;
}
