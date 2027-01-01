// Règles de « Lever de rideau », jouées sans écran : partie gagnée, perdue, pièges, vitesse douce, écran tourné, réglages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creerSuite } from '../src/commun/dessin.js';
import { PAS } from '../src/commun/boucle.js';
import { largeurDUneCase, mesurerTerrain } from '../src/lever-de-rideau/dessin.js';
import { DEFAUTS, normaliser } from '../src/lever-de-rideau/reglages.js';
import { creerPartie, FINAL } from '../src/lever-de-rideau/regles.js';

const PORTRAIT = mesurerTerrain(188, 380);
const PAYSAGE = mesurerTerrain(451, 180);
const immobile = () => ({ gauche: false, droite: false, glisse: 0 });

/** Un joueur attentif au clavier : va sous le prochain objet, s'écarte d'un piège sur le point de le toucher. */
function robot({ objets, joueur, terrain }) {
    const bas = [...objets].sort((a, b) => b.y - a.y);
    const piege = bas.find((o) => o.piege !== null && Math.abs(o.x - joueur.x) < 20 && o.y > terrain.sol - 90);
    const objet = bas.find((o) => o.piege === null);
    let but = objet?.x ?? joueur.x;
    if (piege && !(objet && objet.y > piege.y)) but = joueur.x + (joueur.x < piege.x ? -30 : 30);
    return { gauche: but < joueur.x - 3, droite: but > joueur.x + 3, glisse: 0 };
}

function jouer({ reglages = {}, terrain = PORTRAIT, joueur = immobile, graine = 5, douce = false, max = 400 } = {}) {
    const annonces = [];
    const partie = creerPartie({ reglages: normaliser(reglages), terrain, douce, hasard: creerSuite(graine), annoncer: (type, d) => annonces.push([type, d]) });
    let pas = 0;
    while (!annonces.some(([type]) => type === 'fini') && pas < max / PAS) {
        partie.avancer(PAS, joueur(partie));
        pas += 1;
    }
    return { partie, annonces, secondes: pas * PAS, fin: annonces.at(-1)[1], nombre: (type) => annonces.filter(([t]) => t === type).length };
}

test('un joueur attentif réussit, au téléphone debout comme couché', () => {
    for (const terrain of [PORTRAIT, PAYSAGE]) {
        for (let graine = 1; graine <= 30; graine++) {
            const { fin, nombre } = jouer({ terrain, joueur: robot, graine });
            assert.equal(fin.gagne, true, `graine ${graine}`);
            assert.equal(nombre('fini'), 1);
        }
    }
});

test('sans bouger, la partie est perdue, et elle finit toujours', () => {
    for (let graine = 1; graine <= 30; graine++) {
        const { fin, secondes } = jouer({ graine });
        assert.equal(fin.gagne, false, `graine ${graine}`);
        assert.ok(secondes > DEFAUTS.duree && secondes < DEFAUTS.duree + 12, `${secondes} s`);
    }
});

test('tout rattraper finit la partie avant la fin du temps', () => {
    const { partie, fin } = jouer({ reglages: { objetsParArtiste: 1, frequencePieges: 0 }, joueur: robot });
    assert.deepEqual(partie.pris, [1, 1, 1, 1]);
    assert.equal(fin.parfait, true);
    assert.ok(partie.temps < DEFAUTS.duree);
});

test('réussir dépend du nombre d’artistes habillés, réglable', () => {
    for (const [reussite, gagne] of [[2, true], [3, false]]) {
        const annonces = [];
        const partie = creerPartie({ reglages: normaliser({ reussite }), terrain: PORTRAIT, annoncer: (type, d) => annonces.push([type, d]) });
        partie.pris.splice(0, 4, 3, 3, 2, 0);
        partie.temps = partie.duree;
        for (let i = 0; i < 700; i++) partie.avancer(PAS, immobile());
        assert.deepEqual([partie.final.prets, partie.final.gagne], [2, gagne]);
        assert.deepEqual(annonces.at(-1), ['fini', { gagne, parfait: false }]);
        assert.equal(partie.final.rideau, 1);
        assert.ok(partie.final.temps > FINAL.fin);
    }
});

test('un piège reçu assomme et fait perdre un objet, jamais au-dessous de zéro ; un seul à la fois', () => {
    const annonces = [];
    const partie = creerPartie({ reglages: normaliser(), terrain: PORTRAIT, annoncer: (type, d) => annonces.push([type, d]) });
    const piege = () => partie.objets.push({ x: partie.joueur.x, y: PORTRAIT.sol - 12, vy: 0, chute: 0, derive: 0, piege: 0, artiste: null, phase: 0 });
    partie.pris[2] = 2;
    piege(); piege();
    partie.avancer(PAS, immobile());
    assert.deepEqual(partie.pris, [0, 0, 1, 0]);
    assert.deepEqual(annonces, [['piege', { x: partie.joueur.x, piege: 0, perdu: true }]]);
    const { x } = partie.joueur;
    partie.avancer(PAS, { gauche: true, droite: false, glisse: 50 });
    assert.equal(partie.joueur.x, x, 'assommé : il ne bouge pas');
    for (let i = 0; i < 60; i++) partie.avancer(PAS, immobile());
    partie.pris.fill(0);
    piege();
    partie.avancer(PAS, immobile());
    assert.deepEqual(partie.pris, [0, 0, 0, 0]);
    assert.equal(annonces.at(-1)[1].perdu, false);
});

