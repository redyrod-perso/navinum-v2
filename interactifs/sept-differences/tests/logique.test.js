// Tests de la logique du jeu (modules purs) : `npm test` (node --test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAS, PAS_FIN, actionTouche, decrirePosition, pointDuClic, viseurInitial } from '../src/logique/viseur.js';
import { bilanFin, classement, compteurArcade, formatDuree, pointsJoueur, resultatVerification } from '../src/logique/partie.js';

const scene = { largeur: 1000, hauteur: 600 };

test('un clic donne le point dans les coordonnées de l’image de référence, quel que soit le zoom', () => {
    const rect = { left: 100, top: 50, width: 500, height: 300 };
    assert.deepEqual(pointDuClic(350, 200, rect, scene), { x: 500, y: 300 });
    assert.deepEqual(pointDuClic(100, 50, rect, scene), { x: 0, y: 0 });
    // Bord de l'image (arrondi du navigateur) : point borné à l'image
    assert.deepEqual(pointDuClic(601, 351, rect, scene), { x: 1000, y: 600 });
});

test('le viseur part du centre de l’image', () => {
    assert.deepEqual(viseurInitial(scene), { x: 500, y: 300 });
});

test('les flèches déplacent le viseur, Maj pour un pas fin, Origine le recentre', () => {
    const v = { x: 500, y: 300 };
    assert.deepEqual(actionTouche('ArrowRight', {}, v, scene), { type: 'deplacer', viseur: { x: 500 + PAS * 1000, y: 300 } });
    assert.deepEqual(actionTouche('ArrowLeft', {}, v, scene).viseur, { x: 450, y: 300 });
    assert.deepEqual(actionTouche('ArrowUp', {}, v, scene).viseur, { x: 500, y: 270 });
    assert.deepEqual(actionTouche('ArrowDown', { maj: true }, v, scene).viseur, { x: 500, y: 300 + PAS_FIN * 600 });
    assert.deepEqual(actionTouche('Home', {}, { x: 3, y: 4 }, scene), { type: 'deplacer', viseur: { x: 500, y: 300 } });
});

test('le viseur ne sort jamais de l’image', () => {
    assert.deepEqual(actionTouche('ArrowLeft', {}, { x: 10, y: 0 }, scene).viseur, { x: 0, y: 0 });
    assert.deepEqual(actionTouche('ArrowUp', {}, { x: 10, y: 0 }, scene).viseur, { x: 10, y: 0 });
    assert.deepEqual(actionTouche('ArrowRight', {}, { x: 990, y: 600 }, scene).viseur, { x: 1000, y: 600 });
    assert.deepEqual(actionTouche('ArrowDown', {}, { x: 990, y: 590 }, scene).viseur, { x: 990, y: 600 });
});

test('Entrée ou Espace désignent le point du viseur ; les autres touches restent au navigateur', () => {
    const v = { x: 120, y: 80 };
    assert.deepEqual(actionTouche('Enter', {}, v, scene), { type: 'designer', point: { x: 120, y: 80 } });
    assert.deepEqual(actionTouche(' ', {}, v, scene), { type: 'designer', point: { x: 120, y: 80 } });
    assert.equal(actionTouche('Tab', {}, v, scene), null);
    assert.equal(actionTouche('a', {}, v, scene), null);
});

test('la position du viseur est décrite par sa zone et en pourcentages', () => {
    assert.equal(decrirePosition({ x: 500, y: 300 }, scene), 'Viseur au centre : 50 % de la largeur, 50 % de la hauteur.');
    assert.equal(decrirePosition({ x: 100, y: 60 }, scene), 'Viseur en haut à gauche : 10 % de la largeur, 10 % de la hauteur.');
    assert.equal(decrirePosition({ x: 900, y: 540 }, scene), 'Viseur en bas à droite : 90 % de la largeur, 90 % de la hauteur.');
    assert.equal(decrirePosition({ x: 500, y: 0 }, scene), 'Viseur en haut au centre : 50 % de la largeur, 0 % de la hauteur.');
    assert.equal(decrirePosition({ x: 0, y: 300 }, scene), 'Viseur au milieu à gauche : 0 % de la largeur, 50 % de la hauteur.');
});

test('la réponse du serveur devient un résultat annoncé', () => {
    assert.deepEqual(resultatVerification({ juste: true, deja: false, revele: { libelle: 'Le chapeau' } }),
        { type: 'trouve', annonce: 'Trouvé : Le chapeau.' });
    assert.equal(resultatVerification({ juste: true }).annonce, 'Trouvé : une différence.');
    assert.equal(resultatVerification({ juste: true, deja: true }).type, 'deja');
    assert.equal(resultatVerification({ juste: false }).type, 'rate');
    assert.equal(resultatVerification(null).type, 'rate');
});

test('classement : trouvées d’abord, puis moins de mauvais clics, sans modifier la liste', () => {
    const joueurs = [
        { nom: 'A', score: 2, erreurs: 3 },
        { nom: 'B', score: 3, erreurs: 5 },
        { nom: 'C', score: 2, erreurs: 1 },
    ];
    assert.deepEqual(classement(joueurs).map((j) => j.nom), ['B', 'C', 'A']);
    assert.equal(joueurs[0].nom, 'A');
});

