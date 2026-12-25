// Partie en réseau (#335, partie 1/2) : rythme des signaux, chemin suivi par un mineur distant, ennemis de l'hôte et
// reprise, horloge. Deux moteurs jouent la même manche, comme deux appareils.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliserNiveau } from '../src/logique/niveaux.js';
import { creerNiveau, pas, replacerDistant } from '../src/logique/moteur.js';
import {
    BLOCAGE_MAX, DECOMPTE, RATTRAPAGE_MAX, RETARD_NORMAL, abandonnerAttentes, avancerManche, aEnvoyer, annonceDeFin, annonceDeManche, attendreAnnonce, appliquerEnnemis, creerEmetteur, creerSuiveur, devenirHote, ecrireFinDeManche, ennemisRecus, estHote,
    etatDesEnnemis, finPrete, graineCommune, noter, numeroDeDepart, peutCommencerMaintenant, rattrapage, recevoir, suivre, tempsRestant,
} from '../src/logique/reseau.js';

const DT = 1 / 60;
const niveau = (reglages = {}) => normaliserNiveau({ objectif: 99, rodeurs: 1, gardiens: 0, bonus: false, ...reglages });

/** Deux appareils : A (le joueur 0 y joue) et B (le joueur 0 y est distant). Ennemis loin et presque immobiles. */
function deuxAppareils(reglages = {}) {
    const options = { joueurs: 2, graine: 7, largeur: 40, hauteur: 24 };
    const [a, b] = [creerNiveau(niveau(reglages), options), creerNiveau(niveau(reglages), options)];
    for (const etat of [a, b]) {
        etat.rodeurs = [{ x: 35, y: 20, angle: 0 }];
        etat.niveau.vitesse = 0.01;
    }
    b.joueurs[0].distant = true;
    b.suivi = true;
    return { a, b };
}

/**
 * Joue `script` ([direction, secondes]…) avec le joueur 0 de A ; ses signaux arrivent sur B après `latence` s.
 * Rend les signaux envoyés.
 */
function jouer({ a, b }, script, { latence = 0.12, apres = 2, intervalle = 250 } = {}) {
    const em = creerEmetteur(intervalle);
    const suiveur = creerSuiveur();
    const enRoute = [];
    const envoyes = [];
    let t = 0;
    const etapes = [...script, [null, apres]];
    for (const [direction, duree] of etapes) {
        for (let k = 0; k < Math.round(duree / DT); k += 1) {
            t += DT;
            pas(a, DT, [direction, null]);
            noter(em, a.joueurs[0].curseur, direction);
            const donnees = aEnvoyer(em, t * 1000);
            if (donnees) {
                envoyes.push({ t, donnees: JSON.parse(JSON.stringify(donnees)) });
                enRoute.push({ arrivee: t + latence, donnees });
            }
            while (enRoute.length && enRoute[0].arrivee <= t) recevoir(suiveur, enRoute.shift().donnees);
            const j = b.joueurs[0];
            const r = suivre(suiveur, j.curseur, DT);
            if (r.saut) {
                replacerDistant(b, j, r.saut);
                pas(b, DT, [null, null]);
            } else {
                j.rattrapage = r.rattrapage;
                pas(b, DT, [r.direction, null]);
            }
        }
    }
    return envoyes;
}

/** Un tracé fermé : longe le bord, descend dans le voile, tourne deux fois et remonte au bord. */
const RECTANGLE = [['gauche', 0.3], ['bas', 0.5], ['gauche', 0.4], ['haut', 0.6]];

test('un mineur distant suit le même chemin : même position, même tracé fermé, mêmes surfaces', () => {
    const appareils = deuxAppareils();
    jouer(appareils, RECTANGLE);
    const { a, b } = appareils;
    assert.ok(a.joueurs[0].surface > 20, `une zone est capturée sur A (${a.joueurs[0].surface} cases)`);
    assert.deepEqual(b.joueurs[0].curseur, a.joueurs[0].curseur);
    assert.equal(b.joueurs[0].surface, a.joueurs[0].surface);
    assert.deepEqual([...b.grille.proprietaires], [...a.grille.proprietaires]);
    assert.deepEqual([...b.grille.cases], [...a.grille.cases]);
});

