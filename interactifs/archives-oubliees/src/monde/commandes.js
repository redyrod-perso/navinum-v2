/*
 * Commandes du joueur → direction à l'écran, sans DOM : touches enfoncées (clavier) ou joystick virtuel (tactile).
 * La conversion en direction du monde est faite ensuite par directionMonde() (projection.js).
 */

/** Touches reconnues (KeyboardEvent.key, en minuscules) → direction à l'écran. ZQSD (AZERTY) et WASD (QWERTY). */
const TOUCHES = {
    arrowup: [0, -1], z: [0, -1], w: [0, -1],
    arrowdown: [0, 1], s: [0, 1],
    arrowleft: [-1, 0], q: [-1, 0], a: [-1, 0],
    arrowright: [1, 0], d: [1, 0],
};

/** La touche sert-elle au déplacement ? */
export function estToucheDeplacement(cle) {
    return Object.hasOwn(TOUCHES, String(cle).toLowerCase());
}

/** Ensemble des touches enfoncées → direction à l'écran (composantes −1, 0 ou 1 ; deux touches opposées s'annulent). */
export function directionClavier(enfoncees) {
    let dx = 0;
    let dy = 0;
    for (const cle of enfoncees) {
        const d = TOUCHES[String(cle).toLowerCase()];
        if (d) { dx += d[0]; dy += d[1]; }
    }
    return { x: Math.sign(dx), y: Math.sign(dy) };
}

/**
 * Joystick virtuel : écart du doigt (dx, dy) par rapport au centre, en pixels → direction à l'écran et intensité.
 * Sous la zone morte, rien ; au-delà du rayon, intensité 1. Rend { x, y, intensite } avec (x, y) de longueur 1 ou nulle.
 */
export function directionJoystick(dx, dy, rayon, zoneMorte = 0.2) {
    const distance = Math.hypot(dx, dy);
    if (rayon <= 0 || distance <= rayon * zoneMorte) return { x: 0, y: 0, intensite: 0 };
    const intensite = Math.min(1, (distance - rayon * zoneMorte) / (rayon * (1 - zoneMorte)));
    return { x: dx / distance, y: dy / distance, intensite };
}

/** Position du bouton du joystick, ramenée dans son cercle. */
export function borneJoystick(dx, dy, rayon) {
    const distance = Math.hypot(dx, dy);
    if (distance <= rayon || distance === 0) return { x: dx, y: dy };
    return { x: (dx / distance) * rayon, y: (dy / distance) * rayon };
}
