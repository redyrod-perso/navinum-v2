import test from 'node:test';
import assert from 'node:assert/strict';
import { fusionnerInventaire, INVENTAIRE_MAX, indicesRevele, inventaireDe, MEMOIRE_OCTETS, pagesDuCarnet, verdictDeja } from '../src/logique/savoir.js';

test('verdict « déjà réglé » : juste si trouvé, faux si passé, inconnu sinon (le jeu redemandera)', () => {
    const epreuve = { resolus: [{ index: 3 }], passes: [{ index: 5 }] };
    assert.equal(verdictDeja(epreuve, 3), true, 'trouvé par un autre appareil');
    assert.equal(verdictDeja(epreuve, 5), false, 'passé à la fin du temps');
    assert.equal(verdictDeja(epreuve, 4), null, 'l\'épreuve reçue ne le dit pas encore');
    assert.equal(verdictDeja(null, 3), null);
    assert.equal(verdictDeja({ resolus: [] }, 3), null, 'sans liste des passés');
});

test('carnet : mes pages (marquées partagées) et celles partagées par les autres, rien d\'autre', () => {
    const part = [{ element: '/carnets/0', valeur: 'Café et cacao' }, { element: '/carnets/4', valeur: 'Sucre et rhum' }, { element: '/autre/1', valeur: 'x' }];
    const partages = [
        { element: '/carnets/4', joueur: 'Léa', valeur: 'Sucre et rhum' },
        { element: '/carnets/2', joueur: 'Sam', valeur: 'Thé et soie' },
        { element: '/carnets/3', joueur: 'Sam', valeur: '' },
    ];
    const { miennes, equipe } = pagesDuCarnet(part, partages, 'Léa');
    assert.deepEqual(miennes, [
        { element: '/carnets/0', texte: 'Café et cacao', partagee: false },
        { element: '/carnets/4', texte: 'Sucre et rhum', partagee: true },
    ]);
    assert.deepEqual(equipe, [{ element: '/carnets/2', joueur: 'Sam', texte: 'Thé et soie' }], 'les miennes ne sont pas répétées ; page vide écartée');
    assert.deepEqual(pagesDuCarnet(null, null, 'Léa'), { miennes: [], equipe: [] });
});

test('indices du bot : textes révélés pour les objets de l\'entrepôt, dans leur ordre', () => {
    const indices = { 7: [{ texte: 'Collines d\'Asie' }, { texte: 'Canton' }], 2: [{ texte: 'Mer Noire' }], 9: [] };
    assert.deepEqual(indicesRevele(indices, [2, 4, 7, 9]), [
        { element: 2, textes: ['Mer Noire'] },
        { element: 7, textes: ['Collines d\'Asie', 'Canton'] },
    ]);
    assert.deepEqual(indicesRevele({ 3: [{ texte: 'Saïgon' }] }, [3]), [{ element: 3, textes: ['Saïgon'] }], 'rang en texte (JSON)');
    assert.deepEqual(indicesRevele(undefined, [1]), []);
});

test('inventaire du joueur : noms ajoutés sans doublon, autres clés de la mémoire gardées, taille bornée', () => {
    assert.deepEqual(fusionnerInventaire(null, ['Café', 'Thé']), { inventaire: ['Café', 'Thé'] });
    const memoire = { inventaire: ['Café'], tutoriel: true };
    assert.deepEqual(fusionnerInventaire(memoire, ['Thé', 'Café', '', 3]), { inventaire: ['Café', 'Thé'], tutoriel: true });
    assert.deepEqual(memoire.inventaire, ['Café'], 'la mémoire lue n\'est pas modifiée');
    assert.deepEqual(fusionnerInventaire({ inventaire: 'abîmé' }, ['Riz']).inventaire, ['Riz'], 'mémoire mal formée');
    const beaucoup = Array.from({ length: INVENTAIRE_MAX + 5 }, (_, i) => `Objet ${i}`);
    const borne = fusionnerInventaire(null, beaucoup).inventaire;
    assert.equal(borne.length, INVENTAIRE_MAX);
    assert.equal(borne.at(-1), `Objet ${INVENTAIRE_MAX + 4}`, 'les plus récents sont gardés');
    // 60 noms de 40 lettres accentuées dépasseraient les 4 Ko de la mémoire : les plus anciens sont oubliés
    const longs = Array.from({ length: INVENTAIRE_MAX }, (_, i) => `${'é'.repeat(37)}${String(i).padStart(3, '0')}`);
    const memoireLongue = fusionnerInventaire({ tutoriel: true }, longs);
    assert.ok(new TextEncoder().encode(JSON.stringify(memoireLongue)).length <= MEMOIRE_OCTETS);
    assert.equal(memoireLongue.inventaire.at(-1), longs.at(-1));
    assert.equal(memoireLongue.tutoriel, true);
    assert.deepEqual(inventaireDe({ inventaire: ['Riz', 2] }), ['Riz']);
    assert.deepEqual(inventaireDe(null), []);
});
