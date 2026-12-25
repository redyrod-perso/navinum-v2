// Partie en réseau, partie 2 (#335) : contacts, captures, totaux, départs, instantané. Plusieurs appareils simulés
// échangent les vrais signaux (JSON, latence) : chacun joue son mineur, les autres le suivent par le moteur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliserNiveau } from '../src/logique/niveaux.js';
import { creerNiveau, finir, pas, replacerDistant, retirerJoueur, rendreJoueur, enJeu, changerVies } from '../src/logique/moteur.js';
import {
    aEnvoyer, annoncesEnvoyees, appliquerInstantane, appliquerSignal, champsAnnonces, creerAnnonces, creerEmetteur, creerSuiveur,
    fusionnerTotaux, instantane, noter, noterEvenements, suivre, totauxComplets, totauxDe,
} from '../src/logique/reseau.js';

const DT = 1 / 60;
const niveau = () => normaliserNiveau({ objectif: 99, rodeurs: 1, gardiens: 0, bonus: false });

/** `n` appareils ; sur l'appareil k, le joueur k joue et les autres sont distants. `rodeurs[k]` : rôdeurs vus par k. */
function appareils(n, rodeurs) {
    return Array.from({ length: n }, (_, moi) => {
        const etat = creerNiveau(niveau(), { joueurs: n, graine: 7, largeur: 40, hauteur: 24 });
        etat.rodeurs = rodeurs[moi].map((r) => ({ ...r, angle: 0 }));
        etat.niveau.vitesse = 0.001;
        etat.suivi = true;
        etat.joueurs.forEach((j, k) => { j.distant = k !== moi; });
        return { moi, etat, em: creerEmetteur(250), annonces: creerAnnonces(), suiveurs: etat.joueurs.map(() => creerSuiveur()), totaux: {}, evenements: [], vus: [] };
    });
}

/** Direction tenue au temps `t` par un script [[direction, secondes]…] (null après). */
function directionA(script, t) {
    let fin = 0;
    for (const [direction, duree] of script) {
        fin += duree;
        if (t < fin) return direction;
    }
    return null;
}

/**
 * Joue `duree` secondes : chaque appareil avance sa manche, envoie ses signaux (au plus un par intervalle) avec ses
 * annonces et ses totaux ; ils arrivent aux autres après `latence`, et le serveur met `reponse` s à répondre (un seul signal en cours, #609). `filtre` modifie un signal avant l'envoi.
 */
function jouer(liste, scripts, { duree, latence = 0.12, reponse = 0, filtre = (d) => d, observer = () => {} }) {
    const enRoute = [];
    for (const d of liste) d.libre = 0; // l'heure repart de zéro à chaque appel
    for (let t = 0; t < duree; t += DT) {
        for (const d of liste) {
            const { etat, moi } = d;
            const direction = directionA(scripts[moi] ?? [], t);
            const directions = etat.joueurs.map((j, rang) => {
                if (rang === moi) return direction;
                if (j.parti) return null;
                const suite = suivre(d.suiveurs[rang], j.curseur, DT);
                if (suite.saut) {
                    replacerDistant(etat, j, suite.saut, d.suiveurs[rang].vies ?? j.vies);
                    return null;
                }
                if (d.suiveurs[rang].vies !== null) changerVies(j, d.suiveurs[rang].vies);
                j.rattrapage = suite.rattrapage;
                return suite.direction;
            });
            const evenements = pas(etat, DT, directions);
            d.evenements.push(...evenements);
            const j = etat.joueurs[moi];
            noter(d.em, j.curseur, direction, j.vies);
            noterEvenements(d.annonces, evenements, moi);
            const dernier = Boolean(etat.fini) && !d.finEnvoye;
            const donnees = aEnvoyer(d.em, t * 1000, { ...champsAnnonces(d.annonces, j), ...(dernier ? { f: 1 } : {}) }, { forcer: dernier, enCours: t < (d.libre ?? 0) });
            if (donnees) {
                d.libre = t + reponse;
                annoncesEnvoyees(d.annonces, donnees);
                donnees.s = totauxDe(j);
                if (donnees.f) d.finEnvoye = true;
                const json = JSON.stringify(filtre(donnees));
                d.vus.push(json);
                for (const autre of liste) if (autre !== d) enRoute.push({ arrivee: t + latence, vers: autre, de: moi, json });
            }
            observer(d, t);
        }
        for (const m of enRoute.filter((x) => x.arrivee <= t)) {
            enRoute.splice(enRoute.indexOf(m), 1);
            const { vers } = m;
            vers.evenements.push(...appliquerSignal(vers.etat, vers.moi, m.de, JSON.parse(m.json), { suiveur: vers.suiveurs[m.de], totaux: vers.totaux }));
        }
    }
}

