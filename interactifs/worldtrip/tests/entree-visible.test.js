/*
 * « Entrer » (#689) : l'appui se voit avant tout travail, et l'écran de chargement ne s'efface que sur une ville qui répond.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './faux-dom-images.js';

const lire = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const main = lire('../src/main.js');
const monde = lire('../src/scene/monde.js');
/** Les morceaux sont-ils dans `texte`, dans cet ordre ? */
const dansLOrdre = (texte, ...morceaux) => {
    let ou = -1;
    for (const m of morceaux) {
        const suivant = texte.indexOf(m, ou + 1);
        assert.ok(suivant > ou, `« ${m} » absent, ou trop tôt`);
        ou = suivant;
    }
};
const corps = (texte, debut) => texte.slice(texte.indexOf(debut), texte.indexOf('\n}\n', texte.indexOf(debut)));

test('« Entrer » : « On y va… » sur le bouton touché, second appui ignoré, rendu si l’entrée est refusée', async () => {
    const { ecranChargement } = await import('../src/ecrans/chargement.js');
    let entrees = 0;
    const ecran = ecranChargement({ titre: 'Ici' }, { entrer: () => { entrees += 1; ecran.occuper(); }, nouvellePartie() {}, choisir() {}, revoir() {} });
    const entrer = ecran.racine.querySelector('.wt-chargement__entrer');
    ecran.pret();
    entrer.ecoutes.click();
    entrer.ecoutes.click();
    assert.equal(entrees, 1);
    assert.deepEqual([entrer.getAttribute('aria-busy'), entrer.getAttribute('data-attente'), entrer.disabled], ['true', 'On y va…', false]);
    ecran.pret();
    assert.equal(entrer.getAttribute('aria-busy'), 'true', 'la suite du chargement n’y change rien');
    ecran.refuser('Niveau non enregistré.');
    assert.deepEqual([entrer.getAttribute('aria-busy'), entrer.disabled], [null, false]);
    entrer.ecoutes.click();
    assert.equal(entrees, 2);
});

test('main.js : une image affichée avant le travail ; la ville chauffe derrière l’écran, puis il s’efface, d’un coup en mouvements réduits', () => {
    dansLOrdre(corps(main, 'async function entrerAuNiveau()'), 'choix.ecran.occuper(', 'await api.boutons.image()', 'niveauDuGroupe()', 'majNiveau()');
    dansLOrdre(corps(main, 'async function ouvrirLaVille('), 'monde.reprendre(', 'await monde.chauffer(', 'entrer(exploration, monde, place)', 'mouvementsReduits(', 'app.append(voile)');
    // Ville suivante, niveau suivant : l'écran de chargement se montre avant que l'ancienne ville soit libérée
    dansLOrdre(corps(main, 'function quitterLaScene()'), 'monde.arreter()', 'api.boutons.image().then(() => monde.liberer())');
});

test('monde.js : ce qui ne dépend pas du niveau est prêt avant l’appui, par morceaux', () => {
    dansLOrdre(monde, 'const choisi = contenu()', 'await imageVue()', 'await creerVie(', 'await dessinerParLots()', 'await choisi', 'const obstaclesScene');
});
