/*
 * Quartiers d'une grande scène (#488) : détail autour du joueur, quartiers fermés jusqu'à une mission, passages barrés.
 * Scène d'essai à trois quartiers (comme Marseille), puis les vrais terrains de Marseille s'ils sont générés.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { avancer, libre, obstaclesAuSol, RAYON } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import {
    DISTANCE_BULLE, DISTANCE_DETAIL, MARGE_DETAIL, PART_VISIBLE, ajouterLointain, limiterLointain, lireQuartiers, obstaclesFermes, passagesVers, planAffichage, quartierDe,
    quartierFermeProche, quartiersEnDetail, quartiersFermes, texteChargementQuartier, texteFerme, texteMo, tropPetit,
} from '../src/logique/quartiers.js';
import { terrainsDe } from './aide-terrains.js';

// Trois quartiers : A à l'est de x = 0, B au nord-ouest, C au sud-ouest (z vers le sud)
const PLAN = {
    quartiers: [
        { id: 'a', nom: 'A', polygone: [[0, -500], [500, -500], [500, 500], [0, 500]] },
        { id: 'b', nom: 'B', polygone: [[-500, -500], [0, -500], [0, 0], [-500, 0]], ouvreApres: 1 },
        { id: 'c', nom: 'C', polygone: [[-500, 0], [0, 0], [0, 500], [-500, 500]], ouvreApres: 2 },
    ],
};
const Q = lireQuartiers(PLAN);
const MISSIONS = [{ id: 'm1', titre: 'Premier pas' }, { id: 'm2', titre: 'Second pas' }];
const LIMITES = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };

test('quartiers : celui du joueur, le premier hors de tous ; une petite scène n’en a pas', () => {
    assert.equal(quartierDe(Q, { x: 10, z: 10 }), 'a');
    assert.equal(quartierDe(Q, { x: -10, z: -10 }), 'b');
    assert.equal(quartierDe(Q, { x: -10, z: 10 }), 'c');
    assert.equal(quartierDe(Q, { x: 9000, z: 0 }), 'a');
    assert.deepEqual(lireQuartiers({}), []);
    assert.equal(quartierDe([], { x: 0, z: 0 }), null);
});

test('quartiers : le sien et les voisins proches en détail, les autres allégés, sans va-et-vient au bord', () => {
    const loin = { x: DISTANCE_DETAIL + 20, z: 300 };
    assert.deepEqual([...quartiersEnDetail(Q, loin)], ['a']);
    // B est à plus de DISTANCE_DETAIL ; C (au sud-ouest) aussi, sauf en approchant du bord x = 0
    const pres = { x: DISTANCE_DETAIL - 10, z: 300 };
    assert.deepEqual([...quartiersEnDetail(Q, pres)].sort(), ['a', 'c']);
    // Revenu un peu en arrière : C reste en détail tant qu'on est sous la marge
    const marge = { x: DISTANCE_DETAIL + MARGE_DETAIL / 2, z: 300 };
    assert.deepEqual([...quartiersEnDetail(Q, marge, new Set(['a', 'c']))].sort(), ['a', 'c']);
    assert.deepEqual([...quartiersEnDetail(Q, marge, new Set(['a']))], ['a']);
    const auDela = { x: DISTANCE_DETAIL + MARGE_DETAIL + 1, z: 300 };
    assert.deepEqual([...quartiersEnDetail(Q, auDela, new Set(['a', 'c']))], ['a']);
    // Au carrefour des trois, tout est en détail
    assert.deepEqual([...quartiersEnDetail(Q, { x: 1, z: 1 })].sort(), ['a', 'b', 'c']);
});

test('quartiers fermés : ouverts une mission après l’autre, d’après la configuration', () => {
    const fermes = (reussies) => quartiersFermes(Q, { missions: MISSIONS, reussies, depart: { x: 10, z: 0 } });
    assert.deepEqual(fermes([]), [
        { id: 'b', nom: 'B', mission: { id: 'm1', titre: 'Premier pas' } },
        { id: 'c', nom: 'C', mission: { id: 'm2', titre: 'Second pas' } },
    ]);
    assert.deepEqual(fermes(['m1']).map((f) => f.id), ['c']);
    assert.deepEqual(fermes(['m1', 'm2']), []);
    // Les missions comptent, pas leur ordre : une mission inconnue de la destination ne compte pas
    assert.deepEqual(fermes(['m2']).map((f) => f.id), ['c']);
    assert.deepEqual(fermes(['autre']).map((f) => f.id), ['b', 'c']);
    assert.equal(texteFerme(fermes([])[0]), 'B : s’ouvre après la mission « Premier pas ».');
});

test('quartiers fermés : jamais celui du départ, ni sans les missions qui les ouvrent (le joueur ne reste pas bloqué)', () => {
    assert.deepEqual(quartiersFermes(Q, { missions: [], reussies: [] }), []);
    assert.deepEqual(quartiersFermes(Q, { missions: MISSIONS.slice(0, 1), reussies: [] }).map((f) => f.id), ['b']);
    assert.deepEqual(quartiersFermes(Q, { missions: MISSIONS, reussies: [], depart: { x: -10, z: -10 } }).map((f) => f.id), ['c']);
    assert.deepEqual(quartiersFermes(lireQuartiers({ quartiers: [{ ...PLAN.quartiers[1], ouvreApres: 0 }] }), { missions: MISSIONS }), []);
});

test('quartiers fermés : le personnage ne peut pas y entrer, il y entre une fois la mission réussie ; la bulle à l’approche', () => {
    const fermes = quartiersFermes(Q, { missions: MISSIONS, reussies: [], depart: { x: 10, z: 0 } });
    const obstacles = indexer(obstaclesFermes(Q, fermes));
    const arrivee = avancer({ x: 5, z: -20 }, { x: -10, z: 0 }, obstacles, LIMITES);
    assert.ok(arrivee.x >= RAYON - 1e-9, `entré dans B : ${arrivee.x}`);
    assert.ok(!libre(-1, -20, RAYON, obstacles));
    // Après la première mission, B s’ouvre ; C reste fermé
    const ouverts = indexer(obstaclesFermes(Q, quartiersFermes(Q, { missions: MISSIONS, reussies: ['m1'] })));
    assert.ok(avancer({ x: 5, z: -20 }, { x: -10, z: 0 }, ouverts, LIMITES).x < 0);
    assert.ok(!libre(-5, 20, RAYON, ouverts));
    // Bulle : seulement près du bord d'un quartier fermé, le plus proche
    assert.equal(quartierFermeProche(Q, fermes, { x: 10, z: -20 }), null);
    assert.equal(quartierFermeProche(Q, fermes, { x: DISTANCE_BULLE - 1, z: -20 }).id, 'b');
    assert.equal(quartierFermeProche(Q, fermes, { x: 2, z: 30 }).id, 'c');
    assert.equal(quartierFermeProche(Q, [], { x: 1, z: 1 }), null);
});

test('passages : une barrière au milieu de chaque rue qui entre dans un quartier fermé, côté ouvert seulement', () => {
    // Deux bâtiments le long de x = 0 laissent une rue de z = -40 à -30 vers B, et une de z = 20 à 26 vers C
    const murs = [
        { nom: 'n', min: [-5, 0, -100], max: [5, 10, -40] },
        { nom: 'm', min: [-5, 0, -30], max: [5, 10, 20] },
        { nom: 's', min: [-5, 0, 26], max: [5, 10, 100] },
    ];
    const fermes = quartiersFermes(Q, { missions: MISSIONS, reussies: [], depart: { x: 10, z: 0 } });
    const vers = (id, f = fermes) => passagesVers(Q, id, f, { obstacles: indexer(murs), limites: LIMITES });
    const b = vers('b');
    assert.equal(b.length, 1);
    assert.ok(Math.abs(b[0].x) < 1e-9 && b[0].z > -40 && b[0].z < -30, JSON.stringify(b));
    assert.ok(b[0].largeur >= 8 && b[0].largeur <= 10);
    assert.ok(Math.abs(b[0].angle) < 1e-9 || Math.abs(b[0].angle - Math.PI) < 1e-9, 'barrière le long du bord nord-sud');
    // Le côté entre B et C (fermés tous les deux) n'a pas de barrière ; la rue vers C, si
    const c = vers('c');
    assert.equal(c.length, 1);
    assert.ok(c[0].z > 20 && c[0].z < 26);
    // B ouvert : le côté B-C (z = 0, x < 0) devient un passage vers C, sur toute la largeur libre des limites
    const cSeul = vers('c', fermes.filter((f) => f.id === 'c'));
    assert.ok(cSeul.some((p) => Math.abs(p.z) < 1e-9 && p.x < 0 && Math.abs(p.angle - Math.PI / 2) < 1e-9), JSON.stringify(cSeul));
    // Un interstice trop étroit n'est pas un passage
    const serres = [{ nom: 'n', min: [-5, 0, -100], max: [5, 10, -31] }, { nom: 's', min: [-5, 0, -30], max: [5, 10, 100] }];
    assert.deepEqual(passagesVers(Q, 'b', fermes, { obstacles: serres, limites: LIMITES }), []);
});

const plan = JSON.parse(readFileSync(new URL('../src/scenes/marseille/plan.json', import.meta.url)));
const terrains = terrainsDe(plan);
const absent = !terrains && 'ressources/terrains absent (blender -b -P outils/blender/marseille.py)';

test('Marseille : Q1 ouvert au départ, Q2 après la 1re mission, Q3 après la 2e ; polygones de outils/ign/quartiers.json', () => {
    const quartiers = lireQuartiers(plan);
    const ign = JSON.parse(readFileSync(new URL('../outils/ign/quartiers.json', import.meta.url))).quartiers;
    assert.deepEqual(quartiers.map((q) => [q.id, q.polygone]), ign.map((q) => [q.id, q.polygone]));
    assert.equal(quartierDe(quartiers, plan.depart), 'q1');
    const trois = [...MISSIONS, { id: 'm3', titre: 'Trois' }];
    assert.deepEqual(quartiersFermes(quartiers, { missions: trois, reussies: [], depart: plan.depart }).map((f) => f.id), ['q2', 'q3']);
    // Au départ (quai des Belges), seul Q1 est en détail : premier chargement le plus court possible
    assert.deepEqual([...quartiersEnDetail(quartiers, plan.depart)], ['q1']);
});

test('Marseille : les rues et les quais qui entrent dans Q2 et Q3 fermés sont barrés, et le personnage s’y arrête', { skip: absent }, () => {
    const quartiers = lireQuartiers(plan);
    const fermes = quartiersFermes(quartiers, { missions: MISSIONS, reussies: [], depart: plan.depart });
    const sol = indexer(obstaclesAuSol([...terrains.obstacles, { nom: 'mer', mer: terrains.relief }]));
    const passages = [...passagesVers(quartiers, 'q2', fermes, { obstacles: sol, limites: plan.limites }),
        ...passagesVers(quartiers, 'q3', fermes, { obstacles: sol, limites: plan.limites })];
    assert.ok(passages.length >= 2 && passages.length <= 60, `${passages.length} passages`);
    // Chaque barrière est sur le bord x = -250 (vers Q2 ou Q3) : le bord Q2-Q3 est entre deux quartiers fermés
    for (const p of passages) assert.ok(Math.abs(p.x + 250) < 1e-6, JSON.stringify(p));
    // Le quai du Port (vers le fort Saint-Jean) est barré : on ne passe pas x = -250 en le longeant
    const tous = indexer([...sol, ...obstaclesFermes(quartiers, fermes)]);
    const quai = passages.filter((p) => p.z < 0).sort((a, b) => b.largeur - a.largeur)[0];
    assert.ok(quai, 'aucun passage vers Q2');
    const arrivee = avancer({ x: -240, z: quai.z }, { x: -30, z: 0 }, tous, plan.limites);
    assert.ok(arrivee.x > -250, `entré dans Q2 : ${arrivee.x}`);
});

test('affichage : la version voulue quand elle est prête, sinon l’ancienne reste à l’écran pendant qu’elle charge', () => {
    const voulus = new Set(['a', 'c']);
    // Rien de chargé : tout est demandé, rien à montrer, le joueur (en A) attend
    const vide = planAffichage(Q, voulus, {}, {}, 'a');
    assert.deepEqual(vide.charger, [['a', 'detail'], ['b', 'allege'], ['c', 'detail']]);
    assert.deepEqual(vide.montrer, { a: null, b: null, c: null });
    assert.equal(vide.attente, 'a');
    // C allégé à l'écran, son détail en route : l'allégé reste, le joueur (en A, prêt) n'attend pas
    const prets = { a: { detail: true }, b: { allege: true }, c: { allege: true } };
    const montres = { a: 'detail', b: 'allege', c: 'allege' };
    const p = planAffichage(Q, voulus, prets, montres, 'a');
    assert.deepEqual(p.montrer, { a: 'detail', b: 'allege', c: 'allege' });
    assert.deepEqual(p.charger, [['c', 'detail']]);
    assert.equal(p.attente, null);
    // Entré dans C avant la fin : écran de chargement du quartier
    assert.equal(planAffichage(Q, voulus, prets, montres, 'c').attente, 'c');
    // Détail de C arrivé : bascule
    const p2 = planAffichage(Q, voulus, { ...prets, c: { allege: true, detail: true } }, montres, 'a');
    assert.equal(p2.montrer.c, 'detail');
    assert.deepEqual(p2.charger, []);
    // A s'éloigne (plus voulu en détail) sans allégé chargé : le détail reste montré pendant le chargement de l'allégé
    const p3 = planAffichage(Q, new Set(['c']), { ...prets, c: { detail: true } }, { ...montres, c: 'detail' }, 'c');
    assert.equal(p3.montrer.a, 'detail');
    assert.deepEqual(p3.charger, [['a', 'allege']]);
    assert.equal(p3.attente, null);
});

test('chargement d’un quartier : progression en Mo, avec ou sans la taille du fichier', () => {
    assert.equal(texteMo(4648888), '4,6 Mo');
    assert.equal(texteChargementQuartier('Le Panier', 2_400_000, 4_648_888), 'Le Panier : 2,4 Mo sur 4,6 Mo');
    assert.equal(texteChargementQuartier('Le Panier', 9e6, 4_648_888), 'Le Panier : 4,6 Mo sur 4,6 Mo');
    assert.equal(texteChargementQuartier('Le Panier', 1_250_000, 0), 'Le Panier : 1,3 Mo reçus');
});

test('détail au loin (#683) : un quartier à la fois, du plus proche au plus lointain, jamais avant ce dont le joueur a besoin', () => {
    const ici = { x: 300, z: 100 };
    const voulus = new Set(['a']);
    const loin = quartiersEnDetail(Q, ici, new Set(), 900);
    assert.deepEqual([...loin].sort(), ['a', 'b', 'c']);
    assert.deepEqual([...quartiersEnDetail(Q, ici, new Set(), 305)].sort(), ['a', 'c'], 'voilé par la brume : reste en allégé');
    const plan = (prets, montres, occupe = false) => ajouterLointain(planAffichage(Q, voulus, prets, montres, 'a'), Q, loin, prets, ici, occupe);
    const prets = { a: { detail: true }, b: { allege: true }, c: { allege: true } };
    const montres = { a: 'detail', b: 'allege', c: 'allege' };
    // C (300 m) avant B (316 m) ; l'allégé reste à l'écran, le joueur n'attend pas
    const p = plan(prets, montres);
    assert.equal(p.fond, 'c');
    assert.deepEqual(p.montrer, montres);
    assert.equal(p.attente, null);
    assert.equal(plan(prets, montres, true).fond, null, 'un chargement en cours : on attend');
    assert.equal(plan({ ...prets, b: {} }, { ...montres, b: null }).fond, null, 'l’allégé manquant passe d’abord');
    // C arrivé : montré, puis B ; tout est là : plus rien à demander
    const p2 = plan({ ...prets, c: { allege: true, detail: true } }, montres);
    assert.equal(p2.montrer.c, 'detail');
    assert.equal(p2.fond, 'b');
    const p3 = plan({ a: { detail: true }, b: { detail: true }, c: { detail: true } }, { a: 'detail', b: 'detail', c: 'detail' });
    assert.deepEqual([p3.charger, p3.fond], [[], null], 'l’allégé d’un quartier montré en détail n’est pas redemandé');
    // Détail au loin retiré : retour à l'allégé
    const p4 = ajouterLointain(planAffichage(Q, voulus, { ...prets, c: { allege: true, detail: true } }, { ...montres, c: 'detail' }, 'a'), Q, new Set(), prets, ici);
    assert.deepEqual([p4.montrer.c, p4.fond], ['allege', null]);
});

test('quartiers éloignés (#683) : un fichier absent n’arrête pas les suivants, il est redemandé plus tard', () => {
    const [ici, loin] = [{ x: 300, z: 100 }, new Set(['b', 'c'])];
    const plan = (prets) => ajouterLointain(planAffichage(Q, new Set(['a']), prets, { a: 'detail', b: 'allege', c: 'allege' }, 'a'), Q, loin, prets, ici);
    const prets = { a: { detail: true }, b: { allege: true }, c: { allege: true } };
    const premier = plan(prets).fond;
    const second = premier === 'c' ? 'b' : 'c';
    // Le détail du plus proche vient d'échouer : au tour du suivant ; les deux en échec : rien pour l'instant
    const rate = { ...prets, [premier]: { allege: true, echec: { detail: true } } };
    assert.equal(plan(rate).fond, second);
    assert.equal(plan({ ...rate, [second]: { allege: true, echec: { detail: true } } }).fond, null);
    // Allégé absent : les détails arrivent quand même
    assert.equal(plan({ ...prets, [second]: { echec: { allege: true } } }).fond, premier);
});

test('petits objets (#683) : un réverbère s’efface au loin, jamais un immeuble ni un objet proche', () => {
    assert.ok(!tropPetit(0.5, 100), 'un tonneau à 100 m');
    assert.ok(tropPetit(0.5, 200));
    assert.ok(!tropPetit(20, 1800), 'un immeuble, au bout de la brume');
    // Au plus une dizaine de pixels à l'écran (1 080 lignes, champ de 0,9 rad)
    assert.ok((2 * PART_VISIBLE.proche * 1080) / 0.9 < 10);
    // Quartier éloigné, en détail pour ses façades : une barque s'efface plus tôt, un voilier et les maisons restent
    assert.ok(tropPetit(3, 400, PART_VISIBLE.loin) && !tropPetit(3, 400));
    assert.ok(!tropPetit(12, 900, PART_VISIBLE.loin));
});

test('téléphone (#715) : quelques quartiers en détail à la fois, ceux du joueur d’abord, sans va-et-vient', () => {
    const carre = (id, x) => ({ id, polygone: [[x, 0], [x + 100, 0], [x + 100, 100], [x, 100]] });
    const q = [carre('a', 0), carre('b', 200), carre('c', 400), carre('d', -300)];
    const tous = new Set(['a', 'b', 'c', 'd']);
    const ici = new Set(['a']);
    assert.equal(limiterLointain(q, tous, ici, { x: 50, z: 50 }), tous, 'sans limite');
    assert.deepEqual(limiterLointain(q, tous, ici, { x: 50, z: 50 }, 2), new Set(['a', 'b']));
    // « b » à 150 m, « d » à 250 m ; puis « d » un peu plus près : « b » reste, jusqu'à MARGE_DETAIL
    assert.deepEqual(limiterLointain(q, tous, ici, { x: -10, z: 50 }, 2, new Set(['a', 'b'])), new Set(['a', 'b']));
    assert.deepEqual(limiterLointain(q, tous, ici, { x: -10, z: 50 }, 2), new Set(['a', 'd']));
    assert.deepEqual(limiterLointain(q, tous, ici, { x: -60, z: 50 }, 2, new Set(['a', 'b'])), new Set(['a', 'd']));
    assert.deepEqual(limiterLointain(q, tous, new Set(['a', 'b', 'c']), { x: 50, z: 50 }, 2), new Set(['a', 'b', 'c']), 'ceux du joueur, toujours');
});
