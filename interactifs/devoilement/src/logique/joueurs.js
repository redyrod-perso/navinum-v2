/*
 * Repères des joueurs à l'écran (#333) : initiale de chacun (la couleur seule ne suffit pas) et parts de la jauge
 * commune. Logique pure, sans DOM : testée par `npm test`.
 */

/** Premier caractère visible d'un nom (lettre accentuée, chiffre ou emoji entier), en majuscule. */
function premier(nom) {
    const texte = String(nom ?? '').trim();
    const segments = typeof Intl?.Segmenter === 'function'
        ? [...new Intl.Segmenter('fr', { granularity: 'grapheme' }).segment(texte)].map((s) => s.segment)
        : Array.from(texte);
    const lettre = segments.find((s) => /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(s));
    return (lettre ?? '?').toLocaleUpperCase('fr');
}

/**
 * Initiale de chaque joueur, sans doublon : deux joueurs de même initiale prennent leur numéro (« M1 », « M2 »).
 * @param {string[]} noms - nom de chaque joueur, dans l'ordre des rangs
 * @returns {string[]}
 */
export function initiales(noms) {
    const simples = noms.map(premier);
    return simples.map((i, k) => (simples.filter((autre) => autre === i).length > 1 ? `${i}${k + 1}` : i));
}

/**
 * Parts de la jauge commune empilée : la surface dévoilée par chaque joueur, en pourcentage de l'intérieur du
 * plateau, dans l'ordre des rangs (les cases capturées sans propriétaire, s'il y en a, ne sont pas comptées).
 * @param {{joueurs: {rang: number, surface: number}[], grille: {interieur: number}}} etat
 * @returns {{joueur: number, pourcentage: number}[]}
 */
export function partsDevoilees(etat) {
    const interieur = etat.grille.interieur || 1;
    return etat.joueurs.map((j) => ({ joueur: j.rang, pourcentage: Math.max(0, (100 * j.surface) / interieur) }));
}