test('ni piège dans la liste, ni fréquence : aucun ne tombe', () => {
    for (const reglages of [{ pieges: [] }, { frequencePieges: 0 }]) {
        const { annonces } = jouer({ reglages });
        assert.ok(annonces.filter(([t]) => t === 'lacher').every(([, d]) => !d.piege));
    }
    const { annonces } = jouer({ graine: 3 });
    const suite = annonces.filter(([t]) => t === 'lacher').map(([, d]) => (d.piege ? 'P' : 'o')).join('');
    assert.match(suite, /P/);
    assert.doesNotMatch(suite, /PPP/, 'jamais plus de deux de suite');
});

test('le doigt déplace le panier, sans le téléporter ni le sortir de la scène', () => {
    const partie = creerPartie({ reglages: normaliser(), terrain: PAYSAGE });
    const depart = partie.joueur.x;
    const entrees = { gauche: false, droite: false, glisse: 10 };
    partie.avancer(PAS, entrees);
    assert.ok(Math.abs(partie.joueur.x - depart - 14) < 1e-6);
    assert.ok(Math.abs(entrees.glisse) < 1e-6, 'geste consommé');
    entrees.glisse = 1000;
    partie.avancer(PAS, entrees);
    assert.ok(partie.joueur.x - depart < 30, 'un grand geste est étalé');
    assert.ok(entrees.glisse > 900);
    for (let i = 0; i < 100; i++) partie.avancer(PAS, entrees);
    assert.equal(partie.joueur.x, PAYSAGE.droite - 14);
});

test('vitesse douce : le temps passe moins vite et la partie se gagne plus facilement', () => {
    const partie = creerPartie({ reglages: normaliser(), terrain: PORTRAIT, douce: true });
    assert.equal(partie.allure, 0.75);
    assert.ok(partie.secondesRestantes() > DEFAUTS.duree, 'secondes réelles');
    partie.adoucir(false);
    assert.equal(partie.allure, 1);
    assert.equal(jouer({ douce: true, joueur: robot }).fin.gagne, true);
});

test('écran tourné en pleine partie : rien ne se perd, tout reste sur la scène', () => {
    const { partie } = (() => {
        const p = creerPartie({ reglages: normaliser(), terrain: PORTRAIT, hasard: creerSuite(9) });
        while (p.objets.length === 0) p.avancer(PAS, immobile());
        p.pris[1] = 2;
        return { partie: p };
    })();
    partie.changerTerrain(PAYSAGE);
    assert.deepEqual(partie.pris, [0, 2, 0, 0]);
    assert.equal(partie.objets.length, 1);
    for (const x of [partie.joueur.x, partie.machiniste.x, partie.objets[0].x]) assert.ok(x > PAYSAGE.gauche && x < PAYSAGE.droite);
    assert.ok(partie.objets[0].y >= PAYSAGE.haut && partie.objets[0].y < PAYSAGE.sol);
    for (let i = 0; i < 400; i++) partie.avancer(PAS, immobile());
    assert.ok(partie.temps < partie.duree);
});

test('réglages : bornés, complétés, jamais bloquants', () => {
    for (const recu of [undefined, null, 'x', {}, { duree: 'abc', artistes: 'non', pieges: null, decor: null }]) assert.deepEqual(normaliser(recu), normaliser());
    const n = normaliser({ duree: 5, vitesse: 9, artistes: [{ personnage: 'roi', objet: 'inconnu' }, { personnage: 'constructor' }, null], reussite: 4, objetsParArtiste: 3 });
    assert.deepEqual([n.duree, n.vitesse, n.reussite, n.objetsParArtiste], [20, 1.5, 1, 3]);
    assert.deepEqual(n.artistes, [{ personnage: 'roi', objet: 'couronne', image: '', pret: 'Le roi est prêt !' }]);
    assert.equal(normaliser({ duree: 20 }).objetsParArtiste, 2, 'trop court pour douze objets');
    assert.deepEqual(normaliser({ pieges: [] }).pieges, []);
});

test('aux réglages extrêmes, un joueur attentif réussit encore', () => {
    for (const reglages of [{ duree: 20 }, { duree: 20, vitesse: 0.5 }, { vitesse: 0.5 }, { vitesse: 1.5 }, { frequencePieges: 2 }, { artistes: [{ personnage: 'roi' }] }]) {
        let gagnees = 0;
        for (let graine = 1; graine <= 20; graine++) if (jouer({ reglages, joueur: robot, graine }).fin.gagne) gagnees += 1;
        assert.ok(gagnees >= 16, `${JSON.stringify(reglages)} : ${gagnees} sur 20`);
    }
});

test('objets attendus : la rangée tient entre l’état et les boutons, même dans un petit panneau', () => {
    assert.equal(largeurDUneCase(4, { debut: 120, fin: 360 }), 44);
    // Panneau de 430 × 300 : bloc d'état de 112 px, boutons de 96 px, pixels de 1,5
    const libre = { debut: 82, fin: 217 };
    assert.ok(largeurDUneCase(4, libre) * 4 <= libre.fin - libre.debut);
});