test('même résultat avec une latence variable et un intervalle plus long (coins regroupés dans un signal)', () => {
    const appareils = deuxAppareils();
    const zigzag = [['gauche', 0.2], ['bas', 0.15], ['gauche', 0.1], ['bas', 0.15], ['gauche', 0.1], ['bas', 0.2], ['droite', 0.9], ['haut', 0.7]];
    const envoyes = jouer(appareils, zigzag, { latence: 0.4, intervalle: 600 });
    const { a, b } = appareils;
    assert.ok(envoyes.some(({ donnees }) => donnees.p.length >= 3), 'plusieurs coins partent dans le même signal');
    assert.ok(a.joueurs[0].surface > 20);
    assert.deepEqual(b.joueurs[0].curseur, a.joueurs[0].curseur);
    assert.deepEqual([...b.grille.proprietaires], [...a.grille.proprietaires]);
});

test('rythme : au plus un signal par intervalle, rien quand le mineur est immobile', () => {
    const appareils = deuxAppareils();
    const directions = ['gauche', 'bas', 'droite', 'haut'];
    const script = Array.from({ length: 40 }, (_, k) => [directions[(k * 7) % 4], 0.25]); // 10 s, virages fréquents
    const envoyes = jouer(appareils, script, { apres: 3 });
    const pendant = envoyes.filter(({ t }) => t <= 10 + 1e-9);
    assert.ok(pendant.length <= 10 * 4 + 1, `${pendant.length} signaux en 10 s`);
    for (let k = 1; k < envoyes.length; k += 1) assert.ok(envoyes[k].t - envoyes[k - 1].t >= 0.25 - 1e-9);
    // Les 3 dernières secondes, immobile : au plus le signal qui porte le dernier point
    assert.ok(envoyes.filter(({ t }) => t > 10.3).length <= 1);
    assert.ok(envoyes.every(({ donnees }) => JSON.stringify(donnees).length < 200), 'signaux courts');
});

test('appareil lent : plusieurs cases par image ne font pas un saut (le tracé reste chez les autres)', () => {
    const appareils = deuxAppareils();
    const { a, b } = appareils;
    const em = creerEmetteur(250);
    const s = creerSuiveur();
    let t = 0;
    // 10 images par seconde chez A : le mineur avance de 2 cases par image
    for (const [direction, secondes] of [['gauche', 0.3], ['bas', 0.6], ['gauche', 0.4], ['haut', 0.8], [null, 1]]) {
        for (let k = 0; k < Math.round(secondes * 10); k += 1) {
            t += 0.1;
            for (let m = 0; m < 6; m += 1) pas(a, 1 / 60, [direction, null]);
            noter(em, a.joueurs[0].curseur, direction, a.joueurs[0].vies);
            const d = aEnvoyer(em, t * 1000);
            if (d) recevoir(s, JSON.parse(JSON.stringify(d)));
            for (let m = 0; m < 6; m += 1) {
                const r = suivre(s, b.joueurs[0].curseur, 1 / 60);
                assert.ok(!r.saut, `aucun saut (${JSON.stringify(b.joueurs[0].curseur)})`);
                b.joueurs[0].rattrapage = r.rattrapage;
                pas(b, 1 / 60, [r.direction, null]);
            }
        }
    }
    for (let m = 0; m < 120; m += 1) {
        const r = suivre(s, b.joueurs[0].curseur, 1 / 60);
        b.joueurs[0].rattrapage = r.rattrapage;
        pas(b, 1 / 60, [r.direction, null]);
    }
    assert.ok(a.joueurs[0].surface > 20);
    assert.equal(b.joueurs[0].surface, a.joueurs[0].surface);
    assert.deepEqual([...b.grille.proprietaires], [...a.grille.proprietaires]);
});

