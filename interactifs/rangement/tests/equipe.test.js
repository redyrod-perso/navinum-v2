// La partie à plusieurs (#347) : état partagé, actions par modifier(), arbitre, caisse lourde à deux, vote, fin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    Abandon, annuler, arbitre, cloreVote, COUT_RETOUR, presentsDe, ECART_HORLOGES, enAttenteDeVerdict, entrepotDe,
    entrepotRegle, entrepotSuivant, etatDeDepart, finir, juger, mondeAffiche, PAUSE, planDe, pousser,
    proposer, recaler, revenirAvantBlocage, tirerPlans, voteOuvert, voter,
} from '../src/logique/equipe.js';
import { aPasserAuServeur, finParLeServeur, lotsDuServeur } from '../src/logique/epreuve.js';
import { DUREE_VOTE } from '../src/logique/entrepot.js';
import { PLANS } from '../src/logique/plans.js';

/** Plan de 11 lignes : les lignes données en bas, du vide au-dessus. */
const plan = (...bas) => [...Array(11 - bas.length).fill('........'), ...bas];
const BIBLIO = [
    { id: 'p1', difficulte: 'facile', plan: plan('.dc..z..', 'XXXXXXXX') },
    { id: 'p2', difficulte: 'moyen', plan: plan('.d=..z..', 'XXXXXXXX') },
    { id: 'p3', difficulte: 'facile', plan: plan('.dc.cz.z', 'XXXXXXXX') },
];
const Y = 9; // rangée des caisses dans ces plans

/** Partie de démonstration : entrepôts `ids`, objets 10, 11… étiquettes = zones « a », « b »… */
function partie(ids, { debut = 0, limite = 60, annulations = 3 } = {}) {
    const plans = ids.map(id => ({ id, miroir: false, difficulte: 'facile', limite }));
    let rang = 10;
    const lots = ids.map((id) => {
        const n = planDe({ id }, BIBLIO).join('').split('').filter(c => c === 'c' || c === '=').length;
        const elements = Array.from({ length: n }, () => rang++);
        return { elements, etiquettes: elements.map(e => `zone-${e}`) };
    });
    return etatDeDepart({ plans, lots, annulations, plan: planDe(plans[0], BIBLIO), debut });
}

/** Contexte d'un appareil : joueurs (puis bots), positions connues, entrepôt vu. */
const ctx = (etat, noms = ['Léa', 'Sam'], positions = {}) => ({
    planDe: (ref) => planDe(ref, BIBLIO), noms, positions, entrepot: etat.entrepot,
});

/** Serveur simulé : version comparée, `modifier()` rejoue `fn` sur l'état relu en cas de conflit (comme la librairie). */
function serveur(etat) {
    const s = { etat, version: 1 };
    s.ecrire = (suivant, version) => {
        if (version !== s.version) return false;
        s.etat = suivant;
        s.version += 1;
        return true;
    };
    s.modifier = (fn) => {
        for (;;) {
            const { etat: lu, version } = { etat: s.etat, version: s.version };
            if (s.ecrire(fn(lu), version)) return s.etat;
        }
    };
    return s;
}

test('arbitre : le joueur présent de plus petit rang, jamais un bot ; il change quand il part', () => {
    const joueurs = [{ nom: 'Léa' }, { nom: 'Sam' }, { nom: 'Ali' }, { nom: 'Nellie', bot: true }];
    assert.equal(arbitre(joueurs, ['Léa', 'Sam', 'Ali'], 'Sam'), 'Léa');
    assert.equal(arbitre(joueurs, ['Sam', 'Ali'], 'Sam'), 'Sam', 'Léa est partie');
    assert.equal(arbitre(joueurs, ['Ali'], 'Ali'), 'Ali');
    assert.equal(arbitre(joueurs, ['Ali'], 'Sam'), 'Sam', 'la page compte comme présente (présence pas encore reçue)');
    assert.equal(arbitre([{ nom: 'Léa', parti: true }, { nom: 'Sam' }], [], null), 'Sam', 'présence inconnue : joueurs non partis');
    assert.equal(arbitre([{ nom: 'Nellie', bot: true }], ['Nellie'], null), null);
});

