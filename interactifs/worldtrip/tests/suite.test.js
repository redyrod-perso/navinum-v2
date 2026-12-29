// Suivre un lead (#781) : src/logique/suite.js, avec la vraie logique de déplacement et ses collisions
import assert from 'node:assert/strict';
import test from 'node:test';
import { libre, pasPersonnage, RAYON } from '../src/logique/deplacement.js';
import { membresDeLEquipe, partirEnsemble, pointPres } from '../src/logique/equipe.js';
import { allureDeSuite, avecSuite, creerSuite, ecartDuRang, leadDe, SILENCE, suiteActive } from '../src/logique/suite.js';
import { ligneLibre } from '../src/logique/trajet.js';

const limites = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };
const mur = (x1, z1, x2, z2) => ({ min: [x1, 0, z1], max: [x2, 3, z2] });
const DT = 1 / 30;

/** Joue `chemin` (positions du lead à chaque image) ; rend le suiveur, ses positions et les sauts demandés. */
function jouer(chemin, { obstacles = [], depart = { x: 0, z: 0 }, rang = 1, occupe = () => false, suite = creerSuite() } = {}) {
    let moi = { ...depart, angle: 0 };
    const vus = [];
    let sauts = 0;
    chemin.forEach((lead, i) => {
        const pas = suite.pas({ moi, lead, rang, maintenant: i * DT * 1000, occupe: occupe(i), degage: (a, b) => ligneLibre(a, b, obstacles, limites, 0) });
        if (pas.rejoindre) {
            sauts += 1;
            moi = { ...moi, ...pointPres(lead, obstacles, limites, ecartDuRang(rang)) };
        } else moi = { ...moi, ...pasPersonnage(moi, allureDeSuite(pas).commande, { ...allureDeSuite(pas), dt: DT, obstacles, limites }) };
        assert.ok(libre(moi.x, moi.z, RAYON - 1e-6, obstacles), `dans un mur à l'image ${i}`);
        vus.push({ x: moi.x, z: moi.z, allure: moi.allure });
    });
    return { moi, vus, sauts };
}
/** Le lead passe par `points` à `vitesse` m/s, puis attend `apres` s. */
function marche(points, vitesse, apres = 3) {
    const r = [];
    for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]];
        const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (vitesse * DT));
        for (let k = 1; k <= n; k++) r.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
    }
    return [...r, ...Array(Math.round(apres / DT)).fill(points.at(-1))];
}
const ecart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('il suit à la marche, à la course et en super course, sans saut, et s’arrête à sa place dans la file', () => {
    for (const vitesse of [2.2, 4.6, 12]) {
        for (const rang of [1, 2, 5]) {
            const chemin = marche([{ x: 0, z: 1 }, { x: 0, z: 60 }], vitesse);
            const { moi, sauts, vus } = jouer(chemin, { rang });
            assert.equal(sauts, 0, `${vitesse} m/s`);
            assert.ok(Math.abs(ecart(moi, { x: 0, z: 60 }) - ecartDuRang(rang)) < 0.4, `${vitesse} m/s, rang ${rang} : ${ecart(moi, { x: 0, z: 60 })}`);
            assert.equal(vus.at(-1).allure, 'repos');
        }
    }
});

test('il contourne un mur en U par où le lead est passé, sans saut ni passage à travers', () => {
    const obstacles = [mur(-5, 3, 5, 3.5), mur(-5, -5, -4.5, 3.5), mur(4.5, -5, 5, 3.5)];
    const { moi, sauts } = jouer(marche([{ x: 0, z: 1 }, { x: 0, z: -6 }, { x: 6, z: -6 }, { x: 6, z: 6 }, { x: 0, z: 6 }], 4.6), { obstacles });
    assert.equal(sauts, 0);
    assert.ok(ecart(moi, { x: 0, z: 6 }) < 2);
});

test('voyage rapide, lead derrière un mur au départ, ou trop loin : posé près de lui, une seule fois', () => {
    const loin = [...marche([{ x: 0, z: 1 }, { x: 0, z: 10 }], 2.2, 0), ...Array(120).fill({ x: 80, z: 80 })];
    const r = jouer(loin);
    assert.equal(r.sauts, 1);
    assert.ok(ecart(r.moi, { x: 80, z: 80 }) < 2);
    const obstacles = [mur(-50, 3, 50, 3.5)];
    assert.equal(jouer(Array(120).fill({ x: 0, z: 6 }), { obstacles }).sauts, 1);
});

