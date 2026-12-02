/*
 * Les énigmes de la mission (#262), d'après la configuration de l'interactif et l'état de l'épreuve tenu par le
 * serveur. Fonctions pures, sans DOM : testées par `npm test`.
 *
 * Une énigme = des données (`enigmes` de la configuration) : le jeu ne connaît que des TYPES génériques d'affichage
 * (code, choix, ordre, association, zone). Ce qui est secret (solution, indices, explication, anecdote) n'arrive
 * jamais dans le navigateur : le serveur vérifie les réponses (`partie.verifier`) et révèle l'explication et
 * l'anecdote une fois l'énigme résolue (`etat.epreuve.resolus[].revele`).
 */

export const TYPES = Object.freeze(['code', 'choix', 'ordre', 'association', 'zone']);
export const GRILLE_DEFAUT = Object.freeze({ colonnes: 8, lignes: 5 });

const texte = (v, max = 1200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const textes = (v, max = 300) => (Array.isArray(v) ? v.map((t) => texte(t, max)).filter(Boolean) : []);
const entier = (v, min, max, defaut) => (Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : defaut);

/**
 * Énigmes jouables de la configuration, dans l'ordre. `rang` = position dans la liste de la configuration : c'est le
 * rang de l'élément de l'épreuve côté serveur (`verifier(…, { element: rang })`), gardé même si une entrée
 * illisible est écartée. Une énigme sans type connu, sans titre ou sans ce que son type affiche est écartée.
 */
export function lireEnigmes(config) {
    const liste = Array.isArray(config?.enigmes) ? config.enigmes : [];
    const enigmes = [];
    liste.forEach((e, rang) => {
        if (!e || typeof e !== 'object') return;
        const enigme = {
            rang,
            id: texte(e.id, 40) || `enigme-${rang + 1}`,
            objet: texte(e.objet, 40),
            type: TYPES.includes(e.type) ? e.type : null,
            titre: texte(e.titre, 80),
            enonce: texte(e.enonce),
            choix: textes(e.choix, 160),
            associes: textes(e.associes, 160),
            image: texte(e.image, 200),
            texteImage: texte(e.texteImage, 300),
            colonnes: entier(e.colonnes, 2, 12, GRILLE_DEFAUT.colonnes),
            lignes: entier(e.lignes, 2, 10, GRILLE_DEFAUT.lignes),
            requiert: textes(e.requiert, 40),
            ensemble: e.ensemble === true,
        };
        if (enigme.type && enigme.titre && affichable(enigme)) enigmes.push(enigme);
    });
    return enigmes;
}

/** L'énigme a-t-elle ce que son type doit afficher ? */
function affichable(e) {
    switch (e.type) {
        case 'choix': return e.choix.length >= 2;
        case 'ordre': return e.choix.length >= 2;
        case 'association': return e.choix.length >= 2 && e.associes.length >= 2;
        case 'zone': return Boolean(e.image);
        default: return true;
    }
}

/** Énigmes cachées dans un objet de la salle. */
export function enigmesDe(enigmes, objet) {
    return enigmes.filter((e) => e.objet === objet);
}

/** Entrée de `epreuve.resolus` pour cette énigme (trouvée par l'équipe), ou null. */
export function resolution(enigme, epreuve) {
    return (epreuve?.resolus || []).find((r) => r.index === enigme.rang) ?? null;
}

/**
 * Statut d'une énigme pour ce joueur : `resolue`, `verrouillee` (une énigme qu'elle requiert n'est pas résolue :
 * le serveur refuse de la vérifier), `ouverte`, ou `hors` (pas d'épreuve : rien n'est vérifiable, entraînement hors
 * ligne).
 */
export function statut(enigme, epreuve) {
    if (!epreuve) return 'hors';
    if (resolution(enigme, epreuve)) return 'resolue';
    if ((epreuve.verrouilles || []).includes(enigme.rang)) return 'verrouillee';
    return 'ouverte';
}

/** Titres des énigmes requises encore à résoudre (pour « Résolvez d'abord … »). */
export function requisManquants(enigme, enigmes, epreuve) {
    return enigme.requiert
        .map((id) => enigmes.find((e) => e.id === id))
        .filter((e) => e && !resolution(e, epreuve))
        .map((e) => e.titre);
}

/** Énigmes résolues sur le total. */
export function progression(enigmes, epreuve) {
    return { resolues: enigmes.filter((e) => resolution(e, epreuve)).length, total: enigmes.length };
}

/** Débriefing d'une énigme résolue : qui l'a résolue, explication et anecdote révélées par le serveur ; sinon null. */
export function debriefing(enigme, epreuve) {
    const r = resolution(enigme, epreuve);
    if (!r) return null;
    return { joueur: r.joueur ?? null, explication: texte(r.revele?.explication), anecdote: texte(r.revele?.anecdote, 600) };
}

/**
 * Ce qui a changé entre deux états de l'épreuve : énigmes résolues (par qui) et énigmes qui viennent de s'ouvrir
 * pour ce joueur. Sert aux annonces (« Bob a résolu … », « Nouvelle énigme : … »).
 */
export function nouveautes(avant, apres, enigmes) {
    const resolues = enigmes
        .filter((e) => resolution(e, apres) && !resolution(e, avant))
        .map((e) => ({ enigme: e, joueur: resolution(e, apres).joueur ?? null }));
    const fermees = new Set(avant?.verrouilles || []);
    const ouvertes = avant
        ? enigmes.filter((e) => fermees.has(e.rang) && statut(e, apres) === 'ouverte')
        : [];
    return { resolues, ouvertes };
}

/** Libellé court d'un statut (liste des énigmes d'un objet). */
export function libelleStatut(s) {
    return { resolue: 'résolue', verrouillee: 'fermée', ouverte: 'à résoudre', hors: 'en équipe seulement' }[s] ?? '';
}
