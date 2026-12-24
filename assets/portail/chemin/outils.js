/* Petits calculs communs au chemin animé du portail (#599). */

export const TOUR = Math.PI * 2;

export const borner = (valeur, min = 0, max = 1) => Math.max(min, Math.min(max, valeur));

export const melanger = (a, b, part) => a + (b - a) * part;
