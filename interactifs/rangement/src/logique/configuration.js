/*
 * Contrôles de la configuration du jeu (réglée dans l'admin) : suite des entrepôts, temps, annulations, plans ajoutés
 * par le musée. Le contrôle à l'enregistrement dans l'admin (jeu de données) reprendra ces règles (#348).
 */
import { CAISSES_PAR_DIFFICULTE, DIFFICULTES, erreursDeFormat } from './plan.js';
import { TROP_LONGUE, validerPlan } from './solveur.js';
import { reglages } from './jeu.js';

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
    // Format seulement : la validation complète (solveur, toutes les affectations) a lieu au chargement du jeu, un
    // plan par image (`validerPlansDuMusee()`), pour ne pas bloquer l'affichage.
    plans.forEach((p, i) => {
        for (const e of erreursDeFormat(p?.plan ?? [], p?.difficulte ?? null)) erreurs.push(`plan ${p?.id ?? i + 1} : ${e}`);
    });
    return erreurs;
}

/**
 * Plans ajoutés par le musée, validés au chargement du jeu (même validation que la bibliothèque), un plan par image
 * (`attendre()` : ex. `() => new Promise(requestAnimationFrame)`). Un plan invalide, ou trop long à valider
 * (`limiteMs`, 2 s : le solveur s'arrête à cette échéance), est écarté avec un message en console ; le jeu garde
 * alors la bibliothèque pour sa difficulté.
 *
 * @param {Array<{id: string, difficulte: string, plan: string[]}>} plans
 * @returns {Promise<Array>} les plans valides
 */
export async function validerPlansDuMusee(plans, { attendre = async () => {}, limiteMs = 2000, journal = console, maintenant = () => Date.now(), valider = validerPlan } = {}) {
    const valides = [];
    for (const p of Array.isArray(plans) ? plans : []) {
        await attendre();
        // L'échéance arrête le solveur lui-même : un plan trop long n'immobilise pas l'affichage au-delà de `limiteMs`
        const echeance = maintenant() + limiteMs;
        const erreurs = valider(p?.plan ?? [], p?.difficulte ?? null, { echeance, horloge: maintenant });
        if (erreurs.includes(TROP_LONGUE)) journal.warn(`Plan ${p?.id ?? '?'} écarté : validation trop longue (plus de ${limiteMs} ms)`);
        else if (erreurs.length) journal.warn(`Plan ${p?.id ?? '?'} écarté : ${erreurs[0]}`);
        else valides.push(p);
    }
    return valides;
}

/**
 * Entrepôts de la configuration, avec les valeurs du jeu pour ce qui manque (pour les contrôler par
 * `erreursDeConfiguration()`). Les plans du musée sont contrôlés un à un par `validerPlansDuMusee()` : un plan invalide
 * n'écarte que lui-même.
 */
export function reglagesBruts(config) {
    const defaut = reglages({});
    return {
        difficultes: config.difficultes ?? defaut.difficultes,
        caissesParEntrepot: config.caissesParEntrepot ?? defaut.caisses,
        plans: [],
    };
}
