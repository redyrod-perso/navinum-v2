// « Rouages » : toutes les poses essayées, sens du mouvement, partie sans échec, gestes, place de chaque chose aux vraies tailles d'écran.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAS } from '../src/commun/boucle.js';
import { echelleDe } from '../src/commun/cadre.js';
import { axeProche, mesurerAtelier, sousLeDoigt } from '../src/rouages/atelier.js';
import { MECANISMES } from '../src/rouages/plan.js';
import { DEFAUTS, normaliser } from '../src/rouages/reglages.js';
import { creerPartie, essayerTout, juger, propager, resoudre, tient } from '../src/rouages/regles.js';

const nouvelle = (options = {}) => {
    const journal = [];
    const partie = creerPartie({ reglages: normaliser(options.reglages), douce: options.douce, annoncer: (type, d) => journal.push([type, { ...d }]) });
    return { partie, journal };
};
const passer = (partie, secondes) => { for (let t = 0; t < secondes; t += PAS) partie.avancer(PAS); };
/** Pose ces rayons (un par axe, 0 : rien) avec les roues du bac. */
const poser = (partie, rayons) => rayons.forEach((rayon, axe) => {
    if (!rayon) return;
    partie.prendre(partie.mecanisme.roues.findIndex((r, i) => r === rayon && partie.libre(i)));
    assert.equal(partie.poser(axe), true);
});

test('toutes les poses essayées : chaque mécanisme a une solution, et une seule, sans roue inutile à côté', () => {
    const attendues = [[[5]], [[5, 3]], [[5, 3, 4, 0, 0]]];
    MECANISMES.forEach((m, i) => assert.deepEqual(resoudre(m), attendues[i], `mécanisme ${i + 1}`));
});

test('troisième mécanisme : deux chemins arrivent au but, un seul dans le bon sens', () => {
    const issues = { juste: [], envers: [], arret: [], bloque: [] };
    essayerTout(MECANISMES[2], (pose, issue) => issues[issue].push(pose.join('')));
    assert.ok(issues.envers.includes('00054'), 'le chemin du bas, à l’envers');
    // Tous les départs à l'envers passent par le chemin du bas : pas de troisième chemin
    assert.ok(issues.envers.every((p) => p.endsWith('54')), issues.envers.join());
    assert.ok(issues.arret.length > 50);
    assert.deepEqual(MECANISMES.map((m) => [m.axes.length, m.roues.length]), [[1, 2], [2, 3], [5, 5]]);
});

test('aucun presque-contact : deux roues se touchent, se gênent, ou laissent un vide visible', () => {
    for (const { moteur, but, axes } of MECANISMES) {
        const tous = [{ ...moteur, rayons: [4] }, { ...but, rayons: [4] }, ...axes.map((a) => ({ ...a, rayons: [3, 4, 5] }))];
        tous.forEach((a, i) => tous.slice(i + 1).forEach((b) => a.rayons.forEach((r) => b.rayons.forEach((s) => {
            const ecart = Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - r - s);
            assert.ok(ecart < 0.01 || ecart > 0.3, `${ecart}`);
        }))));
    }
});

test('chaque contact change le sens ; une boucle de trois roues bloque tout', () => {
    const m = { moteur: { x: 0, y: 0, rayon: 4 }, but: { x: 24, y: 0, rayon: 4, sens: 1 }, axes: [{ x: 8, y: 0 }, { x: 16, y: 0 }], roues: [4, 4] };
    assert.deepEqual(propager(m, [4, 4]).roues.map((r) => [r.axe, r.sens, r.rang, r.depuis]), [['moteur', 1, 0, null], [0, -1, 1, 'moteur'], [1, 1, 2, 0], ['but', -1, 3, 1]]);
    assert.deepEqual([juger(m, [4, 4]), juger(m, [4, 0]), juger({ ...m, but: { ...m.but, sens: -1 } }, [4, 4])], ['envers', 'arret', 'juste']);
    const boucle = { ...m, axes: [{ x: 8, y: 0 }, { x: 4, y: 8 * Math.sin(Math.PI / 3) }] };
    assert.equal(juger(boucle, [4, 4]), 'bloque');
    assert.equal(propager(boucle, [4, 4]).sens, 0);
});

test('une roue trop grande est refusée et reste en main ; reprise, elle revient en bas', () => {
    const { partie, journal } = nouvelle({ reglages: { mecanismes: [MECANISMES[1]] } });
    poser(partie, [4, 0]);
    partie.prendre(2);
    assert.equal(partie.poser(1), false, 'quatre et cinq ne tiennent pas côte à côte');
    assert.deepEqual([partie.prise, partie.refus.axe, journal.at(-1)[0]], [2, 1, 'refus']);
    passer(partie, 1);
    assert.equal(partie.refus, null);
    // Poser sur un axe pris : la roue d'avant revient en bas
    assert.equal(partie.poser(0), true);
    assert.deepEqual([partie.poses, partie.prise, partie.libre(1)], [[2, null], null, true]);
    assert.equal(partie.reprendre(0), 2);
    assert.equal(partie.reprendre(0), null);
    partie.prendre(0);
    partie.prendre(0);
    assert.equal(partie.prise, null);
    for (const faux of [-1, 9, null]) { partie.prendre(faux); assert.equal(partie.prise, null); }
    assert.equal(tient(MECANISMES[1], [4, 0], 1, 5), false);
});

