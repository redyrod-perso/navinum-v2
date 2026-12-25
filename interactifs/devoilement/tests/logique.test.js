// Tests de la logique du jeu (modules purs), sur des grilles réduites : `npm test` (node --test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAPTURE, TRACE, VOILE, creerGrille, estBord, fermerTrace, indice, pourcentage } from '../src/logique/grille.js';
import { bonusFin, multiplicateur, pointsCapture, POINTS_ELIMINATION } from '../src/logique/score.js';
import { normaliserNiveau, normaliserNiveaux, imageDuNiveau, niveauDeDepart } from '../src/logique/niveaux.js';
import { DISTANCE_GARDIEN_REPLACE, DUREES, PORTEE_OBJET, classement, creerNiveau, departs, pas, pourcentageDe, pourcentageDevoile, recalerCurseur, separerGardiens } from '../src/logique/moteur.js';

/** Le joueur 1 (les tests le dirigent ; le second mineur reste immobile sur son départ). */
const moi = (etat) => etat.joueurs[0];

/** Trace une ligne verticale dans le voile, de y1 à y2 sur la colonne x. */
function colonne(grille, x, y1, y2) {
    const trace = [];
    for (let y = y1; y <= y2; y += 1) {
        const i = indice(grille, x, y);
        grille.cases[i] = TRACE;
        trace.push(i);
    }
    return trace;
}

const niveau = (reglages = {}) => normaliserNiveau({ objectif: 99, rodeurs: 1, gardiens: 0, bonus: false, ...reglages });

/** Rôdeur immobile (vitesse minimale, posé loin) pour des tests déterministes. */
function sansDanger(etat, x = 3, y = 3) {
    etat.rodeurs = [{ x, y, angle: 0 }];
    etat.niveau.vitesse = 0.3;
    etat.rodeurs.forEach((r) => { r.angle = 0; });
}

test('au départ, seul le cadre est dévoilé', () => {
    const g = creerGrille(10, 6);
    assert.equal(g.interieur, 8 * 4);
    assert.equal(pourcentage(g), 0);
    assert.equal(g.cases[indice(g, 0, 0)], CAPTURE);
    assert.equal(g.cases[indice(g, 4, 3)], VOILE);
    assert.ok(estBord(g, 0, 1), 'le cadre touche le voile');
});

test('fermer un tracé capture le morceau sans rôdeur', () => {
    const g = creerGrille(12, 7); // intérieur 10 × 5 = 50
    const trace = colonne(g, 4, 1, 5); // coupe : colonnes 1-3 (15 cases) | 5-10 (30 cases)
    const res = fermerTrace(g, trace, [{ x: 8.5, y: 3.5 }]);
    assert.equal(res.taille, 5 + 15, 'tracé + morceau de gauche');
    assert.equal(g.cases[indice(g, 2, 2)], CAPTURE);
    assert.equal(g.cases[indice(g, 8, 2)], VOILE, 'le morceau du rôdeur reste voilé');
    assert.equal(pourcentage(g), 40);
    assert.deepEqual(res.elimines, []);
});

test('la zone d’un rôdeur reste voilée tant qu’une autre zone sans rôdeur peut être capturée', () => {
    const g = creerGrille(12, 7);
    const trace = colonne(g, 4, 1, 5);
    // Rôdeur à droite seulement : la gauche est capturée, la droite reste voilée
    const res = fermerTrace(g, trace, [{ x: 8.5, y: 3.5 }]);
    assert.equal(g.cases[indice(g, 2, 2)], CAPTURE);
    assert.equal(g.cases[indice(g, 8, 2)], VOILE);
    assert.deepEqual(res.fuites, []);
});

test('un rôdeur enfermé dans une zone minuscule (< 1 %) est éliminé et la zone capturée', () => {
    const g = creerGrille(102, 102); // intérieur 10 000 : 1 % = 100 cases
    const trace = colonne(g, 2, 1, 100); // morceau de gauche : une colonne de 100 cases… = 1 %, gardé
    let res = fermerTrace(g, trace, [{ x: 1.5, y: 50 }, { x: 60, y: 50 }]);
    assert.deepEqual(res.elimines, [], '1 % tout juste : gardé');
    const g2 = creerGrille(102, 102);
    const ligne = [];
    for (let x = 1; x <= 5; x += 1) { const i = indice(g2, x, 10); g2.cases[i] = TRACE; ligne.push(i); }
    for (let y = 1; y <= 9; y += 1) { const i = indice(g2, 5, y); g2.cases[i] = TRACE; ligne.push(i); }
    // Coin 4 × 9 = 36 cases avec un rôdeur dedans
    res = fermerTrace(g2, ligne, [{ x: 2.5, y: 4.5 }, { x: 60, y: 60 }]);
    assert.deepEqual(res.elimines, [0]);
    assert.equal(g2.cases[indice(g2, 2, 4)], CAPTURE);
});

