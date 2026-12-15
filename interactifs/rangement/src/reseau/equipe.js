/*
 * Lien avec l'équipe (#347), une même interface pour les deux façons de jouer :
 * - en ligne : la partie de la librairie (`api.multijoueur.partie`) : état partagé écrit par `modifier()`, positions
 *   des dockers par la brique `partie.positions()` (signal éphémère `pos`, #369), présence, bots animés par cette page
 *   (`partie.bots()`) ;
 * - hors ligne (sans Navinum) : une équipe locale, le joueur et son bot sur cet appareil ; `modifier()` applique tout
 *   de suite, comme un serveur sans concurrent.
 *
 * Interface : `moi()`, `joueurs()` (humains dans l'ordre de la partie, puis bots : `{ nom, bot, pilote, id, parti }`),
 * `presents()`, `arbitre()` (nom de l'arbitre, #441), `bots()` (`{ id, nom, niveau }` animés ici), `modifier(fn)`, `actuel()`, `onEtat(cb)`,
 * `signaler(position, bot)`, `onPosition(cb)`, `oublierPositions()`, `arreter()` ; `onEtat` et `onPosition` rendent
 * leur fonction de désabonnement. En ligne seulement : `attendre(condition, options)` (attente garantie de la librairie,
 * #428, voir `attendreAnnonce`).
 */

/** Type du signal des positions de dockers : `{ x, y, e }` (`e` : rang de l'entrepôt). */
export const SIGNAL_POSITION = 'pos';
/** Battement des positions à l'arrêt (ms) : un joueur qui revient retrouve les dockers immobiles. */
export const BATTEMENT = 3000;

/**
 * En ligne. Les positions passent par la brique de la librairie : seul ce qui change part (chaque pas), un battement
 * toutes les `BATTEMENT` ms à l'arrêt, et tout est renvoyé quand un joueur arrive.
 */
export function equipeEnLigne(partie) {
    const positions = partie.positions({ type: SIGNAL_POSITION, battement: BATTEMENT });
    return {
        enLigne: true,
        moi: () => partie.etat().moi,
        joueurs: () => partie.etat().joueurs,
        presents: () => partie.etat().presents,
        /** Arbitre selon la librairie (#441) : une page cachée (veille) le cède, et ne le reprend qu'après relecture. */
        arbitre: () => partie.arbitre(),
        bots: () => partie.bots(),
        modifier: async (fn) => (await partie.etatPartage.modifier(fn)).etat,
        actuel: () => partie.etatPartage.actuel()?.etat ?? null,
        onEtat: (cb) => partie.onEtatPartage(({ etat }) => cb(etat)),
        signaler: (position, bot = null) => positions.envoyer(position, bot ? { bot } : {}),
        onPosition: (cb) => positions.onPosition((s) => {
            if (s.donnees) cb(s.joueur, s.donnees);
        }),
        /** Plus de battement (hors d'un entrepôt en cours, la position ne sert à personne) ; reprend au prochain envoi. */
        oublierPositions: () => positions.oublier(),
        arreter: () => positions.arreter(),
        attendre: (condition, options) => partie.attendre(condition, options),
    };
}

/**
 * Attend une annonce de l'état partagé (#428) par l'attente garantie de la librairie (`partie.attendre()`) : tant
 * qu'elle manque (publication perdue pendant la veille du téléphone, flux muet), l'état partagé est relu à intervalle
 * croissant. `annonce` vient de `annonceAttendue()` (`{ nom, condition, delaiMax }`) ; une seule attente par nom dans
 * `attentes` (Map nom → AbortController). `recue(valeur)` reçoit la valeur de la condition, jamais après un abandon.
 * Hors ligne (équipe locale, sans `attendre`) : rien, tout arrive tout de suite.
 * @returns {boolean} true si une attente a commencé
 */
export function attendreAnnonce(equipe, attentes, annonce, recue) {
    if (!annonce || attentes.has(annonce.nom) || typeof equipe?.attendre !== 'function') return false;
    const controle = new AbortController();
    attentes.set(annonce.nom, controle);
    const options = { nom: annonce.nom, signal: controle.signal, ...(Number.isFinite(annonce.delaiMax) ? { delaiMax: annonce.delaiMax } : {}) };
    Promise.resolve(equipe.attendre(annonce.condition, options)).catch(() => null).then((valeur) => {
        if (attentes.get(annonce.nom) === controle) attentes.delete(annonce.nom);
        if (valeur !== null && valeur !== undefined && !controle.signal.aborted) recue(valeur);
    });
    return true;
}

/** Abandonne toutes les attentes d'annonce en cours (équipe débranchée). */
export function abandonnerAttentes(attentes) {
    for (const controle of attentes.values()) controle.abort();
    attentes.clear();
}

/**
 * Équipe hors ligne : `moi` et un bot (`bot`, son libellé ; `niveau`, celui de la configuration), sur cet appareil.
 */
export function equipeLocale({ moi, bot, niveau = 'moyen' }) {
    let etat = null;
    const ecouteurs = [];
    const joueurs = [{ nom: moi, moi: true, bot: false }, { nom: bot, bot: true, pilote: true, id: 'bot-1', niveau }];
    return {
        enLigne: false,
        moi: () => moi,
        joueurs: () => joueurs.map(j => ({ ...j })),
        presents: () => [moi],
        arbitre: () => moi,
        bots: () => [{ id: 'bot-1', nom: bot, niveau }],
        modifier: async (fn) => {
            etat = fn(etat);
            const recu = etat;
            queueMicrotask(() => ecouteurs.forEach(cb => cb(recu)));
            return recu;
        },
        actuel: () => etat,
        onEtat: (cb) => {
            ecouteurs.push(cb);
            return () => ecouteurs.splice(ecouteurs.indexOf(cb), 1);
        },
        signaler: () => true,
        onPosition: () => () => {},
        oublierPositions: () => {},
        arreter: () => {},
    };
}

/** Cette page fait-elle les tâches de l'arbitre ? Toujours par `arbitre()` de l'équipe (librairie, #441). */
export function estArbitre(equipe) {
    return Boolean(equipe) && equipe.arbitre() === equipe.moi();
}