test('coincé 1,5 s, il est posé près du lead', () => {
    // Un obstacle arrive sur la trace après le passage du lead (voiture à l'arrêt)
    const obstacles = [];
    const suite = creerSuite();
    const chemin = marche([{ x: 0, z: 1 }, { x: 0, z: 12 }], 4.6, 6);
    let moi = { x: 0, z: 0, angle: 0 };
    let sauts = 0;
    chemin.forEach((lead, i) => {
        if (i === 20) obstacles.push(mur(-50, 5, 50, 5.5));
        const pas = suite.pas({ moi, lead, maintenant: i * DT * 1000, degage: (a, b) => ligneLibre(a, b, obstacles, limites, 0) });
        if (pas.rejoindre) { sauts += 1; moi = { ...moi, ...pointPres(lead, obstacles, limites) }; } else moi = { ...moi, ...pasPersonnage(moi, allureDeSuite(pas).commande, { ...allureDeSuite(pas), dt: DT, obstacles, limites }) };
    });
    assert.equal(sauts, 1);
    assert.ok(ecart(moi, { x: 0, z: 12 }) < 2);
});

test('le lead revient vers lui : il l’attend, sans refaire son tour', () => {
    const { moi } = jouer(marche([{ x: 0, z: 1 }, { x: 0, z: 1.8 }, { x: 0, z: 0.5 }], 2.2));
    assert.ok(ecart(moi, { x: 0, z: 0 }) < 1);
});

test('il lit un panneau : il ne bouge pas, puis rattrape le lead par le même chemin', () => {
    const obstacles = [mur(1, -50, 1.5, 8)];
    const chemin = marche([{ x: 0, z: 1 }, { x: 0, z: 10 }, { x: 4, z: 10 }, { x: 4, z: 2 }], 2.2, 8);
    const { moi, vus, sauts } = jouer(chemin, { obstacles, occupe: (i) => i < 250 });
    assert.deepEqual([vus[249].x, vus[249].z], [0, 0]);
    assert.equal(sauts, 0);
    assert.ok(ecart(moi, { x: 4, z: 2 }) < 2);
});

test('à bord ou tout juste posé : il ne bouge pas pendant la pause', () => {
    const suite = creerSuite();
    suite.oublier(0);
    assert.equal(suite.pas({ moi: { x: 0, z: 0 }, lead: { x: 50, z: 0 }, maintenant: 1000, degage: () => true }).vitesse, 0);
    assert.equal(suite.pas({ moi: { x: 0, z: 0 }, lead: { x: 50, z: 0 }, maintenant: 1300, degage: () => true }).rejoindre, true);
});

const equipe = (moi, leader = 'Léa', statuts = new Map()) => membresDeLEquipe({
    joueurs: ['Tom', 'Léa', 'Zoé'].map((nom) => ({ nom, moi: nom === moi, leader: nom === leader })),
}, statuts);

test('qui suit qui : le leader seul mène, éteint par défaut', () => {
    assert.equal(leadDe(null, equipe('Tom')), null);
    assert.equal(leadDe({ suivre: 'oui' }, equipe('Tom')), null);
    const brut = avecSuite({ destination: 0 });
    assert.ok(suiteActive(brut) && suiteActive(partirEnsemble(brut, 0, 2)), 'gardé à la destination suivante');
    assert.deepEqual(leadDe(brut, equipe('Tom')), { nom: 'Léa', rang: 1 });
    assert.deepEqual(leadDe(brut, equipe('Zoé')), { nom: 'Léa', rang: 2 });
    assert.equal(leadDe(brut, equipe('Léa')), null);
});

test('lead parti, ou silencieux depuis 10 s : le joueur est libre ; un nouveau leader prend la suite', () => {
    const brut = avecSuite(null);
    assert.equal(leadDe(brut, equipe('Tom', 'Léa', new Map([['Léa', 'parti']]))), null);
    assert.equal(leadDe(brut, equipe('Tom'), SILENCE + 1), null);
    assert.ok(leadDe(brut, equipe('Tom'), 3000));
    assert.deepEqual(leadDe(brut, equipe('Tom', 'Zoé', new Map([['Léa', 'parti']]))), { nom: 'Zoé', rang: 1 });
});