test('score : multiplicateur des grandes zones, bonus de fin', () => {
    assert.equal(multiplicateur(0.01), 1);
    assert.equal(multiplicateur(0.05), 2);
    assert.equal(multiplicateur(0.12), 3);
    assert.equal(multiplicateur(0.3), 4);
    assert.equal(pointsCapture(100, 10000), 100);
    assert.equal(pointsCapture(3000, 10000), 12000);
    assert.ok(pointsCapture(3000, 10000) > 10 * pointsCapture(300, 10000), 'une grande zone rapporte plus que dix petites');
    assert.equal(bonusFin({ pourcentage: 74.6, objectif: 70, tempsRestant: null }), 4 * 200);
    assert.equal(bonusFin({ pourcentage: 70, objectif: 70, tempsRestant: 30.5 }), 30 * 20);
});

test('niveaux : valeurs bornées et image par défaut', () => {
    const n = normaliserNiveau({ objectif: 150, rodeurs: 0, vitesse: 'x', image: 'images/a.jpg', imageLivree: 'images/ancienne.jpg' }, 2);
    assert.equal(n.objectif, 99);
    assert.equal(n.rodeurs, 1);
    assert.equal(n.vitesse, 1);
    assert.equal(n.titre, 'Niveau 3');
    assert.equal(imageDuNiveau(n), 'images/a.jpg');
    assert.equal(n.imageLivree, undefined, 'imageLivree retiré (#183) : l\'image livrée est la valeur de « image »');
    assert.equal(imageDuNiveau(normaliserNiveau({})), '');
    assert.equal(imageDuNiveau({ ...n, image: 'https://musee/medias/b.jpg' }), 'https://musee/medias/b.jpg');
    assert.equal(normaliserNiveaux([]).length, 1);
});

test('le curseur avance tant que la flèche est tenue, s’arrête au relâchement', () => {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 30, 5);
    const depart = { ...moi(etat).curseur };
    pas(etat, 0.1, 'gauche');
    pas(etat, 0.1, 'gauche');
    assert.ok(moi(etat).curseur.x < depart.x - 2, 'il a avancé sur le cadre');
    const x = moi(etat).curseur.x;
    pas(etat, 0.1, null);
    assert.equal(moi(etat).curseur.x, x, 'relâché : il s’arrête');
});

test('fermer une zone au clavier : tracé, capture et points', () => {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 35, 3);
    moi(etat).curseur = { x: 5, y: 19 };
    const evenements = [];
    for (let k = 0; k < 30 && !evenements.some((e) => e.type === 'capture'); k += 1) evenements.push(...pas(etat, 0.05, 'haut'));
    const capture = evenements.find((e) => e.type === 'capture');
    assert.ok(capture, 'la ligne a rejoint le cadre du haut');
    // Colonne 5 tracée (18 cases) + colonnes 1 à 4 (4 × 18) capturées
    assert.equal(capture.taille, 18 * 5);
    assert.equal(moi(etat).score, capture.points);
    assert.ok(pourcentageDevoile(etat) > 0);
    assert.equal(moi(etat).trace.length, 0);
});

test('la mèche rattrape un curseur arrêté dans le voile : vie perdue, tracé effacé', () => {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 35, 3);
    moi(etat).curseur = { x: 10, y: 19 };
    pas(etat, 0.1, 'haut');
    pas(etat, 0.1, 'haut');
    assert.ok(moi(etat).trace.length > 0);
    const evenements = [];
    for (let k = 0; k < 40 && !evenements.some((e) => e.type === 'vie-perdue'); k += 1) evenements.push(...pas(etat, 0.1, null));
    const perte = evenements.find((e) => e.type === 'vie-perdue');
    assert.equal(perte?.cause, 'meche');
    assert.equal(moi(etat).vies, 2);
    assert.deepEqual(moi(etat).curseur, { x: 10, y: 19 }, 'retour au point de départ du tracé');
    assert.equal(etat.grille.cases.filter((c) => c === TRACE).length, 0);
});

test('la mèche attend un peu, et ne brûle pas tant que le curseur avance', () => {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 30 });
    sansDanger(etat, 35, 3);
    moi(etat).curseur = { x: 10, y: 29 };
    pas(etat, 0.1, 'haut');
    pas(etat, DUREES.attenteMeche / 2, null);
    assert.equal(moi(etat).meche, null, 'pas encore allumée');
    for (let k = 0; k < 5; k += 1) pas(etat, 0.05, 'haut');
    assert.equal(moi(etat).meche, null);
});

test('un rôdeur qui touche le tracé coûte une vie ; plus de vies : éliminé, et la manche finit (dernier en jeu)', () => {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 20, vies: 1 });
    moi(etat).curseur = { x: 10, y: 19 };
    pas(etat, 0.1, 'haut'); // tracé (10,18) (10,17)
    etat.rodeurs = [{ x: 10.5, y: 17.5, angle: 0 }];
    const evenements = pas(etat, 0.01, 'haut');
    assert.ok(evenements.some((e) => e.type === 'vie-perdue' && e.cause === 'rodeur' && e.joueur === 0));
    assert.ok(evenements.some((e) => e.type === 'elimine' && e.joueur === 0));
    assert.equal(moi(etat).elimine, true);
    assert.equal(etat.fini, 'dernier', 'il ne reste qu’un joueur en jeu');
    assert.equal(evenements.at(-1).type, 'fin');
});

