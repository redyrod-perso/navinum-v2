// Instantané de reprise (#394) : un joueur revenu en cours de manche reçoit la grille, les totaux et les ennemis par
// l'état partagé (16 Ko côté serveur, 12 000 caractères au plus côté jeu), même pour la grille la plus morcelée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliserNiveau } from '../src/logique/niveaux.js';
import { CAPTURE, VOILE } from '../src/logique/grille.js';
import { creerNiveau, HAUTEUR, JOUEURS_MAX, LARGEUR } from '../src/logique/moteur.js';
import {
    TAILLE_INSTANTANE_MAX as MAX, appliquerInstantane, etatDesEnnemis, instantane, instantaneAEcrire, lireInstantane,
} from '../src/logique/reseau.js';

/** Manche pleine : 6 joueurs, 8 rôdeurs, 6 gardiens, 8 objets, sur la grille du jeu (160 × 100). */
function manchePleine() {
    const etat = creerNiveau(normaliserNiveau({ objectif: 99, rodeurs: 8, gardiens: 6, rodeursAPlusieurs: 8, gardiensAPlusieurs: 6, bonus: true }), { joueurs: JOUEURS_MAX, graine: 3 });
    assert.equal(etat.rodeurs.length, 8);
    assert.equal(etat.gardiens.length, 6);
    for (let k = 0; k < 8; k += 1) etat.objets.push({ type: 'bouclier', x: 10 + k * 15, y: 50, restant: 7.3 });
    etat.joueurs.forEach((j, k) => Object.assign(j, { surface: 1234 + k, score: 123456 + k, scoreDepart: 23456 }));
    return etat;
}

/** Grille au pire cas : chaque case intérieure alterne voile et les 6 joueurs (aucune plage de plus d'une case). */
function damier(etat) {
    const { grille } = etat;
    for (let y = 1; y < grille.hauteur - 1; y += 1) {
        for (let x = 1; x < grille.largeur - 1; x += 1) {
            const i = y * grille.largeur + x;
            const v = (x + 2 * y) % (JOUEURS_MAX + 1);
            grille.cases[i] = v ? CAPTURE : VOILE;
            grille.proprietaires[i] = v ? v - 1 : 0;
        }
    }
    return etat;
}

/** Ce qu'écrit le joueur qui répond (src/partie/reseau.js `envoyerInstantane`). */
const photoDe = (etat) => ({ m: 7, t: 1765450000000, ...instantane(etat, {}), e: etatDesEnnemis(etat) });

const grilleDe = (etat) => Array.from(etat.grille.cases, (c, i) => (c === CAPTURE ? etat.grille.proprietaires[i] + 1 : 0));

test('instantané au pire cas (damier sur toute la grille, 6 joueurs, ennemis et objets) : sous 12 000 caractères, grille rendue à l’identique', () => {
    const a = damier(manchePleine());
    assert.equal(a.grille.largeur * a.grille.hauteur, LARGEUR * HAUTEUR);
    const photo = JSON.parse(JSON.stringify(photoDe(a)));
    const taille = JSON.stringify(photo).length;
    assert.ok(taille < MAX, `instantané de ${taille} caractères`);
    assert.ok(typeof photo.b === 'string' && !photo.g, 'grille compacte (3 bits par case) : les plages seraient plus longues');

    const b = creerNiveau(normaliserNiveau({ objectif: 99, rodeurs: 8, gardiens: 6 }), { joueurs: JOUEURS_MAX, graine: 9 });
    assert.equal(appliquerInstantane(b, photo), true);
    assert.deepEqual(grilleDe(b), grilleDe(a));
    // Grille construite à la main : les captures se comptent (cases dévoilées hors du cadre)
    const bords = 2 * (LARGEUR + HAUTEUR) - 4;
    assert.equal(b.grille.captures, grilleDe(a).filter(Boolean).length - bords);
    assert.deepEqual(b.joueurs.map((j) => [j.surface, j.score]), a.joueurs.map((j) => [j.surface, j.score]));
});

test('grandes zones : les plages restent plus courtes que la grille compacte', () => {
    const a = manchePleine();
    const { grille } = a;
    // Deux grands rectangles au joueur 1 et au joueur 4
    for (let y = 1; y < 40; y += 1) for (let x = 1; x < 70; x += 1) grille.cases[y * grille.largeur + x] = CAPTURE;
    for (let y = 60; y < 99; y += 1) for (let x = 90; x < 159; x += 1) {
        grille.cases[y * grille.largeur + x] = CAPTURE;
        grille.proprietaires[y * grille.largeur + x] = 3;
    }
    const photo = JSON.parse(JSON.stringify(photoDe(a)));
    assert.ok(Array.isArray(photo.g) && !photo.b);
    assert.ok(JSON.stringify(photo).length < 2500, `${JSON.stringify(photo).length} caractères`);
    const b = creerNiveau(normaliserNiveau({ objectif: 99 }), { joueurs: JOUEURS_MAX, graine: 9 });
    assert.equal(appliquerInstantane(b, photo), true);
    assert.deepEqual(grilleDe(b), grilleDe(a));
});

test('instantané abîmé ou d’une autre grille : refusé, la grille reste intacte', () => {
    const a = damier(manchePleine());
    const { b: code, j } = instantane(a, {});
    const b = creerNiveau(normaliserNiveau({ objectif: 99 }), { joueurs: JOUEURS_MAX, graine: 9 });
    const avant = grilleDe(b);
    const septs = btoa(String.fromCharCode(...new Uint8Array(6000).fill(0xff))); // valeur 7 : aucun joueur
    for (const mauvais of [{ b: code.slice(0, -8), j }, { b: '%%%', j }, { b: septs, j }, { g: [1, 5], j }, { g: [9, 16000], j }, {}]) {
        assert.equal(appliquerInstantane(b, mauvais), false, JSON.stringify(mauvais).slice(0, 40));
    }
    assert.deepEqual(grilleDe(b), avant);
    const petite = creerNiveau(normaliserNiveau({ objectif: 99 }), { joueurs: 2, largeur: 40, hauteur: 24 });
    assert.equal(appliquerInstantane(petite, { b: code, j }), false, 'grille d’une autre taille');
});

test('instantané trop gros malgré tout : seul « trop » est écrit, le joueur revenu attend la manche suivante', () => {
    const photo = photoDe(damier(manchePleine()));
    assert.equal(instantaneAEcrire(photo), photo, 'sous la limite : écrit tel quel');
    const enorme = { ...photo, x: 'x'.repeat(MAX) };
    assert.deepEqual(instantaneAEcrire(enorme), { m: 7, t: photo.t, trop: 1 });

    const attente = { apres: photo.t - 1000, manche: false };
    assert.equal(lireInstantane(photo, attente, 7), 'appliquer');
    assert.equal(lireInstantane({ m: 7, t: photo.t, trop: 1 }, attente, 7), 'manche-suivante');
    // Pas attendu, autre manche, plus ancien que la demande, déjà en attente de la manche suivante, abîmé
    assert.equal(lireInstantane(photo, null, 7), 'ignorer');
    assert.equal(lireInstantane(photo, attente, 8), 'ignorer');
    assert.equal(lireInstantane(photo, { ...attente, apres: photo.t + 1 }, 7), 'ignorer');
    assert.equal(lireInstantane(photo, { ...attente, manche: true }, 7), 'ignorer');
    assert.equal(lireInstantane('x', attente, 7), 'ignorer');
});
