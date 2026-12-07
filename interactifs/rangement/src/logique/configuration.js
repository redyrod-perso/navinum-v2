/*
 * Contrôles de la configuration du jeu (réglée dans l'admin) : suite des entrepôts, temps, annulations, plans ajoutés
 * par le musée. Le contrôle à l'enregistrement dans l'admin (jeu de données) reprendra ces règles (#348).
 */
import { CAISSES_PAR_DIFFICULTE, DIFFICULTES } from './plan.js';
import { validerPlan } from './solveur.js';

/** Entrepôts d'une partie : de 1 à 6. */
export const ENTREPOTS_MAX = 6;

/**
 * Erreurs de la configuration (liste vide : correcte).
 * - `difficultes` et `caissesParEntrepot` : même longueur (1 à 6), une difficulté connue et son nombre de caisses
 *   (3 facile, 4 moyen, 5 difficile) par entrepôt ;
 * - `tempsLimite` (facultatif) : secondes par difficulté, entier ≥ 0 (0 : sans limite) ;
 * - `annulations` (facultatif) : entier ≥ 0 ;
 * - `plans` (facultatif) : plans ajoutés par le musée `[{ id, difficulte, plan }]`, chacun valide (section 7).
 */
export function erreursDeConfiguration(config = {}) {
    const erreurs = [];
    const { difficultes, caissesParEntrepot, tempsLimite, annulations, plans = [] } = config;
    if (!Array.isArray(difficultes) || difficultes.length < 1 || difficultes.length > ENTREPOTS_MAX) {
        erreurs.push(`difficultes : de 1 à ${ENTREPOTS_MAX} entrepôts`);
    } else if (!Array.isArray(caissesParEntrepot) || caissesParEntrepot.length !== difficultes.length) {
        erreurs.push('caissesParEntrepot : autant de valeurs que de difficultés');
    } else {
        difficultes.forEach((d, i) => {
            if (!DIFFICULTES.includes(d)) erreurs.push(`entrepôt ${i + 1} : difficulté inconnue (${d})`);
            else if (caissesParEntrepot[i] !== CAISSES_PAR_DIFFICULTE[d]) erreurs.push(`entrepôt ${i + 1} : ${CAISSES_PAR_DIFFICULTE[d]} caisses pour un entrepôt ${d}`);
        });
    }
    if (tempsLimite !== undefined) {
        for (const d of DIFFICULTES) {
            const t = tempsLimite?.[d];
            if (t !== undefined && (!Number.isInteger(t) || t < 0)) erreurs.push(`tempsLimite.${d} : un nombre entier de secondes, 0 ou plus`);
        }
    }
    if (annulations !== undefined && (!Number.isInteger(annulations) || annulations < 0)) erreurs.push('annulations : un entier, 0 ou plus');
    if (!Array.isArray(plans)) return [...erreurs, 'plans : une liste'];
    plans.forEach((p, i) => {
        for (const e of validerPlan(p?.plan ?? [], p?.difficulte ?? null)) erreurs.push(`plan ${p?.id ?? i + 1} : ${e}`);
    });
    return erreurs;
}
