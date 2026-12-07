// Plans et solveur (section 7) : format, validation des 20 plans embarqués et de leurs miroirs, solveur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { erreursDeFormat, lirePlan, miroir } from '../src/logique/plan.js';
import { PLANS } from '../src/logique/plans.js';
import { atteignables, erreursDAcces, resoudre, validerPlan } from '../src/logique/solveur.js';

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

test('validation : docker coincé après une chute, zone hors d\'atteinte, caisse en l\'air', () => {
    // À droite, le docker descend du plancher dans un creux d'où rien ne remonte (ni échelle ni marche)
    const creux = lirePlan(bas(['.c.d.H..', '.####H#.', '.....H..', '.......z', 'z.....BB', 'XXXXXXXX']));
    assert.match(erreursDAcces(creux, creux.departs[0]).join(), /docker coincé en 7,8/);
    assert.equal(atteignables(creux, 7, 8).cases.has('3,5'), false);
    assert.match(validerPlan(bas(['.c.d....', '........', 'z.......', 'XXXXXXXX'])).join(), /en l'air/);
});

test('bibliothèque : 5 faciles, 8 moyens, 7 difficiles, identifiants uniques', () => {
    const compte = (d) => PLANS.filter(p => p.difficulte === d).length;
    assert.deepEqual([compte('facile'), compte('moyen'), compte('difficile')], [5, 8, 7]);
    assert.equal(new Set(PLANS.map(p => p.id)).size, 20);
    assert.equal(new Set(PLANS.map(p => p.plan.join())).size, 20, 'plans tous différents');
});

for (const p of PLANS) {
    test(`plan ${p.id} (${p.difficulte}) et son miroir passent la validation`, () => {
        const debut = Date.now();
        assert.deepEqual(validerPlan(p.plan, p.difficulte), []);
        const r = resoudre(lirePlan(p.plan));
        assert.equal(r.poussees, p.poussees, 'nombre minimal de poussées noté dans la bibliothèque');
        assert.equal(resoudre(lirePlan(miroir(p.plan))).poussees, p.poussees, 'le miroir se résout pareil');
        assert.ok(Date.now() - debut < 2000, 'validation complète en moins de 2 s (un seul calcul du jeu : bien moins)');
    });
}
