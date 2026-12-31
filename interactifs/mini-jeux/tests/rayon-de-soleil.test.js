// Règles de « Rayon de soleil », jouées sans écran : partie gagnée, perdue, prismes, vitesse douce, écran tourné, réglages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creerSuite } from '../src/commun/dessin.js';
import { PAS } from '../src/commun/boucle.js';
import { DEFAUTS, FORMES, normaliser } from '../src/rayon-de-soleil/reglages.js';
import { creerPartie, FINAL, mesurerTerrain, poserVitres } from '../src/rayon-de-soleil/regles.js';

const PORTRAIT = mesurerTerrain(250, 542);
const PAYSAGE = mesurerTerrain(406, 180);
/** Téléphones debout et couché, ordinateurs. */
const TAILLES = [PORTRAIT, PAYSAGE, ...[[188, 380], [225, 454], [488, 192], [320, 180], [427, 203], [288, 180], [384, 200]].map(([l, h]) => mesurerTerrain(l, h))];
/** Petit panneau : moins de vitres, partie plus courte. */
const PANNEAUX = [mesurerTerrain(200, 200), mesurerTerrain(188, 260)];
const immobile = () => ({ gauche: false, droite: false, glisse: 0 });

/** Un joueur attentif au clavier : va sous le rayon le plus bas, sans jamais viser. */
function robot({ rayons, prismes, miroir }) {
    const descend = rayons.filter((r) => r.vy > 0).sort((a, b) => b.y - a.y)[0] ?? rayons[0];
    const but = descend?.x ?? prismes[0]?.x ?? miroir.x;
    return { gauche: but < miroir.x - 4, droite: but > miroir.x + 4, glisse: 0 };
}

function creer(reglages = {}, terrain = PORTRAIT, graine = 5, douce = false) {
    const annonces = [];
    const partie = creerPartie({ reglages: normaliser(reglages), terrain, douce, hasard: creerSuite(graine), annoncer: (type, d) => annonces.push([type, d]) });
    return { partie, annonces, nombre: (type) => annonces.filter(([t]) => t === type).length };
}

function jouer({ reglages, terrain, joueur = immobile, graine, douce, max = 400 } = {}) {
    const p = creer(reglages, terrain, graine, douce);
    let pas = 0;
    while (!p.nombre('fini') && pas < max / PAS) { p.partie.avancer(PAS, joueur(p.partie)); pas += 1; }
    return { ...p, secondes: pas * PAS, fin: p.annonces.at(-1)[1] };
}

/** Un joueur qui vise : il décale le miroir (`ampleur`, px) d'une descente à l'autre, et se trompe d'autant. */
const maladroit = (ampleur) => (partie) => {
    const descend = partie.rayons.filter((r) => r.vy > 0).sort((a, b) => b.y - a.y)[0];
    const ecart = Math.sin(Math.trunc(partie.temps / 1.7) * 7.3) * ampleur;
    const but = descend ? descend.x + ecart : partie.miroir.x;
    return { gauche: but < partie.miroir.x - 4, droite: but > partie.miroir.x + 4, glisse: 0 };
};

test('un joueur attentif réussit partout, en une minute environ', () => {
    for (const terrain of TAILLES) {
        for (const joueur of [robot, maladroit(12), maladroit(18)]) {
            for (let graine = 1; graine <= 6; graine++) {
                const { fin, secondes, nombre } = jouer({ terrain, joueur, graine });
                assert.equal(fin.gagne, true, `${terrain.largeur} × ${terrain.hauteur}, graine ${graine}`);
                assert.ok(secondes > 15 && secondes < 150, `${secondes} s`);
                assert.equal(nombre('fini'), 1);
            }
        }
    }
});