test('les points reçus en double ou dans le désordre (coupure rejouée) sont ignorés', () => {
    const s = creerSuiveur();
    assert.equal(recevoir(s, { n: 1, p: [[4, 0]] }), true);
    assert.equal(recevoir(s, { n: 2, p: [[5, 0]] }), true);
    assert.equal(recevoir(s, { n: 1, p: [[9, 9]] }), false);
    assert.equal(recevoir(s, { n: 2, p: [[9, 9]] }), false);
    assert.equal(recevoir(s, { n: 3, p: [[-1, 0], ['x', 2], [6, 0]] }), true);
    assert.deepEqual(s.chemin, [[4, 0], [5, 0], [6, 0]]);
    assert.equal(recevoir(s, null), false);
});

test('signaux manqués (arrivée en cours de manche) : saut jusqu\'au premier point reçu, pas de tracé inventé', () => {
    const s = creerSuiveur({ rejoint: true });
    recevoir(s, { n: 7, p: [[30, 12], [30, 14]] });
    assert.deepEqual(suivre(s, { x: 80, y: 0 }).saut, { x: 30, y: 12 });
    assert.equal(suivre(s, { x: 30, y: 12 }).direction, 'bas');
    recevoir(s, { n: 8, p: [[30, 16]] });
    assert.equal(s.chemin[s.chemin.length - 1].length, 2, 'à la suite : pas de saut');
    // Rechargement de l'autre appareil : ses signaux repartent plus haut (temps écoulé dans la manche) → saut
    recevoir(s, { n: 300, p: [[0, 40]] });
    assert.equal(s.chemin[s.chemin.length - 1][2], 1);
    // Au départ de la manche, le premier numéro (temps écoulé) n'est pas un manque
    const neuf = creerSuiveur();
    recevoir(neuf, { n: numeroDeDepart(1000, 3500), p: [[80, 10]] });
    assert.equal(neuf.chemin[0].length, 2);
    assert.equal(numeroDeDepart(1000, 3500), 25);
});

test('rattrapage : vitesse normale avec un petit retard, plus vite au-delà, plafonnée', () => {
    assert.equal(rattrapage(0), 1);
    assert.equal(rattrapage(RETARD_NORMAL), 1);
    assert.ok(rattrapage(RETARD_NORMAL * 1.5) > 1);
    assert.equal(rattrapage(1000), RATTRAPAGE_MAX);
    const s = creerSuiveur();
    recevoir(s, { n: 1, p: [[20, 0], [20, 30]] });
    const r = suivre(s, { x: 10, y: 0 });
    assert.equal(r.direction, 'droite');
    assert.equal(r.rattrapage, RATTRAPAGE_MAX); // 40 cases de retard
});

test('saut (vie perdue sur son appareil) : le mineur distant est replacé et son tracé effacé', () => {
    const appareils = deuxAppareils();
    const { a, b } = appareils;
    // A entre dans le voile puis perd une vie : retour au départ de son tracé
    const em = creerEmetteur(250);
    const s = creerSuiveur();
    let t = 0;
    const etape = (direction, secondes, avant = () => {}) => {
        for (let k = 0; k < Math.round(secondes / DT); k += 1) {
            t += DT;
            avant();
            pas(a, DT, [direction, null]);
            noter(em, a.joueurs[0].curseur, direction, a.joueurs[0].vies);
            const d = aEnvoyer(em, t * 1000);
            if (d) recevoir(s, JSON.parse(JSON.stringify(d)));
            const r = suivre(s, b.joueurs[0].curseur, DT);
            if (r.saut) replacerDistant(b, b.joueurs[0], r.saut, s.vies);
            else {
                b.joueurs[0].rattrapage = r.rattrapage;
                pas(b, DT, [r.direction, null]);
            }
        }
    };
    etape('bas', 0.5);
    assert.ok(b.joueurs[0].trace.length > 3, 'B voit le tracé');
    const vies = a.joueurs[0].vies;
    a.rodeurs = [{ ...a.joueurs[0].curseur, angle: 0 }]; // un rôdeur sur le mineur, sur A seulement
    etape(null, 0.6);
    assert.equal(a.joueurs[0].vies, vies - 1);
    assert.equal(a.joueurs[0].trace.length, 0);
    assert.deepEqual(b.joueurs[0].curseur, a.joueurs[0].curseur);
    assert.equal(b.joueurs[0].trace.length, 0, 'tracé effacé sur B');
    assert.equal(b.joueurs[0].vies, vies - 1);
    assert.equal(b.joueurs[0].viesPerdues, 1);
});

