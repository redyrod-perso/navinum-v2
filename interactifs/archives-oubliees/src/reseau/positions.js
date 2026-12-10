/*
 * Positions envoyées aux autres joueurs (signal `position`) : sous quelle forme. Sans DOM ni Phaser.
 *
 * Quand envoyer, c'est la brique `partie.positions()` de la librairie (#369) : à chaque image le jeu lui donne la
 * position encodée (`encoderPosition`), et seul ce qui change part (en marchant ; au départ, à l'arrêt, au
 * changement d'orientation ou de salle), au rythme des signaux (250 ms par défaut, seul le dernier compte). À
 * l'arrêt, un battement toutes les `BATTEMENT` ms (5 s), et tout est renvoyé quand un joueur arrive : un joueur qui
 * se reconnecte, ou dont la présence n'a pas été vue, retrouve ainsi tout le monde. La précision (centièmes de tuile)
 * fixe ce qui « change ».
 */

/** Intervalle du battement à l'arrêt (ms). */
export const BATTEMENT = 5000;

export const ORIENTATIONS = Object.freeze(['se', 'so', 'ne', 'no']);
/** Précision envoyée : centièmes de tuile (entiers, moins d'octets ; invisible à l'écran). */
const ECHELLE = 100;

/** Données du signal `position` : { x, y, o, m, s } (centièmes de tuile, orientation, marche 1/0, salle #263). */
export function encoderPosition({ x, y }, orient, bouge, salle = null) {
    return { x: Math.round(x * ECHELLE), y: Math.round(y * ECHELLE), o: orient, m: bouge ? 1 : 0, ...(salle ? { s: String(salle).slice(0, 40) } : {}) };
}

/** Salle d'un signal reçu (`s`, #263), ou null (ancien jeu, ou donnée invalide). */
export function salleDe(donnees) {
    return donnees && typeof donnees.s === 'string' && donnees.s ? donnees.s.slice(0, 40) : null;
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
        salle: salleDe(donnees),
    };
}
