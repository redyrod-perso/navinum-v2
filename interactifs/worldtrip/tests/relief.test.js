/*
 * Le sol du jeu est celui des modèles (#814) : la case du relief est coupée dans le jeu par la diagonale réellement dessinée, dans toutes
 * les villes de src/scenes/ (une ville nouvelle est parcourue sans rien ajouter ici). Les modèles sont hors Git (#485) : sans eux, il reste
 * la règle, la lecture du relevé et sa présence pour chaque ville.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { bilan, hauteurDessinee, relever, solDessine, villeLivree } from '../outils/relief.mjs';
import { NIVEAU_MER, casesDuRelief, hauteurAffichee, hauteurSol, lireRampes, parDiagonaleAD } from '../src/logique/terrain.js';

const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, import.meta.url), 'utf8'));
const releves = lire('../src/scenes/relief.json');
const plans = readdirSync(new URL('../src/scenes/', import.meta.url)).filter((id) => existsSync(new URL(`../src/scenes/${id}/plan.json`, import.meta.url)))
    .map((id) => lire(`../src/scenes/${id}/plan.json`)).filter((plan) => plan.quartiers);

test('case coupée par sa diagonale la plus courte ; à égalité, de b à c, même quand un arrondi les sépare', () => {
    assert.ok(parDiagonaleAD(10, 12, 14, 10));
    assert.ok(!parDiagonaleAD(10, 12, 12, 11));
    assert.ok(!parDiagonaleAD(4.1, 4.4, 4.2, 4.3), 'égalité');
    assert.ok(!parDiagonaleAD(4.3, 4.1, 4.4, 4.6), 'égalité, à un arrondi près');
});

test('relevé d’une ville : l’autre diagonale, la case affinée ; une autre grille ou pas de relevé : la règle seule', () => {
    const relief = { x0: 0, z0: 0, pas: 10, nx: 3, nz: 2, altitudes: [10, 12, 10, 12, 10, 12] };
    const releve = { grille: [0, 0, 3, 2], autres: [0], affinees: [1] };
    const h = (cases, x) => hauteurAffichee({ ...relief, cases }, x, 5);
    assert.deepEqual([h(null, 5), h(null, 15)], [12, 10], 'à égalité, de b à c');
    const cases = casesDuRelief(relief, releve);
    assert.deepEqual([h(cases, 5), h(cases, 15)], [10, 11]);
    assert.deepEqual([...casesDuRelief(relief, { ...releve, autres: [0, 1], affinees: [] })], [1, 1, 0, 0, 0, 0], 'écarts d’une case à la suivante');
    assert.equal(casesDuRelief(relief, undefined), null);
    assert.equal(casesDuRelief(relief, { ...releve, grille: [0, 0, 4, 2] }), null);
});

test('le monde lit le relevé une seule fois, au chargement', () => {
    const monde = readFileSync(new URL('../src/scene/monde.js', import.meta.url), 'utf8');
    assert.equal(monde.match(/casesDuRelief\(/g).length, 1);
    assert.match(monde, /cases: casesDuRelief\(grille, planDeBase\.releveRelief\)/);
});

for (const plan of plans) {
    const livree = villeLivree(plan.id);
    const refaire = `node outils/relief.mjs ${plan.id}`;

    test(`${plan.id} : relevé présent`, () => assert.ok(releves[plan.id], `à faire : ${refaire}`));

    test(`${plan.id} : le sol du jeu est celui des modèles livrés`, { skip: !livree && 'modèles non générés' }, () => {
        const sol = solDessine(livree);
        assert.ok(sol.length > 5000, `${sol.length} triangles de sol lus`);
        assert.deepEqual(relever(livree, sol), releves[plan.id], `terrain reconstruit : ${refaire}`);
        const relief = { ...livree.relief, cases: casesDuRelief(livree.relief, releves[plan.id]) };
        const { pire, ou } = bilan(relief, sol);
        assert.ok(pire < 0.12, `${Math.round(pire * 100)} cm en ${ou}`);

        // Aucun personnage les pieds dans le sol, ni au-dessus : emplacements, lieux, départs
        const avecRampes = { ...relief, rampes: lireRampes(plan.rampes) };
        const departs = [plan.depart, ...(plan.niveaux ?? []).map((n) => n.depart)].filter(Boolean).map((d, n) => ({ id: `départ ${n + 1}`, ...d }));
        let poses = 0;
        for (const { id, x, z } of [...plan.emplacements, ...(plan.lieux ?? []), ...departs]) {
            if (hauteurSol(relief, x, z) <= NIVEAU_MER || hauteurSol(avecRampes, x, z) !== hauteurSol(relief, x, z)) continue; // en mer, sur un escalier
            const y = hauteurDessinee(sol, x, z);
            if (y === null) continue;
            poses++;
            assert.ok(Math.abs(hauteurAffichee(avecRampes, x, z) - y) < 0.1, `${id} : ${Math.round((hauteurAffichee(avecRampes, x, z) - y) * 100)} cm`);
        }
        assert.ok(poses > plan.emplacements.length / 2, `${poses} endroits vérifiés`);
    });
}
