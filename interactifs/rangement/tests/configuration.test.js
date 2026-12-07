// Contrôles de la configuration (entrepôts, temps, annulations, plans du musée). Logique pure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { erreursDeConfiguration } from '../src/logique/configuration.js';
import { PLANS } from '../src/logique/plans.js';

const BASE = { difficultes: ['facile', 'moyen', 'difficile'], caissesParEntrepot: [3, 4, 5] };

test('configuration par défaut correcte ; plans du musée validés comme ceux du jeu', () => {
    assert.deepEqual(erreursDeConfiguration({ ...BASE, tempsLimite: { facile: 180, moyen: 300, difficile: 0 }, annulations: 3 }), []);
    assert.deepEqual(erreursDeConfiguration({ ...BASE, plans: [PLANS[0], PLANS[19]] }), []);
    const casse = { id: 'musee-1', difficulte: 'facile', plan: PLANS[0].plan.slice(1) };
    assert.match(erreursDeConfiguration({ ...BASE, plans: [casse] }).join(), /plan musee-1 : 11 lignes/);
});

test('entrepôts : 1 à 6, même longueur, nombre de caisses de la difficulté', () => {
    assert.match(erreursDeConfiguration({ difficultes: [], caissesParEntrepot: [] }).join(), /de 1 à 6/);
    assert.match(erreursDeConfiguration({ difficultes: Array(7).fill('facile'), caissesParEntrepot: Array(7).fill(3) }).join(), /de 1 à 6/);
    assert.match(erreursDeConfiguration({ ...BASE, caissesParEntrepot: [3, 4] }).join(), /autant de valeurs/);
    assert.match(erreursDeConfiguration({ ...BASE, caissesParEntrepot: [3, 5, 5] }).join(), /entrepôt 2 : 4 caisses/);
    assert.match(erreursDeConfiguration({ ...BASE, difficultes: ['facile', 'extreme', 'difficile'] }).join(), /difficulté inconnue/);
});

test('temps limite et annulations : entiers, 0 ou plus', () => {
    assert.match(erreursDeConfiguration({ ...BASE, tempsLimite: { moyen: -1 } }).join(), /tempsLimite.moyen/);
    assert.match(erreursDeConfiguration({ ...BASE, tempsLimite: { facile: 1.5 } }).join(), /tempsLimite.facile/);
    assert.match(erreursDeConfiguration({ ...BASE, annulations: -2 }).join(), /annulations/);
    assert.match(erreursDeConfiguration({ ...BASE, plans: 'aucun' }).join(), /plans : une liste/);
});
