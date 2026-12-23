/*
 * Mission jouée seul (#574) : la partie solo est réglée au niveau joué avant son départ (qui fige le niveau), sinon
 * `mission.terminee` serait jugé au niveau par défaut du musée. Fausse librairie : l'ordre des appels.
 */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

const erreur = (code) => Object.assign(new Error(code), { code });
let appels = [];
let difficulte = null;
let refus = null;
const partie = {
    etat: () => ({ etape: 'lobby', difficulte }),
    creer: async () => { appels.push('creer'); },
    regler: async (reglages) => {
        appels.push(['regler', reglages]);
        if (refus) throw refus;
    },
    demarrer: async (id) => { appels.push(['demarrer', id]); },
};
class NavinumAPI {
    constructor() { this.multijoueur = { partie: () => partie }; }
}
NavinumAPI.erreurs = { est: (e, code) => e?.code === code };
globalThis.window = { NavinumAPI, location: { search: '' } };
globalThis.document = { title: 'Essai', getElementById: () => null };

const { commencerMission, preparerPartie } = await import('../src/partie.js');
preparerPartie('essai');
const mission = { id: 'm', destination: 0, index: 0 };

beforeEach(() => {
    appels = [];
    difficulte = { id: 'court', figee: false };
    refus = null;
});

test('le niveau joué est envoyé entre la création et le départ', async () => {
    await commencerMission(mission, 'Ana', 'long');
    assert.deepEqual(appels, ['creer', ['regler', { difficulte: 'long' }], ['demarrer', 'm']]);
});

test('rien à envoyer : niveau déjà celui de la partie, jeu ou partie sans niveaux', async () => {
    await commencerMission(mission, 'Ana', 'court');
    await commencerMission(mission, 'Ana', null);
    difficulte = null;
    await commencerMission(mission, 'Ana', 'long');
    assert.deepEqual(appels.filter((a) => a[0] === 'regler'), []);
});

test('niveau que le musée ne propose plus : la mission se joue quand même ; toute autre erreur arrête le départ', async (t) => {
    t.mock.method(console, 'warn', () => {});
    refus = erreur('DIFFICULTE_INVALIDE');
    await commencerMission(mission, 'Ana', 'long');
    assert.deepEqual(appels.at(-1), ['demarrer', 'm']);
    refus = erreur('RESEAU');
    await assert.rejects(commencerMission(mission, 'Ana', 'long'), { code: 'RESEAU' });
    assert.notDeepEqual(appels.at(-1), ['demarrer', 'm']);
});