test('le bouclier absorbe le prochain contact', () => {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 20 });
    moi(etat).effets.bouclier = true;
    moi(etat).curseur = { x: 10, y: 19 };
    pas(etat, 0.1, 'haut');
    etat.rodeurs = [{ x: 10.5, y: 18.5, angle: 0 }];
    const evenements = pas(etat, 0.01, null);
    assert.ok(evenements.some((e) => e.type === 'bouclier'));
    assert.equal(moi(etat).vies, 3);
    assert.equal(moi(etat).effets.bouclier, false);
});

test('un gardien qui touche le curseur sur un bord coûte une vie', () => {
    const etat = creerNiveau(niveau({ gardiens: 1 }), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 35, 5);
    etat.gardiens[0] = { x: 21, y: 0, dx: -1, dy: 0, avance: 0 }; // à côté du joueur 1 (milieu du bord haut)
    const evenements = pas(etat, 0.01, null);
    assert.ok(evenements.some((e) => e.type === 'vie-perdue' && e.cause === 'gardien' && e.joueur === 0));
    assert.equal(etat.joueurs[1].vies, 3, 'le second mineur, loin, ne perd rien');
});

test('le traqueur suit le tracé dès son début', () => {
    const etat = creerNiveau(niveau({ traqueur: true }), { largeur: 40, hauteur: 60 });
    sansDanger(etat, 35, 3);
    moi(etat).curseur = { x: 10, y: 59 };
    pas(etat, 0.1, 'haut');
    assert.equal(moi(etat).traqueur !== null, true);
    const avant = moi(etat).traqueur;
    pas(etat, 0.1, 'haut');
    assert.ok(moi(etat).traqueur > avant, 'il avance même quand le curseur bouge');
});

test('objectif atteint : manche finie, bonus à chaque joueur en jeu', () => {
    const etat = creerNiveau(niveau({ objectif: 20 }), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 35, 3);
    moi(etat).curseur = { x: 10, y: 19 };
    const evenements = [];
    for (let k = 0; k < 40 && !etat.fini; k += 1) evenements.push(...pas(etat, 0.05, 'haut'));
    const objectif = evenements.find((e) => e.type === 'objectif');
    assert.ok(objectif);
    assert.equal(etat.fini, 'objectif');
    assert.ok(objectif.bonus > 0, 'au-delà de l’objectif');
    assert.equal(etat.joueurs[1].score, objectif.bonus, 'le second mineur, en jeu, a le bonus aussi');
    const fin = evenements.at(-1);
    assert.equal(fin.type, 'fin');
    assert.deepEqual(fin.classement.map((c) => [c.rang, c.joueur]), [[1, 0], [2, 1]]);
});

test('manche chronométrée : temps écoulé, manche finie', () => {
    const etat = creerNiveau(niveau({ duree: 1 }), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 35, 3);
    const evenements = [];
    for (let k = 0; k < 15; k += 1) evenements.push(...pas(etat, 0.1, null));
    assert.ok(evenements.some((e) => e.type === 'fin' && e.cause === 'temps'));
    assert.equal(etat.fini, 'temps');
});

test('un objet entouré est pris (vie en plus, cinq au plus)', () => {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 35, 3);
    etat.objets = [{ type: 'vie', x: 3, y: 10, restant: 10 }];
    moi(etat).curseur = { x: 6, y: 19 };
    const evenements = [];
    for (let k = 0; k < 30 && !evenements.some((e) => e.type === 'capture'); k += 1) evenements.push(...pas(etat, 0.05, 'haut'));
    assert.ok(evenements.some((e) => e.type === 'objet' && e.objet === 'vie'));
    assert.equal(moi(etat).vies, 4);
    assert.equal(etat.objets.length, 0);
});

test('un objet touché par le curseur est pris au passage (bonus comme piège)', () => {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 35, 3);
    etat.objets = [{ type: 'gel', x: 20, y: 12, restant: 10 }, { type: 'ralenti', x: 30, y: 15, restant: 10 }];
    moi(etat).curseur = { x: 20, y: 19 };
    const evenements = [];
    // Monte tout droit vers le gel : pris dès qu'il est à portée, sans rien entourer
    for (let k = 0; k < 40 && !evenements.some((e) => e.type === 'objet'); k += 1) evenements.push(...pas(etat, 0.05, 'haut'));
    assert.ok(evenements.some((e) => e.type === 'objet' && e.objet === 'gel'), 'gel pris au contact');
    assert.ok(moi(etat).curseur.y - 12 <= Math.ceil(PORTEE_OBJET), 'pris à portée, pas après l’avoir dépassé');
    assert.ok(etat.effets.gel > 0, 'ennemis gelés');
    assert.ok(!evenements.some((e) => e.type === 'capture'), 'sans fermer de zone');
    assert.deepEqual(etat.objets.map((o) => o.type), ['ralenti'], 'l’autre objet, loin, reste');
});

