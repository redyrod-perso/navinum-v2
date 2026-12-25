// Plans et solveur (section 7) : format, solveur, règles de validation, variété de la bibliothèque. Chaque plan embarqué
// est validé dans bibliotheque-<lot>.test.js (lots joués en parallèle, #362).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { alleger, erreursDeFormat, lirePlan, miroir } from '../src/logique/plan.js';
import { PLANS } from '../src/logique/plans.js';
import { atteignables, erreursDAcces, erreursDeDifficulte, nonLivrables, permutations, POUSSEES, resoudre, validerPlan } from '../src/logique/solveur.js';
import { differences, DIFFERENCES_MIN, LOTS, lot, PREMIERS_PLANS } from './bibliotheque.js';

const bas = (lignes) => [...Array(11 - lignes.length).fill('........'), ...lignes];

test('format : 11 lignes de 8 caractères connus, sol en bas, autant de zones que de caisses, 1 à 4 départs', () => {
    const bon = bas(['.c.d....', '.######.', '........', 'z.......', 'XXXXXXXX']);
    assert.deepEqual(erreursDeFormat(bon), []);
    assert.match(erreursDeFormat(bon.slice(1)).join(), /11 lignes/);
    assert.match(erreursDeFormat(bon.map((l, i) => (i === 2 ? 'abcdefgh' : l))).join(), /caractère inconnu/);
    assert.match(erreursDeFormat(bon.map((l, i) => (i === 10 ? 'XXXX.XXX' : l))).join(), /dernière ligne/);
    assert.match(erreursDeFormat(bon.map(l => l.replace('z', '.'))).join(), /autant de zones/);
    assert.match(erreursDeFormat(bon.map(l => l.replace('d', '.'))).join(), /départs/);
    assert.match(erreursDeFormat(bas(['ddddd...', 'XXXXXXXX'])).join(), /départs/);
});

test('format selon la difficulté : 3, 4 ou 5 caisses ; facile sans brique ni lourde ; difficile avec les deux', () => {
    const trois = bas(['cc.c.d..', '########', '........', 'zzz.....', 'XXXXXXXX']);
    assert.deepEqual(erreursDeFormat(trois, 'facile'), []);
    assert.match(erreursDeFormat(trois, 'moyen').join(), /4 caisses/);
    assert.match(erreursDeFormat(trois.map(l => l.replace('cc', 'c=')), 'facile').join(), /ni brique ni caisse lourde/);
    assert.match(erreursDeFormat(trois, 'inconnue').join(), /difficulté inconnue/);
    const cinq = bas(['cc=cBcd.', '########', '........', 'zzzzz...', 'XXXXXXXX']);
    assert.deepEqual(erreursDeFormat(cinq, 'difficile'), []);
    assert.match(erreursDeFormat(cinq.map(l => l.replace('B', '.')), 'difficile').join(), /briques/);
});

test('miroir : gauche et droite échangées ; lecture : caisses, zones et départs dans l\'ordre de lecture', () => {
    assert.deepEqual(miroir(['ab', 'cd']), ['ba', 'dc']);
    const m = lirePlan(bas(['.c.d.=..', '.######.', '........', 'z......z', 'XXXXXXXX']), 2);
    assert.deepEqual(m.caisses.map(c => [c.id, c.x, c.y, c.lourde]), [[0, 1, 6, false], [1, 5, 6, true]]);
    assert.deepEqual(m.zones, [{ x: 0, y: 9 }, { x: 7, y: 9 }]);
    assert.deepEqual(m.dockers, [{ id: 0, x: 3, y: 6 }, { id: 1, x: 3, y: 6 }]);
    assert.equal(m.grille[6], '........', 'caisses et départs ne sont pas des tuiles');
});

test('solveur : nombre minimal de poussées, insoluble, caisse lourde poussée à deux', () => {
    const deux = bas(['.c..H.=.', '.###H##.', '....H...', 'z..dH..z', 'XXXXXXXX']);
    const r = resoudre(lirePlan(deux));
    assert.equal(r.soluble, true);
    assert.equal(r.poussees, 2);
    assert.deepEqual(r.solution.map(c => c.caisse).sort(), [0, 1]);
    assert.deepEqual(r.affectation, { 0: 0, 1: 1 }, 'caisse → zone où elle finit');
    // Une caisse tombée au sol hors zone ne remonte jamais
    assert.equal(resoudre(lirePlan(bas(['.c..H...', '.###H##.', '....H...', '...dH..z', 'XXXXXXXX']))).soluble, false);
});

