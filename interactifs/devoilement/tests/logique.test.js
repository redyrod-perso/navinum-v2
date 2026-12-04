// Tests de la logique du jeu (modules purs), sur des grilles réduites : `npm test` (node --test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAPTURE, TRACE, VOILE, creerGrille, estBord, fermerTrace, indice, pourcentage } from '../src/logique/grille.js';
import { bonusFin, multiplicateur, pointsCapture, POINTS_ELIMINATION } from '../src/logique/score.js';
import { normaliserNiveau, normaliserNiveaux, imageDuNiveau } from '../src/logique/niveaux.js';
import { DUREES, PORTEE_OBJET, creerNiveau, pas, pourcentageDevoile, recalerCurseur, separerGardiens } from '../src/logique/moteur.js';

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
    const depart = { ...etat.curseur };
    pas(etat, 0.1, 'gauche');
    pas(etat, 0.1, 'gauche');
    assert.ok(etat.curseur.x < depart.x - 2, 'il a avancé sur le cadre');
    const x = etat.curseur.x;
    pas(etat, 0.1, null);
    assert.equal(etat.curseur.x, x, 'relâché : il s’arrête');
});

test('fermer une zone au clavier : tracé, capture et points', () => {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 35, 3);
    etat.curseur = { x: 5, y: 19 };
    const evenements = [];
    for (let k = 0; k < 30 && !evenements.some((e) => e.type === 'capture'); k += 1) evenements.push(...pas(etat, 0.05, 'haut'));
    const capture = evenements.find((e) => e.type === 'capture');
    assert.ok(capture, 'la ligne a rejoint le cadre du haut');
    // Colonne 5 tracée (18 cases) + colonnes 1 à 4 (4 × 18) capturées
    assert.equal(capture.taille, 18 * 5);
    assert.equal(etat.score, capture.points);
    assert.ok(pourcentageDevoile(etat) > 0);
    assert.equal(etat.trace.length, 0);
});

test('la mèche rattrape un curseur arrêté dans le voile : vie perdue, tracé effacé', () => {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 35, 3);
    etat.curseur = { x: 10, y: 19 };
    pas(etat, 0.1, 'haut');
    pas(etat, 0.1, 'haut');
    assert.ok(etat.trace.length > 0);
    const evenements = [];
    for (let k = 0; k < 40 && !evenements.some((e) => e.type === 'vie-perdue'); k += 1) evenements.push(...pas(etat, 0.1, null));
    const perte = evenements.find((e) => e.type === 'vie-perdue');
    assert.equal(perte?.cause, 'meche');
    assert.equal(etat.vies, 2);
    assert.deepEqual(etat.curseur, { x: 10, y: 19 }, 'retour au point de départ du tracé');
    assert.equal(etat.grille.cases.filter((c) => c === TRACE).length, 0);
});

test('la mèche attend un peu, et ne brûle pas tant que le curseur avance', () => {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 30 });
    sansDanger(etat, 35, 3);
    etat.curseur = { x: 10, y: 29 };
    pas(etat, 0.1, 'haut');
    pas(etat, DUREES.attenteMeche / 2, null);
    assert.equal(etat.meche, null, 'pas encore allumée');
    for (let k = 0; k < 5; k += 1) pas(etat, 0.05, 'haut');
    assert.equal(etat.meche, null);
});

test('un rôdeur qui touche le tracé coûte une vie ; plus de vies : partie perdue', () => {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 20, vies: 1 });
    etat.curseur = { x: 10, y: 19 };
    pas(etat, 0.1, 'haut'); // tracé (10,18) (10,17)
    etat.rodeurs = [{ x: 10.5, y: 17.5, angle: 0 }];
    const evenements = pas(etat, 0.01, 'haut');
    assert.ok(evenements.some((e) => e.type === 'vie-perdue' && e.cause === 'rodeur'));
    assert.ok(evenements.some((e) => e.type === 'perdu' && e.cause === 'vies'));
    assert.equal(etat.fini, 'perdu');
});

test('le bouclier absorbe le prochain contact', () => {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 20 });
    etat.effets.bouclier = true;
    etat.curseur = { x: 10, y: 19 };
    pas(etat, 0.1, 'haut');
    etat.rodeurs = [{ x: 10.5, y: 18.5, angle: 0 }];
    const evenements = pas(etat, 0.01, null);
    assert.ok(evenements.some((e) => e.type === 'bouclier'));
    assert.equal(etat.vies, 3);
    assert.equal(etat.effets.bouclier, false);
});

test('un gardien qui touche le curseur sur un bord coûte une vie', () => {
    const etat = creerNiveau(niveau({ gardiens: 1 }), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 35, 5);
    etat.gardiens[0] = { x: 21, y: 19, dx: -1, dy: 0, avance: 0 };
    const evenements = pas(etat, 0.01, null);
    assert.ok(evenements.some((e) => e.type === 'vie-perdue' && e.cause === 'gardien'));
});

