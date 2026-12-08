/*
 * Lien avec l'équipe (#347), une même interface pour les deux façons de jouer :
 * - en ligne : la partie de la librairie (`api.multijoueur.partie`) : état partagé écrit par `modifier()`, signal
 *   éphémère `pos` pour les dockers, présence, bots animés par cette page (`partie.bots()`) ;
 * - hors ligne (sans Navinum) : une équipe locale, le joueur et son bot sur cet appareil ; `modifier()` applique tout
 *   de suite, comme un serveur sans concurrent.
 *
 * Interface : `moi()`, `joueurs()` (humains dans l'ordre de la partie, puis bots : `{ nom, bot, pilote, id, parti }`),
 * `presents()`, `bots()` (`{ id, nom, niveau }` animés ici), `modifier(fn)`, `actuel()`, `onEtat(cb)`,
 * `signaler(position, bot)`, `onPosition(cb)` ; `onEtat` et `onPosition` rendent leur fonction de désabonnement.
 */

/** Type du signal des positions de dockers : `{ x, y, e }` (`e` : rang de l'entrepôt). */
export const SIGNAL_POSITION = 'pos';

export function equipeEnLigne(partie) {
    return {
        enLigne: true,
        moi: () => partie.etat().moi,
        joueurs: () => partie.etat().joueurs,
        presents: () => partie.etat().presents,
        bots: () => partie.bots(),
        modifier: async (fn) => (await partie.etatPartage.modifier(fn)).etat,
        actuel: () => partie.etatPartage.actuel()?.etat ?? null,
        onEtat: (cb) => partie.onEtatPartage(({ etat }) => cb(etat)),
        signaler: (position, bot = null) => partie.signaler(SIGNAL_POSITION, position, bot ? { bot } : {}),
        onPosition: (cb) => partie.onSignal((s) => {
            if (s.type !== SIGNAL_POSITION || s.moi || s.pilote || !s.donnees) return;
            cb(s.joueur, s.donnees);
        }),
    };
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
    };
}
