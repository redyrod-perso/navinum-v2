// Logique du monde (projection, carte, collisions, profondeur, commandes, interactions, caméra) : sans DOM ni Phaser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TUILE, directionMonde, orientation, versEcran, versMonde } from '../src/monde/projection.js';
import { IMAGES_PAR_DEFAUT, estSolide, imagesTilesets, lireCarte, propriete, resoudreChemin, tuileDuGid } from '../src/monde/carte.js';
import { deplacer, estLibre } from '../src/monde/collisions.js';
import { profondeurPoint, profondeurTuile } from '../src/monde/profondeur.js';
import { borneJoystick, directionClavier, directionJoystick, estToucheDeplacement } from '../src/monde/commandes.js';
import { distanceATuile, fichesDesObjets, objetAPortee, suiviExamens } from '../src/monde/interactions.js';
import { bornesCamera, rectangleSalle, zoomPourVue } from '../src/monde/camera.js';
import { SALLES_DEFAUT, acces, arrivee, lireSalles, phrasePorteFermee, phraseSalleExaminee } from '../src/monde/salles.js';
import { lireEnigmes } from '../src/enigmes/mission.js';
import { IMAGES_TORCHE, flammeEcran, imageEffets, lireEffets, planEffets, pointPoussiere } from '../src/monde/effets.js';

const carte = (nom) => JSON.parse(readFileSync(new URL(`../public/cartes/${nom}.json`, import.meta.url), 'utf8'));
const SALLES = ['vestibule', 'chroniques', 'observatoire'];
const json = carte('chroniques');
const proche = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

/** Petit monde de test : 5 × 5, bord plein, une tuile pleine au centre. */
function petitMonde() {
    const largeur = 5;
    const hauteur = 5;
    const solides = new Uint8Array(25);
    for (let i = 0; i < 25; i += 1) {
        const x = i % 5;
        const y = Math.floor(i / 5);
        if (x === 0 || y === 0 || x === 4 || y === 4 || (x === 2 && y === 2)) solides[i] = 1;
    }
    return { largeur, hauteur, solides, decors: [], objets: [], portes: [], depart: { x: 1.5, y: 1.5 } };
}

test('projection : les coins de tuile tombent sur les pointes du losange, et versMonde est l’inverse', () => {
    assert.deepEqual(versEcran(0, 0), { x: 0, y: 0 });
    assert.deepEqual(versEcran(1, 0), { x: TUILE.largeur / 2, y: TUILE.hauteur / 2 });
    assert.deepEqual(versEcran(0, 1), { x: -TUILE.largeur / 2, y: TUILE.hauteur / 2 });
    assert.deepEqual(versEcran(1, 1), { x: 0, y: TUILE.hauteur });
    for (const [x, y] of [[3.25, 7.5], [0, 12], [17.9, 0.1]]) {
        const e = versEcran(x, y);
        const m = versMonde(e.x, e.y);
        proche(m.x, x);
        proche(m.y, y);
    }
});

test('directionMonde : pousser vers le haut de l’écran remonte en diagonale du monde, avec une longueur 1', () => {
    const haut = directionMonde(0, -1);
    proche(haut.x, -Math.SQRT1_2);
    proche(haut.y, -Math.SQRT1_2);
    const droite = directionMonde(1, 0);
    proche(droite.x, Math.SQRT1_2);
    proche(droite.y, -Math.SQRT1_2);
    // La direction du monde, projetée, reste dans la direction demandée à l'écran
    const diag = directionMonde(1, 1);
    const e = versEcran(diag.x, diag.y);
    proche(e.x / Math.hypot(e.x, e.y), Math.SQRT1_2);
    proche(Math.hypot(diag.x, diag.y), 1);
    assert.deepEqual(directionMonde(0, 0), { x: 0, y: 0 });
});

test('orientation : quatre diagonales de l’écran, la précédente gardée à l’arrêt', () => {
    assert.equal(orientation({ x: 1, y: 0 }), 'se');
    assert.equal(orientation({ x: 0, y: 1 }), 'so');
    assert.equal(orientation({ x: 0, y: -1 }), 'ne');
    assert.equal(orientation({ x: -1, y: 0 }), 'no');
    assert.equal(orientation({ x: 0, y: 0 }, 'no'), 'no');
    assert.equal(orientation(directionMonde(1, 0), 'no'), 'ne'); // droite pure : garde le haut ou le bas précédent
});