test('le traqueur suit le tracé dès son début', () => {
    const etat = creerNiveau(niveau({ traqueur: true }), { largeur: 40, hauteur: 60 });
    sansDanger(etat, 35, 3);
    etat.curseur = { x: 10, y: 59 };
    pas(etat, 0.1, 'haut');
    assert.equal(etat.traqueur !== null, true);
    const avant = etat.traqueur;
    pas(etat, 0.1, 'haut');
    assert.ok(etat.traqueur > avant, 'il avance même quand le curseur bouge');
});

test('objectif atteint : niveau gagné avec son bonus', () => {
    const etat = creerNiveau(niveau({ objectif: 20 }), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 35, 3);
    etat.curseur = { x: 10, y: 19 };
    const evenements = [];
    for (let k = 0; k < 40 && !etat.fini; k += 1) evenements.push(...pas(etat, 0.05, 'haut'));
    const gagne = evenements.find((e) => e.type === 'gagne');
    assert.ok(gagne);
    assert.equal(etat.fini, 'gagne');
    assert.ok(gagne.bonus > 0, 'au-delà de l’objectif');
});

test('niveau chronométré : temps écoulé, partie perdue', () => {
    const etat = creerNiveau(niveau({ duree: 1 }), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 35, 3);
    const evenements = [];
    for (let k = 0; k < 15; k += 1) evenements.push(...pas(etat, 0.1, null));
    assert.ok(evenements.some((e) => e.type === 'perdu' && e.cause === 'temps'));
});

test('un objet entouré est pris (vie en plus, cinq au plus)', () => {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 35, 3);
    etat.objets = [{ type: 'vie', x: 3, y: 10, restant: 10 }];
    etat.curseur = { x: 6, y: 19 };
    const evenements = [];
    for (let k = 0; k < 30 && !evenements.some((e) => e.type === 'capture'); k += 1) evenements.push(...pas(etat, 0.05, 'haut'));
    assert.ok(evenements.some((e) => e.type === 'objet' && e.objet === 'vie'));
    assert.equal(etat.vies, 4);
    assert.equal(etat.objets.length, 0);
});

test('un objet touché par le curseur est pris au passage (bonus comme piège)', () => {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 35, 3);
    etat.objets = [{ type: 'gel', x: 20, y: 12, restant: 10 }, { type: 'ralenti', x: 30, y: 15, restant: 10 }];
    etat.curseur = { x: 20, y: 19 };
    const evenements = [];
    // Monte tout droit vers le gel : pris dès qu'il est à portée, sans rien entourer
    for (let k = 0; k < 40 && !evenements.some((e) => e.type === 'objet'); k += 1) evenements.push(...pas(etat, 0.05, 'haut'));
    assert.ok(evenements.some((e) => e.type === 'objet' && e.objet === 'gel'), 'gel pris au contact');
    assert.ok(etat.curseur.y - 12 <= Math.ceil(PORTEE_OBJET), 'pris à portée, pas après l’avoir dépassé');
    assert.ok(etat.effets.gel > 0, 'ennemis gelés');
    assert.ok(!evenements.some((e) => e.type === 'capture'), 'sans fermer de zone');
    assert.deepEqual(etat.objets.map((o) => o.type), ['ralenti'], 'l’autre objet, loin, reste');
});

test('une ligne droite d’un bord à l’autre dévoile le côté sans rôdeur', () => {
    const etat = creerNiveau(niveau(), { largeur: 40, hauteur: 20 });
    sansDanger(etat, 33, 10); // rôdeur à droite
    etat.curseur = { x: 15, y: 19 }; // départ en bas, comme au début d'un niveau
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
    etat.curseur = { x: 15, y: 19 }; // tracé en x = 15 : gauche 14 colonnes, droite 24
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
        return JSON.stringify({ r: etat.rodeurs, g: etat.gardiens, c: etat.curseur, s: etat.score });
    };
    assert.equal(jouer(), jouer());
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
        etat.vies = 99;
        const tirage = hasard(g * 31);
        let direction = 'haut';
        for (let k = 0; k < 1500 && !etat.fini; k += 1) {
            if (tirage() < 0.06) direction = DIRS[Math.floor(tirage() * DIRS.length)];
            pas(etat, 0.05, direction);
            const { x, y } = etat.curseur;
            if (etat.trace.length === 0 && !estBord(etat.grille, x, y)) horsBord += 1;
        }
    }
    assert.equal(horsBord, 0);
});

test('recalerCurseur : une case entourée de zones dévoilées renvoie le curseur au bord le plus proche', () => {
    const etat = creerNiveau(niveau(), { largeur: 20, hauteur: 12 });
    const g = etat.grille;
    // Tout dévoilé sauf une bande voilée à droite : la case (5, 5) n'est plus un bord
    for (let y = 1; y < 11; y += 1) for (let x = 1; x < 15; x += 1) g.cases[indice(g, x, y)] = CAPTURE;
    etat.curseur = { x: 5, y: 5 };
    assert.equal(estBord(g, 5, 5), false);
    recalerCurseur(etat);
    assert.ok(estBord(g, etat.curseur.x, etat.curseur.y), `curseur en ${etat.curseur.x},${etat.curseur.y}`);
    assert.equal(etat.curseur.x, 14, 'bord le plus proche : la limite du voile');
});
