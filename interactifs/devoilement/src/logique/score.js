/*
 * Score (logique pure). Calculé par le jeu, sans vérification par le serveur (décision du porteur, q15) : il grossit
 * avec la surface dévoilée, multipliée quand la zone fermée d'un coup est grande (prendre des risques paie).
 */

/** Points d'un rôdeur éliminé (enfermé dans une zone minuscule). */
export const POINTS_ELIMINATION = 500;
/** Bonus de fin de niveau : par point de pourcentage au-delà de l'objectif, et par seconde restante. */
export const POINTS_PAR_POURCENT = 200;
export const POINTS_PAR_SECONDE = 20;

/**
 * Multiplicateur d'une capture selon sa part de l'intérieur du plateau.
 * @param {number} part - entre 0 et 1
 */
export function multiplicateur(part) {
    if (part >= 0.25) return 4;
    if (part >= 0.1) return 3;
    if (part >= 0.04) return 2;
    return 1;
}

/** Points d'une capture de `cases` cases sur un intérieur de `interieur` cases. */
export function pointsCapture(cases, interieur) {
    if (cases <= 0 || interieur <= 0) return 0;
    return Math.round(cases * multiplicateur(cases / interieur));
}

/**
 * Bonus de fin de niveau.
 * @param {{pourcentage: number, objectif: number, tempsRestant: number|null}} fin
 */
export function bonusFin({ pourcentage, objectif, tempsRestant }) {
    const depassement = Math.max(0, Math.floor(pourcentage) - objectif);
    const secondes = tempsRestant && tempsRestant > 0 ? Math.floor(tempsRestant) : 0;
    return depassement * POINTS_PAR_POURCENT + secondes * POINTS_PAR_SECONDE;
}