test('carte : une salle Tiled est lue (calques, décors, objets, portes, départ)', () => {
    const monde = lireCarte(json);
    assert.equal(monde.largeur, 18);
    assert.equal(monde.hauteur, 14);
    assert.deepEqual(monde.depart, { x: 8.5, y: 11.5 });
    assert.deepEqual(monde.objets.map((o) => o.id), ['globe', 'chronique']);
    assert.deepEqual(monde.portes.map((p) => [p.vers, p.tx, p.ty]), [['vestibule', 8, 13], ['observatoire', 1, 8]]);
    assert.ok(monde.decors.some((d) => d.calque === 'murs' && d.tileset === 'blocs'));
    assert.ok(estSolide(monde, 0, 0), 'les murs du fond sont pleins');
    assert.ok(!estSolide(monde, 8, 11), 'le départ est libre');
    assert.ok(estSolide(monde, -1, 3) && estSolide(monde, 18, 3), 'hors de la carte : plein');
    for (const o of monde.objets) assert.ok(estSolide(monde, o.tx, o.ty), `${o.id} bloque le passage`);
    for (const p of monde.portes) assert.ok(!estSolide(monde, p.tx, p.ty), `porte vers ${p.vers} : on peut s'y tenir`);
});

/** Tuiles atteignables à pied depuis le départ d'une salle. */
function atteignables(monde) {
    const vus = new Set();
    const file = [[Math.floor(monde.depart.x), Math.floor(monde.depart.y)]];
    while (file.length) {
        const [x, y] = file.shift();
        const cle = `${x},${y}`;
        if (vus.has(cle) || estSolide(monde, x, y)) continue;
        vus.add(cle);
        file.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    return vus;
}

test('carte : dans chaque salle, chaque objet et chaque porte sont accessibles à pied depuis le départ', () => {
    for (const nom of SALLES) {
        const monde = lireCarte(carte(nom));
        const vus = atteignables(monde);
        for (const o of monde.objets) {
            const voisins = [[o.tx + 1, o.ty], [o.tx - 1, o.ty], [o.tx, o.ty + 1], [o.tx, o.ty - 1]];
            assert.ok(voisins.some(([x, y]) => vus.has(`${x},${y}`)), `${nom} : ${o.id} inaccessible`);
        }
        for (const p of monde.portes) assert.ok(vus.has(`${p.tx},${p.ty}`), `${nom} : porte vers ${p.vers} inaccessible`);
    }
});

test('cartes : les trois salles sont reliées dans les deux sens (vestibule ⇄ chroniques ⇄ observatoire)', () => {
    const portes = Object.fromEntries(SALLES.map((nom) => [nom, lireCarte(carte(nom)).portes.map((p) => p.vers).sort()]));
    assert.deepEqual(portes, { vestibule: ['chroniques'], chroniques: ['observatoire', 'vestibule'], observatoire: ['chroniques'] });
    const objets = SALLES.flatMap((nom) => lireCarte(carte(nom)).objets.map((o) => o.id));
    assert.deepEqual(objets, ['pupitre', 'globe', 'chronique', 'vitrine', 'lunette'], 'un objet n’est que dans une salle');
});

test('carte : erreurs claires et gids retournés', () => {
    assert.throws(() => lireCarte({ ...json, orientation: 'orthogonal' }), /isometric/);
    assert.throws(() => lireCarte({ ...json, layers: json.layers.filter((c) => c.name !== 'collisions') }), /collisions/);
    assert.throws(() => lireCarte({ ...json, layers: json.layers.filter((c) => c.name !== 'objets') }), /départ/);
    // Bit de retournement horizontal de Tiled ignoré
    assert.deepEqual(tuileDuGid(json.tilesets, 0x80000000 | 7), { tileset: 'blocs', indice: 2 });
    assert.equal(propriete({ properties: [{ name: 'id', value: 'a' }] }, 'id'), 'a');
    assert.equal(propriete({}, 'id', 'defaut'), 'defaut');
});

test('collisions : on ne traverse pas un mur, on glisse le long', () => {
    const monde = petitMonde();
    const r = 0.3;
    assert.ok(estLibre(monde, 1.5, 1.5, r));
    assert.ok(!estLibre(monde, 1.2, 1.5, r), 'trop près du mur gauche');
    // Foncer dans le mur de gauche : arrêt au contact
    const a = deplacer(monde, { x: 1.5, y: 1.5 }, -2, 0, r);
    proche(a.x, 1 + r, 1e-3);
    assert.equal(a.y, 1.5);
    assert.ok(a.bloque);
    // En diagonale contre le mur du haut : on glisse en x
    const b = deplacer(monde, { x: 1.5, y: 1.4 }, 0.5, -1, r);
    proche(b.y, 1 + r, 1e-3);
    proche(b.x, 2.0);
    // Un grand pas ne saute pas par-dessus la tuile pleine du centre
    const c = deplacer(monde, { x: 1.5, y: 2.5 }, 3, 0, r);
    assert.ok(c.x <= 2 - r + 1e-6, `traversé : ${c.x}`);
    // Mouvement libre : rien ne bloque
    const d = deplacer(monde, { x: 1.5, y: 1.5 }, 0, 0.2, r);
    assert.deepEqual(d, { x: 1.5, y: 1.7, bloque: false });
});

test('collisions : un coin de tuile pleine ne bloque que dans le disque (pas un carré)', () => {
    const monde = petitMonde();
    // En diagonale du coin (2, 2) de la tuile centrale, à 0,29 du coin : bloqué ; à 0,31 : libre
    const e = 0.29 / Math.SQRT2;
    assert.ok(!estLibre(monde, 2 - e, 2 - e, 0.3));
    const f = 0.31 / Math.SQRT2;
    assert.ok(estLibre(monde, 2 - f, 2 - f, 0.3));
});

test('profondeur : devant un meuble on passe devant, derrière on passe derrière', () => {
    const meuble = profondeurTuile(5, 5);
    assert.ok(profondeurPoint(5.5, 6.3) > meuble, 'au sud-ouest (devant à gauche)');
    assert.ok(profondeurPoint(6.3, 5.5) > meuble, 'au sud-est (devant à droite)');
    assert.ok(profondeurPoint(5.5, 4.7) < meuble, 'au nord-est (derrière)');
    assert.ok(profondeurPoint(4.7, 5.5) < meuble, 'au nord-ouest (derrière)');
    assert.ok(profondeurTuile(1, 1) < profondeurTuile(1, 2));
});

test('commandes : clavier (flèches, ZQSD, WASD), touches opposées annulées', () => {
    assert.deepEqual(directionClavier(new Set(['ArrowUp'])), { x: 0, y: -1 });
    assert.deepEqual(directionClavier(new Set(['z', 'd'])), { x: 1, y: -1 });
    assert.deepEqual(directionClavier(new Set(['Q', 'S'])), { x: -1, y: 1 });
    assert.deepEqual(directionClavier(new Set(['ArrowLeft', 'ArrowRight'])), { x: 0, y: 0 });
    assert.deepEqual(directionClavier(new Set(['Enter', 'x'])), { x: 0, y: 0 });
    assert.ok(estToucheDeplacement('ArrowDown') && estToucheDeplacement('Z'));
    assert.ok(!estToucheDeplacement('Enter') && !estToucheDeplacement('Tab'));
});

test('commandes : joystick avec zone morte, intensité bornée et bouton gardé dans son cercle', () => {
    assert.deepEqual(directionJoystick(3, 0, 50), { x: 0, y: 0, intensite: 0 });
    const plein = directionJoystick(0, -80, 50);
    assert.deepEqual(plein, { x: 0, y: -1, intensite: 1 });
    const moitie = directionJoystick(30, 0, 50); // (30 − 10) / 40
    proche(moitie.intensite, 0.5);
    assert.deepEqual(borneJoystick(0, 100, 50), { x: 0, y: 50 });
    assert.deepEqual(borneJoystick(10, 10, 50), { x: 10, y: 10 });
});

test('interactions : objet le plus proche à portée du bord de sa tuile', () => {
    const objets = [{ id: 'a', tx: 2, ty: 2 }, { id: 'b', tx: 6, ty: 2 }];
    proche(distanceATuile(1.5, 2.5, 2, 2), 0.5);
    assert.equal(distanceATuile(2.5, 2.5, 2, 2), 0);
    assert.equal(objetAPortee(objets, 1.6, 2.5, 0.6)?.id, 'a');
    assert.equal(objetAPortee(objets, 4, 2.5, 0.6), null);
    assert.equal(objetAPortee(objets, 5.7, 2.5, 0.6)?.id, 'b');
});

test('interactions : fiches de la configuration associées aux objets de la carte', () => {
    const fiches = fichesDesObjets(
        [{ id: 'globe', nom: 'Globe', tx: 1, ty: 1, image: 'g.png' }, { id: 'seul', nom: '', tx: 2, ty: 2, image: '' }],
        [{ id: 'globe', titre: 'Le globe', texte: 'Un globe de 1890.' }, { id: 'absent', titre: 'Ignoré' }],
    );
    assert.equal(fiches.length, 2);
    assert.equal(fiches[0].titre, 'Le globe');
    assert.equal(fiches[0].image, 'g.png', 'image de la carte à défaut de celle de la fiche');
    assert.equal(fiches[1].titre, 'seul');
    assert.deepEqual(fichesDesObjets([{ id: 'x', nom: 'X', tx: 0, ty: 0 }], null)[0].texte, '');
});

test('interactions : suivi des objets examinés', () => {
    const suivi = suiviExamens(['a', 'b']);
    assert.equal(suivi.examiner('a'), true);
    assert.equal(suivi.examiner('a'), false, 'une seule fois');
    assert.equal(suivi.examiner('inconnu'), false);
    assert.equal(suivi.complet, false);
    suivi.examiner('b');
    assert.equal(suivi.nombre, 2);
    assert.equal(suivi.complet, true);
    assert.equal(suiviExamens([]).complet, false);
});

test('caméra : salle bornée, élargie et centrée si la vue est plus grande, zoom borné', () => {
    const monde = lireCarte(json);
    const salle = rectangleSalle(monde, 96, 0);
    assert.deepEqual(salle, { x: -14 * 32, y: -96, largeur: 32 * 32, hauteur: 32 * 16 + 96 });
    const large = bornesCamera(salle, 4000, 2000, 1);
    assert.equal(large.largeur, 4000);
    proche(large.x + large.largeur / 2, salle.x + salle.largeur / 2);
    assert.deepEqual(bornesCamera(salle, 400, 300, 2), salle);
    assert.equal(zoomPourVue(375, 200), 1, 'jamais sous 1');
    assert.equal(zoomPourVue(10000, 10000), 3, 'jamais au-dessus de 3');
    assert.equal(zoomPourVue(1536, 900), 2);
});

// --- Salles (#263) ---------------------------------------------------------------------------------------------------
test('salles : liste de la configuration (ordre, valeurs bornées, doublons et salles sans carte écartés), défaut', () => {
    const salles = lireSalles({ salles: [
        { id: 'a', titre: 'A', carte: 'cartes/a.json', requiert: ['x', 3, ''] },
        { id: 'a', carte: 'cartes/autre.json' },
        { id: 'b', carte: '' },
        { id: 'c', carte: 'cartes/c.json' },
    ] });
    assert.deepEqual(salles.map((s) => [s.id, s.titre, s.requiert]), [['a', 'A', ['x']], ['c', 'c', []]]);
    assert.deepEqual(lireSalles({}).map((s) => s.id), ['vestibule', 'chroniques', 'observatoire']);
    for (const s of SALLES_DEFAUT) assert.ok(readFileSync(new URL(`../public/${s.carte}`, import.meta.url)), `${s.carte} livrée`);
});

test('salles : une salle s’ouvre quand ses énigmes requises sont résolues ; sans épreuve tout est ouvert', () => {
    const enigmes = lireEnigmes({ enigmes: [
        { id: 'registre', objet: 'pupitre', type: 'code', titre: 'Le registre' },
        { id: 'globe', objet: 'globe', type: 'code', titre: 'Le globe' },
    ] });
    const salle = { id: 'observatoire', titre: 'L’observatoire', requiert: ['registre', 'globe', 'inconnue'] };
    assert.deepEqual(acces(salle, enigmes, null), { ouverte: true, manquantes: [] });
    const epreuve = { resolus: [{ index: 0, joueur: 'Bob' }], verrouilles: [] };
    assert.deepEqual(acces(salle, enigmes, epreuve), { ouverte: false, manquantes: ['Le globe'] });
    assert.equal(phrasePorteFermee(salle, ['Le globe']), 'La porte vers l’observatoire est fermée : résolvez d’abord « Le globe ».');
    assert.equal(acces(salle, enigmes, { resolus: [{ index: 0 }, { index: 1 }] }).ouverte, true);
    assert.equal(acces(null, enigmes, epreuve).ouverte, false);
});

test('salles : on arrive devant la porte qui ramène à la salle d’où l’on vient, sinon au départ', () => {
    const chroniques = lireCarte(json);
    assert.deepEqual(arrivee(chroniques, 'vestibule'), { x: 8.5, y: 13.5 });
    assert.deepEqual(arrivee(chroniques, 'observatoire'), { x: 1.5, y: 8.5 });
    assert.deepEqual(arrivee(chroniques, null), { x: 8.5, y: 11.5 });
    assert.deepEqual(arrivee(chroniques, 'ailleurs'), { x: 8.5, y: 11.5 });
});


test('chemins des tilesets résolus depuis le fichier de la carte', () => {
    assert.equal(resoudreChemin('cartes/vestibule.json', '../graphismes/vestibule/sol.png'), 'graphismes/vestibule/sol.png');
    assert.equal(resoudreChemin('cartes/vestibule.json', './tuiles.png'), 'cartes/tuiles.png');
    assert.equal(resoudreChemin('vestibule.json', 'sol.png'), 'sol.png');
    assert.equal(resoudreChemin('cartes/a.json', '/graphismes/sol.png'), '/graphismes/sol.png', 'chemin absolu gardé');
});

test('chaque salle charge les décors déclarés par sa carte, sinon les graphismes communs (#264)', () => {
    const json = { tilesets: [
        { name: 'sol', image: '../graphismes/vestibule/sol.png' },
        { name: 'blocs', image: '../graphismes/vestibule/blocs.png' },
        { name: 'collision', image: '../graphismes/collision.png' },
    ] };
    assert.deepEqual(imagesTilesets(json, 'cartes/vestibule.json'), { sol: 'graphismes/vestibule/sol.png', blocs: 'graphismes/vestibule/blocs.png' });
    assert.deepEqual(imagesTilesets({ tilesets: [{ name: 'sol', image: '' }] }, 'cartes/x.json'), IMAGES_PAR_DEFAUT);
    assert.deepEqual(imagesTilesets(null, 'cartes/x.json'), IMAGES_PAR_DEFAUT);
});

test('les cartes du jeu désignent des images de tilesets qui existent, aux dimensions des tilesets', () => {
    for (const salle of ['vestibule', 'chroniques', 'observatoire']) {
        const url = `cartes/${salle}.json`;
        const json = JSON.parse(readFileSync(new URL(`../public/${url}`, import.meta.url), 'utf8'));
        for (const [nom, chemin] of Object.entries(imagesTilesets(json, url))) {
            const png = readFileSync(new URL(`../public/${chemin}`, import.meta.url));
            const tileset = json.tilesets.find((t) => t.name === nom);
            assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [tileset.imagewidth, tileset.imageheight], `${salle} : ${chemin}`);
        }
    }
});

