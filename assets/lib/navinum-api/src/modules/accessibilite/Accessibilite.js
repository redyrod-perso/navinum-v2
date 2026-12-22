/**
 * Accessibilité commune aux interactifs (#454) : annonces aux lecteurs d'écran et focus gardé dans un panneau.
 * Fonctions sans instance : `NavinumAPI.accessibilite.annoncer(texte)`, aussi `api.accessibilite`.
 *
 * - `annoncer(texte)` écrit dans la zone `aria-live` de la page (`#annonce`, créée si elle manque). Pendant qu'un
 *   `<dialog>` est ouvert par `showModal()`, le reste de la page est inerte, zone d'annonce comprise : l'annonce va
 *   alors dans une zone du panneau ouvert (créée au besoin), sans que le jeu ait à s'en soucier.
 * - `pieger(panneau)` garde le focus dans un panneau qui n'est pas un `<dialog>` modal (Tab et Maj+Tab tournent dans
 *   le panneau, Échap facultatif), puis le rend à l'élément qui l'avait avant, à la libération.
 *
 * @example
 * const { annoncer, pieger } = NavinumAPI.accessibilite;
 * annoncer('Manche 2 sur 5');
 * const liberer = pieger(panneau, { echap: fermer });
 * // … à la fermeture du panneau
 * liberer();
 */

const ATTENTE_ANNONCE = 100;
const SELECTEUR_FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), '
    + 'select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

/** Annonces en attente, par document : la dernière l'emporte. */
const enAttente = new WeakMap();

function documentPar(options) {
    return options.doc || (typeof document !== 'undefined' ? document : null);
}

/** Un `<dialog>` ouvert par `showModal()` ; `:modal` inconnu (vieux navigateur) : tout `<dialog open>` compte. */
function estModal(dialog) {
    try {
        return dialog.matches(':modal');
    } catch (e) {
        return true;
    }
}

/** Le dernier `<dialog>` modal ouvert (le plus haut), ou null. */
function dialogModalOuvert(d) {
    const ouverts = Array.from(d.querySelectorAll('dialog[open]')).filter(estModal);
    return ouverts.length ? ouverts[ouverts.length - 1] : null;
}

function creerZone(d, parent, id) {
    const zone = d.createElement('p');
    zone.className = 'nv-lecteur';
    zone.setAttribute('aria-live', 'polite');
    zone.setAttribute('data-nv-annonce', '');
    if (id) zone.id = id;
    parent.appendChild(zone);
    return zone;
}

/** Zone d'annonce à utiliser maintenant : celle du panneau modal ouvert, sinon `#annonce` de la page. */
function zoneAnnonce(d) {
    const dialog = dialogModalOuvert(d);
    if (dialog) {
        return Array.from(dialog.querySelectorAll('[data-nv-annonce]')).find(z => z.parentNode === dialog)
            || creerZone(d, dialog);
    }
    const zone = d.getElementById('annonce');
    if (zone) return zone;
    return d.body ? creerZone(d, d.body, 'annonce') : null;
}

/**
 * Annonce un texte aux lecteurs d'écran (événement de jeu : manche, tour, score, fin), sans relire tout l'écran.
 * La zone est vidée puis remplie un instant plus tard : le même texte répété est annoncé de nouveau, et la dernière
 * annonce l'emporte sur une annonce encore en attente. Rien sans document (tests, rendu serveur).
 *
 * @param {string} texte - Texte lu (vide : rien n'est annoncé)
 * @param {Object} [options]
 * @param {Document} [options.doc] - Document (tests) ; par défaut celui de la page
 * @param {number} [options.attente=100] - Délai en ms entre le vidage et l'écriture
 * @returns {HTMLElement|null} la zone utilisée
 */
export function annoncer(texte, options = {}) {
    const d = documentPar(options);
    if (!d || !texte) return null;
    const zone = zoneAnnonce(d);
    if (!zone) return null;
    clearTimeout(enAttente.get(d));
    zone.textContent = '';
    enAttente.set(d, setTimeout(() => {
        enAttente.delete(d);
        zone.textContent = String(texte);
    }, options.attente ?? ATTENTE_ANNONCE));
    return zone;
}

/** Éléments du panneau qui prennent le focus au clavier, dans l'ordre du document. */
export function focusables(panneau) {
    return Array.from(panneau.querySelectorAll(SELECTEUR_FOCUSABLE))
        .filter(e => !e.hidden && !e.closest?.('[hidden], [inert]'));
}

/**
 * Garde le focus dans un panneau (boîte de dialogue qui n'est pas un `<dialog>` modal) : le premier élément
 * focusable (ou `options.focus`) le reçoit, Tab et Maj+Tab tournent dans le panneau, Échap appelle `options.echap`.
 * Un `<dialog>` ouvert par `showModal()` n'en a pas besoin : le navigateur le fait.
 *
 * @param {HTMLElement} panneau - Le panneau affiché
 * @param {Object} [options]
 * @param {HTMLElement} [options.focus] - Élément qui reçoit le focus (sinon le premier focusable, sinon le panneau)
 * @param {Function} [options.echap] - Appelée sur Échap (fermer le panneau) ; sans elle, Échap ne fait rien
 * @param {Document} [options.doc] - Document (tests) ; par défaut celui du panneau
 * @returns {Function} `liberer()` : retire le piège et rend le focus à l'élément qui l'avait (s'il est encore là)
 */
export function pieger(panneau, options = {}) {
    const d = options.doc || panneau.ownerDocument || documentPar(options);
    const avant = d?.activeElement || null;
    const cible = options.focus || focusables(panneau)[0] || panneau;
    if (cible === panneau && !panneau.hasAttribute('tabindex')) panneau.setAttribute('tabindex', '-1');
    cible.focus();

    const auClavier = (ev) => {
        if (ev.key === 'Escape' && options.echap) {
            ev.preventDefault();
            options.echap(ev);
            return;
        }
        if (ev.key !== 'Tab') return;
        const liste = focusables(panneau);
        if (!liste.length) {
            ev.preventDefault();
            return;
        }
        const premier = liste[0];
        const dernier = liste[liste.length - 1];
        const actif = d.activeElement;
        const dedans = liste.includes(actif);
        if (ev.shiftKey && (actif === premier || !dedans)) {
            ev.preventDefault();
            dernier.focus();
        } else if (!ev.shiftKey && (actif === dernier || !dedans)) {
            ev.preventDefault();
            premier.focus();
        }
    };
    d.addEventListener('keydown', auClavier, true);

    let libre = false;
    return function liberer() {
        if (libre) return;
        libre = true;
        d.removeEventListener('keydown', auClavier, true);
        if (avant && avant.isConnected !== false && typeof avant.focus === 'function' && avant !== d.body) avant.focus();
    };
}

export const accessibilite = { annoncer, pieger, focusables };

export default accessibilite;
