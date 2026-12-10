/*
 * Commandes du joueur → intentions, sans DOM (testé par `npm test`) : touches enfoncées, joystick virtuel, pincement.
 * L'écoute des événements est dans src/interface/commandes.js.
 */

/** Touches de déplacement (KeyboardEvent.code, indépendant de la disposition) → direction à l'écran. */
const DEPLACEMENT = {
    ArrowUp: [0, -1], KeyW: [0, -1],
    ArrowDown: [0, 1], KeyS: [0, 1],
    ArrowLeft: [-1, 0], KeyA: [-1, 0],
    ArrowRight: [1, 0], KeyD: [1, 0],
};
/*
 * KeyboardEvent.code nomme la place de la touche sur un clavier QWERTY : sur un AZERTY, Z est « KeyW » et Q est
 * « KeyA ». ZQSD (AZERTY) et WASD (QWERTY) tombent donc sur les mêmes codes.
 */

export function estToucheDeplacement(code) {
    return Object.hasOwn(DEPLACEMENT, code);
}

/** Maj gauche ou droite : courir. Suivie par keydown et keyup (pas par `shiftKey`, vu seulement à la touche suivante). */
export function estToucheMaj(code) {
    return code === 'ShiftLeft' || code === 'ShiftRight';
}

/**
 * Raccourci d'une touche (KeyboardEvent), ou null : E (interagir), J (carnet), Échap (menu), et, seulement quand le focus
 * n'est sur aucun bouton (`focusLibre`), Entrée (interagir) et Tab (« Autour de moi ») ; Maj+Tab reste la navigation.
 * E et J sont lus par `key` (la lettre écrite, quelle que soit la disposition du clavier).
 */
export function raccourciDe(e, focusLibre) {
    if (e.code === 'Escape') return 'menu';
    if (e.code === 'Tab') return focusLibre && !e.shiftKey ? 'autour' : null;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') return focusLibre ? 'interagir' : null;
    const lettre = (e.key ?? '').toLowerCase();
    if (lettre === 'e') return 'interagir';
    if (lettre === 'j') return 'carnet';
    return null;
}

/** Ensemble des codes enfoncés → { x, y, intensite } à l'écran (deux touches opposées s'annulent). */
export function directionClavier(enfoncees) {
    let dx = 0;
    let dy = 0;
    for (const code of enfoncees) {
        const d = DEPLACEMENT[code];
        if (d) { dx += d[0]; dy += d[1]; }
    }
    const x = Math.sign(dx);
    const y = Math.sign(dy);
    const longueur = Math.hypot(x, y);
    return longueur ? { x: x / longueur, y: y / longueur, intensite: 1 } : { x: 0, y: 0, intensite: 0 };
}

/**
 * Joystick virtuel : écart du doigt (dx, dy) depuis le point où il s'est posé, en pixels → { x, y, intensite }.
 * Sous la zone morte, rien ; au-delà du rayon, intensité 1.
 */
export function directionJoystick(dx, dy, rayon, zoneMorte = 0.15) {
    const distance = Math.hypot(dx, dy);
    if (rayon <= 0 || distance <= rayon * zoneMorte) return { x: 0, y: 0, intensite: 0 };
    const intensite = Math.min(1, (distance - rayon * zoneMorte) / (rayon * (1 - zoneMorte)));
    return { x: dx / distance, y: dy / distance, intensite };
}

/** Joystick poussé presque à fond : le personnage court (pas de touche Maj au doigt). */
export const SEUIL_COURSE_JOYSTICK = 0.95;

/** Position du bouton du joystick, ramenée dans son cercle. */
export function borneJoystick(dx, dy, rayon) {
    const distance = Math.hypot(dx, dy);
    if (distance <= rayon || distance === 0) return { x: dx, y: dy };
    return { x: (dx / distance) * rayon, y: (dy / distance) * rayon };
}

/** Pincement : écart entre deux doigts avant et après → facteur de recul de la caméra (doigts écartés = on avance). */
export function facteurPincement(ecartAvant, ecartApres) {
    if (ecartAvant <= 0 || ecartApres <= 0) return 1;
    return ecartAvant / ecartApres;
}

/** Molette (WheelEvent.deltaY, en pixels) → facteur de recul : vers soi on recule, vers l'écran on avance. */
export function facteurMolette(deltaY) {
    return Math.exp(Math.max(-200, Math.min(200, deltaY)) * 0.0015);
}