// --- Effets d'ambiance (#264, partie 2/3) ----------------------------------------------------------------------------
const effetTiled = (x, y, proprietes) => ({ type: 'effet', name: 'e', x: x * 32, y: y * 32,
    properties: Object.entries(proprietes).map(([name, value]) => ({ name, value })) });
const carteEffets = (objets) => ({ tileheight: 32, layers: [{ name: 'objets', type: 'objectgroup', objects: objets }] });

test('effets : lecture des objets « effet » de la carte, inconnus ignorés, rayon borné', () => {
    const effets = lireEffets(carteEffets([
        effetTiled(7.5, 0.5, { effet: 'torche', face: 'gauche' }),
        effetTiled(0.5, 7.5, { effet: 'torche', face: 'droite' }),
        effetTiled(0.5, 3.5, { effet: 'torche', face: 'n’importe' }),
        effetTiled(6, 5, { effet: 'poussiere' }),
        effetTiled(7.5, 5.5, { effet: 'etincelles', rayon: 99 }),
        effetTiled(1, 1, { effet: 'feu-d-artifice' }),
        { type: 'porte', x: 0, y: 0, properties: [{ name: 'vers', value: 'x' }] },
    ]));
    assert.deepEqual(effets.map((e) => e.effet), ['torche', 'torche', 'torche', 'poussiere', 'etincelles']);
    assert.deepEqual([effets[0].tx, effets[0].ty, effets[0].face], [7, 0, 'gauche']);
    assert.equal(effets[1].face, 'droite');
    assert.equal(effets[2].face, 'gauche', 'face inconnue : celle du mur du fond');
    assert.equal(effets[4].rayon, 3, 'rayon borné');
    assert.deepEqual(lireEffets({}), []);
});

