import { annoncer } from '../accessibilite/Accessibilite.js';

/**
 * Boutons « en cours » (#689) : montrer tout de suite que l'appui est pris en compte, avant un travail qui peut occuper la page.
 * Fonctions sans instance : `NavinumAPI.boutons.occuper(…)`, aussi `api.boutons`.
 *
 * L'aspect vient du thème : `.nv-bouton[aria-busy="true"]` montre un rond qui tourne, et le texte de `data-attente` s'il y en a un, sans
 * changer la taille du bouton. Un jeu qui redessine ses boutons (React) peut poser ces deux attributs lui-même.
 *
 * @example
 * bouton.onclick = () => api.boutons.occuper(bouton, () => preparerLaPartie(), { texte: 'On y va…' });
 */

/** Une image affichée se fait attendre plus que cela (ms) : on continue sans elle. */
const SECOURS = 300;

/** Boutons marqués, par fenêtre : tous rendus au retour arrière du navigateur (page gardée en mémoire). */
const marques = new WeakMap();

function suivre(bouton) {
    const w = bouton.ownerDocument?.defaultView;
    if (!w) return;
    if (!marques.has(w)) {
        marques.set(w, new Set());
        w.addEventListener('pageshow', (e) => {
            if (e.persisted) [...marques.get(w)].forEach(liberer);
        });
    }
    marques.get(w).add(bouton);
}

/** Le bouton est-il déjà en cours ? @param {HTMLElement} bouton @returns {boolean} */
export function estOccupe(bouton) {
    return bouton.getAttribute('aria-busy') === 'true';
}

/**
 * Marque le bouton « en cours » ; il garde sa taille, son nom et le focus. À préférer : {@link occuper}, qui le rend aussi.
 * @param {HTMLElement} bouton
 * @param {Object} [options]
 * @param {string} [options.texte] - Texte d'attente montré à la place du libellé, court (« On y va… »)
 */
export function marquer(bouton, { texte } = {}) {
    bouton.setAttribute('aria-busy', 'true');
    if (texte) bouton.setAttribute('data-attente', texte);
    else bouton.removeAttribute('data-attente');
    suivre(bouton);
}

/** Rend le bouton comme avant {@link marquer}. @param {HTMLElement} bouton */
export function liberer(bouton) {
    bouton.removeAttribute('aria-busy');
    bouton.removeAttribute('data-attente');
    marques.get(bouton.ownerDocument?.defaultView)?.delete(bouton);
}

/**
 * Attend qu'une image soit affichée : ce qui vient d'être écrit dans la page se voit avant le travail qui suit. Page cachée, ou sans
 * affichage (tests, rendu serveur) : n'attend pas ; image qui tarde : 300 ms au plus.
 * @param {Object} [options]
 * @param {Document} [options.doc] - Document (tests) ; par défaut celui de la page
 * @returns {Promise<void>}
 */
export function image({ doc } = {}) {
    const d = doc || (typeof document !== 'undefined' ? document : null);
    const w = d?.defaultView;
    if (!w?.requestAnimationFrame || d.hidden) return Promise.resolve();
    return new Promise((suite) => {
        const finir = () => {
            w.clearTimeout(secours);
            d.removeEventListener('visibilitychange', finir);
            suite();
        };
        const secours = w.setTimeout(finir, SECOURS);
        d.addEventListener('visibilitychange', finir);
        w.requestAnimationFrame(() => w.setTimeout(finir, 0)); // la main est rendue une fois l'image peinte
    });
}

/**
 * Fait le travail d'un bouton : marqué aussitôt, une image affichée, puis `action()`. Un second appui pendant ce temps est ignoré. Le
 * bouton est rendu à la fin, sur une erreur (relancée) et au retour arrière du navigateur.
 *
 * @template T
 * @param {HTMLElement|null} bouton - Le bouton touché ; null (formulaire validé sans bouton) : l'action seule
 * @param {function(): (T|Promise<T>)} action
 * @param {Object} [options]
 * @param {string} [options.texte] - Texte d'attente, montré et annoncé une fois aux lecteurs d'écran
 * @param {boolean} [options.garder=false] - Laisser le bouton en cours après une réussite (la page s'en va)
 * @returns {Promise<T|undefined>} ce que rend l'action ; undefined pour un appui ignoré
 */
export async function occuper(bouton, action, { texte, garder = false } = {}) {
    if (!bouton) return action();
    if (estOccupe(bouton)) return undefined;
    const doc = bouton.ownerDocument;
    marquer(bouton, { texte });
    annoncer(texte, { doc });
    let reussi = false;
    try {
        await image({ doc });
        const resultat = await action();
        reussi = true;
        return resultat;
    } finally {
        if (!reussi || !garder) liberer(bouton);
    }
}

export const boutons = { occuper, marquer, liberer, estOccupe, image };
export default boutons;
