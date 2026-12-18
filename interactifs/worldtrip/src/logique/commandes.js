/*
 * Commandes du joueur → intentions, sans DOM (testé par `npm test`) : Maj, raccourcis, pincement, molette. Le
 * déplacement (clavier et joystick) vient des commandes communes de Navinum (`api.commandes`, #427). L'écoute des
 * événements est dans src/interface/commandes.js.
 */

/** Maj gauche ou droite : courir. Suivie par keydown et keyup (pas par `shiftKey`, vu seulement à la touche suivante). */
export function estToucheMaj(code) {
    return code === 'ShiftLeft' || code === 'ShiftRight';
}

/**
 * Raccourci d'une touche (KeyboardEvent), ou null : E (interagir), J (carnet), C (compagnon, #484), M (carte, #492), Échap (menu), et, seulement quand le focus
 * n'est sur aucun bouton (`focusLibre`), Entrée (interagir) et Tab (« Autour de moi ») ; Maj+Tab reste la navigation.
 * E, J, C et M sont lus par `key` (la lettre écrite, quelle que soit la disposition du clavier).
 */
export function raccourciDe(e, focusLibre) {
    if (e.code === 'Escape') return 'menu';
    if (e.code === 'Tab') return focusLibre && !e.shiftKey ? 'autour' : null;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') return focusLibre ? 'interagir' : null;
    const lettre = (e.key ?? '').toLowerCase();
    if (lettre === 'e') return 'interagir';
    if (lettre === 'j') return 'carnet';
    if (lettre === 'c') return 'compagnon';
    if (lettre === 'm') return 'carte';
    return null;
}

/** Joystick poussé presque à fond : le personnage court (pas de touche Maj au doigt). */
export const SEUIL_COURSE_JOYSTICK = 0.95;

/** Pincement : écart entre deux doigts avant et après → facteur de recul de la caméra (doigts écartés = on avance). */
export function facteurPincement(ecartAvant, ecartApres) {
    if (ecartAvant <= 0 || ecartApres <= 0) return 1;
    return ecartAvant / ecartApres;
}

/** Molette (WheelEvent.deltaY, en pixels) → facteur de recul : vers soi on recule, vers l'écran on avance. */
export function facteurMolette(deltaY) {
    return Math.exp(Math.max(-200, Math.min(200, deltaY)) * 0.0015);
}
