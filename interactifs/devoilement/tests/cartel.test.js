// Ouverture du cartel : la première réponse du quiz ne doit pas être sélectionnée d'avance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { focusCartel } from '../src/affichage/focus.js';

/** Cartel minimal : note l'élément qui reçoit le focus. */
function cartel() {
    const c = { focus: null };
    c.querySelector = (cible) => ({ focus: () => { c.focus = cible; } });
    return c;
}

test('cartel avec une question : le focus va au titre, jamais à une réponse', () => {
    const c = cartel();
    focusCartel(c, true);
    assert.equal(c.focus, 'h2');
});

test('cartel sans question : le focus va au bouton suivant', () => {
    const c = cartel();
    focusCartel(c, false);
    assert.equal(c.focus, 'button');
});