test('une ligne droite d’un bord à l’autre dévoile le côté sans rôdeur', () => {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 33, 10); // rôdeur à droite
    moi(etat).curseur = { x: 15, y: 19 }; // départ en bas, comme au début d'un niveau
    const evenements = [];
    for (let k = 0; k < 40 && !evenements.some((e) => e.type === 'capture'); k += 1) evenements.push(...pas(etat, 0.05, 'haut'));
    const capture = evenements.find((e) => e.type === 'capture');
    assert.ok(capture, 'le tracé est fermé en arrivant en haut');
    assert.equal(capture.zone, 14 * 18, 'tout le côté gauche (colonnes 1 à 14) est dévoilé');
    assert.equal(etat.grille.cases[indice(etat.grille, 5, 10)], CAPTURE);
    assert.equal(etat.grille.cases[indice(etat.grille, 25, 10)], VOILE, 'le côté du rôdeur reste voilé');
});

test('un rôdeur de chaque côté : la plus petite zone est dévoilée et son rôdeur s’enfuit dans la plus grande', () => {
    const etat = creerNiveau(niveau({ rodeurs: 2 }), { largeur: 40, hauteur: 20 });
    etat.niveau.vitesse = 0.3;
    etat.rodeurs = [{ x: 5, y: 10, angle: Math.PI / 2 }, { x: 33, y: 10, angle: Math.PI / 2 }];
    moi(etat).curseur = { x: 15, y: 19 }; // tracé en x = 15 : gauche 14 colonnes, droite 24
    const evenements = [];
    for (let k = 0; k < 40 && !evenements.some((e) => e.type === 'capture'); k += 1) evenements.push(...pas(etat, 0.05, 'haut'));
    const capture = evenements.find((e) => e.type === 'capture');
    assert.ok(capture);
    assert.equal(capture.zone, 14 * 18, 'le côté gauche, le plus petit, est dévoilé');
    assert.equal(capture.fuites.length, 1, 'un rôdeur en fuite');
    assert.equal(etat.rodeurs.length, 2, 'aucun ennemi retiré : la difficulté reste la même');
    const fuyard = etat.rodeurs[0];
    assert.ok(fuyard.x > 16, `le rôdeur a rejoint le côté droit (x = ${fuyard.x})`);
    assert.equal(etat.grille.cases[indice(etat.grille, Math.floor(fuyard.x), Math.floor(fuyard.y))], VOILE, 'il atterrit dans le voile');
    assert.equal(etat.grille.cases[indice(etat.grille, 5, 10)], CAPTURE);
    assert.equal(etat.grille.cases[indice(etat.grille, 30, 10)], VOILE, 'le côté droit reste voilé');
});

test('fuite seulement si toutes les zones ont un rôdeur : une zone libre est capturée comme d’habitude', () => {
    const g = creerGrille(30, 12);
    const trace = [...colonne(g, 10, 1, 10), ...colonne(g, 20, 1, 10)]; // trois bandes : 1-9 | 11-19 | 21-28
    const r = fermerTrace(g, trace, [{ x: 4, y: 5 }, { x: 25, y: 5 }]);
    assert.deepEqual(r.fuites, [], 'la bande du milieu, sans rôdeur, suffit');
    assert.equal(g.cases[indice(g, 15, 5)], CAPTURE);
    assert.equal(g.cases[indice(g, 4, 5)], VOILE);
    assert.equal(g.cases[indice(g, 25, 5)], VOILE);
});

test('trois zones à rôdeur : seule la plus petite est dévoilée, ses rôdeurs vont dans la plus grande', () => {
    const g = creerGrille(32, 12);
    const trace = [...colonne(g, 6, 1, 10), ...colonne(g, 18, 1, 10)]; // 1-5 (5 col.) | 7-17 (11) | 19-30 (12)
    const r = fermerTrace(g, trace, [{ x: 3, y: 5 }, { x: 12, y: 5 }, { x: 25, y: 5 }]);
    assert.equal(r.fuites.length, 1);
    assert.equal(r.fuites[0].rang, 0, 'le rôdeur de la plus petite zone');
    assert.ok(r.fuites[0].vers.x > 19, 'réfugié dans la plus grande (à droite)');
    assert.equal(g.cases[indice(g, 3, 5)], CAPTURE);
    assert.equal(g.cases[indice(g, 12, 5)], VOILE, 'la zone moyenne reste voilée');
});

test('éliminer un rôdeur rapporte un bonus', () => {
    assert.ok(POINTS_ELIMINATION > 0);
});

test('une partie se rejoue à l’identique avec la même graine', () => {
    const jouer = () => {
        const etat = creerNiveau(niveau({ rodeurs: 2, gardiens: 1, bonus: true }), { graine: 42 });
        for (let k = 0; k < 300; k += 1) pas(etat, 1 / 60, k % 90 < 45 ? 'gauche' : 'haut');
        return JSON.stringify({ r: etat.rodeurs, g: etat.gardiens, c: moi(etat).curseur, s: moi(etat).score });
    };
    assert.equal(jouer(), jouer());
});

// --- À plusieurs (#333) ----------------------------------------------------------------------------------------------

/** Avance la manche de `n` pas de 0,05 s avec ces directions (une par joueur) ; rend les événements. */
function avancer(etat, directions, n) {
    const evenements = [];
    for (let k = 0; k < n && !etat.fini; k += 1) evenements.push(...pas(etat, 0.05, directions));
    return evenements;
}