test('arbitre : un joueur parti (page quittée) ne l\'est plus, même si la présence le garde encore un instant', () => {
    const joueurs = [{ nom: 'Léa', parti: true }, { nom: 'Sam' }, { nom: 'Nellie', bot: true }];
    // `presents` de la librairie n'a jamais un joueur parti (#357), même si la présence temps réel le garde encore
    assert.equal(arbitre(joueurs, ['Sam'], 'Sam'), 'Sam');
    assert.deepEqual(presentsDe(joueurs, ['Sam'], 'Sam'), ['Sam']);
    assert.deepEqual(presentsDe(joueurs, [], 'Sam'), ['Sam'], 'présence pas encore connue : les joueurs pas partis');
    assert.equal(arbitre([{ nom: 'Léa' }, { nom: 'Sam' }], ['Léa', 'Sam'], 'Sam'), 'Léa', 'Léa revenue : elle reprend l\'arbitrage');
});

test('état de départ : premier entrepôt ouvert, objets et étiquettes du lot, rien de joué', () => {
    const e = partie(['p3', 'p1'], { debut: 5000 });
    assert.equal(e.entrepot, 0);
    assert.equal(e.debut, 5000);
    assert.deepEqual(e.caisses.map(c => [c.element, c.x, c.y, c.fixee]), [[10, 2, Y, false], [11, 4, Y, false]]);
    assert.deepEqual(e.zones, [{ x: 5, y: Y, zone: 'zone-10' }, { x: 7, y: Y, zone: 'zone-11' }]);
    assert.deepEqual([e.annulations, e.historique, e.lourdes, e.vote, e.score, e.fin], [3, [], [], null, 0, false]);
    const moteur = entrepotDe(e, ctx(e));
    assert.equal(moteur.monde.dockers.length, 2);
    assert.deepEqual(moteur.monde.dockers.map(d => [d.x, d.y]), [[1, Y], [1, Y]], 'dockers au départ du plan');
    assert.equal(moteur.limite, 60);
});

test('état partagé : moins de 4 Ko pour une partie de 5 entrepôts difficiles du pack (16 Ko permis)', () => {
    const { zones } = JSON.parse(readFileSync(new URL('../src/themes/voyage/zones.json', import.meta.url)));
    const difficultes = ['difficile', 'difficile', 'difficile', 'difficile', 'difficile'];
    const plans = tirerPlans(PLANS, difficultes, { facile: 180, moyen: 300, difficile: 420 });
    // 25 objets aux identifiants de zone les plus longs du thème
    const longues = [...zones].sort((a, b) => b.id.length - a.id.length).slice(0, 5).map(z => z.id);
    const lots = Array.from({ length: 5 }, (_, n) => ({ elements: [0, 1, 2, 3, 4].map(i => 5 * n + i), etiquettes: longues }));
    assert.ok(lots.every(l => l.elements.length === 5));
    let e = etatDeDepart({ plans, lots, annulations: 3, plan: planDe(plans[0], PLANS), debut: 1765100000000 });
    e = { ...e, historique: Array(30).fill({ element: 4, de: [2, 1], a: [5, 3] }), inventaire: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
        erreurs: Object.fromEntries(Array.from({ length: 16 }, (_, i) => [i, 2])), lourdes: [{ element: 7, sens: 1, joueur: 'Passepartout', a: 1765100004000 }],
        vote: { par: 'Passepartout', a: 1765100004000, oui: ['Léa', 'Sam', 'Ali', 'Passepartout'] },
        bilan: { entrepot: 1, cause: 'temps', fixees: [1, 2, 3], passer: [4], erreurs: 3, retours: 12, score: 450, positions: [[1, 2], [3, 4], [5, 6], [7, 8], [0, 9]] } };
    assert.ok(new TextEncoder().encode(JSON.stringify(e)).length < 4096, `${JSON.stringify(e).length} octets`);
});

