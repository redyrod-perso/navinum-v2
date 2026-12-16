/*
 * Éditeur des énigmes (#411) : opérations sur la liste, en fonctions pures (testées dans tests/logique.test.js).
 * Une liste n'est jamais modifiée sur place : chaque opération en rend une nouvelle.
 */

/** Ajoute une énigme vide en fin de liste. */
export const ajouter = (enigmes) => [...enigmes, { question: '', solution: '' }];

/** Retire l'énigme `i` (la dernière est gardée : le schéma en demande au moins une). */
export const retirer = (enigmes, i) => (enigmes.length > 1 ? enigmes.filter((_, j) => j !== i) : enigmes);

/** Déplace l'énigme `i` de `pas` rangs (-1 : monter, 1 : descendre), sans sortir de la liste. */
export function deplacer(enigmes, i, pas) {
    const cible = i + pas;
    if (cible < 0 || cible >= enigmes.length || i < 0 || i >= enigmes.length) return enigmes;
    const copie = [...enigmes];
    [copie[i], copie[cible]] = [copie[cible], copie[i]];
    return copie;
}

/** Modifie un champ de l'énigme `i`. */
export const modifier = (enigmes, i, champ, valeur) => enigmes.map((e, j) => (j === i ? { ...e, [champ]: valeur } : e));
