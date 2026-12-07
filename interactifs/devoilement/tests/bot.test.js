// Bot de Dévoilement (#334) : parties simulées sans écran, un bot contre les ennemis des niveaux par défaut, et bots
// face à face.
// Peu de manches ici (temps de la CI), jouées en parallèle sur les cœurs ; `npm run tournoi` en joue des centaines
// pour régler les niveaux.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jouerEnParallele, jouerManche, niveauxParDefaut } from '../outils/simulation.js';
import { CALCULS_PAR_SECONDE, creerBot, decider, NIVEAUX_BOT, securite } from '../src/logique/bot.js';
import { creerNiveau, pas } from '../src/logique/moteur.js';
import { normaliserNiveau } from '../src/logique/niveaux.js';
import { TRACE, indice } from '../src/logique/grille.js';

const niveaux = niveauxParDefaut();
const IMAGE = 1 / 30;
const GRAINES = [1, 2];
const travaux = Object.keys(NIVEAUX_BOT).flatMap((bot) => [1, 4].flatMap((rang) => GRAINES.map((graine) => ({ bot, rang, graine }))));
// Dans le jeu : le bot est le second mineur, à côté de celui du joueur (ici immobile)
const aDeux = [1].map((graine) => ({ bot: 'moyen', rang: 3, graine, joueurs: 2 }));
// Face à face (chacun à son tour au premier départ) : le plus fort contre le plus faible
const duels = [['difficile', 'facile'], ['moyen', 'facile']].flatMap((paire) => [1, 4].flatMap((rang) => GRAINES.map((graine) => ({
    paire, rang, graine, bots: graine % 2 ? paire : [...paire].reverse(),
}))));
const resultats = await jouerEnParallele([...travaux, ...aDeux, ...duels], { image: IMAGE, dureeMax: 150 });
const manches = {};
for (const bot of Object.keys(NIVEAUX_BOT)) manches[bot] = resultats.filter((r) => r.bot === bot && !r.joueurs);
const faceAFace = resultats.filter((r) => r.paire);
const de = (m, bot) => m.joueurs.find((j) => j.bot === bot);

test('hasard reproductible : une graine donne toujours la même manche', () => {
    const une = jouerManche(niveaux[3], { bot: 'moyen', graine: 7, image: IMAGE, dureeMax: 60 });
    const deux = jouerManche(niveaux[3], { bot: 'moyen', graine: 7, image: IMAGE, dureeMax: 60 });
    assert.deepEqual(une, deux);
    const autre = jouerManche(niveaux[3], { bot: 'moyen', graine: 8, image: IMAGE, dureeMax: 60 });
    assert.notDeepEqual(une, autre, 'une autre graine, une autre manche');
});

test('le bot ne touche pas au hasard du moteur (il a le sien) : les ennemis bougent comme sans lui', () => {
    const avec = creerNiveau(niveaux[2], { joueurs: 1, graine: 5 });
    const sans = creerNiveau(niveaux[2], { joueurs: 1, graine: 5 });
    const bot = creerBot('difficile', 9);
    for (let k = 0; k < 45; k += 1) {
        pas(avec, IMAGE, [decider(bot, avec, 0, IMAGE)]);
        pas(sans, IMAGE, [null]);
    }
    assert.deepEqual(avec.rodeurs.map((r) => r.angle), sans.rodeurs.map((r) => r.angle));
});

test('jamais plus vite qu’un joueur : pas plus de cases que la vitesse du mineur ne le permet', () => {
    for (const [bot, liste] of Object.entries(manches)) {
        for (const m of liste) assert.ok(m.exces <= 1, `${bot}, niveau ${m.rang}, graine ${m.graine} : ${m.exces} case(s) d’avance`);
    }
});

