/*
 * Ce que le serveur tient pendant la partie (#348) : lots tirés au démarrage, objets à lui passer, fin de partie qu'il
 * décide. Fonctions pures, à côté de l'état partagé de l'équipe (`equipe.js`).
 */
import { Abandon, finir } from './equipe.js';

/**
 * Lots tirés par le serveur (#345, `etat().epreuve.lots`) pour l'état partagé : éléments et étiquettes à poser (les
 * propositions, bonnes zones du lot mélangées). Null s'ils ne vont pas avec les entrepôts (`caisses` : caisses de
 * chacun) : autant de lots, de la bonne taille, avec une étiquette par élément.
 * @param {Array<{elements: number[], propositions: (string[]|null)}>} lots
 * @param {number[]} caisses
 * @returns {Array<{elements: number[], etiquettes: string[]}>|null}
 */
export function lotsDuServeur(lots, caisses) {
    if (!Array.isArray(lots) || lots.length !== caisses.length) return null;
    const ok = lots.every((l, i) => Array.isArray(l?.elements) && l.elements.length === caisses[i] && l.elements.every(Number.isInteger)
        && Array.isArray(l.propositions) && l.propositions.length === l.elements.length && l.propositions.every(p => typeof p === 'string'));
    return ok ? lots.map(l => ({ elements: [...l.elements], etiquettes: [...l.propositions] })) : null;
}

/**
 * Lots du départ d'une partie en ligne (#506) : `undefined` tant que le serveur n'a pas donné l'épreuve (l'hôte passe
 * en cours avant sa réponse : départ optimiste ; on attend), sinon {@link lotsDuServeur} (null : lots qui ne vont pas
 * avec les entrepôts, vraie erreur de configuration).
 * @param {{lots: Array}|null} epreuve - `etat().epreuve` de la partie
 * @param {number[]} caisses
 */
export function lotsDuDepart(epreuve, caisses) {
    if (!epreuve) return undefined;
    return lotsDuServeur(epreuve.lots, caisses);
}

/**
 * Éléments à passer au serveur (`partie.passer`) : ceux des entrepôts déjà réglés dans l'état partagé (tous si la partie
 * est finie) qui ne sont ni trouvés ni passés par le serveur. L'arbitre écrit d'abord la fin de l'entrepôt, puis passe :
 * s'il part entre les deux, le suivant le fait.
 * @param {number[]} regles - éléments trouvés ou passés par le serveur
 */
export function aPasserAuServeur(etat, regles) {
    if (!etat) return [];
    const fini = etat.fin ? etat.lots.length : etat.entrepot;
    return etat.lots.slice(0, fini).flatMap(l => l.elements).filter(e => !regles.includes(e));
}

/**
 * Fin de partie décidée par le serveur (#348) : le dernier verdict juste termine l'épreuve, et l'état partagé ne peut
 * plus être écrit (le verdict est demandé avant d'écrire la caisse fixée). Chaque appareil déduit alors la même fin du
 * dernier état partagé et des éléments trouvés par le serveur (`trouves`) : ces caisses fixées, puis l'entrepôt réglé
 * comme par `finir()` à l'heure de la fin (`fin`, heure du serveur). Rend l'état tel quel s'il est déjà fini.
 */
export function finParLeServeur(etat, ctx, { trouves, fin }) {
    if (!etat || etat.fin) return etat;
    const nouvelles = etat.caisses.filter(c => !c.fixee && trouves.includes(c.element)).map(c => c.element);
    const lu = {
        ...etat,
        caisses: etat.caisses.map(c => (nouvelles.includes(c.element) ? { ...c, fixee: true } : c)),
        inventaire: [...etat.inventaire, ...nouvelles],
    };
    try {
        const r = finir(lu, { ...ctx, entrepot: etat.entrepot }, { maintenant: Math.max(fin, etat.debut) });
        return r.etat.fin ? r.etat : { ...lu, fin: true, bilan: r.bilan };
    } catch (e) {
        if (!(e instanceof Abandon)) throw e;
        return { ...lu, fin: true, bilan: null };
    }
}
