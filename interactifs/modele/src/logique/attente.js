/*
 * Attente garantie (#428) : un jeu à plusieurs n'attend jamais une annonce (départ de la partie, annonce de l'hôte
 * dans l'état partagé) sur la seule publication temps réel, qu'un téléphone en veille ou un flux muet peut manquer.
 * `partie.attendre(condition, options)` de la librairie relit l'état à intervalle croissant (2 s, 4 s, puis 8 s)
 * jusqu'à ce que la condition soit remplie ; les relectures passent par `onChange` et `onEtatPartage`, donc par les
 * écrans du jeu. Voir `docs/projet/kit-developpeur.md`, « Ne jamais attendre une annonce sans relecture ».
 */

/**
 * Attend une annonce, une seule fois par `nom` dans `attentes` (Map nom → AbortController). `recue(valeur)` reçoit la
 * valeur rendue par `condition(etat, partage)`, jamais si l'attente est abandonnée.
 * @returns {boolean} true si l'attente commence (false : déjà en cours, ou partie sans `attendre`)
 */
export function attendreAnnonce(partie, attentes, nom, condition, recue = () => {}) {
    if (attentes.has(nom) || typeof partie?.attendre !== 'function') return false;
    const controle = new AbortController();
    attentes.set(nom, controle);
    partie.attendre(condition, { nom, signal: controle.signal }).catch(() => null).then((valeur) => {
        if (attentes.get(nom) === controle) attentes.delete(nom);
        if (valeur !== null && valeur !== undefined && !controle.signal.aborted) recue(valeur);
    });
    return true;
}

/** Abandonne toutes les attentes en cours (la partie est quittée, ou l'écran qui attendait n'est plus là). */
export function abandonnerAttentes(attentes) {
    for (const controle of attentes.values()) controle.abort();
    attentes.clear();
}

/** Condition du départ de la partie : le salon (`lobby`) est quitté (partie lancée, ou joueur sorti). */
export const departDeLaPartie = (etat) => etat.etape !== 'lobby';
