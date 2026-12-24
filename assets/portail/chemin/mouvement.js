/* Mouvement du chemin animé (#599) : avancée de la caméra, avec ou sans mouvement réduit. Calcul seulement. */
import { borner, melanger } from './outils.js';

/** Vitesse à laquelle la caméra rattrape le défilement (par seconde). */
const RAPPEL = 9;
/** Durée comptée au plus pour une image : après une pause, le dessin reprend sans saut. */
const IMAGE_MAX = 0.05;

/** Durée d'une image en secondes, d'après les heures (ms) de l'image précédente (null : la première) et de celle-ci. */
export const dureeImage = (avant, maintenant) => (avant === null ? 0 : borner((maintenant - avant) / 1000, 0, IMAGE_MAX));

/**
 * Avancée à dessiner : la caméra glisse vers le défilement ; en mouvement réduit, elle y est tout de suite.
 */
export function suivre(actuelle, cible, duree, reduit) {
    if (reduit || Math.abs(cible - actuelle) < 0.0005) return cible;
    return melanger(actuelle, cible, 1 - Math.exp(-duree * RAPPEL));
}