test('jamais immobile dans le voile, hors des arrêts voulus du facile et (rarement) du moyen', () => {
    for (const m of manches.difficile) assert.equal(m.immobile, 0, `difficile, niveau ${m.rang}, graine ${m.graine}`);
    for (const m of manches.moyen) assert.ok(m.immobile / m.duree < 0.02, `moyen : ${m.immobile} s sur ${m.duree} s`);
    for (const m of manches.facile) assert.ok(m.immobile / m.duree < 0.06, `facile : ${m.immobile} s sur ${m.duree} s`);
});

test('le facile ne perd pas toutes ses vies en boucle au niveau 1, et le finit', () => {
    for (const m of manches.facile.filter((x) => x.rang === 1)) {
        assert.ok(m.viesPerdues < 3, `graine ${m.graine} : ${m.viesPerdues} vies perdues`);
        assert.equal(m.fin, 'objectif', `graine ${m.graine} : ${m.fin}`);
    }
});

test('le difficile fait mieux que le facile dans la grande majorité des manches, le moyen entre les deux', () => {
    // Mieux : réussir quand l'autre échoue, ou réussir plus vite (même niveau, même graine : mêmes ennemis au départ)
    const mieux = (a, b) => (a.reussi && !b.reussi) || (a.reussi && b.reussi && a.duree < b.duree) || (!a.reussi && !b.reussi && a.pourcentage > b.pourcentage);
    const part = (a, b) => manches[a].filter((m, k) => mieux(m, manches[b][k])).length / manches[a].length;
    assert.ok(part('difficile', 'facile') >= 0.8, `difficile mieux que facile : ${part('difficile', 'facile')}`);
    assert.ok(part('moyen', 'facile') >= 0.6, `moyen mieux que facile : ${part('moyen', 'facile')}`);
    assert.ok(part('difficile', 'moyen') >= 0.6, `difficile mieux que moyen : ${part('difficile', 'moyen')}`);
});

test('le choix de la cible est étalé : jamais plus de captures simulées par image que le budget (pas d’à-coup)', () => {
    const etat = creerNiveau(niveaux[5], { joueurs: 1, graine: 3 });
    const bot = creerBot('difficile', 4);
    const budget = Math.ceil(IMAGE * CALCULS_PAR_SECONDE);
    let captures = 0;
    for (let k = 0; k < 30 * 40 && !etat.fini; k += 1) {
        const avant = bot.calculs;
        const direction = decider(bot, etat, 0, IMAGE);
        assert.ok(bot.calculs - avant <= budget, `image ${k} : ${bot.calculs - avant} captures simulées`);
        captures += pas(etat, IMAGE, [direction]).filter((e) => e.type === 'capture').length;
    }
    assert.ok(captures >= 5, `${captures} zones fermées en 40 s`);
});

test('dans le jeu, avec le joueur : le bot (second mineur) joue sa manche sans toucher au mineur du joueur', () => {
    for (const m of resultats.filter((r) => r.joueurs === 2)) {
        assert.ok(m.pourcentage >= 25, `graine ${m.graine} : ${m.pourcentage} % dévoilés par le bot`);
        assert.ok(m.viesPerdues < 3, `graine ${m.graine} : ${m.viesPerdues} vies perdues`);
        assert.ok(m.exces <= 1);
    }
});

test('face à face : le difficile bat le facile, le moyen aussi (classement à la surface)', () => {
    for (const [fort, faible] of [['difficile', 'facile'], ['moyen', 'facile']]) {
        const manchesDuel = faceAFace.filter((m) => m.paire[0] === fort);
        const gagnees = manchesDuel.filter((m) => de(m, fort).rang < de(m, faible).rang).length;
        assert.ok(gagnees / manchesDuel.length >= 0.75, `${fort} contre ${faible} : ${gagnees} manches gagnées sur ${manchesDuel.length}`);
        for (const m of manchesDuel) for (const j of m.joueurs) assert.ok(j.exces <= 1, `${j.bot} : trop rapide`);
    }
});

