/*
 * Savoir de la partie (#348, partie 2) : carnets répartis, indices du bot, verdict déjà réglé, inventaire du joueur.
 * Fonctions pures : elles lisent l'état de la partie tenu par le serveur (`partie.etat()`), jamais une bonne zone.
 */

/**
 * Verdict d'une caisse quand le serveur répond `deja` (objet déjà réglé, par un autre appareil) : juste s'il a été
 * trouvé, faux s'il a été passé, null si l'épreuve reçue ne le dit pas (le jeu redemandera). La réponse de
 * `partie.verifier()` porte la session à jour : la librairie l'applique avant de rendre la main, l'épreuve lue après
 * l'appel est donc celle du serveur, même si la publication temps réel n'est pas encore arrivée.
 * @param {{resolus?: Array<{index: number}>, passes?: Array<{index: number}>}|null} epreuve - `partie.etat().epreuve`
 * @param {number} element
 * @returns {boolean|null}
 */
export function verdictDeja(epreuve, element) {
    if ((epreuve?.resolus ?? []).some(r => r.index === element)) return true;
    if ((epreuve?.passes ?? []).some(r => r.index === element)) return false;
    return null;
}

/**
 * Pages du carnet (`carnets`, réparties par le serveur) : les miennes (ma part, avec celles que j'ai déjà partagées) et
 * celles que l'équipe a partagées (les autres joueurs ; les miennes sont déjà dans « miennes »).
 * @param {Array<{element: string, valeur: *}>} part - `partie.part()` / `onPart`
 * @param {Array<{element: string, joueur: string, valeur: *}>} partages - `partie.etat().partages`
 * @param {string} moi
 * @param {string} [cle='/carnets'] - pointeur de la liste répartie
 */
export function pagesDuCarnet(part, partages, moi, cle = '/carnets') {
    const page = (e) => typeof e?.element === 'string' && e.element.startsWith(`${cle}/`) && typeof e.valeur === 'string' && e.valeur !== '';
    const partagees = new Set((partages ?? []).filter(page).map(p => p.element));
    return {
        miennes: (part ?? []).filter(page).map(e => ({ element: e.element, texte: e.valeur, partagee: partagees.has(e.element) })),
        equipe: (partages ?? []).filter(p => page(p) && p.joueur !== moi).map(p => ({ element: p.element, joueur: p.joueur, texte: p.valeur })),
    };
}

/**
 * Indices déjà révélés (indices d'équipe, `epreuve.indices` : rang → `[{ texte }]`) pour les objets `elements`, dans
 * leur ordre : la « page du carnet » du bot.
 * @returns {Array<{element: number, textes: string[]}>}
 */
export function indicesRevele(indices, elements) {
    return elements
        .map(element => ({ element, textes: (indices?.[element] ?? indices?.[String(element)] ?? []).map(i => i?.texte).filter(t => typeof t === 'string' && t) }))
        .filter(i => i.textes.length);
}

/** Noms gardés au plus dans l'inventaire du joueur, et taille de la mémoire visée (`api.memoire` : 32 Ko au plus). */
export const INVENTAIRE_MAX = 60;
export const MEMOIRE_OCTETS = 3500;

/**
 * Inventaire du joueur gardé dans `api.memoire` d'une partie à l'autre : les noms des marchandises qu'il a déjà rangées
 * (jamais leur zone ni leur fiche, secrets du musée). Ajoute `noms` sans doublon et garde les autres clés de la mémoire ;
 * au-delà de `INVENTAIRE_MAX` noms ou de `MEMOIRE_OCTETS` octets, les plus anciens sont oubliés.
 * @param {Object|null} memoire - `api.memoire.lire()`
 * @param {string[]} noms - marchandises rangées pendant cette partie
 * @returns {Object} mémoire à écrire
 */
export function fusionnerInventaire(memoire, noms) {
    const base = memoire && typeof memoire === 'object' && !Array.isArray(memoire) ? memoire : {};
    const avant = Array.isArray(base.inventaire) ? base.inventaire.filter(n => typeof n === 'string') : [];
    const ajoutes = noms.filter(n => typeof n === 'string' && n && !avant.includes(n));
    let inventaire = [...new Set([...avant, ...ajoutes])].slice(-INVENTAIRE_MAX);
    const taille = (inv) => new TextEncoder().encode(JSON.stringify({ ...base, inventaire: inv })).length;
    while (inventaire.length && taille(inventaire) > MEMOIRE_OCTETS) inventaire = inventaire.slice(1);
    return { ...base, inventaire };
}

/** Noms de l'inventaire de la mémoire (liste vide si elle n'en a pas). */
export function inventaireDe(memoire) {
    return Array.isArray(memoire?.inventaire) ? memoire.inventaire.filter(n => typeof n === 'string') : [];
}