test('solveur étiqueté : chaque caisse fixée dans sa zone, reposer dans une autre zone est interdit', () => {
    // Deux caisses de part et d'autre de l'échelle, deux zones au sol sous les bords
    const deux = lirePlan(bas(['.c..H.c.', '.###H##.', '....H...', 'z..dH..z', 'XXXXXXXX']));
    assert.equal(resoudre(deux, { affectation: { 0: 0, 1: 1 } }).soluble, true);
    assert.equal(resoudre(deux, { affectation: { 0: 1, 1: 0 } }).soluble, false, 'la caisse de gauche ne va jamais à droite');
    assert.deepEqual(nonLivrables(deux), { manquantes: [[1, 0]], complete: true }, 'une seule affectation possible');
    // En cours de partie (#347) : la caisse fixée garde sa zone, seule l'autre est permutée sur la zone libre
    const enCours = lirePlan(bas(['z.cd.c.z', 'XXXXXXXX']));
    enCours.caisses[0] = { ...enCours.caisses[0], x: 0, fixee: true };
    assert.deepEqual(nonLivrables(enCours), { manquantes: [], complete: true }, 'caisse 1 → zone de droite, seule possible');
    // Livraison une à une : seule la caisse livrée est poussée, elle finit fixée dans sa zone
    const livraison = resoudre(deux, { livree: 1, affectation: [0, 1] });
    assert.deepEqual(livraison.solution.map(c => c.caisse), [1]);
    assert.equal(livraison.mondes.at(-1).caisses[1].fixee, true);
    // Deux caisses sur une corniche, une échelle entre elles, une zone au sol de chaque côté : elles ne se croisent pas
    const corniche = lirePlan(bas(['..c.c...', '.##H##..', '...H....', 'z..H..zd', 'XXXXXXXX']));
    assert.deepEqual(nonLivrables(corniche).manquantes, [[1, 0]], 'la caisse de droite ne passe pas à gauche de l\'autre');
    // Une zone au passage, sur le plancher : poussée vers le bord, la caisse y repose (fausse) avant de tomber → interdit
    const passage = lirePlan(bas(['.z.cdH..', '.#####H.', '......H.', 'z.....H.', 'XXXXXXXX']));
    assert.equal(resoudre(passage, { affectation: { 0: 0 } }).soluble, true, 'sa zone est celle du plancher');
    assert.equal(resoudre(passage, { affectation: { 0: 1 } }).soluble, false, 'la zone du sol est derrière une autre zone');
    assert.deepEqual(permutations(3).map(p => p.join('')).sort(), ['012', '021', '102', '120', '201', '210']);
    assert.equal(permutations(5).length, 120);
});

test('règles de difficulté : poussées, échelle continue, rangées vides, zigzag, muret, deux étages', () => {
    const r = (poussees, ys = [1, 2]) => ({ soluble: true, poussees, solution: ys.map(y => ({ y })) });
    const facile = ['........', '........', '........', '.c..H...', '.###H##.', '....H...', '....H...', '....H...', '....H...', 'z..dH...', 'XXXXXXXX'];
    assert.match(erreursDeDifficulte(facile, 'facile', r(3)).join(), /trois rangées vides/);
    assert.match(erreursDeDifficulte(facile, 'facile', r(9)).join(), /9 poussées pour un plan facile/);
    const coupee = facile.map((l, y) => (y === 6 ? '........' : l));
    assert.match(erreursDeDifficulte(coupee, 'facile', r(3)).join(), /échelle continue/);
    assert.match(erreursDeDifficulte(facile, 'moyen', r(7)).join(), /attendu : 8 à 14/);
    const difficile = ['........', '...H....', '...H....', '...H....', '#..H###.', '...H....', '..BH....', '###H###.', '........', '...d....', 'XXXXXXXX'];
    const e = erreursDeDifficulte(difficile, 'difficile', r(14, [3])).join();
    assert.match(e, /colonne 4 relie plus de deux étages/);
    assert.match(e, /muret de deux briques/);
    assert.match(e, /deux étages/);
    assert.deepEqual(POUSSEES, { facile: [1, 8], moyen: [8, 14], difficile: [14, Infinity] });
});

