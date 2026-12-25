// Tests de la logique du jeu (modules purs, sans navigateur) : `npm test` (node --test).
// Un nouveau jeu garde ce fichier et y ajoute les tests de ses propres règles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { attendBadge, classement, ecranDe, memoireApresPartie, memoireDepart, REPONSE_BADGE, resteAJouer, suiteDuVerdict, titreDeFin } from '../src/logique/enigmes.js';
import { abandonnerAttentes, attendreAnnonce, departDeLaPartie } from '../src/logique/attente.js';

test('écran selon l\'étape de la partie', () => {
    assert.equal(ecranDe({ etape: 'hors' }), 'accueil');
    assert.equal(ecranDe({ etape: 'lobby' }), 'lobby');
    assert.equal(ecranDe({ etape: 'en_cours', epreuve: { fin: null } }), 'jeu');
    assert.equal(ecranDe({ etape: 'en_cours', epreuve: { fin: 1796112000 } }), 'fin', 'fin décidée par le serveur');
    assert.equal(ecranDe({ etape: 'terminee', epreuve: { fin: 1796112000 } }), 'fin');
});

test('bonne réponse : énigme suivante, fin à la dernière', () => {
    assert.deepEqual(suiteDuVerdict({ juste: true }, { enigme: 0, total: 3 }),
        { retour: { type: 'succes', texte: 'Bonne réponse !' }, suivante: 1, terminer: false });
    assert.equal(suiteDuVerdict({ juste: true }, { enigme: 2, total: 3 }).terminer, true);
});

test('mauvaise réponse : on reste, sauf si la solution est révélée', () => {
    const encore = suiteDuVerdict({ juste: false }, { enigme: 1, total: 3 });
    assert.equal(encore.suivante, 1);
    assert.equal(encore.retour.type, 'erreur');
    const revele = suiteDuVerdict({ juste: false, revele: { solution: 'ombre' } }, { enigme: 1, total: 3 });
    assert.equal(revele.suivante, 2);
    assert.match(revele.retour.texte, /« ombre »/);
    assert.equal(suiteDuVerdict({ juste: false, deja: true }, { enigme: 1, total: 3 }).suivante, 2, 'déjà réglée : on passe');
});

test('titre de fin en coopération et en course', () => {
    assert.equal(titreDeFin({ epreuve: { mode: 'cooperatif', resultat: 'gagne' } }), 'Bravo, le groupe a tout résolu !');
    assert.equal(titreDeFin({ epreuve: { mode: 'course' }, victoire: true }), 'Tu as gagné !');
    assert.equal(titreDeFin({ epreuve: { mode: 'course' }, gagnant: 'Léa' }), 'Léa gagne la partie');
    assert.equal(titreDeFin({ epreuve: { mode: 'course' } }), 'Égalité !');
});

test('fini avant les autres : ni gagnant ni égalité tant que l\'épreuve n\'est pas finie (#609)', () => {
    const attente = { etape: 'terminee', epreuve: { mode: 'course', fin: null } };
    assert.equal(resteAJouer(attente), true);
    assert.equal(titreDeFin(attente), 'Tu as fini ! Les autres jouent encore…');
    const fini = { ...attente, epreuve: { mode: 'course', fin: 1796112000 }, victoire: true };
    assert.equal(resteAJouer(fini), false);
    assert.equal(titreDeFin(fini), 'Tu as gagné !');
});

test('classement du meilleur score au moins bon, sans modifier l\'état', () => {
    const joueurs = [{ nom: 'A', score: 1 }, { nom: 'B', score: 3 }];
    assert.deepEqual(classement(joueurs).map((j) => j.nom), ['B', 'A']);
    assert.deepEqual(joueurs.map((j) => j.nom), ['A', 'B']);
});

