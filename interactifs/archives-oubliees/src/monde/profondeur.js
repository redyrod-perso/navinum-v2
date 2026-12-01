/*
 * Tri de profondeur : ce qui est plus « devant » (plus bas sur l'écran, plus proche du joueur) est dessiné après.
 *
 * Dans le monde, la profondeur d'un point au sol est x + y (la même que sa hauteur à l'écran). Un décor d'une tuile
 * prend celle du centre de sa tuile (tx + ty + 1), le personnage celle de ses pieds : il passe devant un meuble quand
 * il est du côté de l'écran, derrière quand il est au fond, quelle que soit la taille de l'image.
 */

/** Profondeur réservée au sol (sous tout le reste). */
export const PROFONDEUR_SOL = 0;
/** Échelle : écart de profondeur entre deux rangées de tuiles (laisse la place aux indications d'un objet). */
const ECHELLE = 10;
const BASE = 100;

/** Profondeur d'un point au sol du monde. */
export function profondeurPoint(x, y) {
    return BASE + (x + y) * ECHELLE;
}

/** Profondeur d'un décor qui occupe la tuile (tx, ty). */
export function profondeurTuile(tx, ty) {
    return profondeurPoint(tx + 0.5, ty + 0.5);
}

