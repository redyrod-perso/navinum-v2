/*
 * Projection isométrique : coordonnées du MONDE ↔ coordonnées de l'ÉCRAN (pixels de la scène, avant la caméra).
 *
 * Le monde est la grille de la carte Tiled, en unités de tuile : la tuile (tx, ty) couvre le carré
 * [tx, tx + 1] × [ty, ty + 1]. Les positions, déplacements et collisions se calculent TOUJOURS dans le monde ; l'écran
 * ne sert qu'à dessiner. Axe x du monde : vers le bas à droite de l'écran ; axe y : vers le bas à gauche.
 *
 *   écran.x = (x − y) × largeur / 2        écran.y = (x + y) × hauteur / 2
 *
 * Le coin (0, 0) du monde est en (0, 0) à l'écran ; c'est aussi la convention de Phaser pour un calque isométrique
 * placé en x = −largeur / 2 (Phaser donne le coin haut-gauche du rectangle de la tuile, pas la pointe du losange).
 */

/** Taille d'une tuile au sol à l'écran (losange 2:1), en pixels ; la même que celle de la carte Tiled. */
export const TUILE = Object.freeze({ largeur: 64, hauteur: 32 });

/** Point du monde → point de l'écran. */
export function versEcran(x, y, tuile = TUILE) {
    return { x: ((x - y) * tuile.largeur) / 2, y: ((x + y) * tuile.hauteur) / 2 };
}

/** Point de l'écran → point du monde (inverse exact de versEcran). */
export function versMonde(ex, ey, tuile = TUILE) {
    const a = ex / (tuile.largeur / 2);
    const b = ey / (tuile.hauteur / 2);
    return { x: (a + b) / 2, y: (b - a) / 2 };
}

/**
 * Direction demandée À L'ÉCRAN (ex. flèche « haut » = (0, −1)) → direction dans le monde, de longueur 1 (ou nulle).
 * Le joueur va là où il pousse sur l'écran ; sa vitesse se règle ensuite dans le monde (même vitesse dans toutes les
 * directions du monde).
 */
export function directionMonde(dx, dy, tuile = TUILE) {
    if (dx === 0 && dy === 0) return { x: 0, y: 0 };
    const m = versMonde(dx, dy, tuile);
    const n = Math.hypot(m.x, m.y);
    return { x: m.x / n, y: m.y / n };
}

/**
 * Orientation du personnage (une des quatre diagonales de l'écran) d'après sa direction dans le monde :
 * 'se' (vers le bas à droite), 'so', 'ne', 'no'. `precedente` est gardée si la direction est nulle.
 */
export function orientation(dir, precedente = 'se') {
    if (dir.x === 0 && dir.y === 0) return precedente;
    const e = versEcran(dir.x, dir.y);
    const bas = e.y > 1e-9 || (Math.abs(e.y) <= 1e-9 && precedente[0] === 's');
    const droite = e.x > 1e-9 || (Math.abs(e.x) <= 1e-9 && precedente[1] === 'e');
    return `${bas ? 's' : 'n'}${droite ? 'e' : 'o'}`;
}
