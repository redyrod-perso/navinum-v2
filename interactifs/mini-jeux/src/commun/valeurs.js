/* Réglages reçus d'une configuration : une valeur absente, d'un autre type ou hors bornes ne bloque jamais un jeu. */
export const borner = (v, min, max) => Math.max(min, Math.min(max, v));
export const nombre = (valeur, defaut, min, max) => {
    const n = valeur === null || valeur === '' ? NaN : Number(valeur);
    return borner(Number.isFinite(n) ? n : defaut, min, max);
};
export const texte = (valeur, defaut) => (typeof valeur === 'string' && valeur.trim() !== '' ? valeur.trim() : defaut);
export const adresse = (valeur) => (typeof valeur === 'string' ? valeur : '');
