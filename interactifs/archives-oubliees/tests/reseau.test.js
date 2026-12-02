// Logique du multijoueur (interpolation, positions, signaux, équipe) : sans DOM ni Phaser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creerSuivi } from '../src/reseau/interpolation.js';
import { creerEmetteur, directionDiscrete, encoderPosition, lirePosition } from '../src/reseau/positions.js';
import { SIGNAUX, creerFileSignaux, creerLimiteur, encoderSignal, lireSignal } from '../src/reseau/signaux.js';
import {
    annonceChrono, autresJoueurs, avatars, changementsPresence, codeLisible, dureeMission, echeance, ecranDe,
    formaterRestant, phrasePresence, departDe,
} from '../src/reseau/equipe.js';

const proche = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

// --- Interpolation ---------------------------------------------------------------------------------------------------
test('interpolation : rien reçu → null ; une seule position → elle, à l’arrêt', () => {
    const s = creerSuivi({ delai: 100 });
    assert.equal(s.position(1000), null);
    s.recevoir({ x: 2, y: 3, orient: 'se', bouge: true }, 1000);
    assert.deepEqual(s.position(5000), { x: 2, y: 3, orient: 'se', bouge: false });
});

test('interpolation : le joueur est dessiné « delai » ms dans le passé, entre les deux positions qui l’encadrent', () => {
    const s = creerSuivi({ delai: 100 });
    s.recevoir({ x: 0, y: 0, orient: 'se', bouge: true }, 1000);
    s.recevoir({ x: 1, y: 0, orient: 'se', bouge: true }, 1250);
    s.recevoir({ x: 2, y: 0, orient: 'ne', bouge: true }, 1500);
    const p = s.position(1225); // cible 1125 : à mi-chemin entre 0 et 1
    proche(p.x, 0.5);
    assert.equal(p.bouge, true);
    const q = s.position(1550); // cible 1450 : 80 % entre 1 et 2, orientation de l'arrivée
    proche(q.x, 1.8);
    assert.equal(q.orient, 'ne');
});

test('interpolation : au-delà de la dernière position, on prolonge un peu un joueur qui marchait, puis il s’arrête', () => {
    const s = creerSuivi({ delai: 0, extrapolation: 200 });
    s.recevoir({ x: 0, y: 0, orient: 'se', bouge: true }, 0);
    s.recevoir({ x: 1, y: 0, orient: 'se', bouge: true }, 250);
    const p = s.position(350); // 100 ms plus loin : 0,4 tuile de plus
    proche(p.x, 1.4);
    assert.equal(p.bouge, true);
    const q = s.position(2000); // bornée à 200 ms
    proche(q.x, 1.8);
    assert.equal(q.bouge, false);
});

test('interpolation : un joueur arrêté ne glisse pas', () => {
    const s = creerSuivi({ delai: 0 });
    s.recevoir({ x: 0, y: 0, orient: 'se', bouge: true }, 0);
    s.recevoir({ x: 1, y: 0, orient: 'se', bouge: false }, 250);
    assert.deepEqual(s.position(1000), { x: 1, y: 0, orient: 'se', bouge: false });
});

test('interpolation : un grand saut (reconnexion, retour au départ) n’est pas animé ; un message en retard est ignoré', () => {
    const s = creerSuivi({ delai: 100, teleport: 3 });
    s.recevoir({ x: 1, y: 1, orient: 'se', bouge: false }, 0);
    s.recevoir({ x: 9, y: 9, orient: 'no', bouge: false }, 250);
    assert.deepEqual(s.position(260), { x: 9, y: 9, orient: 'no', bouge: false });
    s.recevoir({ x: 1, y: 1, orient: 'se', bouge: false }, 100); // plus ancien que le dernier
    assert.deepEqual(s.position(5000), { x: 9, y: 9, orient: 'no', bouge: false });
    s.oublier();
    assert.equal(s.connu, false);
});