/** Manche à deux sur 40 × 20, rôdeur immobile à droite ; le joueur 2 trace la colonne 10, de y = 18 à y = 11. */
function deuxAvecTrace() {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 35, 10);
    const b = etat.joueurs[1];
    b.curseur = { x: 10, y: 19 };
    while (b.trace.length < 8) pas(etat, 0.01, [null, 'haut']);
    return { etat, a: etat.joueurs[0], b };
}

test('départs régulièrement espacés sur le pourtour, à 2, 3, 4 et 6 joueurs', () => {
    assert.deepEqual(departs(2), [{ x: 80, y: 0 }, { x: 79, y: 99 }], 'milieu haut, milieu bas');
    assert.deepEqual(departs(4), [{ x: 80, y: 0 }, { x: 159, y: 50 }, { x: 79, y: 99 }, { x: 0, y: 49 }], 'milieu de chaque bord');
    assert.deepEqual(departs(3), [{ x: 80, y: 0 }, { x: 159, y: 93 }, { x: 0, y: 92 }]);
    assert.deepEqual(departs(6), [{ x: 80, y: 0 }, { x: 159, y: 7 }, { x: 159, y: 93 }, { x: 79, y: 99 }, { x: 0, y: 92 }, { x: 0, y: 6 }]);
    const etat = creerNiveau(niveau(), { joueurs: 4 });
    assert.deepEqual(etat.joueurs.map((j) => j.curseur), departs(4));
    assert.equal(creerNiveau(niveau()).joueurs.length, 2, 'deux joueurs par défaut (le second est le bot)');
});

test('contact : un mineur qui touche le tracé d’un autre allume une mèche au début de ce tracé ; il ne perd rien', () => {
    const { etat, a, b } = deuxAvecTrace();
    a.curseur = { x: 5, y: 0 };
    let evenements = avancer(etat, ['bas', null], 13); // A descend la colonne 5 jusqu'à y ≈ 14
    while (a.curseur.y < 14) evenements.push(...pas(etat, 0.01, ['bas', null]));
    evenements = [];
    for (let k = 0; k < 40 && !evenements.some((e) => e.type === 'contact'); k += 1) evenements.push(...pas(etat, 0.01, ['droite', 'gauche']));
    const contact = evenements.find((e) => e.type === 'contact');
    assert.deepEqual([contact?.joueur, contact?.par], [1, 0], 'le tracé de B est touché par A');
    assert.equal(a.curseur.x, 9, 'A bute sur le tracé de B');
    assert.deepEqual(b.contact, { par: 0, position: b.contact.position });
    assert.ok(b.contact.position < 1, 'la mèche part du début du tracé');
    assert.equal(a.vies, 3);
});

test('mèche de contact arrivée : une vie en moins et retour au bord ; refermer à temps : sauvé', () => {
    // B ne bouge plus : la mèche remonte ses 8 cases à 14 cases/s
    let { etat, a, b } = deuxAvecTrace();
    a.curseur = { x: 10, y: 10 }; // A juste au-dessus du bout du tracé de B
    let evenements = avancer(etat, ['bas', null], 1);
    assert.ok(evenements.some((e) => e.type === 'contact'));
    evenements = avancer(etat, [null, null], 20);
    const perte = evenements.find((e) => e.type === 'vie-perdue');
    assert.deepEqual([perte?.joueur, perte?.cause, perte?.par], [1, 'contact', 0]);
    assert.equal(b.vies, 2);
    assert.deepEqual(b.curseur, { x: 10, y: 19 }, 'retour au départ du tracé, sur le bord');
    assert.equal(etat.grille.cases.filter((c) => c === TRACE).length, a.trace.length, 'tracé de B effacé');

    // Même contact, mais B file vers le haut et referme avant la mèche
    ({ etat, a, b } = deuxAvecTrace());
    a.curseur = { x: 10, y: 10 };
    avancer(etat, ['bas', null], 1);
    assert.ok(b.contact);
    evenements = [];
    for (let k = 0; k < 200 && !evenements.some((e) => e.type === 'capture'); k += 1) evenements.push(...pas(etat, 0.01, [null, 'gauche']));
    assert.ok(evenements.some((e) => e.type === 'capture' && e.joueur === 1), 'B referme son tracé sur le bord gauche');
    assert.ok(!evenements.some((e) => e.type === 'vie-perdue'));
    assert.equal(b.vies, 3);
    assert.equal(b.contact, null);
});

test('à zéro vie, éliminé de la manche : il garde sa surface, la manche finit s’il ne reste qu’un joueur', () => {
    const { etat, a, b } = deuxAvecTrace();
    b.vies = 1;
    b.surface = 42;
    a.curseur = { x: 10, y: 10 };
    const evenements = avancer(etat, ['bas', null], 1).concat(avancer(etat, [null, null], 20));
    assert.ok(evenements.some((e) => e.type === 'elimine' && e.joueur === 1));
    assert.equal(b.elimine, true);
    assert.equal(b.surface, 42);
    assert.equal(etat.fini, 'dernier');
    assert.deepEqual(evenements.at(-1).classement.map((c) => [c.rang, c.joueur, c.elimine]), [[1, 1, true], [2, 0, false]], 'classement à la surface');
});

