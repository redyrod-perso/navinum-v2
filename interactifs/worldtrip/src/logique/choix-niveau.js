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

/** Niveau coché à l'ouverture : le dernier joué s'il est encore proposé, sinon celui par défaut du musée. */
export function niveauDeDepart({ niveaux, defaut }, dernier = null) {
    return niveaux.some((n) => n.id === dernier) ? dernier : defaut;
}

/**
 * Ce que montre l'écran de chargement : { mode, id, niveaux, texte, pret }.
 * - `mode` : 'aucun' (rien), 'ligne' (`texte` : « Niveau : Découverte · environ 20 min »), 'choix' (cartes à cocher),
 *   'attente' (cartes en lecture seule, l'hôte choisit) ;
 * - `id` : niveau joué ou coché (null : le jeu n'en déclare pas) ; `niveaux` : les cartes à montrer ;
 * - `pret` : le niveau ne changera plus, le décor peut recevoir ses personnages.
 *
 * `declares` : niveaux du manifeste ; `proposes` : `api.difficultes.proposes()` ; `differents` : niveauxDifferents() ;
 * `choisi` : niveau coché par ce joueur ; `fixe` : déjà choisi pour ce voyage (destination suivante, `?niveau=`) ;
 * `groupe` : { id, figee, hote } de la partie de voyage, ou null (voyage seul). Un niveau de la partie que ce lancement ne
 * propose pas (réglage changé, autre placement) est montré quand même : c'est celui qu'on joue.
 */
export function vueDuNiveau({ declares = [], proposes, differents = true, choisi = null, fixe = false, groupe = null }) {
    const partie = groupe?.id ? groupe : null;
    const id = partie?.id ?? choisi ?? proposes.defaut;
    const vue = { mode: 'aucun', id, niveaux: [], texte: '', pret: true };
    const niveau = declares.find((n) => n.id === id);
    if (!niveau || !differents) return vue;
    const ligne = (debut, suite = '') => ({ ...vue, mode: 'ligne', texte: `${debut} : ${niveau.nom}${suite && ` · ${suite}`}` });
    if (partie?.figee) return ligne(partie.hote ? 'Niveau' : 'Niveau choisi par l’hôte');
    // Partie d'avant les niveaux (sans `difficulte`) : rien à choisir ni à attendre
    if (fixe || (groupe && !partie)) return ligne('Niveau');
    const niveaux = declares.filter((n) => n.id === id || proposes.niveaux.some((p) => p.id === n.id));
    if (niveaux.length < 2) return ligne('Niveau', niveau.duree);
    return { ...vue, mode: !partie || partie.hote ? 'choix' : 'attente', niveaux, pret: false };
}