test('mineur distant : ni ennemi, ni mèche d\'arrêt ne lui coûtent une vie sur un autre appareil', () => {
    const { b } = deuxAppareils();
    const j = b.joueurs[0];
    const s = creerSuiveur();
    recevoir(s, { n: 1, p: [[j.curseur.x, j.curseur.y + 4]] });
    for (let k = 0; k < 20; k += 1) pas(b, DT, [suivre(s, j.curseur, DT).direction, null]);
    assert.ok(j.trace.length > 0);
    b.rodeurs = [{ ...j.curseur, angle: 0 }];
    for (let k = 0; k < 180; k += 1) pas(b, DT, [null, null]); // 3 s arrêté dans le voile
    assert.equal(j.vies, 3);
    assert.ok(j.trace.length > 0);
});

test('bloqué (grilles un peu différentes), le mineur distant est replacé sur son point', () => {
    const s = creerSuiveur();
    recevoir(s, { n: 1, p: [[12, 0]] });
    const curseur = { x: 10, y: 0 };
    let r = suivre(s, curseur, 0);
    for (let t = 0; t <= BLOCAGE_MAX + DT && !r.saut; t += DT) r = suivre(s, curseur, DT);
    assert.deepEqual(r.saut, { x: 12, y: 0 });
});

test('ennemis : l\'état de l\'hôte, compact, replace ceux des autres appareils', () => {
    const options = { joueurs: 4, graine: 3 };
    const reglages = { rodeurs: 12, gardiens: 8, rodeursAPlusieurs: 12, gardiensAPlusieurs: 8, bonus: true, pieges: true };
    const hote = creerNiveau(normaliserNiveau({ objectif: 99, ...reglages }), options);
    const autre = creerNiveau(normaliserNiveau({ objectif: 99, ...reglages }), { ...options, graine: 99 });
    autre.suivi = true;
    for (let k = 0; k < 60 * 20; k += 1) {
        pas(hote, DT, []);
        pas(autre, DT, []);
        if (k % 30 === 0) appliquerEnnemis(autre, JSON.parse(JSON.stringify(etatDesEnnemis(hote))));
    }
    const e = etatDesEnnemis(hote);
    appliquerEnnemis(autre, JSON.parse(JSON.stringify(e)));
    assert.deepEqual(etatDesEnnemis(autre), e);
    assert.ok(hote.objets.length > 0, 'l\'hôte fait apparaître des objets');
    assert.equal(autre.objets.length, hote.objets.length);
    // Le plus gros état possible (12 rôdeurs, 8 gardiens, 2 objets) tient dans un signal avec quelques points
    assert.ok(JSON.stringify({ n: 999, p: [[159, 99], [159, 0], [0, 0]], e }).length < 512, `${JSON.stringify(e).length} octets`);
});