test('capture par-dessus le tracé d’un autre : contact ; si ce tracé est effacé, ses cases reviennent à celui qui a capturé', () => {
    const { etat, a, b } = deuxAvecTrace(); // tracé de B : colonne 10, y = 11 à 18 ; rôdeur à droite
    a.curseur = { x: 15, y: 0 };
    const evenements = [];
    for (let k = 0; k < 200 && !evenements.some((e) => e.type === 'capture'); k += 1) evenements.push(...pas(etat, 0.01, ['bas', null]));
    const capture = evenements.find((e) => e.type === 'capture');
    assert.equal(capture.joueur, 0);
    assert.ok(evenements.some((e) => e.type === 'contact' && e.joueur === 1 && e.par === 0), 'la zone capturée traverse le tracé de B');
    assert.equal(etat.grille.cases[indice(etat.grille, 10, 15)], TRACE, 'le tracé de B reste un tracé');
    assert.equal(etat.grille.cases[indice(etat.grille, 5, 15)], CAPTURE);
    assert.equal(etat.grille.proprietaires[indice(etat.grille, 5, 15)], 1, 'case de A');
    const surfaceA = a.surface;
    assert.equal(surfaceA, capture.taille);

    // B ne bouge plus : la mèche l'atteint, son tracé (dans la zone de A) revient à A
    const longueur = b.trace.length;
    avancer(etat, [null, null], 30);
    assert.equal(b.vies, 2);
    assert.equal(etat.grille.cases[indice(etat.grille, 10, 15)], CAPTURE);
    assert.equal(a.surface, surfaceA + longueur);
    assert.equal(etat.grille.captures, a.surface + b.surface);
});

test('surfaces par joueur et classement, ex aequo au même rang', () => {
    const etat = creerNiveau(niveau(), { joueurs: 3, largeur: 40, hauteur: 20 });
    sansDanger(etat, 35, 10);
    moi(etat).curseur = { x: 10, y: 19 };
    const evenements = [];
    for (let k = 0; k < 40 && !evenements.some((e) => e.type === 'capture'); k += 1) evenements.push(...pas(etat, 0.05, ['haut', null, null]));
    const capture = evenements.find((e) => e.type === 'capture');
    assert.equal(moi(etat).surface, capture.taille);
    assert.equal(pourcentageDe(etat, moi(etat)), (100 * capture.taille) / etat.grille.interieur);
    assert.deepEqual(classement(etat).map((c) => [c.rang, c.joueur]), [[1, 0], [2, 1], [2, 2]], 'les deux autres ex aequo');
    etat.joueurs[2].surface = capture.taille;
    assert.deepEqual(classement(etat).map((c) => [c.rang, c.joueur]), [[1, 0], [1, 2], [3, 1]]);
    assert.equal(classement(etat)[0].points, moi(etat).score);
});

test('bonus et pièges : le gel vaut pour tous, le ralenti pour celui qui le prend ; ennemis moins nombreux à plusieurs', () => {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 35, 3);
    etat.objets = [{ type: 'ralenti', x: 20, y: 3, restant: 10 }];
    avancer(etat, ['bas', null], 4);
    assert.ok(moi(etat).effets.ralenti > 0);
    assert.equal(etat.joueurs[1].effets.ralenti, 0);
    etat.objets = [{ type: 'gel', x: moi(etat).curseur.x, y: moi(etat).curseur.y + 1, restant: 10 }];
    avancer(etat, ['bas', null], 1);
    assert.ok(etat.effets.gel > 0, 'gel commun');

    const n = normaliserNiveau({ rodeurs: 5, gardiens: 3 });
    assert.deepEqual([n.rodeursAPlusieurs, n.gardiensAPlusieurs], [3, 2], 'la moitié, arrondie au-dessus');
    assert.equal(normaliserNiveau({ rodeurs: 5, rodeursAPlusieurs: 4 }).rodeursAPlusieurs, 4);
    assert.equal(creerNiveau(n, { graine: 3 }).rodeurs.length, 3);
    assert.equal(creerNiveau(n, { graine: 3, joueurs: 1 }).rodeurs.length, 5);
});

test('seul face au robot : tous les ennemis du niveau ; deux humains et un robot : moins', () => {
    const n = normaliserNiveau({ rodeurs: 5, gardiens: 3 });
    const ennemis = (options) => { const e = creerNiveau(n, { graine: 3, ...options }); return [e.rodeurs.length, e.gardiens.length]; };
    assert.deepEqual(ennemis({ joueurs: 2, humains: 1 }), [5, 3]);
    assert.deepEqual(ennemis({ joueurs: 3, humains: 2 }), [3, 2]);
});

test('niveaux livrés : chacun est plus difficile que le précédent, dès le niveau 2', () => {
    const manifeste = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url), 'utf8'));
    const niveaux = normaliserNiveaux(manifeste.configSchema.properties.niveaux.default);
    niveaux.slice(1).forEach((n, i) => {
        const avant = niveaux[i];
        const poids = (x) => x.rodeurs + x.gardiens + Number(x.traqueur);
        assert.ok(poids(n) >= poids(avant) && n.objectif >= avant.objectif, `niveau ${i + 2}`);
    });
    assert.ok(niveaux[1].rodeurs > niveaux[0].rodeurs && niveaux[1].gardiens > niveaux[0].gardiens);
});

