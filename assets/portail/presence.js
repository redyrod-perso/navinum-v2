/* Phrases de présence (#400), dans les mots du musée (#504, `App\Portail\Reglages`). Calcul seulement. */

/** Phrase d'une étape : celle du musée pour un jeu. */
const PHRASES = { etape: 'interactif' };

/**
 * Nombre à montrer pour un lieu, 0 si le serveur ne sait pas.
 * @param {'musee'|'exposition'|'etape'} lieu - `etape` : les autres joueurs, jamais soi-même (#703)
 */
export const nombreAu = (nombres, lieu, id) => (!nombres?.disponible ? 0 : lieu === 'musee' ? nombres.musee : nombres[`${lieu}s`]?.[id] ?? 0);

/** Ceux qui se montrent et jouent à cette étape ; personne si le nombre dit personne (les deux ne sont pas lus ensemble). */
export const montresAEtape = (nombre, visibles, etape) => (nombre ? (visibles?.joueurs ?? []).filter((joueur) => joueur.etapes?.includes(etape)) : []);

/**
 * « 12 joueurs ici »
 * @param {Object<string, {un: string, plusieurs: string}>} textes - par lieu, `{n}` à la place du nombre
 * @param {'musee'|'exposition'|'interactif'|'etape'} lieu
 * @param {number} nombre
 */
export const phrasePresence = (textes, lieu, nombre) => (textes?.[PHRASES[lieu] ?? lieu]?.[nombre > 1 ? 'plusieurs' : 'un'] ?? '').replaceAll('{n}', String(nombre));

/**
 * Écrit les nombres dans leurs éléments (`data-lieu`, `data-mode`, enfants `[data-n]` et `[data-phrase]`) ; caché quand personne n'est là.
 * @param {Iterable<HTMLElement>} elements
 * @param {function(string=): Object} textes - phrases d'un mode, voir `textesPresence`
 */
export function ecrireNombres(elements, nombres, textes) {
    for (const el of elements) {
        const [type, id] = (el.dataset.lieu || 'musee').split(':');
        const n = nombreAu(nombres, type, id);
        el.hidden = n === 0;
        const nombre = el.querySelector('[data-n]');
        if (nombre) nombre.textContent = String(n);
        const phrase = el.querySelector('[data-phrase]');
        if (phrase) phrase.textContent = phrasePresence(textes(el.dataset.mode), type, n);
    }
}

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