test('entre deux états de l\'hôte, les autres appareils avancent les ennemis pareil (sans hasard, sans objet)', () => {
    const reglages = normaliserNiveau({ objectif: 99, rodeurs: 5, gardiens: 4, bonus: true, pieges: true });
    const [b, c] = [creerNiveau(reglages, { joueurs: 3, graine: 1 }), creerNiveau(reglages, { joueurs: 3, graine: 2 })];
    const hote = creerNiveau(reglages, { joueurs: 3, graine: 5 });
    for (let k = 0; k < 60; k += 1) pas(hote, DT, []);
    for (const etat of [b, c]) {
        etat.suivi = true;
        appliquerEnnemis(etat, etatDesEnnemis(hote), 0.1);
    }
    for (let k = 0; k < 60 * 20; k += 1) {
        pas(b, DT, []);
        pas(c, DT, []);
    }
    assert.deepEqual(etatDesEnnemis(b), etatDesEnnemis(c));
    assert.equal(b.objets.length, 0, 'aucun objet sans l\'hôte');
});

test('reprise : l\'hôte part, le suivant simule les ennemis à partir du dernier état reçu', () => {
    const reglages = normaliserNiveau({ objectif: 99, rodeurs: 4, gardiens: 3, bonus: true, pieges: false });
    const hote = creerNiveau(reglages, { joueurs: 2, graine: 11 });
    const suivant = creerNiveau(reglages, { joueurs: 2, graine: 12 });
    devenirHote(suivant, false);
    for (let k = 0; k < 60 * 3; k += 1) pas(hote, DT, []);
    const dernier = JSON.parse(JSON.stringify(etatDesEnnemis(hote)));
    appliquerEnnemis(suivant, dernier);
    // L'hôte part : plus rien n'arrive ; le suivant devient l'hôte
    devenirHote(suivant, true);
    assert.equal(suivant.suivi, false);
    assert.deepEqual(etatDesEnnemis(suivant).r, dernier.r, 'il part du dernier état reçu');
    for (let k = 0; k < 60 * 30; k += 1) pas(suivant, DT, []);
    assert.notDeepEqual(etatDesEnnemis(suivant).r, dernier.r, 'ses ennemis avancent');
    assert.ok(suivant.objets.length > 0 || suivant.prochainObjet < 15, 'il fait apparaître les objets');
    assert.equal(suivant.rodeurs.length, dernier.r.length);
});

test('horloge : temps restant d\'une manche en heure du serveur ; graine commune', () => {
    assert.equal(tempsRestant(90, 1000, 1000), 90);
    assert.equal(tempsRestant(90, 1000, 31000), 60);
    assert.equal(tempsRestant(90, 1000, 500), 90, 'avant le départ : la durée entière');
    assert.equal(tempsRestant(90, 1000, 200000), 0);
    assert.equal(tempsRestant(0, 1000, 5000), null);
    assert.equal(graineCommune('K7P2QX', 2), graineCommune('K7P2QX', 2));
    assert.notEqual(graineCommune('K7P2QX', 2), graineCommune('K7P2QX', 3));
});

test('vies : une vie gagnée ou perdue sans bouger part dans l\'ordre du chemin', () => {
    const em = creerEmetteur(250);
    noter(em, { x: 5, y: 0 }, null, 3);
    noter(em, { x: 6, y: 0 }, 'droite', 3);
    noter(em, { x: 7, y: 0 }, 'droite', 4); // bonus « vie » pris en marchant
    noter(em, { x: 7, y: 0 }, null, 3); // gardien : vie perdue sur le bord, sans saut de position
    const d = aEnvoyer(em, 1000);
    const s = creerSuiveur();
    recevoir(s, JSON.parse(JSON.stringify(d)));
    const curseur = { x: 5, y: 0 };
    let r = suivre(s, curseur, DT);
    assert.equal(r.direction, 'droite');
    curseur.x = 6;
    suivre(s, curseur, DT);
    assert.equal(s.vies, null, 'pas encore au point de la vie gagnée');
    curseur.x = 7;
    r = suivre(s, curseur, DT);
    assert.deepEqual(r.saut, { x: 7, y: 0 }, 'vie perdue : saut sur place (le tracé éventuel est effacé)');
    assert.equal(s.vies, 3, 'la vie gagnée puis la vie perdue, dans l\'ordre');
    assert.deepEqual(s.chemin, [[7, 0]]);
});