test('face à face : le facile n’attaque pas (au plus une zone refermée sur un tracé ouvert après son choix) ; le difficile, si', () => {
    const facile = faceAFace.reduce((n, m) => n + de(m, 'facile').attaques, 0);
    const difficile = faceAFace.filter((m) => m.paire[0] === 'difficile').reduce((n, m) => n + de(m, 'difficile').attaques, 0);
    assert.ok(facile <= 1, `${facile} mèche(s) allumée(s) par le facile`);
    assert.ok(difficile >= 1 && difficile > facile, `${difficile} mèche(s) allumée(s) par le difficile`);
});

/**
 * Plateau 40 × 20 à deux : le mineur 0 (piloté par le test) trace depuis le bord haut, de (5, 0) : une case vers le
 * bas puis vers la droite, le long du bord. Le bot (rang 1) est posé sur le bord haut, en (x, 0).
 */
function tracéLeLongDuBord(niveauBot, x) {
    const etat = creerNiveau(normaliserNiveau({ objectif: 99, rodeurs: 1, gardiens: 0, bonus: false }), { largeur: 40, hauteur: 20 });
    etat.rodeurs = [{ x: 35, y: 15, angle: 0 }];
    etat.niveau.vitesse = 0.3;
    etat.joueurs[0].curseur = { x: 5, y: 0 };
    etat.joueurs[1].curseur = { x, y: 0 };
    pas(etat, 0.05, ['bas', null]);
    while (etat.joueurs[0].trace.length < 8) pas(etat, 0.01, ['droite', null]);
    return { etat, bot: creerBot(niveauBot, 3) };
}

test('attaque au passage (moyen) : un tracé adverse juste à côté, il y entre et allume sa mèche', () => {
    const { etat, bot } = tracéLeLongDuBord('moyen', 9); // juste au-dessus du tracé, en (9, 1)
    assert.equal(etat.grille.cases[indice(etat.grille, 9, 1)], TRACE);
    assert.equal(decider(bot, etat, 1, IMAGE), 'bas');
    // La flèche tenue quelques images (le mineur avance de moins d'une case par image)
    const evenements = [];
    for (let k = 0; k < 5; k += 1) evenements.push(...pas(etat, IMAGE, [null, decider(bot, etat, 1, IMAGE)]));
    assert.ok(evenements.some((e) => e.type === 'contact' && e.joueur === 0 && e.par === 1));
    // Le facile, à la même place, ne le touche pas
    const facile = tracéLeLongDuBord('facile', 9);
    for (let k = 0; k < 20; k += 1) {
        const d = decider(facile.bot, facile.etat, 1, IMAGE);
        assert.ok(!pas(facile.etat, IMAGE, ['droite', d]).some((e) => e.type === 'contact'), 'le facile ne touche pas le tracé');
    }
});

test('attaque de loin (difficile) : il longe le bord jusqu’au tracé adverse et y allume la mèche', () => {
    const { etat, bot } = tracéLeLongDuBord('difficile', 24);
    let contact = null;
    for (let k = 0; k < 30 && !contact; k += 1) {
        contact = pas(etat, IMAGE, [null, decider(bot, etat, 1, IMAGE)]).find((e) => e.type === 'contact');
    }
    assert.ok(contact, 'mèche allumée en moins d’une seconde');
    assert.deepEqual([contact.joueur, contact.par], [0, 1]);
});

test('les autres mineurs comptent comme un danger : un tracé ouvert à côté de l’un d’eux est peu sûr', () => {
    const etat = creerNiveau(normaliserNiveau({ objectif: 99, rodeurs: 1, gardiens: 0, bonus: false }), { largeur: 40, hauteur: 20 });
    etat.rodeurs = [{ x: 35, y: 15, angle: 0 }];
    const [autre, moi] = etat.joueurs;
    autre.curseur = { x: 12, y: 0 };
    const cases = [indice(etat.grille, 10, 1), indice(etat.grille, 10, 2), indice(etat.grille, 10, 3)];
    assert.ok(securite(etat, cases, 1) > 2, 'rôdeur loin : sûr (sans compter les mineurs)');
    assert.ok(securite(etat, cases, 1, moi) < 0.5, 'un autre mineur à deux cases : peu sûr');
});
