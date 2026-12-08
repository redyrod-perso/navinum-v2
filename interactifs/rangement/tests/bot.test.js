// Cerveau du bot (#347, partie 2) : aide aux caisses lourdes, poussées sans risque, jamais une caisse dans une zone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conseil, decider, PAS_BOT, PAUSE_POUSSEE, pousseeSure, premierPas } from '../src/logique/bot.js';
import { Abandon, etatDeDepart, mondeAffiche, planDe, pousser } from '../src/logique/equipe.js';
import { lirePlan } from '../src/logique/plan.js';
import { pas } from '../src/logique/monde.js';
import { nonLivrables } from '../src/logique/solveur.js';
import { PLANS } from '../src/logique/plans.js';

/** Plan de 11 lignes : les lignes données en bas, du vide au-dessus. */
const plan = (...bas) => [...Array(11 - bas.length).fill('........'), ...bas];
const BOT = 'Nellie';
const NOMS = ['Ada', BOT];

/** Partie d'un entrepôt sur le plan `ref` de `biblio`, objets 10, 11… ; contexte avec les positions `positions`. */
function partie(ref, biblio, positions = {}) {
    const lignes = planDe(ref, biblio);
    const n = lirePlan(lignes).caisses.length;
    const elements = Array.from({ length: n }, (_, i) => 10 + i);
    const etat = etatDeDepart({ plans: [{ ...ref, difficulte: 'facile', limite: 0 }], lots: [{ elements, etiquettes: elements.map(e => `z${e}`) }], annulations: 3, plan: lignes, debut: 0 });
    return { etat, ctx: { planDe: r => planDe(r, biblio), noms: NOMS, positions, entrepot: 0 } };
}

const une = (lignes) => partie({ id: 't' }, [{ id: 't', difficulte: 'facile', plan: lignes }]);

