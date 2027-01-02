// « Cartons percés » : règles (miroir, temps, réussite à 80 %, vitesse douce), gestes, place de chaque chose aux vraies tailles d'écran.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAS } from '../src/commun/boucle.js';
import { echelleDe } from '../src/commun/cadre.js';
import { mesurerAtelier, sousLeDoigt } from '../src/cartons-perces/plan.js';
import { lignesDuLion, paletteDuLion } from '../src/cartons-perces/lion.js';
import { CASES, DEFAUTS, normaliser } from '../src/cartons-perces/reglages.js';
import { FINAL, REVELATION, creerPartie, enMiroir } from '../src/cartons-perces/regles.js';

const nouvelle = (options = {}) => {
    const journal = [];
    const partie = creerPartie({ reglages: normaliser(options.reglages), douce: options.douce, revelation: options.revelation, annoncer: (type, d) => journal.push([type, { ...d }]) });
    return { partie, journal };
};
const passer = (partie, secondes) => { for (let t = 0; t < secondes; t += PAS) partie.avancer(PAS); };
/** Perce la ligne en cours comme le modèle, avec `fautes` cases fausses. */
const percer = (partie, fautes = 0) => partie.modele[partie.ligne].forEach((v, i) => { if (v !== (i < fautes)) partie.percer(i); });
/** Joue jusqu'au bout ; `fautes(ligne)` : cases fausses de la ligne. */
function jouer(partie, fautes = () => 0) {
    while (partie.ligne < partie.total) { percer(partie, fautes(partie.ligne)); partie.lancer(); passer(partie, 0.6); }
    passer(partie, FINAL + 0.1);
}

test('motif par défaut : douze lignes de cinq cases, recopiées en miroir sur dix fils', () => {
    assert.equal(DEFAUTS.motif.length, 12);
    assert.ok(DEFAUTS.motif.every((l) => /^[01]{5}$/.test(l) && l.includes('1')), 'aucune ligne sans rien à percer');
    assert.equal(DEFAUTS.motif[DEFAUTS.oeilLigne - 1][DEFAUTS.oeilCase - 1], '0', 'l’œil est un trou dans la soie');
    assert.deepEqual(enMiroir([1, 2, 3, 4, 5]), [1, 2, 3, 4, 5, 5, 4, 3, 2, 1]);
});

test('une case se perce puis se rebouche ; hors du carton : rien', () => {
    const { partie, journal } = nouvelle();
    partie.percer(2);
    assert.deepEqual([partie.percees[2], journal.at(-1)], [true, ['percer', { rang: 2, perce: true, juste: true }]]);
    partie.percer(2);
    assert.deepEqual([partie.percees[2], journal.at(-1)[1].juste], [false, false]);
    for (const rang of [-1, CASES, NaN]) partie.percer(rang);
    assert.equal(journal.length, 2);
});

test('le métier attend le premier geste, puis bat bis, tan, claque et tisse la ligne telle quelle', () => {
    const { partie, journal } = nouvelle();
    passer(partie, 30);
    assert.equal(partie.phase, 'attente');
    partie.percer(0);
    passer(partie, partie.duree() + 0.1);
    assert.deepEqual(journal.map(([type, d]) => d.temps ?? type), ['percer', 'bis', 'tan', 'tisser']);
    assert.deepEqual(journal.at(-1)[1], { ligne: 0, fautes: 3 }); // 10000 au lieu de 00101
    assert.deepEqual(partie.tissees, [[true, false, false, false, false]]);
    partie.percer(1);
    assert.equal(partie.percees[1], false, 'un doigt en retard ne perce pas le carton suivant');
    passer(partie, 0.5);
    assert.deepEqual([partie.phase, partie.ligne, partie.percees.includes(true)], ['carton', 1, false]);
});