const grilleDe = (d) => ({ cases: [...d.etat.grille.cases], proprietaires: [...d.etat.grille.proprietaires] });

test('capture annoncée : même zone gagnée partout, même si les rôdeurs ne sont pas vus au même endroit', () => {
    // A ferme une ligne verticale qui coupe le plateau en deux ; A voit le rôdeur à gauche, B à droite
    const scripts = { 0: [['bas', 1.3]] };
    const rodeurs = [[{ x: 10.5, y: 12 }], [{ x: 30.5, y: 12 }]];
    const avec = appareils(2, rodeurs);
    jouer(avec, scripts, { duree: 2 });
    const [a, b] = avec;
    assert.ok(a.etat.joueurs[0].surface > 300, `zone de droite capturée sur A (${a.etat.joueurs[0].surface})`);
    assert.ok(a.etat.grille.cases[12 * 40 + 30] !== 0, 'la droite est dévoilée sur A');
    assert.deepEqual(grilleDe(b), grilleDe(a));
    assert.equal(b.etat.joueurs[0].surface, a.etat.joueurs[0].surface);
    assert.ok(a.vus.some((s) => JSON.parse(s).k), 'la capture est annoncée (k)');

    // Témoin : sans l'annonce, B aurait dévoilé l'autre moitié
    const sans = appareils(2, rodeurs);
    jouer(sans, scripts, { duree: 2, filtre: ({ k, ...reste }) => reste });
    assert.notDeepEqual(grilleDe(sans[1]), grilleDe(sans[0]));
});

test('réseau lent (#609) : la capture et le chemin arrivent quand même, même grille partout', () => {
    // Le serveur met 0,9 s à répondre : plus de trois intervalles
    const liste = appareils(2, [[{ x: 10.5, y: 12 }], [{ x: 30.5, y: 12 }]]);
    jouer(liste, { 0: [['bas', 0.4], ['gauche', 0.2], ['bas', 0.9]] }, { duree: 5, latence: 0.9, reponse: 0.9 });
    const [a, b] = liste;
    assert.ok(a.etat.joueurs[0].surface > 100, `zone capturée sur A (${a.etat.joueurs[0].surface})`);
    assert.ok(a.vus.length <= 6, `au rythme des réponses : ${a.vus.length} signaux`);
    assert.deepEqual(grilleDe(b), grilleDe(a));
});

/** B trace un U depuis le bas ; A descend et bute sur son tracé (contact). `fermer` : B referme son U à temps. */
function scenarioContact(fermer) {
    const liste = appareils(2, [[{ x: 35.5, y: 4 }], [{ x: 35.5, y: 4 }]]);
    const scripts = {
        0: [['gauche', 0.05], ['bas', 1.5]],
        // Longe un U assez long pour que la demande de A arrive avant qu'il soit refermé
        1: fermer ? [['haut', 0.3], ['gauche', 0.6], ['haut', 0.3], ['gauche', 0.2], ['bas', 0.6]] : [['haut', 0.3], ['gauche', 0.6]],
    };
    const mechesVuesParA = [];
    jouer(liste, scripts, {
        duree: 3.5,
        observer: (d) => {
            if (d.moi === 0 && d.etat.joueurs[1].contact) mechesVuesParA.push({ ...d.etat.joueurs[1].contact });
        },
    });
    return { liste, mechesVuesParA };
}

test('contact : détecté chez le joueur touché, sa mèche vue par l\'autre ; refermé à temps, il ne perd rien', () => {
    const { liste: [a, b], mechesVuesParA } = scenarioContact(true);
    assert.ok(a.vus.some((s) => JSON.parse(s).t), 'A demande le contact (t)');
    assert.ok(b.evenements.some((e) => e.type === 'contact' && e.joueur === 1 && e.par === 0), 'B allume sa mèche');
    assert.ok(mechesVuesParA.length > 10 && mechesVuesParA.every((c) => c.par === 0), 'A voit la mèche de B, allumée par A');
    assert.ok(mechesVuesParA.at(-1).position > mechesVuesParA[0].position, 'elle avance chez A aussi');
    assert.equal(a.etat.joueurs[1].contact, null, 'éteinte partout une fois le tracé refermé');
    assert.equal(b.etat.joueurs[1].vies, 3);
    assert.equal(a.etat.joueurs[1].vies, 3);
    assert.ok(b.etat.joueurs[1].surface > 0);
    assert.equal(a.etat.joueurs[1].surface, b.etat.joueurs[1].surface);
    assert.deepEqual(grilleDe(a), grilleDe(b));
});

