/*
 * Parties d'essai du bot (tests/bot.test.js), et contrôle du bot sur chaque plan de la bibliothèque, réparti dans les
 * lots de bibliotheque-<lot>.test.js (#362).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decider } from '../src/logique/bot.js';
import { etatDeDepart, mondeAffiche, planDe, pousser } from '../src/logique/equipe.js';
import { lirePlan } from '../src/logique/plan.js';
import { pas } from '../src/logique/monde.js';
import { nonLivrables } from '../src/logique/solveur.js';
import { PLANS } from '../src/logique/plans.js';

/** Plan de 11 lignes : les lignes données en bas, du vide au-dessus. */
export const plan = (...bas) => [...Array(11 - bas.length).fill('........'), ...bas];
export const BOT = 'Nellie';
export const NOMS = ['Ada', BOT];

/** Partie d'un entrepôt sur le plan `ref` de `biblio`, objets 10, 11… ; contexte avec les positions `positions`. */
export function partie(ref, biblio, positions = {}) {
    const lignes = planDe(ref, biblio);
    const n = lirePlan(lignes).caisses.length;
    const elements = Array.from({ length: n }, (_, i) => 10 + i);
    const etat = etatDeDepart({ plans: [{ ...ref, difficulte: 'facile', limite: 0 }], lots: [{ elements, etiquettes: elements.map(e => `z${e}`) }], annulations: 3, plan: lignes, debut: 0 });
    return { etat, ctx: { planDe: r => planDe(r, biblio), noms: NOMS, positions, entrepot: 0 } };
}

export const une = (lignes) => partie({ id: 't' }, [{ id: 't', difficulte: 'facile', plan: lignes }]);

/** Applique l'action du bot ; rend le nouvel état (et vérifie qu'une poussée du bot ne fait rien juger). */
export function appliquer(etat, ctx, action, t) {
    const m = mondeAffiche(etat, ctx).monde;
    const moi = m.dockers[NOMS.indexOf(BOT)];
    if (action.type === 'pas') {
        const r = pas(m, moi.x, moi.y, action.sens);
        assert.ok(r && ['marche', 'grimpe', 'echelle'].includes(r.type), `pas ${action.sens} impossible`);
        ctx.positions[BOT] = { x: r.x, y: r.y };
        return { etat, poussee: false };
    }
    if (action.type === 'pousser') {
        const r = pousser(etat, ctx, { joueur: BOT, sens: action.sens, attendu: action.caisse, maintenant: t, horsZone: true });
        assert.deepEqual(r.aJuger, [], 'le bot a poussé une caisse dans une zone');
        ctx.positions[BOT] = r.positions[BOT];
        return { etat: r.etat, poussee: r.evenement === 'poussee' };
    }
    return { etat, poussee: false };
}

/** Fait jouer le bot seul `tours` battements de 250 ms (le joueur reste au départ). */
export function jouerSeul(etat, ctx, niveau, tours, hasard) {
    let memoire = {};
    let poussees = 0;
    for (let i = 0; i < tours; i++) {
        const t = 1000 + i * 250;
        const d = decider(etat, ctx, { bot: BOT, niveau, humains: ['Ada'], maintenant: t, memoire, hasard, horloge: () => 0 });
        memoire = d.memoire;
        const r = appliquer(etat, ctx, d.action, t);
        etat = r.etat;
        if (r.poussee) poussees++;
    }
    return { etat, poussees };
}

export function graine(n) {
    let x = n;
    return () => {
        x = (x * 1103515245 + 12345) % 2147483648;
        return x / 2147483648;
    };
}

/** Déclare le test du bot sur `plans` (un lot de la bibliothèque). */
export function testerBot(plans) {
    test('plans du lot et leurs miroirs, aux trois niveaux : aucune action du bot ne pousse une caisse dans une zone ; il n\'est jamais crédité', () => {
        for (const p of plans) {
            for (const miroir of [false, true]) {
                for (const niveau of ['facile', 'moyen', 'difficile']) {
                    const { etat, ctx } = partie({ id: p.id, miroir }, PLANS);
                    const r = jouerSeul(etat, ctx, niveau, 200, graine(p.id.length + (miroir ? 7 : 0)));
                    const nom = `${p.id}${miroir ? ' (miroir)' : ''} ${niveau}`;
                    assert.deepEqual(r.etat.inventaire, [], nom);
                    assert.equal(r.etat.score, 0, nom);
                    assert.deepEqual(r.etat.erreurs, {}, nom);
                    assert.ok(r.etat.caisses.every(c => !c.fixee && !r.etat.zones.some(z => z.x === c.x && z.y === c.y)), nom);
                    if (niveau === 'facile') assert.equal(r.poussees, 0, nom);
                    // Le bot n'a rien coincé : chaque affectation caisse → zone reste livrable (il ne sait pas laquelle est la bonne)
                    if (r.poussees) {
                        const m = mondeAffiche(r.etat, ctx).monde;
                        assert.deepEqual(nonLivrables(m, { depart: m.dockers[1] }), { manquantes: [], complete: true }, nom);
                    }
                }
            }
        }
    });
}
