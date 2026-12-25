// Textes calculés des écrans (#370) : durée, bilan, noms affichés, lignes de la fin. Logique pure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COUT_RETOUR } from '../src/logique/equipe.js';
import { duree, lignesJoueurs, majuscule, nomAffiche, resumeBilan } from '../src/logique/libelles.js';

const t = JSON.parse(readFileSync(new URL('../src/themes/voyage/textes.json', import.meta.url)));

test('durée et majuscule', () => {
    assert.equal(duree(0), '0:00');
    assert.equal(duree(65000), '1:05');
    assert.equal(duree(64001), '1:05', 'arrondie à la seconde au-dessus');
    assert.equal(majuscule('entrepôt'), 'Entrepôt');
    assert.equal(majuscule(''), '');
    assert.equal(majuscule(undefined), '');
});

test('bilan d\'un entrepôt : pluriels, caisses passées et poussées défaites seulement s\'il y en a', () => {
    assert.equal(resumeBilan({ fixees: [1], passer: [], erreurs: 0, retours: 0, score: 120 }, t),
        '1 caisse rangée · 0 erreur · 120 points');
    assert.equal(resumeBilan({ fixees: [1, 2], passer: [3, 4], erreurs: 2, retours: 2, score: 80 }, t),
        `2 caisses rangées, 2 passées · 2 erreurs · 2 poussées défaites (−${2 * COUT_RETOUR}) · 80 points`);
});

test('nom affiché : « toi », bot marqué', () => {
    assert.equal(nomAffiche({ nom: 'Léa' }, 'Léa'), 'toi');
    assert.equal(nomAffiche({ nom: 'Sam' }, 'Léa'), 'Sam');
    assert.equal(nomAffiche({ nom: 'Mo', bot: true }, 'Léa'), 'Mo (robot)');
});

test('lignes de la fin : résultats du serveur, bot sans résultat, totaux seulement seul à l\'entraînement', () => {
    const joueurs = [{ nom: 'Léa' }, { nom: 'Sam' }, { nom: 'Mo', bot: true }];
    const serveur = [{ nom: 'Léa', score: 3, erreurs: 1 }, { nom: 'Mo', score: 9, erreurs: 0 }];
    assert.deepEqual(lignesJoueurs({ joueurs, moi: 'Léa', serveur }, t), ['Toi : 3 caisses rangées, 1 erreur', 'Sam', 'Mo (robot)']);
    const p = { inventaire: [4], erreurs: { 4: 1, 6: 2 } };
    const seul = [{ nom: 'toi' }, { nom: 'Mo', bot: true }];
    assert.deepEqual(lignesJoueurs({ joueurs: seul, moi: 'toi', entrainement: true, p }, t), ['Toi : 1 caisse rangée, 3 erreurs', 'Mo (robot)']);
    assert.deepEqual(lignesJoueurs({ joueurs, moi: 'Léa', entrainement: true, p }, t), ['Toi', 'Sam', 'Mo (robot)'],
        'à plusieurs : aucune valeur par joueur');
});