test('lignes de plus en plus serrées ; partie d’une minute environ ; le rythme réglé compte', () => {
    const durees = [];
    const { partie } = nouvelle();
    let total = 0;
    partie.percer(2);
    while (partie.phase !== 'final') { if (partie.phase === 'carton' && durees.length === partie.ligne) durees.push(partie.duree()); partie.avancer(PAS); total += PAS; }
    assert.equal(durees.length, 12);
    assert.ok(durees.every((d, i) => i === 0 || d < durees[i - 1]));
    assert.ok(durees.at(-1) >= 3.5, 'le temps de percer quatre cases');
    assert.ok(total > 50 && total < 75, `${total} s`);
    assert.ok(Math.abs(nouvelle({ reglages: { rythme: 0.5 } }).partie.duree() - 2 * durees[0]) < 1e-9);
});

test('réussi à 80 % de cases justes tout juste, raté en dessous ; une seule fin annoncée', () => {
    for (const [fautes, gagne] of [[0, true], [12, true], [13, false], [60, false]]) {
        const { partie, journal } = nouvelle();
        jouer(partie, (ligne) => Math.max(0, Math.min(CASES, fautes - ligne * CASES)));
        passer(partie, 5);
        const fins = journal.filter(([type]) => type === 'fini');
        assert.equal(fins.length, 1);
        assert.deepEqual([fins[0][1].gagne, fins[0][1].parfait, partie.justes], [gagne, fautes === 0, 60 - fautes]);
    }
});

test('ne rien percer, ou tout percer, ne réussit jamais', () => {
    for (const cases of [[], [0, 1, 2, 3, 4]]) {
        const { partie } = nouvelle();
        while (partie.ligne < partie.total) { cases.forEach((c) => partie.percer(c)); partie.lancer(); passer(partie, 0.6); }
        assert.equal(partie.final.gagne, false);
    }
});

test('vitesse douce : le métier attend la navette ; changée en pleine ligne, le temps repart de zéro', () => {
    const { partie } = nouvelle({ douce: true });
    partie.percer(2);
    passer(partie, 120);
    assert.deepEqual([partie.ligne, partie.phase], [0, 'carton']);
    partie.adoucir(false);
    passer(partie, 1);
    assert.equal(partie.ligne, 0);
    passer(partie, 6);
    assert.equal(partie.ligne, 1);
    const autre = nouvelle({ douce: true });
    jouer(autre.partie);
    assert.equal(autre.partie.final.gagne, true);
});

test('clavier : la première flèche montre la case, les suivantes en font le tour', () => {
    const { partie } = nouvelle();
    partie.choisir(1);
    assert.deepEqual([partie.clavier, partie.curseur], [true, 0]);
    partie.choisir(-1);
    assert.equal(partie.curseur, 4);
    partie.choisir(1);
    assert.equal(partie.curseur, 0);
});

test('réglages : valeurs fausses remplacées ; un autre motif ne garde pas l’œil du lion', () => {
    assert.deepEqual(normaliser(), DEFAUTS);
    assert.deepEqual(normaliser({ motif: ['01'], rythme: 'x', part: null, soie: 'red', consigne: ' ' }), DEFAUTS);
    assert.deepEqual([normaliser({ rythme: 9 }).rythme, normaliser({ part: 3 }).part], [1.5, 50]);
    const motif = Array(6).fill('10101');
    const sien = normaliser({ motif, soie: '#112233' });
    assert.deepEqual([sien.motif, sien.oeilLigne, sien.soie], [motif, 0, '#112233']);
    assert.equal(normaliser({ motif, oeilLigne: 40, oeilCase: 2 }).oeilLigne, 6);
});

test('image de fin : le lion fin pour le dessin du jeu seulement, ou l’image des réglages', () => {
    assert.equal(normaliser({ motif: [...DEFAUTS.motif], soie: '#112233' }).dessinFin, 'lion', 'le manifeste redonne le même dessin');
    const sien = normaliser({ motif: Array(6).fill('10101'), imageFin: '/medias/chat.png', imageFinClin: 12 });
    assert.deepEqual([sien.dessinFin, sien.imageFin, sien.imageFinClin], ['', '/medias/chat.png', '']);
    assert.equal(normaliser({ dessinFin: 'lion', motif: sien.motif }).dessinFin, '');
});

