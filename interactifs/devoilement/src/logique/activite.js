/*
 * Écran du musée (#638) : « Toujours là ? » s'affiche après un temps sans action. Pendant une séquence qui se joue seule,
 * le joueur n'a rien à toucher : le jeu signale qu'il est là (`api.poste.signalerActivite()`, sans effet ailleurs).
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
 * Le joueur regarde-t-il la manche sans pouvoir y agir ? Éliminé, alors que d'autres jouent encore. Seulement s'il a joué
 * cette manche (`aJoue`) : le mineur d'un joueur parti perd aussi ses vies, et l'écran doit se libérer. Pas en pause.
 */
export const regardeLaManche = ({ elimine, fini, pause, aJoue }) => Boolean(elimine && aJoue && !fini && !pause);
