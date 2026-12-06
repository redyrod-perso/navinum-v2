// Bot de Dévoilement (#334) : parties simulées sans écran, un bot seul contre les ennemis des niveaux par défaut.
// Peu de manches ici (temps de la CI) ; `npm run tournoi` en joue des centaines pour régler les niveaux.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jouerManche, niveauxParDefaut } from '../outils/simulation.js';
import { creerBot, decider, NIVEAUX_BOT } from '../src/logique/bot.js';
import { creerNiveau, pas } from '../src/logique/moteur.js';

const niveaux = niveauxParDefaut();
const IMAGE = 1 / 30;
const GRAINES = [1, 2, 3, 4];
const manches = {};
for (const bot of Object.keys(NIVEAUX_BOT)) {
    manches[bot] = [1, 4].flatMap((rang) => GRAINES.map((graine) => ({ rang, graine, ...jouerManche(niveaux[rang - 1], { bot, graine, image: IMAGE, dureeMax: 240 }) })));
}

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