test('mémoire du joueur : départ sûr, record qui ne baisse jamais', () => {
    assert.deepEqual(memoireDepart(null), { record: 0 });
    assert.deepEqual(memoireDepart({ record: 4.7 }), { record: 4 });
    // Ancienne mémoire (dernier groupe, avant les écrans communs d'entrée #433) : le groupe est oublié
    assert.deepEqual(memoireDepart({ groupe: 'Les curieux', record: -1 }), { record: 0 });
    const depart = { record: 3 };
    assert.deepEqual(memoireApresPartie(depart, 5), { memoire: { record: 5 }, battu: true });
    assert.deepEqual(memoireApresPartie(depart, 2), { memoire: depart, battu: false });
});

// Attente garantie (#428) : le départ manqué (téléphone en veille, flux muet) est rattrapé par la relecture.
test('salon : départ publié pendant la veille, rattrapé par la relecture ; une attente à la fois ; abandon', async () => {
    const serveur = { etat: { etape: 'lobby' }, noms: [] };
    // Partie simulée : attendre() vérifie la condition à chaque relecture (toutes les 5 ms ici), comme la librairie
    const partie = {
        attendre(condition, { nom, signal }) {
            serveur.noms.push(nom);
            return new Promise((fin) => {
                const minuteur = setInterval(() => {
                    if (signal.aborted) { clearInterval(minuteur); fin(null); return; }
                    const valeur = condition(serveur.etat, null);
                    if (valeur) { clearInterval(minuteur); fin(valeur); }
                }, 5);
            });
        },
    };
    const patienter = (ms) => new Promise((r) => setTimeout(r, ms));
    const attentes = new Map();
    const recus = [];
    assert.equal(attendreAnnonce(partie, attentes, 'depart', departDeLaPartie, (v) => recus.push(v)), true);
    assert.equal(attendreAnnonce(partie, attentes, 'depart', departDeLaPartie), false, 'déjà en attente');
    await patienter(20);
    assert.deepEqual(recus, []);
    serveur.etat = { etape: 'en_cours' }; // le leader lance ; la publication n'arrive pas
    await patienter(20);
    assert.deepEqual(recus, [true], 'départ relu');
    assert.equal(attentes.size, 0);
    assert.deepEqual(serveur.noms, ['depart']);

    serveur.etat = { etape: 'lobby' };
    attendreAnnonce(partie, attentes, 'depart', departDeLaPartie, (v) => recus.push(v));
    abandonnerAttentes(attentes);
    serveur.etat = { etape: 'hors' };
    await patienter(20);
    assert.deepEqual(recus, [true], 'abandonnée : rien de plus');
    assert.equal(attendreAnnonce({}, new Map(), 'depart', departDeLaPartie), false, 'sans attendre() : rien');
});

test('éditeur des énigmes (#411) : ajouter, retirer (jamais la dernière), déplacer sans sortir, modifier sans muter', async () => {
    const { ajouter, deplacer, modifier, retirer } = await import('../src/logique/editeur.js');
    const liste = [{ question: 'A', solution: '•••' }, { question: 'B', solution: 'b' }];
    assert.deepEqual(ajouter(liste).at(-1), { question: '', solution: '' });
    assert.deepEqual(retirer(liste, 0), [{ question: 'B', solution: 'b' }]);
    assert.equal(retirer([liste[0]], 0).length, 1, 'le schéma demande au moins une énigme');
    assert.deepEqual(deplacer(liste, 1, -1).map((e) => e.question), ['B', 'A']);
    assert.equal(deplacer(liste, 0, -1), liste, 'hors de la liste : inchangée');
    assert.equal(deplacer(liste, 1, 1), liste);
    assert.equal(modifier(liste, 1, 'question', 'C')[1].question, 'C');
    assert.equal(liste[1].question, 'B', 'liste d’origine intacte');
});

test('énigme à badge (#619) : reconnue à son réglage, et la solution livrée est celle que le jeu envoie', () => {
    assert.equal(attendBadge({ question: 'A', badge: true }), true);
    for (const autre of [{ question: 'A' }, { badge: false }, { badge: 'oui' }, null, undefined]) assert.equal(attendBadge(autre), false);
    const { default: livrees } = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url))).configSchema.properties.enigmes;
    const aBadge = livrees.filter(attendBadge);
    assert.ok(aBadge.length > 0);
    assert.ok(aBadge.every((e) => e.solution === REPONSE_BADGE));
});