test('sans bouger, la partie est perdue après le dernier rayon, et elle finit toujours', () => {
    for (let graine = 1; graine <= 30; graine++) {
        const { fin, secondes, partie, nombre } = jouer({ graine });
        assert.deepEqual([fin.gagne, partie.reserve, nombre('nuage'), nombre('illumine')], [false, 0, 1, 0]);
        assert.ok(secondes < 60);
    }
    assert.equal(jouer({ reglages: { rayons: 1 } }).nombre('lancer'), 1);
    assert.equal(jouer({ reglages: { rayons: 6 } }).nombre('lancer') >= 6, true);
});

test('rien ne se casse : une vitre touchée reste allumée ; à la part voulue, les dernières s’allument seules', () => {
    const { partie, nombre } = creer({}, PORTRAIT, 3);
    let avant = 0;
    while (!partie.final) {
        partie.avancer(PAS, robot(partie));
        assert.ok(partie.allumees >= avant);
        assert.equal(partie.allumees, partie.vitres.filter((v) => v.allumee).length);
        avant = partie.allumees;
    }
    assert.ok(partie.part() >= 0.92 && partie.part() < 1, `${partie.part()}`);
    while (!nombre('fini')) partie.avancer(PAS, immobile());
    assert.equal(partie.part(), 1);
    assert.ok(partie.final.temps < FINAL.gagne + 0.1);
});

test('part à allumer réglable, « tout » compris', () => {
    for (const part of [50, 100]) {
        const { partie } = creer({ part }, PAYSAGE);
        while (!partie.final) partie.avancer(PAS, robot(partie));
        assert.equal(partie.final.gagne, true);
        assert.ok(partie.final.depart >= part / 100 && partie.final.depart < part / 100 + 0.12);
    }
});

test('un prisme attrapé partage le rayon en trois ; perdre un rayon sur trois ne coûte rien', () => {
    const { partie, nombre } = creer();
    while (!partie.rayons.length) partie.avancer(PAS, immobile());
    partie.prismes.push({ x: partie.miroir.x, y: partie.terrain.miroir - 7 });
    for (let i = 0; i < 5; i++) partie.avancer(PAS, immobile());
    assert.deepEqual([partie.rayons.length, partie.prismes.length, nombre('prisme')], [3, 0, 1]);
    partie.rayons[0].y = partie.terrain.hauteur + 20;
    partie.rayons[0].vy = 50;
    partie.avancer(PAS, immobile());
    assert.deepEqual([partie.rayons.length, partie.reserve, nombre('echappe')], [2, 3, 0]);
});

test('le bord du miroir renvoie de côté, le milieu tout droit ; le rayon ne sort jamais des murs', () => {
    const renvoyer = (ecart) => {
        const { partie } = creer();
        partie.attente = 0;
        partie.avancer(PAS, immobile());
        const [r] = partie.rayons;
        Object.assign(r, { x: partie.miroir.x + ecart, y: partie.terrain.miroir - 5, vx: 0, vy: 130 });
        partie.avancer(PAS, immobile());
        assert.ok(r.vy < 0);
        return r.vx;
    };
    assert.ok(Math.abs(renvoyer(0)) < 1);
    assert.ok(renvoyer(18) > 60 && renvoyer(-18) < -60);
    for (const terrain of TAILLES) {
        const { partie } = creer({ vitesse: 1.5 }, terrain, 8);
        for (let i = 0; i < 4000 && !partie.final; i++) {
            partie.avancer(PAS, maladroit(18)(partie));
            for (const r of partie.rayons) assert.ok(r.x >= terrain.bord + 3 && r.x <= terrain.largeur - terrain.bord - 3 && r.y >= terrain.y - 14);
        }
    }
});

test('le doigt déplace le miroir, sans le téléporter ni le sortir de la chapelle', () => {
    const { partie } = creer({}, PAYSAGE);
    const depart = partie.miroir.x;
    const entrees = { gauche: false, droite: false, glisse: 10 };
    partie.avancer(PAS, entrees);
    assert.ok(Math.abs(partie.miroir.x - depart - 13.5) < 1e-6 && Math.abs(entrees.glisse) < 1e-6);
    entrees.glisse = 1000;
    partie.avancer(PAS, entrees);
    assert.ok(partie.miroir.x - depart < 30, 'un grand geste est étalé');
    for (let i = 0; i < 100; i++) partie.avancer(PAS, entrees);
    assert.equal(partie.miroir.x, PAYSAGE.largeur - PAYSAGE.bord - partie.largeurMiroir() / 2);
});