// --- Quiz du cartel ------------------------------------------------------------------------------------------------
import { DUREE_QUIZ, POINTS_QUIZ, QUESTION_PAR_DEFAUT, normaliserQuiz, pointsQuiz, preparerQuiz } from '../src/logique/quiz.js';
import { hasard } from '../src/logique/moteur.js';

test('quiz : trois propositions mélangées, dont la bonne', () => {
    const niveau = normaliserNiveau({ quiz: { reponse: 'Paris (France)', leurres: ['Londres (Royaume-Uni)', 'Madrid (Espagne)'] } });
    const quiz = preparerQuiz(niveau, hasard(7));
    assert.equal(quiz.question, QUESTION_PAR_DEFAUT);
    assert.equal(quiz.reponse, 'Paris (France)');
    assert.deepEqual([...quiz.choix].sort(), ['Londres (Royaume-Uni)', 'Madrid (Espagne)', 'Paris (France)']);
    const positions = new Set(Array.from({ length: 30 }, (_, k) => preparerQuiz(niveau, hasard(k + 1)).choix.indexOf('Paris (France)')));
    assert.equal(positions.size, 3, 'la bonne réponse n’est pas toujours au même endroit');
});

test('quiz : incomplet ou en double, pas de quiz', () => {
    assert.equal(normaliserNiveau({}).quiz, null);
    assert.equal(normaliserQuiz({ reponse: 'Paris', leurres: ['Rome'] }), null, 'un seul leurre');
    assert.equal(normaliserQuiz({ reponse: 'Paris', leurres: ['paris', 'Rome'] }), null, 'leurre identique à la réponse');
    assert.equal(normaliserQuiz({ reponse: '  ', leurres: ['A', 'B'] }), null, 'réponse vide');
    assert.deepEqual(normaliserQuiz({ question: 'Où ?', reponse: 'A', leurres: ['B', 'C', 'D'] }), { question: 'Où ?', reponse: 'A', leurres: ['B', 'C'] });
});

test('quiz : points d’une bonne réponse, plus elle est rapide', () => {
    assert.equal(pointsQuiz(false, 29), 0);
    assert.equal(pointsQuiz(true, 0), POINTS_QUIZ.base, 'juste à la dernière seconde');
    assert.equal(pointsQuiz(true, 20.7), POINTS_QUIZ.base + 20 * POINTS_QUIZ.parSeconde);
    assert.equal(pointsQuiz(true, 99), POINTS_QUIZ.base + DUREE_QUIZ * POINTS_QUIZ.parSeconde, 'borné à 30 s');
});

test('deux gardiens qui se rejoignent dans le même sens se séparent (aucun ne disparaît sous l’autre)', () => {
    const gardiens = [{ x: 10, y: 0, dx: 1, dy: 0 }, { x: 10, y: 0, dx: 1, dy: 0 }, { x: 4, y: 0, dx: 1, dy: 0 }];
    separerGardiens(gardiens);
    assert.deepEqual([gardiens[1].dx, gardiens[1].dy], [-1, 0], 'le second fait demi-tour');
    assert.deepEqual([gardiens[0].dx, gardiens[2].dx], [1, 1], 'les autres continuent');

    // En jeu : partis collés, ils ne restent pas ensemble
    const etat = creerNiveau(niveau({ gardiens: 2 }), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 35, 10);
    etat.gardiens = [{ x: 10, y: 0, dx: 1, dy: 0, avance: 0 }, { x: 10, y: 0, dx: 1, dy: 0, avance: 0 }];
    let colles = 0;
    for (let k = 0; k < 60; k += 1) {
        pas(etat, 0.05, null);
        if (etat.gardiens[0].x === etat.gardiens[1].x && etat.gardiens[0].y === etat.gardiens[1].y) colles += 1;
    }
    assert.ok(colles <= 2, `collés ${colles} fois sur 60`);
});

test('hors tracé, le curseur reste toujours sur un bord, même après une capture qui entoure sa case', () => {
    // Parties au hasard (directions tirées avec une graine) : jamais le curseur au milieu de l'image dévoilée
    const DIRS = ['haut', 'bas', 'gauche', 'droite', null];
    let horsBord = 0;
    for (let g = 1; g <= 80; g += 1) {
        const etat = creerNiveau(niveau({ rodeurs: 2, objectif: 95 }), { graine: g, largeur: 60, hauteur: 40 });
        moi(etat).vies = 99;
        const tirage = hasard(g * 31);
        let direction = 'haut';
        for (let k = 0; k < 1500 && !etat.fini; k += 1) {
            if (tirage() < 0.06) direction = DIRS[Math.floor(tirage() * DIRS.length)];
            pas(etat, 0.05, direction);
            const { x, y } = moi(etat).curseur;
            // Manche finie : tout peut être dévoilé (plus aucun bord)
            if (!etat.fini && moi(etat).trace.length === 0 && !estBord(etat.grille, x, y)) horsBord += 1;
        }
    }
    assert.equal(horsBord, 0);
});

