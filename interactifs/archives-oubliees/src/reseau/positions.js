/*
 * Positions envoyées aux autres joueurs (signal `position`) : quand envoyer, et sous quelle forme. Sans DOM ni Phaser.
 *
 * On n'envoie pas chaque pas : un message quand le joueur part, s'arrête ou change de direction, et pendant qu'il
 * marche (la librairie n'en laisse partir qu'un par intervalle, 250 ms par défaut, et seul le dernier compte). À
 * l'arrêt, seulement un battement toutes les `battement` ms (5 s) : un joueur qui se reconnecte, ou dont la
 * présence n'a pas été vue, retrouve ainsi tout le monde ; et `forcer()` quand un joueur vient d'arriver.
 */

/** Intervalle du battement à l'arrêt (ms). */
export const BATTEMENT = 5000;

export const ORIENTATIONS = Object.freeze(['se', 'so', 'ne', 'no']);
/** Précision envoyée : centièmes de tuile (entiers, moins d'octets ; invisible à l'écran). */
const ECHELLE = 100;

/** Direction du monde → l'une de 8 directions (0 à 7), ou -1 à l'arrêt. */
export function directionDiscrete(dir) {
    if (!dir || (dir.x === 0 && dir.y === 0)) return -1;
    const angle = Math.atan2(dir.y, dir.x);
    return (Math.round(angle / (Math.PI / 4)) + 8) % 8;
}

/** Données du signal `position` : { x, y, o, m } (centièmes de tuile, orientation, marche 1/0). */
export function encoderPosition({ x, y }, orient, bouge) {
    return { x: Math.round(x * ECHELLE), y: Math.round(y * ECHELLE), o: orient, m: bouge ? 1 : 0 };
}

/**
 * Lit les données d'un signal `position` reçu (venues d'un autre navigateur : jamais de confiance). Rend
 * { x, y, orient, bouge } dans la salle (largeur × hauteur tuiles), ou null si elles sont invalides.
 */
export function lirePosition(donnees, largeur, hauteur) {
    if (!donnees || typeof donnees !== 'object') return null;
    const x = Number(donnees.x) / ECHELLE;
    const y = Number(donnees.y) / ECHELLE;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return {
        x: Math.min(largeur, Math.max(0, x)),
        y: Math.min(hauteur, Math.max(0, y)),
        orient: ORIENTATIONS.includes(donnees.o) ? donnees.o : 'so',
        bouge: donnees.m === 1,
    };
}

/**
 * Émetteur : à chaque image, `suivant(position, dir, orient, bouge, t)` rend les données à envoyer, ou null s'il n'y
 * a rien de neuf (`t` : heure locale en ms, pour le battement). `forcer()` fait partir la prochaine position même à
 * l'arrêt.
 */
export function creerEmetteur({ battement = BATTEMENT } = {}) {
    let derniere = null; // { d, bouge, x, y, t }
    let force = true; // la première position part toujours (entrée dans la salle)

    return {
        forcer() {
            force = true;
        },
        suivant(position, dir, orient, bouge, t = 0) {
            const d = bouge ? directionDiscrete(dir) : -1;
            const change = !derniere || derniere.d !== d || derniere.bouge !== bouge;
            const avance = bouge && (position.x !== derniere?.x || position.y !== derniere?.y);
            const bat = Boolean(derniere) && t - derniere.t >= battement;
            if (!force && !change && !avance && !bat) return null;
            force = false;
            derniere = { d, bouge, x: position.x, y: position.y, t };
            return encoderPosition(position, orient, bouge);
        },
    };
}
