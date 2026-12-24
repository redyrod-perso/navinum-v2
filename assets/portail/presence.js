/* Phrases de présence (#400), dans les mots du musée (#504, `App\Portail\Reglages`). Calcul seulement. */

/**
 * « 12 joueurs ici »
 * @param {Object<string, {un: string, plusieurs: string}>} textes - par lieu, `{n}` à la place du nombre
 * @param {'musee'|'exposition'|'interactif'} lieu
 * @param {number} nombre
 */
export const phrasePresence = (textes, lieu, nombre) => (textes?.[lieu]?.[nombre > 1 ? 'plusieurs' : 'un'] ?? '').replaceAll('{n}', String(nombre));

/**
 * Résumé de la page « En ce moment » : « 27 joueurs ici. 7 se montrent aux autres, le reste ne compte que dans le nombre. »
 * @param {?number} montres - joueurs qui se montrent ; null : pas lus (visiteur sans compte)
 */
export function resumePresence(textes, lieu, nombre, montres = null) {
    const phrase = phrasePresence(textes, lieu, nombre);
    const debut = /[.!?…]$/.test(phrase) ? phrase : `${phrase}.`;
    if (montres === null) return debut;
    if (montres === 0) return `${debut} Personne ne se montre aux autres.`;
    return `${debut} ${montres} ${montres > 1 ? 'se montrent' : 'se montre'} aux autres, le reste ne compte que dans le nombre.`;
}
