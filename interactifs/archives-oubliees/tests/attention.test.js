// Appel d'attention des boutons (#322) : à chaque nouvelle occasion, éteint dès qu'on a agi, jamais pour la même.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLASSE_ATTENTION, appliquerAttention, suiviAttention } from '../src/interface/attention.js';

test('suiviAttention : nouvelle occasion → appel ; agir l’éteint ; la même occasion ne rappelle plus', () => {
    const s = suiviAttention();
    assert.deepEqual(s.occasion(null), { appel: false, nouvelle: false }, 'rien à faire');
    assert.deepEqual(s.occasion('objet:globe'), { appel: true, nouvelle: true });
    assert.deepEqual(s.occasion('objet:globe'), { appel: true, nouvelle: false }, 'toujours devant : l’appel continue');
    s.agi();
    assert.deepEqual(s.occasion('objet:globe'), { appel: false, nouvelle: false }, 'a agi : éteint');
    assert.deepEqual(s.occasion('objet:lunette'), { appel: true, nouvelle: true }, 'autre objet : nouvel appel');
});

test('suiviAttention : s’éloigner puis revenir est une nouvelle occasion', () => {
    const s = suiviAttention();
    s.occasion('porte:observatoire');
    s.agi();
    assert.deepEqual(s.occasion(null), { appel: false, nouvelle: true }, 'éloigné : l’appel disparaît');
    assert.deepEqual(s.occasion('porte:observatoire'), { appel: true, nouvelle: true }, 'de retour : il repart');
    assert.equal(s.cle, 'porte:observatoire');
});

test('appliquerAttention : classe posée, retirée, relancée à chaque nouvelle occasion', () => {
    const classes = new Set();
    const journal = [];
    const bouton = {
        classList: { add: (c) => { classes.add(c); journal.push(`+${c}`); }, remove: (c) => { classes.delete(c); journal.push(`-${c}`); } },
        get offsetWidth() { journal.push('reflow'); return 0; },
    };
    appliquerAttention(bouton, { appel: true, nouvelle: true });
    assert.ok(classes.has(CLASSE_ATTENTION));
    assert.deepEqual(journal, [`-${CLASSE_ATTENTION}`, 'reflow', `+${CLASSE_ATTENTION}`], 'retirée puis remise : l’animation repart');
    appliquerAttention(bouton, { appel: false, nouvelle: false });
    assert.ok(!classes.has(CLASSE_ATTENTION));
    assert.doesNotThrow(() => appliquerAttention(null, { appel: true, nouvelle: true }));
});
