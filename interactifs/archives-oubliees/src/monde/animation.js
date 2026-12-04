/*
 * Animations du personnage (#264, partie 3/3) : la planche rendue dans Blender (outils/blender/personnage.py, montée
 * par assembler.py) et le choix de l'animation selon ce que fait le personnage. Fonctions pures, sans Phaser : testées
 * par `npm test`.
 *
 * Planche `graphismes/personnage.png` : une rangée par direction de l'écran (DIRECTIONS), images de IMAGE.largeur ×
 * IMAGE.hauteur, les animations à la suite dans l'ordre d'ANIMATIONS. `personnage-vetement.png` a la même disposition
 * (le manteau seul, teinté à la couleur du joueur).
 */

/** Taille d'une image ; `pieds` : ligne des pieds (origine du sprite, posée sur la position du personnage). */
export const IMAGE = Object.freeze({ largeur: 40, hauteur: 56, pieds: 52 });

/** Directions de l'écran (orientation() de projection.js), dans l'ordre des rangées de la planche. */
export const DIRECTIONS = Object.freeze(['se', 'so', 'ne', 'no']);

/**
 * Animations, dans l'ordre des colonnes : nombre d'images, cadence (images par seconde), répétition, et l'image gardée
 * seule quand l'animation est réduite (prefers-reduced-motion : une pose fixe, pas de mouvement).
 */
export const ANIMATIONS = Object.freeze([
    Object.freeze({ nom: 'repos', images: 4, cadence: 4, boucle: true, fixe: 0 }),
    Object.freeze({ nom: 'marche', images: 8, cadence: 12, boucle: true, fixe: null }), // réduit : la pose de repos
    Object.freeze({ nom: 'interaction', images: 4, cadence: 10, boucle: false, fixe: 3 }),
    Object.freeze({ nom: 'victoire', images: 6, cadence: 8, boucle: true, fixe: 3 }),
]);

/** Images par rangée de la planche. */
export const IMAGES_PAR_RANGEE = ANIMATIONS.reduce((n, a) => n + a.images, 0);

const GESTE = ANIMATIONS.find((a) => a.nom === 'interaction');
/** Durée du geste d'interaction (ms) : le temps de jouer ses images une fois, plus un court arrêt sur la dernière. */
export const DUREE_INTERACTION = Math.round((1000 * GESTE.images) / GESTE.cadence) + 50;

/** Clé de l'animation `nom` dans la direction `direction` (ex. `marche-se`). */
export function cle(nom, direction) {
    return `${nom}-${direction}`;
}

function rangee(direction) {
    const r = DIRECTIONS.indexOf(direction);
    if (r < 0) throw new Error(`Direction inconnue : ${direction}`);
    return r;
}

/**
 * Numéros des images (dans la planche) de l'animation `nom` vers `direction`. `reduit` : une seule image (la pose
 * fixe ; pour la marche, celle du repos).
 */
export function images(nom, direction, reduit = false) {
    const i = ANIMATIONS.findIndex((a) => a.nom === nom);
    if (i < 0) throw new Error(`Animation inconnue : ${nom}`);
    const debut = rangee(direction) * IMAGES_PAR_RANGEE + ANIMATIONS.slice(0, i).reduce((n, a) => n + a.images, 0);
    const a = ANIMATIONS[i];
    if (reduit) return a.fixe === null ? images('repos', direction, true) : [debut + a.fixe];
    return Array.from({ length: a.images }, (_, k) => debut + k);
}

/** Toutes les animations à créer dans le moteur : { cle, images, cadence, repetition } (-1 : en boucle). */
export function definitions(reduit = false) {
    return DIRECTIONS.flatMap((d) => ANIMATIONS.map((a) => ({
        cle: cle(a.nom, d),
        images: images(a.nom, d, reduit),
        cadence: a.cadence,
        repetition: a.boucle ? -1 : 0,
    })));
}

/**
 * Animation à jouer : la victoire (fin de mission gagnée) l'emporte, puis le geste d'interaction (à l'arrêt : un
 * déplacement l'interrompt), puis la marche ou le repos ; tournée vers `orient` (inconnue : 'so', face au joueur).
 */
export function animationDe({ bouge = false, orient = 'so', interaction = false, victoire = false } = {}) {
    const direction = DIRECTIONS.includes(orient) ? orient : 'so';
    if (victoire) return cle('victoire', direction);
    if (interaction && !bouge) return cle('interaction', direction);
    return cle(bouge ? 'marche' : 'repos', direction);
}