test('contact : la mèche rattrape le mineur arrêté, la vie perdue et le tracé effacé se voient partout', () => {
    const { liste: [a, b] } = scenarioContact(false);
    assert.ok(b.evenements.some((e) => e.type === 'vie-perdue' && e.joueur === 1), 'B perd une vie sur son appareil');
    assert.equal(b.etat.joueurs[1].vies, 2);
    assert.equal(a.etat.joueurs[1].vies, 2, 'A voit la vie perdue');
    assert.equal(a.etat.joueurs[1].trace.length, 0, 'son tracé est effacé chez A');
    assert.ok(!a.evenements.some((e) => e.type === 'vie-perdue' && e.joueur === 1), 'jamais décidé chez A');
    assert.deepEqual(grilleDe(a), grilleDe(b));
});

test('une demande de contact en retard (tracé déjà refermé, un autre commencé) n\'allume rien', () => {
    const [, b] = appareils(2, [[{ x: 35.5, y: 4 }], [{ x: 35.5, y: 4 }]]);
    const j = b.etat.joueurs[1];
    for (let k = 0; k < 20; k += 1) pas(b.etat, DT, [null, 'haut']);
    assert.ok(j.trace.length > 0);
    const evenements = appliquerSignal(b.etat, 1, 0, { n: 1, p: [], t: [[1, j.depart.x + 3, j.depart.y]] }, { suiveur: b.suiveurs[0], totaux: b.totaux });
    assert.deepEqual(evenements, []);
    assert.equal(j.contact, null);
    appliquerSignal(b.etat, 1, 0, { n: 2, p: [], t: [[1, j.depart.x, j.depart.y]] }, { suiveur: b.suiveurs[0], totaux: b.totaux });
    assert.deepEqual(j.contact, { par: 0, position: 0 });
});

test('totaux : le plus récent l\'emporte, dans n\'importe quel ordre d\'arrivée', () => {
    const annonces = [
        [0, 3, [10, 100, 10]], [0, 9, [50, 520, 420]], [1, 4, [30, 300, 300]], [0, 5, [20, 200, 110]], [1, 12, [80, 800, 800], true],
        [1, 7, [40, 410, 410]], [2, 2, [5, 50, 50]], [2, 6, [5, 60, 60], true],
    ];
    const attendu = {};
    for (const [rang, n, s, fin] of annonces) fusionnerTotaux(attendu, rang, n, s, fin);
    for (let essai = 0; essai < 50; essai += 1) {
        const melange = [...annonces].sort(() => Math.random() - 0.5);
        const totaux = {};
        for (const [rang, n, s, fin] of melange) fusionnerTotaux(totaux, rang, n, s, fin);
        assert.deepEqual(totaux, attendu);
    }
    assert.deepEqual(attendu[0], { n: 9, surface: 50, score: 520, points: 420, fin: false });
    assert.equal(attendu[1].fin, true);
    assert.equal(fusionnerTotaux(attendu, 0, 10, ['x', 1, 2]), false, 'valeurs invalides ignorées');
});

test('fin de manche : les derniers totaux font foi, même classement sur chaque appareil', () => {
    const liste = appareils(3, [[{ x: 35.5, y: 4 }], [{ x: 35.5, y: 4 }], [{ x: 35.5, y: 4 }]]);
    const scripts = { 0: [['bas', 0.4], ['droite', 0.4], ['haut', 0.5]], 1: [['haut', 0.3], ['gauche', 0.4], ['bas', 0.4]], 2: [['droite', 0.3], ['haut', 0.4]] };
    jouer(liste, scripts, { duree: 1.6 });
    // Un appareil a compté un peu autrement le mineur d'un autre (ordre des captures) : ses totaux le corrigent
    liste[2].etat.joueurs[0].surface += 7;
    for (const d of liste) finir(d.etat, 'temps');
    jouer(liste, {}, { duree: 0.5 });
    for (const d of liste) assert.ok(totauxComplets(d.etat, d.totaux), `appareil ${d.moi} : totaux de tous reçus`);
    const tableau = (d) => d.etat.joueurs.map((j) => [j.surface, j.score, j.score - j.scoreDepart]);
    assert.ok(tableau(liste[0]).some(([surface]) => surface > 0));
    assert.deepEqual(tableau(liste[1]), tableau(liste[0]));
    assert.deepEqual(tableau(liste[2]), tableau(liste[0]));
});