test('fin annoncée par l\'hôte : attendre que ses derniers chemins soient joués (1,5 s au plus)', () => {
    const vide = creerSuiveur();
    const enRoute = creerSuiveur();
    recevoir(enRoute, { n: 1, p: [[3, 4]] });
    assert.equal(finPrete([vide, null], 0, 100), false, 'le dernier signal peut arriver après l\'annonce');
    assert.equal(finPrete([vide, null], 0, 300), true);
    assert.equal(finPrete([vide, enRoute], 0, 1000), false, 'un chemin reste à jouer');
    assert.equal(finPrete([vide, enRoute], 0, 1500), true, 'au plus tard');
});

test('à la fin de la manche, le dernier chemin part sans attendre l\'intervalle', () => {
    const em = creerEmetteur(250);
    noter(em, { x: 1, y: 0 }, 'droite', 3);
    assert.ok(aEnvoyer(em, 1000));
    noter(em, { x: 2, y: 0 }, 'droite', 3);
    assert.equal(aEnvoyer(em, 1100), null);
    assert.deepEqual(aEnvoyer(em, 1100, {}, { forcer: true }).p, [[2, 0]]);
});

// --- Attente garantie des annonces de l'hôte (#428) ------------------------------------------------------------

/**
 * Partie simulée : `attendre()` vérifie la condition sur l'état partagé du serveur à chaque relecture (ici toutes les
 * 5 ms), comme la librairie ; une publication manquée par le flux est donc rattrapée à la relecture suivante.
 */
function partieQuiRelit() {
    const serveur = { partage: null, relectures: 0, noms: [] };
    return {
        serveur,
        attendre(condition, { signal, nom }) {
            serveur.noms.push(nom);
            return new Promise((fin) => {
                const minuteur = setInterval(() => {
                    if (signal?.aborted) { clearInterval(minuteur); fin(null); return; }
                    serveur.relectures += 1;
                    const valeur = condition({ etape: 'en_cours' }, serveur.partage);
                    if (valeur) { clearInterval(minuteur); fin(valeur); }
                }, 5);
            });
        },
    };
}
const patienter = (ms) => new Promise((r) => setTimeout(r, ms));

test('attente garantie (#428) : départ de la manche annoncé pendant la veille, rattrapé par la relecture', async () => {
    const partie = partieQuiRelit();
    const attentes = new Map();
    const recues = [];
    assert.equal(attendreAnnonce(partie, attentes, 'manche-2', annonceDeManche(2), (d) => recues.push(d)), true);
    assert.equal(attendreAnnonce(partie, attentes, 'manche-2', annonceDeManche(2), (d) => recues.push(d)), false, 'une seule attente par nom');
    await patienter(20);
    assert.deepEqual(recues, [], 'pas encore annoncée');
    // L'hôte écrit l'annonce ; la publication n'arrive pas (téléphone en veille)
    partie.serveur.partage = { manches: { 1: 1000, 2: 51_000 }, fins: { 1: 'objectif' } };
    await patienter(20);
    assert.deepEqual(recues, [51_000], 'heure de départ relue');
    assert.equal(attentes.size, 0, 'attente terminée');
    assert.deepEqual(partie.serveur.noms, ['manche-2'], 'repère du journal');
});