test('poussée : la caisse avance, le docker prend sa place ; abandon si la caisse a bougé entre-temps', () => {
    const e = partie(['p1']);
    const c = ctx(e, ['Léa', 'Sam']);
    const r = pousser(e, c, { joueur: 'Léa', sens: 'droite', attendu: { element: 10, x: 2, y: Y }, maintenant: 100 });
    assert.equal(r.evenement, 'poussee');
    assert.deepEqual([r.etat.caisses[0].x, r.etat.caisses[0].y], [3, Y]);
    assert.deepEqual(r.positions['Léa'], { x: 2, y: Y });
    assert.deepEqual(r.etat.historique, [{ element: 10, de: [2, Y], a: [3, Y] }]);
    assert.throws(() => pousser(r.etat, c, { joueur: 'Sam', sens: 'droite', attendu: { element: 10, x: 2, y: Y }, maintenant: 100 }), Abandon);
    assert.throws(() => pousser(e, c, { joueur: 'Léa', sens: 'gauche', attendu: { element: 10, x: 2, y: Y }, maintenant: 100 }), Abandon, 'rien à pousser');
});

test('deux poussées simultanées de la même caisse ne la déplacent qu\'une fois (conflit de version, puis abandon)', () => {
    const s = serveur(partie(['p1']));
    const vu = s.etat; const version = s.version;
    const action = (joueur) => (etat) => pousser(etat, ctx(vu), { joueur, sens: 'droite', attendu: { element: 10, x: 2, y: Y }, maintenant: 100 }).etat;
    // Les deux appareils ont lu la même version ; Léa écrit la première
    assert.ok(s.ecrire(action('Léa')(vu), version));
    // Sam écrit sur la version lue : conflit ; modifier() rejoue sur l'état relu → la caisse a bougé → abandon
    assert.equal(s.ecrire(action('Sam')(vu), version), false);
    assert.throws(() => s.modifier(action('Sam')), Abandon);
    assert.equal(s.etat.caisses[0].x, 3, 'une seule case');
    assert.equal(s.etat.historique.length, 1);
});

test('caisse lourde : la seconde tentative d\'un autre docker, même sens, en moins d\'une seconde, la pousse', () => {
    const e = partie(['p2']);
    const attendu = { element: 10, x: 2, y: Y };
    const a = pousser(e, ctx(e), { joueur: 'Léa', sens: 'droite', attendu, maintenant: 1000 });
    assert.equal(a.evenement, 'tentative');
    assert.deepEqual(a.etat.lourdes, [{ element: 10, sens: 1, joueur: 'Léa', a: 1000 }]);
    assert.equal(a.etat.caisses[0].x, 2);
    const b = pousser(a.etat, ctx(e), { joueur: 'Sam', sens: 'droite', attendu, maintenant: 1900 });
    assert.equal(b.evenement, 'poussee');
    assert.equal(b.etat.caisses[0].x, 3);
    assert.deepEqual(b.etat.lourdes, [], 'entrée vidée');
});

test('caisse lourde : pas avec le même docker, ni dans l\'autre sens, ni après une seconde (heure du serveur)', () => {
    const e = partie(['p2']);
    const attendu = { element: 10, x: 2, y: Y };
    const a = pousser(e, ctx(e), { joueur: 'Léa', sens: 'droite', attendu, maintenant: 1000 }).etat;
    assert.equal(pousser(a, ctx(e), { joueur: 'Léa', sens: 'droite', attendu, maintenant: 1500 }).evenement, 'tentative', 'même docker');
    const tard = pousser(a, ctx(e), { joueur: 'Sam', sens: 'droite', attendu, maintenant: 2000 });
    assert.equal(tard.evenement, 'tentative', '1 s plus tard : nouvelle tentative');
    assert.deepEqual(tard.etat.lourdes, [{ element: 10, sens: 1, joueur: 'Sam', a: 2000 }], 'l\'ancienne est oubliée');
});