test('effets : torches devant leur mur, flamme au-dessus de la face visible ; rien ne bouge en mouvement réduit', () => {
    const effets = [
        { effet: 'torche', tx: 7, ty: 0, face: 'gauche' },
        { effet: 'torche', tx: 0, ty: 7, face: 'droite' },
        { effet: 'poussiere', x: 6, y: 5 },
        { effet: 'etincelles', x: 7.5, y: 5.5, rayon: 0.5 },
    ];
    const plan = planEffets(effets);
    assert.equal(plan.torches.length, 2);
    const [fond, gauche] = plan.torches;
    assert.deepEqual([fond.applique, fond.imageFlamme, gauche.applique, gauche.imageFlamme],
        [IMAGES_TORCHE.gauche.applique, IMAGES_TORCHE.gauche.flamme, IMAGES_TORCHE.droite.applique, IMAGES_TORCHE.droite.flamme]);
    assert.deepEqual(fond.base, versEcran(8, 1), 'posée comme la tuile du mur');
    assert.ok(fond.profondeur > profondeurTuile(7, 0) && fond.profondeur < profondeurTuile(7, 1), 'devant le mur, derrière la rangée suivante');
    assert.ok(fond.flamme.x < versEcran(7.5, 0.5).x, 'face gauche : flamme à gauche du centre du mur');
    assert.ok(gauche.flamme.x > versEcran(0.5, 7.5).x, 'face droite : flamme à droite du centre du mur');
    assert.ok(fond.flamme.y < fond.base.y - 48, 'flamme en hauteur sur le mur');
    assert.deepEqual(flammeEcran(effets[0]), fond.flamme);
    assert.ok(fond.anime && plan.poussiere && plan.etincelles.length === 1);
    assert.equal(plan.etincelles[0].rayon, 16);

    const reduit = planEffets(effets, { reduit: true });
    assert.equal(reduit.torches.length, 2, 'torches toujours allumées');
    assert.ok(reduit.torches.every((t) => !t.anime), 'sans vaciller');
    assert.equal(reduit.poussiere, false);
    assert.deepEqual(reduit.etincelles, []);
});