test('interpolation : messages irréguliers (connexion instable) : le mouvement reste continu et monotone', () => {
    const s = creerSuivi({ delai: 350 });
    // Un joueur qui avance d'une tuile par seconde ; arrivées irrégulières (100 à 700 ms), deux messages perdus
    const arrivees = [0, 250, 380, 1080, 1180, 1430, 2100, 2350];
    for (const t of arrivees) s.recevoir({ x: t / 1000, y: 0, orient: 'se', bouge: true }, t);
    let avant = -Infinity;
    for (let t = 400; t <= 2600; t += 16) {
        const p = s.position(t);
        assert.ok(p.x >= avant - 1e-9, `recul à ${t} ms`);
        assert.ok(p.x - avant < 0.3 || avant === -Infinity, `saut à ${t} ms`);
        avant = p.x;
    }
});

// --- Positions envoyées ----------------------------------------------------------------------------------------------
test('positions : 8 directions, -1 à l’arrêt', () => {
    assert.equal(directionDiscrete({ x: 0, y: 0 }), -1);
    assert.equal(directionDiscrete({ x: 1, y: 0 }), 0);
    assert.equal(directionDiscrete({ x: 0, y: 1 }), 2);
    assert.equal(directionDiscrete({ x: -1, y: 0 }), 4);
    assert.equal(directionDiscrete({ x: 0.7, y: -0.7 }), 7);
});

test('positions : encodage court (centièmes de tuile) et lecture prudente des données reçues', () => {
    const d = encoderPosition({ x: 3.14159, y: 7.5 }, 'ne', true);
    assert.deepEqual(d, { x: 314, y: 750, o: 'ne', m: 1 });
    assert.ok(JSON.stringify(d).length < 40);
    assert.deepEqual(lirePosition(d, 20, 20), { x: 3.14, y: 7.5, orient: 'ne', bouge: true, salle: null });
    assert.equal(lirePosition(null, 20, 20), null);
    assert.equal(lirePosition({ x: 'a', y: 1 }, 20, 20), null);
    // Hors de la salle : ramené au bord ; orientation inconnue : par défaut
    assert.deepEqual(lirePosition({ x: -500, y: 99999, o: '<img>', m: 'oui' }, 20, 15), { x: 0, y: 15, orient: 'so', bouge: false, salle: null });
});

test('émetteur : envoie au départ, en marchant, au changement de direction et à l’arrêt ; rien à l’arrêt ensuite', () => {
    const e = creerEmetteur();
    const est = { x: 1, y: 0 };
    assert.ok(e.suivant({ x: 1, y: 1 }, { x: 0, y: 0 }, 'se', false)); // première position : toujours
    assert.equal(e.suivant({ x: 1, y: 1 }, { x: 0, y: 0 }, 'se', false), null); // immobile
    assert.equal(e.suivant({ x: 1.1, y: 1 }, est, 'se', true).m, 1); // départ
    assert.ok(e.suivant({ x: 1.2, y: 1 }, est, 'se', true)); // marche : la librairie limite le rythme
    assert.equal(e.suivant({ x: 1.2, y: 1 }, est, 'se', true), null); // bloqué contre un mur, même direction
    assert.ok(e.suivant({ x: 1.2, y: 1.1 }, { x: 0, y: 1 }, 'so', true)); // nouvelle direction
    assert.equal(e.suivant({ x: 1.2, y: 1.1 }, { x: 0, y: 0 }, 'so', false).m, 0); // arrêt
    assert.equal(e.suivant({ x: 1.2, y: 1.1 }, { x: 0, y: 0 }, 'so', false), null);
    e.forcer(); // un joueur arrive : il doit nous voir
    assert.ok(e.suivant({ x: 1.2, y: 1.1 }, { x: 0, y: 0 }, 'so', false));
});

test('émetteur : battement à l’arrêt (reconnexion d’un autre joueur), pas plus souvent', () => {
    const e = creerEmetteur({ battement: 5000 });
    const p = { x: 1, y: 1 };
    assert.ok(e.suivant(p, { x: 0, y: 0 }, 'se', false, 0));
    assert.equal(e.suivant(p, { x: 0, y: 0 }, 'se', false, 4999), null);
    assert.ok(e.suivant(p, { x: 0, y: 0 }, 'se', false, 5000));
    assert.equal(e.suivant(p, { x: 0, y: 0 }, 'se', false, 6000), null);
});

