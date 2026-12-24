/*
 * Finesse du dessin du chemin animé (#599) : quand l'appareil peine, la toile a moins de points. Calcul seulement.
 */

/** Images observées avant de décider. */
const OBSERVEES = 45;
/** Durée moyenne d'une image (s) au-delà de laquelle l'appareil peine : moins de 38 images par seconde. */
const LENTE = 0.026;
const PAS = 0.75;
export const FINESSE_MIN = 0.5;
/** Une pause plus longue (onglet quitté, page figée) ne dit rien de la vitesse du dessin. */
const PAUSE = 0.25;

export class Finesse {
    valeur = 1;
    #somme = 0;
    #images = 0;
    /** Durée moyenne avant la dernière baisse, tant qu'on ne sait pas si elle a servi. */
    #avant = null;
    #figee = false;

    /**
     * Note la durée d'une image.
     * @param {number} duree - en secondes, telle que mesurée
     * @returns {boolean} vrai si `valeur` vient de changer : la toile est à refaire
     */
    noter(duree) {
        if (this.#figee || duree <= 0 || duree > PAUSE) return false;
        this.#somme += duree;
        if (++this.#images < OBSERVEES) return false;
        const moyenne = this.#somme / this.#images;
        this.#somme = this.#images = 0;
        if (this.#avant !== null && moyenne > this.#avant * 0.9) {
            // La baisse n'a rien changé (écran limité à 30 images par seconde, économie d'énergie) : elle est rendue
            this.valeur /= PAS;
            this.#figee = true;
            return true;
        }
        this.#avant = null;
        if (moyenne <= LENTE || this.valeur * PAS < FINESSE_MIN) return false;
        this.#avant = moyenne;
        this.valeur *= PAS;
        return true;
    }
}
