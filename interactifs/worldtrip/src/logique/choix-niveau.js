/*
 * Choix du niveau de difficulté sur l'écran de chargement (#574), sans DOM ni moteur 3D (testé par `npm test`).
 *
 * Le voyage est lu une fois par niveau déclaré (lireVoyage(), `niveau`) : changer de niveau change de voyage, sans rien
 * recharger. La mémoire du joueur est relue avec le contenu de **tous** les niveaux (voyageComplet()) : jouer un niveau
 * n'efface ni les objets ni les missions d'un autre.
 *
 * Seul, le joueur choisit ; à plusieurs, l'hôte choisit et ses coéquipiers voient son choix en direct, puis le niveau
 * est figé pour toute la partie (`etat.difficulte` de la librairie, #572).
 */

/** Éléments de `listes` sans doublon de `cle(element)`, dans l'ordre. */
function union(listes, cle) {
    const vus = new Map();
    for (const element of listes.flat()) if (!vus.has(cle(element))) vus.set(cle(element), element);
    return [...vus.values()];
}

/** Voyage qui réunit les points d'intérêt et les missions de tous les niveaux (`voyages` : un par niveau, mêmes destinations). */
export function voyageComplet(voyages) {
    return voyages[0].map((d, rang) => ({
        ...d,
        points: union(voyages.map((v) => v[rang].points), (p) => `${p.type}/${p.id}`),
        missions: union(voyages.map((v) => v[rang].missions), (m) => m.id),
    }));
}

/** Ce que le joueur trouve dans une destination, en texte comparable. */
const contenu = (d) => JSON.stringify([
    d.points.map((p) => [p.type, p.id, p.donnees?.nom ?? null]),
    d.missions.map((m) => m.id),
    ...['quartiers', 'lieux', 'monuments'].map((champ) => (d.plan?.[champ] ?? []).map((e) => [e.id, e.lieu ?? null])),
]);

/**
 * Le niveau change-t-il quelque chose à ce voyage ? Non pour une destination dont aucun élément ne porte de `niveaux` (le
 * marché, le village) : il n'y a alors rien à choisir, et les textes des niveaux n'y diraient rien de juste.
 */
export function niveauxDifferents(voyages) {
    return new Set(voyages.map((v) => v.map(contenu).join('\n'))).size > 1;
}

/**
 * Niveaux à proposer dans ce voyage (`proposes` : `api.difficultes.proposes()`) : un niveau optionnel (#760) que le musée a coché sans que
 * le contenu le prévoie (ni mission à ce niveau, ni départ dans une des scènes) ne l'est pas. `voyages` : id → voyage à ce niveau.
 */
export function niveauxDuVoyage(proposes, voyages) {
    const prevu = (n) => !n.optionnel || (voyages.get(n.id) ?? []).some((d) => d.missions.length || d.scene.niveaux?.some((e) => e.id === n.id));
    const niveaux = proposes.niveaux.filter(prevu);
    if (!niveaux.length || niveaux.length === proposes.niveaux.length) return proposes;
    return { niveaux, defaut: niveauDeDepart({ niveaux, defaut: proposes.defaut }), choix: niveaux.length > 1 };
}

/** Niveau coché à l'ouverture : le dernier joué s'il est dans `niveaux` (proposés et ouverts), sinon celui du musée, sinon le premier. */
export function niveauDeDepart({ niveaux, defaut }, dernier = null) {
    return [dernier, defaut].find((id) => niveaux.some((n) => n.id === id)) ?? niveaux[0]?.id ?? defaut;
}

/**
 * Ce que montre l'écran de chargement : { mode, id, niveaux, texte, pret }.
 * - `mode` : 'aucun' (rien), 'ligne' (`texte` : « Niveau : 1 · Premiers pas · environ 20 min »), 'choix' (cartes à cocher),
 *   'attente' (cartes en lecture seule, l'hôte choisit) ;
 * - `id` : niveau joué ou coché (null : le jeu n'en déclare pas) ; `niveaux` : les cartes à montrer ;
 * - `pret` : le niveau ne changera plus, le décor peut recevoir ses personnages.
 *
 * `declares` : niveaux du manifeste ; `proposes` : `api.difficultes.proposes()` ; `differents` : niveauxDifferents() ;
 * `choisi` : niveau coché par ce joueur ; `fixe` : déjà choisi pour ce voyage (destination suivante, `?niveau=`) ;
 * `groupe` : { id, figee, hote } de la partie de voyage, ou null (voyage seul). Un niveau de la partie que ce lancement ne
 * propose pas (réglage changé, autre placement) est montré quand même : c'est celui qu'on joue.
 * `verrous` (#697) : { id: raison } des niveaux fermés ici ; celui qui choisit n'en a jamais un de coché. Un niveau lancé (partie figée)
 * ne se referme pas. `finis` : identifiants des niveaux que le joueur a finis ici. Chaque carte porte `verrou` ('' : ouvert) et `fini`.
 */
export function vueDuNiveau({ declares = [], proposes, differents = true, choisi = null, fixe = false, groupe = null, verrous = {}, finis = [] }) {
    const partie = groupe?.id ? groupe : null;
    let id = partie?.id ?? choisi ?? proposes.defaut;
    const choisit = !partie || partie.hote;
    const ferme = Boolean(differents && verrous[id] && choisit && !partie?.figee);
    if (ferme) id = niveauDeDepart({ ...proposes, niveaux: proposes.niveaux.filter((n) => !verrous[n.id]) });
    const vue = { mode: 'aucun', id, niveaux: [], texte: '', pret: true };
    const niveau = declares.find((n) => n.id === id);
    if (!niveau || !differents) return vue;
    const ligne = (debut, suite = '') => ({ ...vue, mode: 'ligne', texte: `${debut} : ${niveau.nom}${suite && ` · ${suite}`}` });
    if (partie?.figee) return ligne(partie.hote ? 'Niveau' : 'Niveau choisi par l’hôte');
    // Partie d'avant les niveaux (sans `difficulte`) : rien à choisir ni à attendre
    if ((fixe && !ferme) || (groupe && !partie)) return ligne('Niveau');
    const niveaux = declares.filter((n) => n.id === id || proposes.niveaux.some((p) => p.id === n.id))
        .map((n) => ({ ...n, verrou: verrous[n.id] ?? '', fini: finis.includes(n.id) }));
    if (niveaux.length < 2) return ligne('Niveau', niveau.duree);
    return { ...vue, mode: choisit ? 'choix' : 'attente', niveaux, pret: false };
}