test('caisse lourde : une horloge un peu en avance compte encore, trop en avance est ignorée', () => {
    assert.deepEqual(recaler([{ a: 1100 }, { a: 1000 + ECART_HORLOGES + 1 }, { a: 400 }], 1000), [{ a: 1000 }, { a: 400 }]);
    const e = partie(['p2']);
    const attendu = { element: 10, x: 2, y: Y };
    const a = pousser(e, ctx(e), { joueur: 'Léa', sens: 'droite', attendu, maintenant: 1100 }).etat;
    assert.equal(pousser(a, ctx(e), { joueur: 'Sam', sens: 'droite', attendu, maintenant: 1000 }).evenement, 'poussee');
});

test('caisse lourde : seul un bot de l\'appareil pousse avec le joueur depuis sa case, jamais un autre joueur', () => {
    const e = partie(['p2']);
    const attendu = { element: 10, x: 2, y: Y };
    const humain = pousser(e, ctx(e, ['Léa', 'Sam']), { joueur: 'Léa', sens: 'droite', attendu, maintenant: 1000, aides: [] });
    assert.equal(humain.evenement, 'tentative', 'Sam sur la même case ne pousse pas à la place de son appareil');
    const bot = pousser(e, ctx(e, ['Léa', 'Nellie']), { joueur: 'Léa', sens: 'droite', attendu, maintenant: 1000, aides: ['Nellie'] });
    assert.equal(bot.evenement, 'poussee');
    assert.equal(bot.etat.caisses[0].x, 3);
});

test('verdict : juste → fixée et inventaire ; fausse → retour au départ et une erreur ; abandon si déjà jugée', () => {
    let e = partie(['p1']);
    for (let x = 2; x < 5; x++) e = pousser(e, ctx(e, ['Léa'], { 'Léa': { x: x - 1, y: Y } }), { joueur: 'Léa', sens: 'droite', attendu: { element: 10, x, y: Y }, maintenant: 0 }).etat;
    assert.deepEqual(enAttenteDeVerdict(e), [{ element: 10, etiquette: 'zone-10', x: 5, y: Y }]);
    const juste = juger(e, ctx(e, ['Léa']), { element: 10, x: 5, y: Y, juste: true });
    assert.equal(juste.etat.caisses[0].fixee, true);
    assert.deepEqual(juste.etat.inventaire, [10]);
    assert.deepEqual(juste.etat.historique, [], 'un verdict ne s\'annule pas');
    assert.deepEqual(enAttenteDeVerdict(juste.etat), []);
    assert.throws(() => juger(juste.etat, ctx(e, ['Léa']), { element: 10, x: 5, y: Y, juste: false }), Abandon);
    const fausse = juger(e, ctx(e, ['Léa']), { element: 10, x: 5, y: Y, juste: false });
    assert.deepEqual([fausse.etat.caisses[0].x, fausse.etat.caisses[0].fixee], [2, false]);
    assert.deepEqual(fausse.etat.erreurs, { 10: 1 });
});

test('annulation : la caisse revient, une annulation de moins pour l\'équipe ; abandon s\'il n\'y a rien à annuler', () => {
    const e = partie(['p1']);
    const p = pousser(e, ctx(e), { joueur: 'Léa', sens: 'droite', attendu: { element: 10, x: 2, y: Y }, maintenant: 0 }).etat;
    const r = annuler(p, ctx(p, ['Léa', 'Sam'], { 'Léa': { x: 2, y: Y } }));
    assert.equal(r.etat.caisses[0].x, 2);
    assert.equal(r.etat.annulations, 2);
    assert.throws(() => annuler(r.etat, ctx(p)), Abandon);
});