test('recalerCurseur : une case entourée de zones dévoilées renvoie le curseur au bord le plus proche', () => {
    const etat = creerNiveau(niveau(), { largeur: 20, hauteur: 12 });
    const g = etat.grille;
    // Tout dévoilé sauf une bande voilée à droite : la case (5, 5) n'est plus un bord
    for (let y = 1; y < 11; y += 1) for (let x = 1; x < 15; x += 1) g.cases[indice(g, x, y)] = CAPTURE;
    moi(etat).curseur = { x: 5, y: 5 };
    assert.equal(estBord(g, 5, 5), false);
    recalerCurseur(etat, moi(etat));
    assert.ok(estBord(g, moi(etat).curseur.x, moi(etat).curseur.y), `curseur en ${moi(etat).curseur.x},${moi(etat).curseur.y}`);
    assert.equal(moi(etat).curseur.x, 14, 'bord le plus proche : la limite du voile');
});

test('les gardiens partent entre les départs des joueurs, jamais sur l’un d’eux (vie perdue à la première image, #334)', () => {
    for (let joueurs = 1; joueurs <= 6; joueurs += 1) {
        for (let gardiens = 1; gardiens <= 6; gardiens += 1) {
            const etat = creerNiveau(niveau({ gardiens, gardiensAPlusieurs: gardiens }), { joueurs });
            assert.equal(etat.gardiens.length, gardiens);
            for (const g of etat.gardiens) {
                const proche = Math.min(...etat.joueurs.map(({ curseur }) => Math.abs(g.x - curseur.x) + Math.abs(g.y - curseur.y)));
                assert.ok(proche >= 20, `${joueurs} joueur(s), ${gardiens} gardien(s) : un gardien à ${proche} case(s) d’un départ`);
            }
            // Personne ne perd de vie à la première seconde, immobile sur son départ
            const evenements = [];
            for (let k = 0; k < 60; k += 1) evenements.push(...pas(etat, 1 / 60, []));
            assert.ok(!evenements.some((e) => e.type === 'vie-perdue'), `${joueurs} joueur(s), ${gardiens} gardien(s)`);
        }
    }
});

/** Ligne droite du joueur 1 de (15, 19) à (15, 0) : capture des colonnes 1 à 14, qui englobe un gardien posé en (0, 10). */
function captureQuiEnglobeUnGardien(bot) {
    const etat = creerNiveau(niveau({ gardiens: 1 }), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 33, 10);
    etat.niveau.vitesseGardiens = 0.001; // gardien quasi immobile jusqu'à la capture
    etat.gardiens = [{ x: 0, y: 10, dx: 0, dy: 1, avance: 0 }];
    moi(etat).curseur = { x: 15, y: 19 };
    if (bot) etat.joueurs[1].curseur = bot;
    const evenements = [];
    for (let k = 0; k < 60 && !evenements.some((e) => e.type === 'capture'); k += 1) evenements.push(...pas(etat, 0.05, ['haut', null]));
    assert.ok(evenements.some((e) => e.type === 'capture'));
    assert.ok(!evenements.some((e) => e.type === 'vie-perdue'), 'aucune vie perdue');
    return etat;
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

test('gardien englobé par une capture : replacé sur le bord le plus éloigné du mineur qui capture (#334)', () => {
    const etat = captureQuiEnglobeUnGardien();
    const [g] = etat.gardiens;
    assert.ok(estBord(etat.grille, g.x, g.y), `gardien sur un bord (${g.x}, ${g.y})`);
    // Avant : bord le plus proche du gardien, la colonne du tracé, à 10 cases de la fermeture en (15, 0)
    assert.ok(distance(g, moi(etat).curseur) >= 25, `gardien en (${g.x}, ${g.y}), mineur en (${moi(etat).curseur.x}, ${moi(etat).curseur.y})`);
    // Une image plus tard : aucune vie perdue
    assert.ok(!pas(etat, 0.05, [null, null]).some((e) => e.type === 'vie-perdue'));
});

test('gardien englobé : il évite aussi les autres mineurs quand c’est possible', () => {
    const etat = captureQuiEnglobeUnGardien({ x: 39, y: 19 }); // le second mineur dans le coin le plus éloigné
    const [g] = etat.gardiens;
    assert.ok(estBord(etat.grille, g.x, g.y));
    assert.ok(distance(g, etat.joueurs[1].curseur) > DISTANCE_GARDIEN_REPLACE, `gardien en (${g.x}, ${g.y}), trop près du second mineur`);
    assert.ok(distance(g, moi(etat).curseur) >= 20, `gardien en (${g.x}, ${g.y}), trop près du mineur qui capture`);
});

test('niveau de départ d’une partie créée : celui à reprendre, ou le premier si « Recommencer au niveau 1 » (#426)', () => {
    assert.equal(niveauDeDepart(3, 8), 3, 'niveau à reprendre');
    assert.equal(niveauDeDepart(3, 8, true), 1, 'recommencer au niveau 1');
    assert.equal(niveauDeDepart(1, 8), 1);
    assert.equal(niveauDeDepart(9, 8), 1, 'niveau retiré de la configuration');
    assert.equal(niveauDeDepart(undefined, 8), 1, 'premier passage');
});
