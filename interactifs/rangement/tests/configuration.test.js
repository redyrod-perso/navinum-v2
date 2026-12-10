// Contrôles de la configuration (entrepôts, temps, annulations, plans du musée). Logique pure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { erreursDeConfiguration, reglagesBruts, validerPlansDuMusee } from '../src/logique/configuration.js';
import { reglages } from '../src/logique/jeu.js';
import { PLANS } from '../src/logique/plans.js';

const BASE = { difficultes: ['facile', 'moyen', 'difficile'], caissesParEntrepot: [3, 4, 5] };

test('configuration par défaut correcte ; format des plans du musée contrôlé (le solveur passe au chargement)', () => {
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

test('plans du musée validés au chargement, un par image : invalides et trop longs écartés, avec un message', async () => {
    const messages = [];
    const journal = { warn: m => messages.push(m) };
    let images = 0;
    const casse = { id: 'musee-casse', difficulte: 'facile', plan: PLANS[0].plan.slice(1) };
    const valides = await validerPlansDuMusee([PLANS[0], casse], { journal, attendre: async () => { images++; } });
    assert.deepEqual(valides.map(p => p.id), [PLANS[0].id]);
    assert.equal(images, 2, 'un plan par image');
    assert.match(messages[0], /musee-casse écarté : 11 lignes/);

    // Horloge simulée : 1 ms par lecture. La validation complète d'un plan difficile lit l'horloge des milliers de
    // fois ; avec une limite de 50 ms, le solveur s'arrête à l'échéance, sans aller au bout de sa recherche
    let t = 0;
    const difficile = PLANS.find(p => p.difficulte === 'difficile');
    const lent = await validerPlansDuMusee([difficile], { journal, limiteMs: 50, maintenant: () => t++ });
    assert.deepEqual(lent, []);
    assert.match(messages[1], /trop longue \(plus de 50 ms\)/);
    assert.ok(t <= 53, `recherche arrêtée à l'échéance (${t} lectures de l'horloge)`);
    assert.deepEqual(await validerPlansDuMusee('rien', { journal }), []);
});

test('réglages bruts : entrepôts de la configuration, valeurs du jeu pour ce qui manque, plans du musée à part', () => {
    const defaut = reglages({});
    assert.deepEqual(reglagesBruts({}), { difficultes: defaut.difficultes, caissesParEntrepot: defaut.caisses, plans: [] });
    assert.deepEqual(reglagesBruts({ ...BASE, plans: [PLANS[0]] }), { ...BASE, plans: [] });
    assert.deepEqual(erreursDeConfiguration({ ...BASE, plans: [{ id: 'casse' }], ...reglagesBruts({ ...BASE, plans: [{ id: 'casse' }] }) }), [],
        'un plan du musée invalide n\'empêche pas les réglages');
});