test('attente garantie (#428) : fin de manche annoncée par l’hôte relue ; abandon sans appel', async () => {
    const partie = partieQuiRelit();
    const attentes = new Map();
    const fins = [];
    attendreAnnonce(partie, attentes, 'fin-0', annonceDeFin(0), (c) => fins.push(c));
    attendreAnnonce(partie, attentes, 'fin-1', annonceDeFin(1), (c) => fins.push(c));
    partie.serveur.partage = { fins: { 0: 'temps' } };
    await patienter(20);
    assert.deepEqual(fins, ['temps']);
    assert.deepEqual([...attentes.keys()], ['fin-1']);
    abandonnerAttentes(attentes);
    assert.equal(attentes.size, 0);
    const relectures = partie.serveur.relectures;
    partie.serveur.partage = { fins: { 0: 'temps', 1: 'objectif' } };
    await patienter(20);
    assert.deepEqual(fins, ['temps'], 'abandonnée : la fin n’est plus appliquée');
    assert.equal(partie.serveur.relectures, relectures, 'plus de relecture');
    assert.equal(annonceDeManche(3)(null, { manches: { 3: 'x' } }), null, 'heure invalide ignorée');
    assert.equal(attendreAnnonce({}, new Map(), 'manche-0', annonceDeManche(0), () => {}), false, 'sans attendre() (borne)');
});

// --- Hôte en veille (#441) ----------------------------------------------------------------------------------------

test('hôte en veille (#441) : le suivant devient l’hôte ; revenu, l’ancien n’annonce pas une seconde fois la manche suivante', () => {
    // Partie de la librairie simulée : son arbitre change quand l'hôte se met en veille, puis revient après relecture
    const partie = (moi) => ({ etat: () => ({ moi }), arbitre: () => partie.arbitre });
    partie.arbitre = 'Ada';
    const [ada, bao] = [partie('Ada'), partie('Bao')];
    assert.deepEqual([estHote(ada), estHote(bao)], [true, false]);
    partie.arbitre = 'Bao';   // Ada en veille : Bao simule les ennemis et annonce la fin de la manche
    assert.deepEqual([estHote(ada), estHote(bao)], [false, true]);
    const annoncee = ecrireFinDeManche({ manches: { 0: 1000 } }, 0, 'objectif', 50_000);
    assert.deepEqual(annoncee, { manches: { 0: 1000, 1: 50_000 }, fins: { 0: 'objectif' } });

    // Ada revient et relit l'état : redevenue hôte, elle annoncerait la fin qu'elle avait vue (temps écoulé chez elle) ;
    // modifier() lui donne l'état relu, l'annonce de Bao est gardée telle quelle
    partie.arbitre = 'Ada';
    assert.equal(estHote(ada), true);
    assert.equal(ecrireFinDeManche(annoncee, 0, 'temps', 58_000), annoncee, 'aucune double annonce');
    assert.deepEqual(ecrireFinDeManche(null, 2, 'temps', null), { fins: { 2: 'temps' }, manches: {} }, 'dernière manche');
    assert.equal(estHote(ada, { cede: 500, maintenant: 100 }), false, 'moment cédé à un hôte de rang inférieur');
    assert.equal(estHote(ada, { instantane: { attendu: true } }), false, 'manche rejointe, instantané pas encore reçu');
});

test('hôte revenu (#441) : juste après sa reprise, il applique l’état des ennemis de son remplaçant (rejoué par le hub)', () => {
    assert.equal(ennemisRecus({ hote: false, rang: 1, moi: 0 }), 'appliquer', 'pas l’hôte : toujours');
    assert.equal(ennemisRecus({ hote: null, rang: 1, moi: 0 }), 'appliquer', 'hôte pas encore choisi');
    assert.equal(ennemisRecus({ hote: true, rang: 0, moi: 1 }), 'ceder', 'rang inférieur : deux hôtes un instant');
    assert.equal(ennemisRecus({ hote: true, rang: 1, moi: 0 }), 'ignorer', 'rang supérieur, hôte depuis longtemps');
    assert.equal(ennemisRecus({ hote: true, rang: 1, moi: 0, depuisReprise: 300, fenetre: 2000 }), 'appliquer', 'revenu de veille : état du remplaçant');
    assert.equal(ennemisRecus({ hote: true, rang: 1, moi: 0, depuisReprise: 2500, fenetre: 2000 }), 'ignorer');
});

