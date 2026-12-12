// Commandes (#427) : joystick et clavier communs (api.commandes) ; ici, le pas immédiat quand la direction change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pasImmediat, REPETITION } from '../src/affichage/commandes.js';

test('#427 : un pas tout de suite quand la direction tenue change ou reprend, rien sinon', () => {
    assert.equal(pasImmediat(null, 'haut'), 'haut', 'premier appui');
    assert.equal(pasImmediat('haut', 'gauche'), 'gauche', 'on tourne sans lâcher');
    assert.equal(pasImmediat('haut', 'haut'), null, 'même direction : la répétition s’en charge');
    assert.equal(pasImmediat('haut', null), null, 'tout lâché');
    assert.equal(REPETITION, 200, '5 pas par seconde');
});