test('vote « Recommencer » : accepté quand tous les présents disent oui (bot compris) ; l\'entrepôt recommence', () => {
    const e = partie(['p1']);
    const p = pousser(e, ctx(e), { joueur: 'Léa', sens: 'droite', attendu: { element: 10, x: 2, y: Y }, maintenant: 0 }).etat;
    const v = proposer(p, ctx(p), { joueur: 'Léa', maintenant: 1000 }).etat;
    assert.throws(() => proposer(v, ctx(p), { joueur: 'Sam', maintenant: 1100 }), Abandon, 'un vote à la fois');
    const presents = ['Léa', 'Sam', 'Nellie'];
    assert.throws(() => cloreVote(v, ctx(p), { presents, bots: ['Nellie'], maintenant: 2000 }), Abandon, 'Sam n\'a pas voté');
    const oui = voter(v, ctx(p), { joueur: 'Sam', oui: true, a: 1000, maintenant: 1500 }).etat;
    const r = cloreVote(oui, ctx(p), { presents, bots: ['Nellie'], maintenant: 2000 });
    assert.equal(r.issue, 'accepte');
    assert.equal(r.etat.caisses[0].x, 2);
    assert.deepEqual([r.etat.annulations, r.etat.historique], [3, []]);
    assert.equal(voteOuvert(r.etat), null);
    assert.equal(r.etat.vote.issue, 'accepte');
    assert.equal(proposer(r.etat, ctx(p), { joueur: 'Sam', maintenant: 3000 }).etat.vote.par, 'Sam', 'nouveau vote possible');
});

test('vote : refusé au premier non, annulé après 20 s ; un absent ne bloque pas le vote', () => {
    const e = partie(['p1']);
    const v = proposer(e, ctx(e), { joueur: 'Léa', maintenant: 1000 }).etat;
    const non = voter(v, ctx(e), { joueur: 'Sam', oui: false, a: 1000, maintenant: 1200 }).etat;
    assert.deepEqual([non.vote.issue, non.vote.non], ['refuse', 'Sam']);
    assert.throws(() => voter(non, ctx(e), { joueur: 'Ali', oui: true, a: 1000, maintenant: 1300 }), Abandon);
    assert.throws(() => voter(v, ctx(e), { joueur: 'Ali', oui: true, a: 999, maintenant: 1300 }), Abandon, 'autre vote');
    assert.equal(cloreVote(v, ctx(e), { presents: ['Léa', 'Sam'], maintenant: 1000 + DUREE_VOTE }).issue, 'annule');
    assert.equal(cloreVote(v, ctx(e), { presents: ['Léa'], maintenant: 1500 }).issue, 'accepte', 'Sam parti');
});

test('fin d\'un entrepôt rangé : score, bilan, entrepôt suivant ouvert après la pause ; fin de partie après le dernier', () => {
    let e = partie(['p1', 'p3']);
    const c0 = ctx(e, ['Léa']);
    assert.throws(() => finir(e, c0, { maintenant: 1000 }), Abandon, 'en cours');
    e = { ...e, caisses: e.caisses.map(c => ({ ...c, x: 5, fixee: true })) };
    const r = finir(e, c0, { maintenant: 20000 });
    assert.deepEqual(r.bilan, { entrepot: 0, cause: 'range', fixees: [10], passer: [], erreurs: 0, retours: 0, score: 100 + 50 + 20, positions: [[5, Y]] });
    assert.equal(r.etat.entrepot, 1);
    assert.equal(r.etat.debut, 20000 + PAUSE);
    assert.equal(r.etat.score, 170);
    assert.deepEqual(r.etat.caisses.map(k => k.element), [11, 12]);
    assert.throws(() => finir(r.etat, c0, { maintenant: 21000 }), Abandon, 'entrepôt vu changé (et pas encore ouvert)');
    const f = finir(r.etat, ctx(r.etat, ['Léa']), { maintenant: r.etat.debut + 60000 });
    assert.equal(f.bilan.cause, 'temps');
    assert.deepEqual(f.bilan.passer, [11, 12]);
    assert.equal(f.etat.fin, true);
    assert.throws(() => pousser(f.etat, ctx(r.etat), { joueur: 'Léa', sens: 'droite', attendu: { element: 11, x: 2, y: Y }, maintenant: 0 }), Abandon);
});

