/*
 * Contrôles des plans embarqués, partagés par bibliotheque-<lot>.test.js (#362) : les plans sont répartis en lots, un
 * fichier de test par lot, que `node --test` joue en parallèle. Un plan ajouté entre de lui-même dans un lot.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alleger, lirePlan, miroir } from '../src/logique/plan.js';
import { PLANS } from '../src/logique/plans.js';
import { nonLivrables, resoudre, validerPlan } from '../src/logique/solveur.js';

export const LOTS = 8;
/** Cases d'architecture qui doivent différer entre un plan ajouté et tout autre plan. */
export const DIFFERENCES_MIN = 12;
/** Les 20 plans d'origine : beaucoup partagent la même architecture, seuls les plans ajoutés ensuite sont comparés. */
export const PREMIERS_PLANS = new Set(['f01', 'f02', 'f03', 'f04', 'f05', 'm01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08',
    'd01', 'd02', 'd03', 'd04', 'd05', 'd06', 'd07']);

/** Plans du lot `n` (1 à LOTS) : un sur LOTS, pour répartir les plans difficiles, les plus longs à valider. */
export const lot = (n) => PLANS.filter((_, i) => i % LOTS === n - 1);

const architecture = (plan) => plan.map(l => l.replace(/[cd=]/g, '.').replace(/[BX]/g, '#')).join('');

/** Nombre de cases (vide, bloc, échelle, zone) qui changent d'un plan à l'autre, ou à son miroir s'il est plus proche. */
export function differences(a, b) {
    const ecart = (x, y) => [...x].filter((c, i) => c !== y[i]).length;
    return Math.min(ecart(architecture(a), architecture(b)), ecart(architecture(a), architecture(miroir(b))));
}

/** Déclare les tests des plans du lot `n`. */
export function testerLot(n) {
    for (const p of lot(n)) {
        test(`plan ${p.id} (${p.difficulte}) et son miroir passent la validation`, () => {
            const debut = Date.now();
            assert.deepEqual(validerPlan(p.plan, p.difficulte), [], 'toutes les affectations, miroir, règles de difficulté');
            assert.ok(Date.now() - debut < 2000, 'validation en moins de 2 s (limite des plans du musée au chargement)');
            assert.equal(resoudre(lirePlan(p.plan)).poussees, p.poussees, 'nombre minimal de poussées (affectation la plus favorable) noté dans la bibliothèque');
        });
        // validerPlan ne vérifie les affectations que sur le plan, par symétrie : ici, sur le miroir lui-même
        test(`plan ${p.id} : son miroir reste soluble pour chaque affectation`, () => {
            assert.deepEqual(nonLivrables(lirePlan(miroir(p.plan))), { manquantes: [], complete: true });
        });
        // Sans difficulté : un plan difficile allégé n'a plus de caisse lourde, le reste de la validation s'applique
        if (p.plan.some(l => l.includes('='))) {
            test(`#360 : plan ${p.id} allégé (seul avec le bot) : soluble, en miroir, pour chaque affectation`, () => {
                assert.deepEqual(validerPlan(alleger(p.plan)), []);
            });
        }
    }
}