/** Applique l'action du bot ; rend le nouvel état (et vérifie qu'une poussée du bot ne fait rien juger). */
function appliquer(etat, ctx, action, t) {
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
function jouerSeul(etat, ctx, niveau, tours, hasard) {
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

function graine(n) {
    let x = n;
    return () => {
        x = (x * 1103515245 + 12345) % 2147483648;
        return x / 2147483648;
    };
}

test('premierPas : plus court chemin à pied, sans pousser', () => {
    const { etat, ctx } = une(plan('d.......', 'XXXXXXXX'));
    const m = mondeAffiche(etat, ctx).monde;
    assert.equal(premierPas(m, { x: 0, y: 9 }, { x: 4, y: 9 }), 'droite');
    assert.equal(premierPas(m, { x: 4, y: 9 }, { x: 0, y: 9 }), 'gauche');
    assert.equal(premierPas(m, { x: 4, y: 9 }, { x: 4, y: 9 }), null);
    // Deux caisses accolées barrent le chemin : le docker les grimpe, sans les pousser
    const b = une(plan('d.cc....', 'XXXXXXXX'));
    const mb = mondeAffiche(b.etat, b.ctx).monde;
    assert.equal(premierPas(mb, { x: 1, y: 9 }, { x: 4, y: 9 }), 'droite');
});

test('se promener : le bot rejoint le joueur, puis reste près de lui, sans rien pousser (facile)', () => {
    const { etat, ctx } = une(plan('d......c', 'XXXXXXX.', 'XXXXXXXX'));
    ctx.positions.Ada = { x: 6, y: 8 };
    ctx.positions[BOT] = { x: 0, y: 8 };
    const r = jouerSeul(etat, ctx, 'facile', 40, graine(3));
    assert.equal(r.poussees, 0);
    assert.ok(Math.abs(ctx.positions[BOT].x - 6) <= 3, `bot en ${ctx.positions[BOT].x}`);
});

test('pas du bot : un tous les PAS_BOT au plus', () => {
    const { etat, ctx } = une(plan('d.......', 'XXXXXXXX'));
    ctx.positions.Ada = { x: 7, y: 9 };
    const a = decider(etat, ctx, { bot: BOT, humains: ['Ada'], maintenant: 1000, niveau: 'facile' });
    assert.equal(a.action.type, 'pas');
    const b = decider(etat, ctx, { bot: BOT, humains: ['Ada'], maintenant: 1000 + PAS_BOT - 1, niveau: 'facile', memoire: a.memoire });
    assert.equal(b.action.type, 'attendre');
    const c = decider(etat, ctx, { bot: BOT, humains: ['Ada'], maintenant: 1000 + PAS_BOT, niveau: 'facile', memoire: a.memoire });
    assert.equal(c.action.type, 'pas');
});

test('caisse lourde : le bot vient sur la case du joueur et pousse avec lui dans la seconde', () => {
    // Ada en 2 devant la caisse lourde en 3 ; le bot au départ en 0
    let { etat, ctx } = une(plan('d..=...z', 'XXXXXXXX'));
    ctx.positions.Ada = { x: 2, y: 9 };
    ctx.positions[BOT] = { x: 0, y: 9 };
    const essai = pousser(etat, ctx, { joueur: 'Ada', sens: 'droite', attendu: { element: 10, x: 3, y: 9 }, maintenant: 1000 });
    assert.equal(essai.evenement, 'tentative');
    etat = essai.etat;
    // Le bot marche vers Ada (même niveau facile)
    let d = decider(etat, ctx, { bot: BOT, niveau: 'facile', humains: ['Ada'], maintenant: 1100 });
    assert.deepEqual(d.action, { type: 'pas', sens: 'droite' });
    ctx.positions[BOT] = { x: 1, y: 9 };
    d = decider(etat, ctx, { bot: BOT, niveau: 'facile', humains: ['Ada'], maintenant: 1100 + PAS_BOT, memoire: d.memoire });
    ctx.positions[BOT] = { x: 2, y: 9 };
    // Arrivé trop tard (plus d'une seconde) : il attend sur la case
    d = decider(etat, ctx, { bot: BOT, niveau: 'facile', humains: ['Ada'], maintenant: 2100, memoire: d.memoire });
    assert.equal(d.action.type, 'attendre');
    // Ada retente : le bot, déjà là, pousse dans la seconde → la caisse avance
    etat = pousser(etat, ctx, { joueur: 'Ada', sens: 'droite', attendu: { element: 10, x: 3, y: 9 }, maintenant: 3000 }).etat;
    d = decider(etat, ctx, { bot: BOT, niveau: 'facile', humains: ['Ada'], maintenant: 3200, memoire: d.memoire });
    assert.deepEqual(d.action, { type: 'pousser', sens: 'droite', caisse: { element: 10, x: 3, y: 9 } });
    const r = pousser(etat, ctx, { joueur: BOT, sens: 'droite', attendu: d.action.caisse, maintenant: 3200, horsZone: true });
    assert.equal(r.evenement, 'poussee');
    assert.equal(r.etat.caisses[0].x, 4);
    assert.deepEqual(r.etat.lourdes, []);
});

test('caisse lourde : le bot n\'aide pas une poussée qui la mettrait dans une zone (le joueur la fait seul avec ses aides)', () => {
    let { etat, ctx } = une(plan('d.=z....', 'XXXXXXXX'));
    ctx.positions.Ada = { x: 1, y: 9 };
    ctx.positions[BOT] = { x: 1, y: 9 };
    etat = pousser(etat, ctx, { joueur: 'Ada', sens: 'droite', attendu: { element: 10, x: 2, y: 9 }, maintenant: 1000 }).etat;
    const d = decider(etat, ctx, { bot: BOT, niveau: 'difficile', humains: ['Ada'], maintenant: 1200 });
    assert.equal(d.action.type, 'attendre');
    // La même poussée écrite au nom du bot est refusée
    assert.throws(() => pousser(etat, ctx, { joueur: BOT, sens: 'droite', attendu: { element: 10, x: 2, y: 9 }, maintenant: 1200, horsZone: true }), Abandon);
    // Le joueur, lui, la pousse avec le bot sur sa case (aides) : c'est sa poussée, la caisse est à juger
    const r = pousser(etat, ctx, { joueur: 'Ada', sens: 'droite', attendu: { element: 10, x: 2, y: 9 }, maintenant: 3000, aides: [BOT] });
    assert.equal(r.aJuger.length, 1);
});

test('caisse lourde : le bot ne vient plus si le joueur est parti de devant ou après ATTENTE_AIDE', () => {
    let { etat, ctx } = une(plan('d..=....', 'XXXXXXXX'));
    ctx.positions.Ada = { x: 2, y: 9 };
    ctx.positions[BOT] = { x: 0, y: 9 };
    etat = pousser(etat, ctx, { joueur: 'Ada', sens: 'droite', attendu: { element: 10, x: 3, y: 9 }, maintenant: 1000 }).etat;
    // Ada est revenue en 0, le bot en 1 : il reste près d'elle au lieu d'aller devant la caisse
    ctx.positions.Ada = { x: 0, y: 9 };
    ctx.positions[BOT] = { x: 1, y: 9 };
    const d = decider(etat, ctx, { bot: BOT, niveau: 'facile', humains: ['Ada'], maintenant: 1200, hasard: () => 0.9 });
    assert.equal(d.action.type, 'attendre');
    ctx.positions.Ada = { x: 2, y: 9 };
    ctx.positions[BOT] = { x: 2, y: 9 };
    const tard = decider(etat, ctx, { bot: BOT, niveau: 'facile', humains: ['Ada'], maintenant: 1000 + 15000, hasard: () => 0.9 });
    assert.equal(tard.action.type, 'attendre');
});

test('moyen : le bot rapproche une caisse d\'une zone, mais ne l\'y met jamais', () => {
    const { etat, ctx } = une(plan('dc....z.', 'XXXXXXXX'));
    ctx.positions.Ada = { x: 0, y: 9 };
    const r = jouerSeul(etat, ctx, 'moyen', 120, graine(1));
    assert.ok(r.poussees >= 3, `${r.poussees} poussées`);
    assert.equal(r.etat.caisses[0].x, 5, 'la caisse attend à une poussée de la zone');
    assert.deepEqual(r.etat.inventaire, []);
    assert.equal(r.etat.score, 0);
});

test('facile : le bot ne pousse jamais de lui-même', () => {
    const { etat, ctx } = une(plan('dc....z.', 'XXXXXXXX'));
    ctx.positions.Ada = { x: 0, y: 9 };
    assert.equal(jouerSeul(etat, ctx, 'facile', 120, graine(1)).poussees, 0);
});

test('moyen : une poussée qui coince une caisse n\'est jamais choisie', () => {
    // Pousser la caisse vers la gauche la colle au mur : elle ne pourrait plus rejoindre la zone
    const { etat, ctx } = une(plan('.c.d...z', 'XXXXXXXX'));
    ctx.positions[BOT] = { x: 2, y: 9 };
    const m = mondeAffiche(etat, ctx).monde;
    const p = pousseeSure(m, 1);
    assert.equal(p, null, 'depuis la droite, aucune poussée ne rapproche la caisse de la zone');
    ctx.positions[BOT] = { x: 0, y: 9 };
    assert.deepEqual(pousseeSure(mondeAffiche(etat, ctx).monde, 1), { caisse: 0, sens: 'droite', depuis: { x: 0, y: 9 } });
});

test('moyen : entre deux poussées de sa propre initiative, le bot laisse PAUSE_POUSSEE au joueur', () => {
    const { etat, ctx } = une(plan('dc....z.', 'XXXXXXXX'));
    ctx.positions.Ada = { x: 0, y: 9 };
    let d = decider(etat, ctx, { bot: BOT, niveau: 'moyen', humains: ['Ada'], maintenant: 1000 });
    assert.equal(d.action.type, 'pousser');
    const e = appliquer(etat, ctx, d.action, 1000).etat;
    d = decider(e, ctx, { bot: BOT, niveau: 'moyen', humains: ['Ada'], maintenant: 1000 + PAUSE_POUSSEE - 1, memoire: d.memoire, hasard: () => 0.9 });
    assert.notEqual(d.action.type, 'pousser');
    d = decider(e, ctx, { bot: BOT, niveau: 'moyen', humains: ['Ada'], maintenant: 1000 + PAUSE_POUSSEE, memoire: d.memoire });
    assert.equal(d.action.type, 'pousser');
});

test('difficile : conseil de l\'ordre des chutes : la caisse la plus proche d\'une zone qui laisse les autres livrables', () => {
    // Ada en 4 ; caisse 10 en 2 (2 poussées vers la zone en 0), caisse 11 en 6 (1 poussée vers la zone en 7) : 11 d'abord
    const { etat, ctx } = une(plan('z.c.d.cz', 'XXXXXXXX'));
    assert.equal(conseil(etat, ctx, { joueur: 'Ada' }), 11);
    // Au départ de chaque plan de la bibliothèque (et en miroir), un conseil vient dans le budget du jeu (150 ms)
    for (const k of PLANS) {
        for (const miroir of [false, true]) {
            const b = partie({ id: k.id, miroir }, PLANS);
            const debut = performance.now();
            const c = conseil(b.etat, b.ctx, { echeance: debut + 150, horloge: () => performance.now() });
            assert.ok(b.etat.caisses.some(x => x.element === c), `${k.id} ${miroir}`);
        }
    }
    // Une seule caisse à ranger : pas de conseil
    const u = une(plan('dc....z.', 'XXXXXXXX'));
    assert.equal(conseil(u.etat, u.ctx), null);
    // Le calcul dépasse l'échéance : pas de conseil
    const p = PLANS.find(k => k.difficulte === 'difficile');
    const d = partie({ id: p.id, miroir: false }, PLANS);
    let t = 0;
    assert.equal(conseil(d.etat, d.ctx, { echeance: 0, horloge: () => ++t }), null);
});

test('tous les plans et leurs miroirs, aux trois niveaux : aucune action du bot ne pousse une caisse dans une zone ; il n\'est jamais crédité', () => {
    for (const p of PLANS) {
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