test('affichage : un docker dont la case a été prise par une caisse est posé dessus', () => {
    const e = partie(['p1']);
    const m = mondeAffiche(e, ctx(e, ['Léa', 'Sam'], { Sam: { x: 2, y: Y } }));
    assert.deepEqual([m.monde.dockers[1].x, m.monde.dockers[1].y], [2, Y - 1]);
});

test('lots du serveur (#348) : propositions → étiquettes ; refusés s\'ils ne vont pas avec les entrepôts', () => {
    const serveur = [{ elements: [4, 11, 2], propositions: ['chine', 'inde', 'bresil'] }, { elements: [7], propositions: ['russie'] }];
    assert.deepEqual(lotsDuServeur(serveur, [3, 1]), [
        { elements: [4, 11, 2], etiquettes: ['chine', 'inde', 'bresil'] }, { elements: [7], etiquettes: ['russie'] },
    ]);
    assert.equal(lotsDuServeur(serveur, [3, 1, 4]), null, 'un lot par entrepôt');
    assert.equal(lotsDuServeur(serveur, [4, 1]), null, 'autant d\'objets que de caisses');
    assert.equal(lotsDuServeur([{ elements: [4], propositions: null }], [1]), null, 'propositions demandées au serveur');
    assert.equal(lotsDuServeur(undefined, [3]), null, 'partie sans tirage');
});

test('objets à passer au serveur : ceux des entrepôts réglés, ni trouvés ni passés (repris par l\'arbitre suivant)', () => {
    const e = partie(['p3', 'p1']);
    assert.deepEqual(aPasserAuServeur(e, []), [], 'premier entrepôt en cours');
    const r = finir(e, ctx(e, ['Léa']), { maintenant: e.debut + 60000 });
    assert.deepEqual(r.bilan.passer, [10, 11]);
    assert.deepEqual(aPasserAuServeur(r.etat, []), [10, 11]);
    assert.deepEqual(aPasserAuServeur(r.etat, [10]), [11], 'déjà trouvé par le serveur');
    assert.deepEqual(aPasserAuServeur(r.etat, [10, 11]), []);
    const f = finir(r.etat, ctx(r.etat, ['Léa']), { maintenant: r.etat.debut + 60000 });
    assert.deepEqual(aPasserAuServeur(f.etat, [10, 11]), [12], 'partie finie : le dernier entrepôt aussi');
    assert.deepEqual(aPasserAuServeur(null, []), []);
});

test('fin décidée par le serveur : dernier objet trouvé, l\'état partagé ne s\'écrit plus ; chaque appareil en déduit la même fin', () => {
    let e = partie(['p1']);
    for (let x = 2; x < 5; x++) e = pousser(e, ctx(e, ['Léa'], { 'Léa': { x: x - 1, y: Y } }), { joueur: 'Léa', sens: 'droite', attendu: { element: 10, x, y: Y }, maintenant: 0 }).etat;
    // Le serveur a jugé la caisse juste (fin de l'épreuve) ; la caisse n'a pas pu être écrite fixée
    const f = finParLeServeur(e, ctx(e, ['Léa']), { trouves: [10], fin: 20000 });
    assert.equal(f.fin, true);
    assert.deepEqual(f.inventaire, [10]);
    assert.deepEqual(f.bilan, { entrepot: 0, cause: 'range', fixees: [10], passer: [], erreurs: 0, retours: 0, score: 100 + 50 + 20, positions: [[5, Y]] });
    assert.equal(f.score, 170);
    assert.deepEqual(finParLeServeur(e, ctx(e, ['Sam', 'Léa']), { trouves: [10], fin: 20000 }), f, 'même fin sur un autre appareil');
    assert.equal(finParLeServeur(f, ctx(f, ['Léa']), { trouves: [10], fin: 30000 }), f, 'déjà finie : inchangée');
    // Fin inattendue (entrepôt pas rangé, temps pas écoulé) : partie finie, sans bilan inventé
    const g = finParLeServeur(partie(['p1']), ctx(e, ['Léa']), { trouves: [], fin: 1000 });
    assert.deepEqual([g.fin, g.bilan], [true, null]);
});

