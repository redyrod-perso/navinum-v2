/*
 * Compte à rebours qui s'arrête en pause (#253) : le quiz du cartel garde ses secondes pendant la pause et les reprend
 * au retour. Pur : l'horloge est passée en paramètre (`performance.now()` dans le jeu, une horloge simulée en test).
 */

/**
 * @param {number} duree - secondes au départ
 * @param {() => number} horloge - temps courant en millisecondes
 */
export function creerChrono(duree, horloge) {
    let ecoule = 0;           // secondes écoulées hors pause, jusqu'à `depuis`
    let depuis = horloge();   // instant de la dernière reprise (null : en pause)
    const courant = () => ecoule + (depuis === null ? 0 : (horloge() - depuis) / 1000);
    return {
        /** Secondes restantes (jamais négatives), figées pendant la pause. */
        restant: () => Math.max(0, duree - courant()),
        enPause: () => depuis === null,
        /** Fige le temps restant (sans effet si déjà en pause). */
        pause() {
            if (depuis === null) return;
            ecoule = courant();
            depuis = null;
        },
        /** Reprend là où le temps s'était arrêté (sans effet hors pause). */
        reprendre() {
            if (depuis !== null) return;
            depuis = horloge();
        },
    };
}