test('durée restante en minutes et secondes', () => {
    assert.equal(formatDuree(61000), '1:01');
    assert.equal(formatDuree(59001), '1:00');
    assert.equal(formatDuree(0), '0:00');
    assert.equal(formatDuree(-500), '0:00');
});

test('compteur arcade (#427) : trouvées, temps et mauvais clics à largeur fixe, phrase pour les lecteurs d’écran', () => {
    assert.deepEqual(compteurArcade({ trouvees: 3, total: 7, restant: 84000, erreurs: 1 }), {
        trouvees: '3/7', temps: '1:24', erreurs: '01', urgent: false,
        libelle: '3 différences trouvées sur 7, temps restant 1:24, 1 mauvais clic',
    });
    assert.equal(compteurArcade({ trouvees: 2, total: 12 }).trouvees, '02/12');
    assert.equal(compteurArcade({ trouvees: 0, total: 7 }).temps, null, 'sans chrono, pas de temps');
    assert.equal(compteurArcade({ trouvees: 0, total: 7, restant: 15000 }).urgent, true);
    assert.equal(compteurArcade({ trouvees: 0, total: 7, restant: 15000, termine: true }).urgent, false);
    assert.equal(compteurArcade({ trouvees: 1, total: 7, erreurs: 0 }).libelle, '1 différence trouvée sur 7, 0 mauvais clic');
});

// Écran de fin (#453)
const epreuve = (o = {}) => ({ total: 7, mode: 'course', resolus: [], fin: 95000, resultat: null, ...o });
const trouve = (n) => Array.from({ length: n }, (_, index) => ({ index }));

test('points de fin : barème des XP, jamais négatifs', () => {
    assert.equal(pointsJoueur({ score: 7, erreurs: 3, indices: 1 }), 70 - 6 - 5);
    assert.equal(pointsJoueur({ score: 0, erreurs: 9, indices: 2 }), 0);
    assert.equal(pointsJoueur(undefined), 0);
});

test('fin en solo : toutes trouvées, points, temps de la partie et annonce', () => {
    const b = bilanFin({ joueurs: [{ nom: 'Léa', moi: true, score: 7, erreurs: 1, indices: 0 }], epreuve: epreuve({ resolus: trouve(7) }), debut: 5000 });
    assert.equal(b.titre, 'Toutes les différences trouvées !');
    assert.equal(b.succes, true);
    assert.equal(b.plusieurs, false);
    assert.equal(b.points, 68);
    assert.equal(b.trouvees, 7);
    assert.equal(b.duree, '1:30');
    assert.equal(b.annonce, 'Toutes les différences trouvées ! 7 différences sur 7, 68 points, en 1:30.');
});

test('fin en solo : chrono écoulé, temps inconnu sans heure de début', () => {
    const b = bilanFin({ joueurs: [{ nom: 'Léa', moi: true, score: 4 }], epreuve: epreuve({ resolus: trouve(4) }) });
    assert.equal(b.titre, 'Temps écoulé : il en restait à trouver…');
    assert.equal(b.succes, false);
    assert.equal(b.duree, null);
    assert.equal(b.annonce, 'Temps écoulé : il en restait à trouver… 4 différences sur 7, 40 points.');
});

test('fin d’une course à plusieurs : gagnant, classement par trouvailles puis mauvais clics, points ajoutés', () => {
    const joueurs = [
        { nom: 'Léa', moi: true, score: 3, erreurs: 0, indices: 0 },
        { nom: 'Tom', score: 4, erreurs: 2, indices: 1 },
        { nom: 'Zoé', score: 3, erreurs: 1, indices: 0 },
    ];
    const perdu = bilanFin({ joueurs, epreuve: epreuve({ resolus: trouve(7) }), debut: 0, gagnant: 'Tom', victoire: false });
    assert.equal(perdu.titre, 'Tom gagne la course');
    assert.equal(perdu.trouvees, 3, 'course à plusieurs : les trouvailles du joueur');
    assert.equal(perdu.annonce, 'Tom gagne la course. 3 différences sur 7, 30 points, en 1:35.');
    assert.equal(perdu.succes, false);
    assert.deepEqual(perdu.classement.map((j) => [j.nom, j.points]), [['Tom', 31], ['Léa', 30], ['Zoé', 28]]);
    assert.equal(joueurs[0].nom, 'Léa', 'la liste reçue n’est pas modifiée');
    assert.equal(bilanFin({ joueurs, epreuve: epreuve(), gagnant: 'Léa', victoire: true }).titre, 'Vous avez gagné la course !');
    assert.equal(bilanFin({ joueurs, epreuve: epreuve() }).titre, 'Égalité !');
});

test('fin en coopératif : réussite commune ou temps écoulé', () => {
    const joueurs = [{ nom: 'Léa', moi: true, score: 4 }, { nom: 'Tom', score: 3 }];
    const gagne = bilanFin({ joueurs, epreuve: epreuve({ mode: 'cooperatif', resultat: 'gagne', resolus: trouve(7) }) });
    assert.equal(gagne.titre, 'Toutes les différences trouvées ensemble !');
    assert.equal(gagne.succes, true);
    const perdu = bilanFin({ joueurs, epreuve: epreuve({ mode: 'cooperatif', resultat: 'perdu', resolus: trouve(5) }) });
    assert.equal(perdu.succes, false);
    assert.equal(perdu.trouvees, 5);
});