// --- Signaux prédéfinis ----------------------------------------------------------------------------------------------
test('signaux : quatre signaux prédéfinis, pas de texte libre', () => {
    assert.deepEqual(Object.keys(SIGNAUX), ['viens-ici', 'trouve', 'aide', 'repere']);
    for (const type of Object.keys(SIGNAUX)) assert.match(type, /^[a-z][a-z0-9._-]{0,31}$/); // règle de la librairie
});

test('signaux : lecture prudente (type inconnu, données invalides, hors de la salle, objet tronqué)', () => {
    const d = encoderSignal({ x: 2.5, y: 4 }, 'globe');
    assert.deepEqual(lireSignal('trouve', d, 10, 10), { type: 'trouve', libelle: 'J’ai trouvé', icone: '★', x: 2.5, y: 4, objet: 'globe', salle: null });
    assert.equal(lireSignal('message', { x: 1, y: 1 }, 10, 10), null);
    assert.equal(lireSignal('__proto__', { x: 1, y: 1 }, 10, 10), null);
    assert.equal(lireSignal('aide', { x: null, y: 'z' }, 10, 10), null);
    assert.equal(lireSignal('repere', { x: 5000, y: -3 }, 10, 10).x, 10);
    assert.equal(lireSignal('trouve', { x: 1, y: 1, objet: 'x'.repeat(200) }, 10, 10).objet.length, 40);
});

test('file des signaux : un par joueur et par type, échéance, départ d’un joueur, nombre borné', () => {
    const f = creerFileSignaux({ duree: 1000, max: 3 });
    f.ajouter('Léa', { type: 'aide', x: 1, y: 1 }, 0);
    const r = f.ajouter('Léa', { type: 'aide', x: 2, y: 2 }, 100);
    assert.equal(r.remplace, 'Léa|aide');
    assert.equal(f.actifs().length, 1);
    assert.equal(f.actifs()[0].x, 2);
    f.ajouter('Tom', { type: 'repere', x: 3, y: 3 }, 200);
    assert.deepEqual(f.expirer(1100), ['Léa|aide']);
    assert.deepEqual(f.retirerJoueur('Tom'), ['Tom|repere']);
    for (const n of ['A', 'B', 'C']) f.ajouter(n, { type: 'aide', x: 0, y: 0 }, 2000);
    assert.deepEqual(f.ajouter('D', { type: 'aide', x: 0, y: 0 }, 2000).retires, ['A|aide']);
});

test('limiteur : un même signal au plus toutes les 1,5 s, les autres types restent libres', () => {
    const l = creerLimiteur(1500);
    assert.equal(l.autoriser('aide', 0), true);
    assert.equal(l.autoriser('aide', 1000), false);
    assert.equal(l.autoriser('trouve', 1000), true);
    assert.equal(l.autoriser('aide', 1500), true);
});

// --- Équipe ----------------------------------------------------------------------------------------------------------
const etat = {
    etape: 'en_cours',
    joueurs: [{ nom: 'Léa', moi: false, leader: true }, { nom: 'Moi', moi: true }, { nom: 'Tom', moi: false }],
    presents: ['Léa', 'Moi'],
};

test('équipe : écran selon l’étape de la partie', () => {
    assert.equal(ecranDe(null), 'accueil');
    assert.equal(ecranDe({ etape: 'hors' }), 'accueil');
    assert.equal(ecranDe({ etape: 'lobby' }), 'salon');
    assert.equal(ecranDe({ etape: 'en_cours' }), 'jeu');
    assert.equal(ecranDe({ etape: 'terminee' }), 'fin');
});