test('lion fin : 80 × 96 fils, tous d’une couleur connue ; seul son œil droit change quand il cligne', () => {
    const { ouvert, clin } = lignesDuLion(DEFAUTS);
    const palette = paletteDuLion(DEFAUTS);
    for (const lignes of [ouvert, clin]) {
        assert.equal(lignes.length, 96);
        assert.ok(lignes.every((l) => l.length === 80 && [...l].every((c) => palette[c])));
    }
    const changes = ouvert.flatMap((ligne, y) => [...ligne].flatMap((c, x) => (c === clin[y][x] ? [] : [[x, y]])));
    assert.ok(changes.length > 10 && changes.every(([x, y]) => x >= 42 && x <= 54 && y >= 40 && y <= 50), JSON.stringify(changes));
    assert.deepEqual([palette.f, palette.s], [DEFAUTS.fond, DEFAUTS.soie]);
    for (const cle of ['oeilLigne', 'oeilCase']) assert.equal(lignesDuLion({ ...DEFAUTS, [cle]: 0 }).clin, null, 'aucun œil : il ne cligne pas');
});

test('image fine : la carte de fin attend qu’elle soit tissée, à la réussite seulement', () => {
    for (const [fautes, attente] of [[0, FINAL + REVELATION], [CASES, FINAL]]) {
        const { partie, journal } = nouvelle({ revelation: REVELATION });
        while (partie.phase !== 'final') { if (partie.phase !== 'passage') { percer(partie, fautes); partie.lancer(); } partie.avancer(PAS); }
        passer(partie, attente - 0.1);
        assert.equal(journal.some(([type]) => type === 'fini'), false);
        passer(partie, 0.2);
        assert.equal(journal.at(-1)[0], 'fini');
    }
});

test('aux vraies tailles d’écran : tout tient, rien ne se recouvre, cases et navette d’au moins 44 px', () => {
    // Largeur, hauteur (en-tête Navinum déduit ou non), densité
    const ecrans = [[375, 812, 3], [375, 752, 3], [320, 568, 2], [360, 640, 2], [812, 375, 3], [812, 323, 3], [640, 360, 2], [640, 308, 2], [768, 1024, 2], [1024, 768, 2], [1440, 840, 1], [1920, 1080, 1], [1080, 1920, 1], [520, 480, 1]];
    for (const [l, h, d] of ecrans) for (const lignes of [6, 12, 14]) {
        const k = echelleDe(l, h, d);
        const taille = { largeur: Math.ceil(l / k), hauteur: Math.ceil(h / k), haut: Math.ceil(52 / k) + 2, doigt: 44 / k };
        const p = mesurerAtelier(taille, lignes);
        const ici = `${l} x ${h}, ${lignes} lignes : ${JSON.stringify(p)}`;
        const blocs = { modele: p.modele, etoffe: { x: p.etoffe.x - 11, y: p.etoffe.y - 9, l: p.etoffe.l + 24, h: p.etoffe.h + 16 }, carton: p.carton, temps: p.temps, navette: p.navette };
        for (const [nom, b] of Object.entries(blocs)) {
            assert.ok(b.x >= 0 && b.x + b.l <= taille.largeur && b.y >= taille.haut - 3 && b.y + b.h <= taille.hauteur, `${nom} sort ; ${ici}`);
            for (const [autre, c] of Object.entries(blocs)) assert.ok(nom === autre || b.x + b.l <= c.x || c.x + c.l <= b.x || b.y + b.h <= c.y || c.y + c.h <= b.y, `${nom} sur ${autre} ; ${ici}`);
        }
        assert.ok(p.cases[1].x - p.cases[0].x >= taille.doigt - 1e-9 && p.navette.h >= taille.doigt - 1e-9, `trop petit ; ${ici}`);
        assert.ok(p.etoffe.s >= 4, `étoffe trop petite ; ${ici}`);
        p.cases.forEach((c, i) => assert.equal(sousLeDoigt(p, c.x + c.cote / 2, c.y + c.cote / 2), i));
        assert.equal(sousLeDoigt(p, p.navette.x + 5, p.navette.y + 5), 'navette');
        assert.equal(sousLeDoigt(p, p.etoffe.x, p.etoffe.y), null);
    }
});