test('validation : docker coincé après une chute, zone hors d\'atteinte, caisse en l\'air', () => {
    // À droite, le docker descend du plancher dans un creux d'où rien ne remonte (ni échelle ni marche)
    const creux = lirePlan(bas(['.c.d.H..', '.####H#.', '.....H..', '.......z', 'z.....BB', 'XXXXXXXX']));
    assert.match(erreursDAcces(creux, creux.departs[0]).join(), /docker coincé en 7,8/);
    assert.equal(atteignables(creux, 7, 8).cases.has('3,5'), false);
    assert.match(validerPlan(bas(['.c.d....', '........', 'z.......', 'XXXXXXXX'])).join(), /en l'air/);
});

test('validation : une caisse calée sur une caisse mobile à portée reste à portée (elle descendra)', () => {
    // La caisse 0 est coincée entre deux blocs, posée sur la caisse 1 que le docker peut pousser depuis (2, 8)
    const pile = lirePlan(bas(['.d......', '.##c##..', '...c....', 'z.###..z', 'XXXXXXXX']));
    assert.doesNotMatch(erreursDAcces(pile, pile.departs[0]).join(), /caisse/);
    const fixee = { ...pile, caisses: pile.caisses.map(c => (c.id === 1 ? { ...c, fixee: true } : c)) };
    assert.match(erreursDAcces(fixee, pile.departs[0]).join(), /caisse 0 hors d'atteinte/);
});

test('bibliothèque : 15 faciles, 18 moyens, 17 difficiles, identifiants uniques', () => {
    const compte = (d) => PLANS.filter(p => p.difficulte === d).length;
    assert.deepEqual([compte('facile'), compte('moyen'), compte('difficile')], [15, 18, 17]);
    assert.equal(new Set(PLANS.map(p => p.id)).size, PLANS.length);
    assert.equal(new Set(PLANS.map(p => p.plan.join())).size, PLANS.length, 'plans tous différents');
});

test('#362 : chaque plan de la bibliothèque est dans un lot, et chaque lot a son fichier de test', () => {
    const numeros = Array.from({ length: LOTS }, (_, i) => i + 1);
    assert.deepEqual(numeros.flatMap(lot).map(p => p.id).sort(), PLANS.map(p => p.id).sort());
    for (const n of numeros) assert.ok(existsSync(new URL(`./bibliotheque-${n}.test.js`, import.meta.url)), `lot ${n}`);
});

test('#362 : différences entre deux plans : miroir, objets déplacés et briques ne font pas un nouveau plan', () => {
    const { plan } = PLANS.find(p => p.id === 'm05');
    assert.equal(differences(plan, miroir(plan)), 0, 'miroir');
    assert.equal(differences(plan, plan.map(l => l.replace(/[cd]/g, '.').replaceAll('B', '#'))), 0, 'caisses, départ, briques');
    assert.equal(differences(plan, plan.map((l, y) => (y === 0 ? 'HH......' : l))), 2, 'deux cases d\'échelle en plus');
});

test('#362 : aucun plan ajouté n\'est un quasi-doublon d\'un autre plan', () => {
    const proches = PLANS.flatMap((p, i) => PLANS.slice(i + 1)
        .filter(q => !(PREMIERS_PLANS.has(p.id) && PREMIERS_PLANS.has(q.id)))
        .map(q => ({ paire: `${p.id} et ${q.id}`, ecart: differences(p.plan, q.plan) })))
        .filter(x => x.ecart < DIFFERENCES_MIN);
    assert.deepEqual(proches, []);
});

test('échéance : le solveur et la validation s\'arrêtent dès qu\'elle est passée (horloge simulée)', () => {
    const difficile = PLANS.find(p => p.difficulte === 'difficile');
    let t = 0;
    const r = resoudre(lirePlan(difficile.plan), { echeance: 10, horloge: () => t++ });
    assert.equal(r.soluble, false);
    assert.equal(r.horsDelai, true);
    assert.equal(t, 12, 'arrêt à la première lecture après l\'échéance');
    t = 0;
    assert.equal(nonLivrables(lirePlan(difficile.plan), { echeance: 10, horloge: () => t++ }).horsDelai, true);
    t = 0;
    assert.deepEqual(validerPlan(difficile.plan, 'difficile', { echeance: 30, horloge: () => t++ }), ['validation trop longue']);
    assert.ok(t <= 33);
});

test('#360 : un plan allégé n\'a plus de caisse lourde', () => {
    assert.deepEqual(alleger(['.c=d', 'XXXX']), ['.ccd', 'XXXX']);
    assert.ok(PLANS.filter(p => p.plan.some(l => l.includes('='))).length >= 7, 'les plans difficiles et des moyens ont des caisses lourdes');
});