test('#360 : seul avec le bot, les plans tirés sont allégés : plus de caisse lourde, on ne pousse jamais à deux', () => {
    const plans = tirerPlans(PLANS, ['difficile', 'moyen'], {}, () => 0.1, { allege: true });
    assert.ok(plans.every(p => p.allege === true));
    assert.ok(planDe(plans[0], PLANS).every(l => !l.includes('=')), 'lignes du plan sans caisse lourde');
    assert.ok(PLANS.find(p => p.id === plans[0].id).plan.some(l => l.includes('=')), 'le plan tiré en avait');
    const lots = [{ elements: [0, 1, 2, 3, 4], etiquettes: ['a', 'b', 'c', 'd', 'e'] }, { elements: [5, 6, 7, 8], etiquettes: ['a', 'b', 'c', 'd'] }];
    const e = etatDeDepart({ plans, lots, annulations: 3, plan: planDe(plans[0], PLANS), debut: 0 });
    assert.ok(e.caisses.every(c => !c.lourde), 'état partagé');
    const moteur = entrepotDe(e, { planDe: (ref) => planDe(ref, PLANS), noms: ['Léa', 'Nellie'], positions: {}, entrepot: 0 });
    assert.ok(moteur.monde.caisses.every(c => !c.lourde), 'moteur de l\'entrepôt');
    // À deux joueurs humains ou plus : rien ne change
    const normaux = tirerPlans(PLANS, ['difficile'], {}, () => 0.1);
    assert.equal(normaux[0].allege, undefined);
    assert.ok(planDe(normaux[0], PLANS).some(l => l.includes('=')));
});

/**
 * Plan p1 (caisse 10 au départ en x = 2, zone en x = 5, docker de Léa à gauche en x = 1) : la caisse poussée au-delà de
 * sa zone, contre le bord (x = 7), ne peut plus y revenir (le docker ne passe pas de l'autre côté). Historique : 2 → 6,
 * puis 6 → 7 (deux poussées enregistrées, comme le moteur les écrit).
 */
function bloque({ retours = 0 } = {}) {
    const e = partie(['p1', 'p3']);
    return {
        ...e, retours,
        caisses: [{ ...e.caisses[0], x: 7 }],
        historique: [{ element: 10, de: [2, Y], a: [6, Y] }, { element: 10, de: [6, Y], a: [7, Y] }],
    };
}
const aGauche = (e) => ctx(e, ['Léa'], { 'Léa': { x: 1, y: Y } });

test('#360 : revenir avant le blocage défait les poussées jusqu\'à une position soluble, sans annulation, 50 points chacune', () => {
    const e = bloque();
    const r = revenirAvantBlocage(e, aGauche(e));
    assert.equal(r.trouve, true);
    assert.equal(r.defaites, 2, 'x = 6 est encore bloqué : retour jusqu\'à x = 2');
    assert.deepEqual([r.etat.caisses[0].x, r.etat.caisses[0].y], [2, Y]);
    assert.deepEqual(r.etat.historique, []);
    assert.equal(r.etat.annulations, e.annulations, 'aucune annulation consommée');
    assert.equal(r.etat.retours, 2);
    assert.deepEqual(r.aJuger, []);
    // Le bilan retire 50 points par poussée défaite (rangé ensuite : 100 + 50 + bonus 20)
    const range = { ...r.etat, caisses: [{ ...r.etat.caisses[0], x: 5, fixee: true }] };
    const f = finir(range, aGauche(range), { maintenant: 20000 });
    assert.equal(f.bilan.retours, 2);
    assert.equal(f.bilan.score, 100 + 50 + 20 - 2 * COUT_RETOUR);
    assert.equal(f.etat.retours, 0, 'remis à zéro pour l\'entrepôt suivant');
    // Le score d'un entrepôt ne descend pas sous 0
    const cher = { ...range, retours: 10 };
    assert.equal(finir(cher, aGauche(cher), { maintenant: 20000 }).bilan.score, 0);
});