test('équipe : avatars distincts dans l’ordre du serveur (le même pour tous), 8 au plus puis on recommence', () => {
    assert.deepEqual([...avatars(etat.joueurs)], [['Léa', 0], ['Moi', 1], ['Tom', 2]]);
    const neuf = Array.from({ length: 9 }, (_, i) => ({ nom: `J${i}` }));
    assert.equal(avatars(neuf).get('J8'), 0);
    assert.deepEqual(autresJoueurs(etat), [
        { nom: 'Léa', avatar: 0, present: true, leader: true },
        { nom: 'Tom', avatar: 2, present: false, leader: false },
    ]);
});

test('équipe : arrivées et départs (sans soi-même), phrases annoncées', () => {
    const c = changementsPresence(['Moi', 'Léa'], ['Moi', 'Tom', 'Zoé'], 'Moi');
    assert.deepEqual(c, { arrives: ['Tom', 'Zoé'], partis: ['Léa'] });
    assert.equal(phrasePresence(c), 'Tom, Zoé sont arrivés dans la salle. Léa a quitté la salle.');
    assert.equal(phrasePresence({ arrives: [], partis: [] }), '');
});

test('chronomètre commun : échéance absolue = démarrage du serveur + durée, même après une reconnexion', () => {
    assert.equal(echeance(1_000_000, 900), 1_900_000);
    assert.equal(echeance(null, 900), null);
    assert.equal(dureeMission('600'), 600);
    assert.equal(dureeMission(5), 60);
    assert.equal(dureeMission(99999), 3600);
    assert.equal(dureeMission(undefined), 900);
    assert.equal(formaterRestant(65_000), '1:05');
    assert.equal(formaterRestant(100), '0:01');
    assert.equal(formaterRestant(-5), '0:00');
    assert.equal(annonceChrono(301, 299), 'Plus que 5 minutes.');
    assert.equal(annonceChrono(61, 60), 'Plus que 1 minute.');
    assert.equal(annonceChrono(11, 9), 'Plus que 10 secondes.');
    assert.equal(annonceChrono(299, 298), null);
    assert.equal(codeLisible('ABCDEF'), 'ABC DEF');
});

test('départ : décalé selon l’avatar si la place est libre, sinon le départ de la carte', () => {
    const depart = { x: 5, y: 5 };
    assert.deepEqual(departDe(depart, undefined, () => true), { x: 5, y: 5 }); // solo
    assert.deepEqual(departDe(depart, 0, () => true), { x: 5, y: 5 });
    assert.deepEqual(departDe(depart, 1, () => true), { x: 5.7, y: 5 });
    assert.deepEqual(departDe(depart, 9, () => true), { x: 5.7, y: 5 });
    assert.deepEqual(departDe(depart, 3, () => false), { x: 5, y: 5 });
    const places = new Set(Array.from({ length: 8 }, (_, i) => JSON.stringify(departDe(depart, i, () => true))));
    assert.equal(places.size, 8, 'huit joueurs, huit places');
});

// --- Salles (#263) ---------------------------------------------------------------------------------------------------
test('salles : la salle voyage avec la position et les signaux ; changer de salle fait repartir la position', () => {
    const d = encoderPosition({ x: 1, y: 2 }, 'se', false, 'observatoire');
    assert.equal(d.s, 'observatoire');
    assert.equal(lirePosition(d, 10, 10).salle, 'observatoire');
    assert.equal(lirePosition({ ...d, s: 42 }, 10, 10).salle, null, 'donnée invalide ignorée');
    assert.equal(lireSignal('aide', encoderSignal({ x: 1, y: 1 }, null, 'vestibule'), 10, 10).salle, 'vestibule');
    assert.equal(encoderPosition({ x: 1, y: 2 }, 'se', false).s, undefined, 'sans salle : rien de plus');

    const e = creerEmetteur();
    const p = { x: 3, y: 3 };
    assert.ok(e.suivant(p, { x: 0, y: 0 }, 'se', false, 0, 'vestibule'), 'première position');
    assert.equal(e.suivant(p, { x: 0, y: 0 }, 'se', false, 100, 'vestibule'), null, 'rien de neuf');
    assert.equal(e.suivant(p, { x: 0, y: 0 }, 'se', false, 200, 'chroniques').s, 'chroniques', 'nouvelle salle : envoyée tout de suite');
});