test('départ raté : un essai, puis on reprend avec les mêmes roues ; rien ne bouge pendant la marche', () => {
    const { partie, journal } = nouvelle();
    partie.lancer();
    partie.prendre(0);
    assert.equal(partie.prise, null, 'on ne touche à rien pendant la marche');
    passer(partie, 3);
    assert.deepEqual([partie.phase, partie.essais, journal.filter(([t]) => t === 'rate')[0][1].issue], ['pose', 1, 'arret']);
    poser(partie, [5]);
    passer(partie, 600);
    assert.equal(partie.phase, 'pose', 'aucun chronomètre');
    partie.lancer();
    passer(partie, 2.2);
    assert.equal(partie.phase, 'arrivee');
});

test('partie entière : trois arrivées, une seule fin, jamais en moins de 15 secondes (durée minimale d’une étape de mission)', () => {
    for (const douce of [false, true]) {
        const { partie, journal } = nouvelle({ douce });
        let total = 0;
        for (const m of MECANISMES) {
            poser(partie, resoudre(m)[0]);
            partie.lancer();
            const rang = partie.rang;
            while (partie.phase !== 'fini' && partie.rang === rang) { partie.avancer(PAS); total += PAS; }
        }
        passer(partie, 5);
        assert.deepEqual(['arrivee', 'suivant', 'fini', 'rate'].map((t) => journal.filter(([x]) => x === t).length), [3, 2, 1, 0]);
        assert.ok(total >= 15 && total < 30, `${total} s`);
    }
});

test('à l’envers au troisième : raté, le sujet recule, et la bonne pose marche ensuite', () => {
    const { partie, journal } = nouvelle({ reglages: { mecanismes: [MECANISMES[2]] } });
    poser(partie, [0, 0, 0, 5, 4]);
    partie.lancer();
    passer(partie, 5);
    assert.equal(journal.find(([t]) => t === 'rate')[1].issue, 'envers');
    [3, 4].forEach((axe) => partie.reprendre(axe));
    poser(partie, [5, 3, 4, 0, 0]);
    partie.lancer();
    passer(partie, 10);
    assert.equal(partie.phase, 'fini');
});

test('réglages : valeurs fausses remplacées ; un mécanisme sans solution n’est jamais montré', () => {
    assert.deepEqual(normaliser(), { ...DEFAUTS, mecanismes: MECANISMES });
    assert.deepEqual(normaliser({ arrivee: 'toString', combien: 'x', petite: 'red', noms: 3, mecanismes: 'x', bravo: ' ' }), normaliser());
    assert.deepEqual([normaliser({ combien: 1 }).mecanismes.length, normaliser({ combien: 9 }).combien, normaliser({ arrivee: 'cloche' }).arrivee], [1, 3, 'cloche']);
    const impossible = { ...MECANISMES[0], roues: [3, 3] };
    for (const m of [impossible, {}, null, { ...MECANISMES[0], axes: [] }, { ...MECANISMES[0], roues: [6] }]) assert.deepEqual(normaliser({ mecanismes: [m] }).mecanismes, MECANISMES);
    const sien = normaliser({ mecanismes: [MECANISMES[1]], noms: ['La petite aiguille'] });
    assert.deepEqual([sien.mecanismes, sien.noms, sien.combien], [[MECANISMES[1]], ['La petite aiguille'], 1]);
});

test('aux vraies tailles d’écran : tout tient, rien ne se recouvre, 44 px au moins, jusqu’à 225 px de large', () => {
    const ecrans = [[225, 400, 2], [225, 487, 3], [320, 568, 2], [360, 640, 2], [375, 812, 3], [375, 752, 3], [812, 375, 3], [812, 323, 3], [640, 360, 2], [640, 308, 2], [768, 1024, 2], [1024, 768, 2], [1440, 840, 1], [1920, 1080, 1], [1080, 1920, 1], [520, 480, 1]];
    for (const [l, h, d] of ecrans) for (const [n, m] of MECANISMES.entries()) {
        const k = echelleDe(l, h, d);
        const taille = { largeur: Math.ceil(l / k), hauteur: Math.ceil(h / k), haut: Math.ceil(52 / k) + 2, doigt: 44 / k };
        const p = mesurerAtelier(taille, m);
        const ici = `${l} x ${h}, mécanisme ${n + 1} : ${JSON.stringify(p)}`;
        const blocs = { plateau: p.plateau, bac: p.bac, marche: p.marche };
        for (const [nom, b] of Object.entries(blocs)) {
            assert.ok(b.x >= 0 && b.x + b.l <= taille.largeur && b.y >= taille.haut && b.y + b.h <= taille.hauteur, `${nom} sort ; ${ici}`);
            for (const [autre, c] of Object.entries(blocs)) assert.ok(nom === autre || b.x + b.l <= c.x || c.x + c.l <= b.x || b.y + b.h <= c.y || c.y + c.h <= b.y, `${nom} sur ${autre} ; ${ici}`);
        }
        const cm = 44 / k - 0.75; // arrondi au pixel du jeu
        assert.ok(p.marche.h >= cm && p.cases.every((c) => c.l >= cm && c.h >= cm), `trop petit ; ${ici}`);
        p.axes.forEach((a, i) => {
            p.axes.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= cm, `axes trop proches ; ${ici}`));
            const r = 5 * p.s;
            assert.ok(a.x - r >= 0 && a.x + r <= taille.largeur && a.y - r >= taille.haut - 1 && a.y + r <= p.plateau.y + p.plateau.h + 1, `roue dehors ; ${ici}`);
            assert.deepEqual(sousLeDoigt(p, a.x, a.y), { axe: i });
        });
        p.cases.forEach((c, i) => assert.deepEqual(sousLeDoigt(p, c.x, c.y), { roue: i }));
        assert.deepEqual(sousLeDoigt(p, p.marche.x + 3, p.marche.y + 3), { marche: true });
        assert.equal(axeProche(p, -50, -50), null);
        assert.ok(p.sBac * 3 >= 5 && p.s * 3 >= 9, `roues illisibles ; ${ici}`);
    }
});
