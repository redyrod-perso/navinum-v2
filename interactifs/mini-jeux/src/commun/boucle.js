/*
 * Pas de temps fixe : la logique avance toujours par soixantièmes de seconde, quelle que soit la cadence de l'écran, donc
 * un jeu a la même difficulté partout et ses tests n'ont besoin ni d'écran ni d'horloge.
 */
export const PAS = 1 / 60;

/** Au-delà, l'appareil est trop lent ou la page dormait : le retard est oublié au lieu d'être rattrapé d'un coup. */
const PAS_PAR_IMAGE = 6;

/** Rend `avancer(secondes, faireUnPas)` ; `faireUnPas()` rend `false` pour arrêter (fin de la partie, pause). */
export function creerCadence() {
    let reste = 0;
    return function avancer(secondes, faireUnPas) {
        reste += Math.max(0, secondes);
        let faits = 0;
        while (reste >= PAS - 1e-9 && faits < PAS_PAR_IMAGE) {
            reste -= PAS;
            faits += 1;
            if (faireUnPas() === false) { reste = 0; break; }
        }
        if (faits === PAS_PAR_IMAGE) reste = 0;
        return faits;
    };
}

/** Boucle d'affichage : `image(secondes écoulées)` à chaque image, jusqu'à `arreter()`. */
export function demarrerBoucle(image) {
    let avant = null;
    let cle = requestAnimationFrame(function tour(t) {
        cle = requestAnimationFrame(tour);
        const secondes = avant === null ? 0 : Math.min(0.1, (t - avant) / 1000);
        avant = t;
        image(secondes);
    });
    return { arreter: () => cancelAnimationFrame(cle) };
}
