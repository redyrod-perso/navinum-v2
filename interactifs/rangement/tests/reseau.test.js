// Lien avec l'équipe (#347) : équipe locale (hors ligne) et équipe en ligne (sur la partie de la librairie).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BATTEMENT, equipeEnLigne, equipeLocale, SIGNAL_POSITION } from '../src/reseau/equipe.js';
import { Abandon } from '../src/logique/equipe.js';

test('équipe locale : le joueur et son bot ; modifier() applique et prévient les écouteurs ; un abandon ne change rien', async () => {
    const equipe = equipeLocale({ moi: 'vous', bot: 'Nellie' });
    assert.equal(equipe.enLigne, false);
    assert.deepEqual(equipe.joueurs().map(j => [j.nom, j.bot]), [['vous', false], ['Nellie', true]]);
    assert.deepEqual(equipe.presents(), ['vous']);
    assert.deepEqual(equipe.bots(), [{ id: 'bot-1', nom: 'Nellie', niveau: 'moyen' }], 'niveau moyen par défaut');
    assert.equal(equipeLocale({ moi: 'vous', bot: 'Nellie', niveau: 'difficile' }).bots()[0].niveau, 'difficile');
    const recus = [];
    const arret = equipe.onEtat((e) => recus.push(e));
    assert.deepEqual(await equipe.modifier((e) => ({ n: (e?.n ?? 0) + 1 })), { n: 1 });
    await equipe.modifier((e) => ({ n: e.n + 1 }));
    await assert.rejects(equipe.modifier(() => { throw new Abandon('vu'); }), Abandon);
    await Promise.resolve();
    assert.deepEqual(equipe.actuel(), { n: 2 });
    assert.deepEqual(recus, [{ n: 1 }, { n: 2 }]);
    arret();
    await equipe.modifier((e) => ({ n: e.n + 1 }));
    await Promise.resolve();
    assert.equal(recus.length, 2, 'désabonné');
});

test('équipe en ligne : état partagé par modifier(), positions par la brique de la librairie (signal pos, au nom d\'un bot)', async () => {
    const envoyes = [];
    let ecouteurPosition = null;
    let ecouteurEtat = null;
    let options = null;
    let arretees = 0;
    const partie = {
        etat: () => ({ moi: 'Ada', joueurs: [{ nom: 'Ada' }, { nom: 'Bao', parti: true }], presents: ['Ada', 'Bao'] }),
        bots: () => [],
        etatPartage: { modifier: async (fn) => ({ etat: fn({ n: 1 }), version: 2 }), actuel: () => ({ etat: { n: 1 }, version: 1 }) },
        onEtatPartage: (cb) => { ecouteurEtat = cb; return () => { ecouteurEtat = null; }; },
        // Brique positions (#369) : déduplication, battement et renvoi sont testés avec la librairie
        positions: (o) => {
            options = o;
            return {
                envoyer: (donnees, opts) => envoyes.push([donnees, opts]),
                onPosition: (cb) => { ecouteurPosition = cb; return () => {}; },
                oublier: () => {},
                arreter: () => { arretees += 1; },
            };
        },
    };
    const equipe = equipeEnLigne(partie);
    assert.deepEqual(options, { type: SIGNAL_POSITION, battement: BATTEMENT });
    assert.equal(BATTEMENT, 3000, 'battement de la malle : 3 s');
    assert.equal(equipe.moi(), 'Ada');
    assert.deepEqual(equipe.actuel(), { n: 1 });
    assert.deepEqual(await equipe.modifier((e) => ({ n: e.n + 1 })), { n: 2 });
    const etats = [];
    const arret = equipe.onEtat((e) => etats.push(e));
    ecouteurEtat({ etat: { n: 3 }, version: 3, joueur: 'Bao', moi: false });
    assert.deepEqual(etats, [{ n: 3 }]);
    arret();
    assert.equal(ecouteurEtat, null);
    equipe.signaler({ x: 1, y: 2, e: 0 });
    equipe.signaler({ x: 3, y: 4, e: 0 }, 'bot-1');
    assert.deepEqual(envoyes, [[{ x: 1, y: 2, e: 0 }, {}], [{ x: 3, y: 4, e: 0 }, { bot: 'bot-1' }]]);
    const positions = [];
    equipe.onPosition((nom, d) => positions.push([nom, d.x]));
    ecouteurPosition({ type: 'pos', joueur: 'Bao', donnees: { x: 5, y: 1, e: 0 }, moi: false, pilote: false });
    ecouteurPosition({ type: 'pos', joueur: 'Bao', donnees: 0, moi: false, pilote: false });
    assert.deepEqual(positions, [['Bao', 5]], 'données vides ignorées');
    equipe.arreter();
    assert.equal(arretees, 1, 'débrancher l\'équipe arrête la brique');
});
