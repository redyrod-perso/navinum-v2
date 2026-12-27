/*
 * Écran du musée (#638) : « Toujours là ? » s'affiche après un temps sans action. Pendant une séquence qui se joue seule,
 * le joueur n'a rien à toucher : le jeu signale qu'il est là (`api.poste.signalerActivite()`, sans effet ailleurs). Sans DOM
 * (testé par `npm test`).
 */

/** Rappel (ms), plus court que le plus petit délai réglable dans l'admin (20 s). */
export const RAPPEL = 10000;

/**
 * Rend `(enCours, maintenant)`, à appeler régulièrement : `signaler()` au début de la séquence, puis toutes les RAPPEL ms ;
 * plus rien dès qu'elle s'arrête, l'écran abandonné se libère.
 */
export function rappelerActivite(signaler) {
    let dernier = null;
    return (enCours, maintenant) => {
        if (!enCours) dernier = null;
        else if (dernier === null || maintenant - dernier >= RAPPEL) {
            dernier = maintenant;
            signaler();
        }
    };
}

/**
 * Le jeu avance-t-il sans le joueur ? À bord (`traversee` : secondes, ou null), ou en marche vers un lieu proche choisi dans
 * la bulle de Lou (`enMarche`), ou le photographe travaille (`sequence`, #656, dans son propre panneau). Autre panneau ouvert : le joueur
 * s'en sert, ou il est parti.
 */
export const seJoueSeul = ({ traversee, enMarche, panneau, sequence = false }) => sequence || ((traversee !== null || enMarche) && !panneau);