test('effets : la poussière flotte au-dessus du sol de la salle', () => {
    const monde = { largeur: 12, hauteur: 10 };
    for (const [a, b, c] of [[0, 0, 0], [0.999, 0.999, 0.999], [0.5, 0.2, 0.7]]) {
        const valeurs = [a, b, c];
        const p = pointPoussiere(monde, () => valeurs.shift());
        const sol = versEcran(1 + a * 10, 1 + b * 8);
        assert.equal(p.x, sol.x);
        assert.ok(p.y <= sol.y - 4 && p.y >= sol.y - 90, `${p.y} au-dessus de ${sol.y}`);
    }
});

test('effets des cartes du jeu : torches sur un mur, devant une tuile libre ; planche effets.png livrée', () => {
    for (const salle of SALLES) {
        const json = carte(salle);
        const monde = lireCarte(json);
        const effets = lireEffets(json);
        const torches = effets.filter((e) => e.effet === 'torche');
        assert.ok(torches.length >= 1, `${salle} : au moins une torche`);
        assert.ok(effets.some((e) => e.effet === 'poussiere'), `${salle} : poussière`);
        const murs = new Set(monde.decors.filter((d) => d.calque === 'murs').map((d) => `${d.tx},${d.ty}`));
        for (const t of torches) {
            assert.ok(murs.has(`${t.tx},${t.ty}`), `${salle} : torche (${t.tx}, ${t.ty}) sur un mur`);
            const [dx, dy] = t.face === 'gauche' ? [t.tx, t.ty + 1] : [t.tx + 1, t.ty];
            assert.ok(!monde.decors.some((d) => d.tx === dx && d.ty === dy), `${salle} : rien devant la torche (${dx}, ${dy})`);
        }
        const png = readFileSync(new URL(`../public/${imageEffets(imagesTilesets(json, `cartes/${salle}.json`))}`, import.meta.url));
        assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [256, 128], `${salle} : effets.png`);
    }
});

test('phraseSalleExaminee : salle terminée, ou toute la mission (annonce après le dernier objet, #321)', () => {
    assert.equal(phraseSalleExaminee({ titre: 'Le vestibule' }, false), 'Tous les objets du vestibule ont été examinés.');
    assert.equal(phraseSalleExaminee({ titre: 'L’observatoire' }, false), 'Tous les objets de l’observatoire ont été examinés.');
    assert.equal(phraseSalleExaminee({ titre: 'Les réserves' }, false), 'Tous les objets des réserves ont été examinés.');
    assert.equal(phraseSalleExaminee({ titre: 'La salle des chroniques' }, false), 'Tous les objets de la salle des chroniques ont été examinés.');
    assert.equal(phraseSalleExaminee(null, false), 'Tous les objets de la salle ont été examinés.');
    assert.match(phraseSalleExaminee({ titre: 'Le vestibule' }, true), /de la mission/);
});