test('#360 : revenir avant le blocage, sans position soluble trouvée à temps : une seule poussée défaite', () => {
    const e = bloque({ retours: 1 });
    let t = 0;
    // Horloge simulée : l'échéance est passée dès la première recherche
    const r = revenirAvantBlocage(e, aGauche(e), { echeance: 0, horloge: () => ++t });
    assert.equal(r.trouve, false);
    assert.equal(r.defaites, 1);
    assert.deepEqual([r.etat.caisses[0].x, r.etat.historique.length, r.etat.retours], [6, 1, 2]);
});

test('#360 : revenir avant le blocage, abandon s\'il n\'y a rien à défaire ou si la position n\'est plus bloquée', () => {
    const e = bloque();
    assert.throws(() => revenirAvantBlocage({ ...e, historique: [] }, aGauche(e)), Abandon, 'rien à défaire');
    const debloque = { ...e, caisses: [{ ...e.caisses[0], x: 3 }], historique: [{ element: 10, de: [2, Y], a: [3, Y] }] };
    assert.throws(() => revenirAvantBlocage(debloque, aGauche(debloque)), Abandon, 'un coéquipier a débloqué entre-temps');
    assert.throws(() => revenirAvantBlocage(e, { ...aGauche(e), entrepot: 1 }), Abandon, 'entrepôt changé');
    // Par l'état partagé : deux joueurs cliquent en même temps, le second (rejoué sur l'état relu) abandonne
    const s = serveur(e);
    s.modifier(lu => revenirAvantBlocage(lu, aGauche(lu)).etat);
    assert.throws(() => s.modifier(lu => revenirAvantBlocage(lu, aGauche(lu)).etat), Abandon);
    assert.equal(s.etat.retours, 2, 'compté une seule fois');
});

test('#360 : entrepôt suivant à la demande de n\'importe quel joueur, sinon seul après la pause ; plateau réglé affiché', () => {
    const e = partie(['p1', 'p3']);
    const range = { ...e, caisses: [{ ...e.caisses[0], x: 5, fixee: true }] };
    const r = finir(range, ctx(range, ['Léa', 'Sam']), { maintenant: 20000 });
    assert.equal(PAUSE, 30000);
    assert.equal(r.etat.debut, 20000 + PAUSE, 'sans clic : ouverture seule après 30 s');
    // Pendant la pause : le plateau de l'entrepôt réglé, caisses à leur place de fin
    const vu = entrepotRegle(r.etat, ctx(r.etat));
    assert.equal(vu.entrepot, 0);
    assert.deepEqual(vu.caisses.map(c => [c.element, c.x, c.fixee]), [[10, 5, true]]);
    assert.deepEqual(vu.zones.map(z => z.x), [5]);
    assert.equal(entrepotRegle(e, ctx(e)), null, 'premier entrepôt : rien à montrer');
    // Sam clique « Entrepôt suivant » à 25 s : l'entrepôt 2 ouvre tout de suite ; Léa, en même temps, abandonne
    const s = serveur(r.etat);
    s.modifier(lu => entrepotSuivant(lu, ctx(lu), { maintenant: 25000 }).etat);
    assert.equal(s.etat.debut, 25000);
    assert.throws(() => s.modifier(lu => entrepotSuivant(lu, ctx(r.etat), { maintenant: 25010 }).etat), Abandon, 'déjà ouvert');
    assert.throws(() => entrepotSuivant(r.etat, ctx(r.etat), { maintenant: 20000 + PAUSE }), Abandon, 'pause finie : déjà ouvert');
    assert.throws(() => entrepotSuivant(r.etat, ctx(e), { maintenant: 21000 }), Abandon, 'vu depuis l\'entrepôt précédent');
});
