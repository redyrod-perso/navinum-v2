// Bug : la bordure de la réponse choisie restait sur la réponse au même emplacement à la question suivante
// (survol « collant » des écrans tactiles sur un bouton réutilisé d'une question à l'autre).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleReponse } from '../src/logique/partie.js';

test('cleReponse : des boutons de réponse neufs à chaque question', () => {
    assert.notEqual(cleReponse(0, 1), cleReponse(1, 1), 'même emplacement, question suivante : autre bouton');
    assert.notEqual(cleReponse(0, 1), cleReponse(0, 2));
    assert.equal(cleReponse(3, 2), cleReponse(3, 2), 'stable pendant la question');
});

test('styles : le survol des réponses seulement avec un vrai pointeur (@media (hover: hover))', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    // Chaque règle « .etiquette…:hover » doit se trouver dans un bloc @media (hover: hover)
    const regles = [...css.matchAll(/\.etiquette[^{,]*:hover/g)];
    assert.ok(regles.length > 0, 'règle de survol des réponses présente');
    for (const regle of regles) {
        const avant = css.slice(0, regle.index);
        const media = avant.lastIndexOf('@media (hover: hover)');
        assert.ok(media !== -1, `${regle[0]} hors de @media (hover: hover)`);
        // Le bloc @media n'est pas refermé entre son ouverture et la règle
        let profondeur = 0;
        for (const c of avant.slice(avant.indexOf('{', media))) profondeur += c === '{' ? 1 : c === '}' ? -1 : 0;
        assert.ok(profondeur > 0, `${regle[0]} hors de @media (hover: hover)`);
    }
});