test('joueur parti : son mineur disparaît, sa surface reste ; à un seul restant la manche continue, sans bot', () => {
    const liste = appareils(3, [[{ x: 35.5, y: 4 }], [{ x: 35.5, y: 4 }], [{ x: 35.5, y: 4 }]]);
    jouer(liste, { 1: [['haut', 0.3], ['gauche', 0.4], ['bas', 0.4]], 2: [['droite', 1.0], ['haut', 0.8]] }, { duree: 1.9 });
    const [a] = liste;
    const surface = a.etat.joueurs[1].surface;
    assert.ok(surface > 0);
    assert.ok(a.etat.joueurs[2].trace.length > 0, 'le joueur 2 trace encore');
    retirerJoueur(a.etat, a.etat.joueurs[2]);
    assert.equal(a.etat.joueurs[2].trace.length, 0, 'son tracé est effacé');
    assert.ok(!a.etat.grille.cases.includes(2), 'plus aucune case de tracé');
    retirerJoueur(a.etat, a.etat.joueurs[1]);
    assert.equal(a.etat.joueurs[1].surface, surface, 'sa surface reste');
    assert.deepEqual(enJeu(a.etat).map((j) => j.rang), [0]);
    pas(a.etat, DT, ['bas', null, null]);
    assert.equal(a.etat.fini, null, 'la manche continue avec un seul joueur présent');
    assert.equal(a.etat.joueurs.length, 3, 'aucun bot ajouté');
    rendreJoueur(a.etat, a.etat.joueurs[1]);
    assert.deepEqual(enJeu(a.etat).map((j) => j.rang), [0, 1], 'revenu : son mineur reprend au bord');
});

test('joueur revenu en cours de manche : l\'instantané de l\'hôte rend la grille et les totaux', () => {
    const liste = appareils(2, [[{ x: 35.5, y: 4 }], [{ x: 35.5, y: 4 }]]);
    jouer(liste, { 0: [['bas', 0.4], ['droite', 0.4], ['haut', 0.5]], 1: [['haut', 0.3], ['gauche', 0.4], ['bas', 0.4]] }, { duree: 1.6 });
    const [a] = liste;
    const photo = JSON.parse(JSON.stringify(instantane(a.etat, a.totaux)));
    assert.ok(JSON.stringify(photo).length < 2000, `instantané compact (${JSON.stringify(photo).length} octets)`);
    // B recharge sa page : manche neuve, puis l'instantané
    const neuf = appareils(2, [[], [{ x: 35.5, y: 4 }]])[1];
    assert.equal(appliquerInstantane(neuf.etat, photo), true);
    assert.deepEqual(grilleDe(neuf), grilleDe(a));
    assert.equal(neuf.etat.grille.captures, a.etat.grille.captures);
    assert.deepEqual(neuf.etat.joueurs.map((j) => [j.surface, j.score, j.vies]), a.etat.joueurs.map((j) => [j.surface, j.score, j.vies]));
    assert.equal(appliquerInstantane(neuf.etat, { g: [0, 5], j: [] }), false, 'instantané d\'une autre grille refusé');

    // Ses signaux repartent avec des numéros plus grands (temps écoulé) : chez A, son mineur saute au premier point
    const s = a.suiveurs[1];
    appliquerSignal(a.etat, 0, 1, { n: s.n + 40, p: [[0, 10]] }, { suiveur: s, totaux: a.totaux });
    assert.equal(s.chemin.at(-1)[2], 1);
});

test('taille : un signal chargé (chemin, capture, mèche, demande, totaux) reste loin des 512 octets', () => {
    const donnees = {
        m: 7, n: 123456, p: [[150, 99], [150, 3], [12, 3], [12, 98], [140, 98, 1, 2]],
        k: [[150, 99, [[80, 50], [12, 40], [159, 99], [3, 3], [100, 20], [60, 60]]]],
        c: [5, 123], t: [[3, 100, 0], [4, 0, 50]], s: [15999, 123456, 23456], f: 1,
    };
    assert.ok(JSON.stringify(donnees).length < 300, `${JSON.stringify(donnees).length} octets`);
});