test('« Commencer maintenant » (#541) : proposé à l’hôte ou au joueur seul, le départ commun avance chez tous', () => {
    const debut = 50_000;
    assert.equal(peutCommencerMaintenant({ leader: true, seul: false, debut, maintenant: 10_000 }), true, 'hôte de la partie');
    assert.equal(peutCommencerMaintenant({ leader: false, seul: true, debut, maintenant: 10_000 }), true, 'joueur seul');
    assert.equal(peutCommencerMaintenant({ leader: false, seul: false, debut, maintenant: 10_000 }), false, 'les autres joueurs voient seulement le départ avancer');
    assert.equal(peutCommencerMaintenant({ leader: true, seul: false, debut: undefined, maintenant: 10_000 }), false, 'départ pas encore annoncé');
    assert.equal(peutCommencerMaintenant({ leader: true, seul: false, debut, maintenant: debut - DECOMPTE - 500 }), false, 'chargement déjà imminent');

    // L'hôte avance le départ de la manche 1 : maintenant + DECOMPTE (décompte du plateau gardé)
    const partage = { fins: { 0: 'objectif' }, manches: { 0: 1000, 1: debut } };
    const avance = avancerManche(partage, 1, 10_000 + DECOMPTE);
    assert.deepEqual(avance, { fins: { 0: 'objectif' }, manches: { 0: 1000, 1: 13_000 } });
    assert.equal(avancerManche(avance, 1, 20_000), avance, 'jamais reculé (deux clics, réseau lent)');
    assert.deepEqual(avancerManche({ manches: {} }, 2, 10_000), { manches: {} }, 'pas de départ posé avant l’annonce de l’hôte');
    assert.deepEqual(avancerManche(null, 1, 10_000), {}, 'état vide');

    // Un joueur qui a manqué la publication relit l'état partagé (#428) : il y trouve le départ avancé, comme les autres
    assert.equal(annonceDeManche(1)(null, avance), 13_000);
});

// #609 : la librairie n'a qu'un signal en cours par joueur ; ceux qui attendent se remplaceraient, chemin et captures perdus
test('réseau lent : les points attendent la réponse du signal précédent, puis partent tous, en plusieurs signaux courts', () => {
    const em = creerEmetteur(250);
    noter(em, { x: 0, y: 0 }, 'droite');
    assert.deepEqual(aEnvoyer(em, 0).p, [[0, 0]]);
    // Zigzag pendant 5 s sans réponse du serveur : 40 changements de direction
    const coins = [];
    for (let k = 1; k <= 40; k += 1) {
        noter(em, { x: k, y: k % 2 }, k % 2 ? 'bas' : 'droite');
        if (k > 1) coins.push([k - 1, (k - 1) % 2]);
        assert.equal(aEnvoyer(em, k * 125, { f: 1 }, { enCours: true, forcer: true }), null, 'rien ne part, même forcé');
    }
    coins.push([40, 0]);
    const envoyes = [];
    for (let t = 6000; envoyes.length < 10; t += 1) {
        const d = aEnvoyer(em, t, { f: 1, c: [1, 1000], s: [16000, 123456, 123456] }, { forcer: true });
        if (!d) break;
        envoyes.push(d);
        if (d.f) break;
    }
    const recus = envoyes.flatMap((d) => d.p);
    for (const c of coins) assert.ok(recus.some((p) => p[0] === c[0] && p[1] === c[1]), `point ${c} reçu`);
    assert.ok(envoyes.length > 1 && envoyes.every((d) => JSON.stringify(d).length <= 500), 'chaque signal tient dans 512 octets');
    assert.deepEqual(envoyes.map((d) => d.f), [...Array(envoyes.length - 1).fill(undefined), 1], 'la fin de manche avec le dernier point seulement');
    assert.deepEqual(envoyes.map((d) => d.n), envoyes.map((_, i) => 2 + i), 'numéros à la suite : rien de manqué chez les autres');
});