test('vitesse douce : temps ralenti, miroir plus large, deux rayons de plus ; cochée en pause, elle vaut tout de suite', () => {
    const { partie } = creer({}, PORTRAIT, 5, true);
    assert.deepEqual([partie.allure, partie.reserve, partie.largeurMiroir()], [0.75, 5, 74]);
    const autre = creer().partie;
    autre.adoucir(true);
    assert.deepEqual([autre.allure, autre.reserve, autre.largeurMiroir()], [0.75, 3, 74]);
    assert.equal(jouer({ douce: true, joueur: maladroit(26) }).fin.gagne, true);
});

test('écran tourné en pleine partie : autant de vitres allumées, le rayon repart du miroir', () => {
    const { partie } = creer({}, PORTRAIT, 4);
    while (partie.part() < 0.4) partie.avancer(PAS, robot(partie));
    partie.prismes.push({ x: 100, y: 100 });
    const part = partie.part();
    partie.changerTerrain(PAYSAGE);
    assert.ok(Math.abs(partie.part() - part) < 0.02);
    assert.equal(partie.vitres.filter((v) => v.allumee).length, partie.allumees);
    assert.deepEqual([partie.rayons.length, partie.reserve], [0, 3], 'aucun rayon perdu');
    while (!partie.final) partie.avancer(PAS, robot(partie));
    assert.equal(partie.final.gagne, true);
    partie.changerTerrain(PORTRAIT);
    assert.ok(partie.part() >= 0.9);
    for (let i = 0; i < 300; i++) partie.avancer(PAS, immobile());
    assert.equal(partie.part(), 1);
});

test('petit changement de taille : le rayon continue sa course', () => {
    const { partie } = creer();
    for (let i = 0; i < 100; i++) partie.avancer(PAS, robot(partie));
    partie.changerTerrain(mesurerTerrain(250, 520));
    assert.equal(partie.rayons.length, 1);
});

test('fenêtres : toutes les formes ont leurs vitres, aucune hors de l’écran', () => {
    for (const terrain of [...TAILLES, ...PANNEAUX]) {
        assert.ok(terrain.x >= 0 && terrain.y + terrain.hauteurVitrail < terrain.miroir - 30, `${terrain.largeur} × ${terrain.hauteur}`);
        const nombres = FORMES.map((forme) => poserVitres(terrain, forme).length);
        assert.equal(nombres[2], terrain.fenetres * terrain.rangs * 3);
        assert.ok(nombres[0] < nombres[2] && nombres[1] <= nombres[2]);
        for (const forme of FORMES) assert.equal(jouer({ terrain, reglages: { forme }, joueur: robot }).fin.gagne, true);
    }
});

test('réglages : bornés, complétés, jamais bloquants ; jouables aux extrêmes', () => {
    for (const recu of [undefined, null, 'x', {}, { rayons: 'abc', forme: 'constructor', image: 3, part: null }]) assert.deepEqual(normaliser(recu), normaliser());
    const n = normaliser({ rayons: 99, vitesse: 0, part: 10, forme: 'rectangle', bravo: ' Bravo ! ' });
    assert.deepEqual([n.rayons, n.vitesse, n.part, n.forme, n.bravo], [6, 0.5, 50, 'rectangle', 'Bravo !']);
    assert.equal(DEFAUTS.rayons, 3);
    for (const reglages of [{ vitesse: 0.5 }, { vitesse: 1.5 }, { part: 100 }]) {
        for (const terrain of [PORTRAIT, PAYSAGE]) assert.equal(jouer({ reglages, terrain, joueur: robot }).fin.gagne, true, JSON.stringify(reglages));
    }
});
