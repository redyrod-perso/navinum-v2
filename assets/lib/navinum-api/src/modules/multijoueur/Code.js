/**
 * Code d'une partie : remise en forme et saisie, communes aux écrans d'entrée ({@link Entree}) et au panneau « Rejouer avec
 * d'autres » ({@link Rejouer}).
 * @module multijoueur/Code
 */

/** Caractères d'un code de partie : ni 0, O, 1 ni I (#426, comme le serveur). */
export const ALPHABET_CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Longueur d'un code de partie (#426). */
export const LONGUEUR_CODE = 4;

/** Code inconnu : même phrase sur les écrans d'entrée et dans le panneau « Rejouer avec d'autres ». @private */
export const CODE_INCONNU = 'Aucune partie en attente avec ce code. Vérifie-le auprès de son créateur.';

/** Partie gardée qui ne se reprend plus : même phrase pour « Reprendre » et « Revenir à ta partie » (#790). @private */
export const REPRISE_PERDUE = 'Cette partie n\'est plus disponible : elle est finie, ou tu es parti trop longtemps.';

/**
 * Modèle de la saisie d'un code (cases, ce qu'il reste à saisir), commun à {@link Entree} et {@link Rejouer}.
 * @param {string} code - Déjà remis en forme par {@link nettoyerCode}
 * @param {boolean} [occupe=false]
 * @returns {{code: string, cases: string[], complet: boolean, reste: string, peutRejoindre: boolean}}
 * @private
 */
export function modeleCode(code, occupe = false) {
    const reste = LONGUEUR_CODE - code.length;
    return {
        code, cases: Array.from({ length: LONGUEUR_CODE }, (_, i) => code[i] || ''),
        complet: reste === 0, reste: reste ? `Encore ${reste} caractère${reste > 1 ? 's' : ''}.` : '', peutRejoindre: reste === 0 && !occupe,
    };
}

/**
 * Code saisi, remis en forme : majuscules, sans caractère hors de l'alphabet (espaces, tirets, 0, O, 1, I),
 * {@link LONGUEUR_CODE} caractères au plus.
 * @param {*} saisi
 * @returns {string}
 * @example
 * nettoyerCode(' k7-qm ');   // 'K7QM'
 */
export function nettoyerCode(saisi) {
    if (typeof saisi !== 'string') return '';
    return [...saisi.toUpperCase()].filter(c => ALPHABET_CODE.includes(c)).join('').slice(0, LONGUEUR_CODE);
}

/**
 * Code après une saisie dans le champ (#790). Un code collé en entier remplace celui qui est là ; après un refus, le premier
 * caractère valable commence un nouveau code, et un caractère qui n'existe pas dans un code ne change rien.
 * @param {{avant: string, valeur: string, selection: (number[]|null), refuse: boolean}} saisie - Code montré avant, contenu du
 *        champ après, sélection du champ juste avant (null si inconnue), code refusé ?
 * @returns {string}
 * @private
 */
export function codeApresSaisie({ avant, valeur, selection, refuse }) {
    // Clavier qui réécrit tout le mot (Android) : seul ce qui suit le code est nouveau
    const [debut, fin] = valeur.startsWith(avant) ? [avant.length, avant.length] : (selection || [0, avant.length]);
    const ajout = nettoyerCode(valeur.slice(debut, Math.max(debut, valeur.length - (avant.length - fin))));
    if (ajout.length === LONGUEUR_CODE || (refuse && ajout)) return ajout;
    return nettoyerCode(valeur);
}
