/*
 * Mission faite seul, retrouvée après une longue absence (#809) : on y revient sans rien demander, à l'étape où elle en était ; une partie
 * à plusieurs garde le choix « Reprendre / Nouvelle partie ». Fausse librairie ; la garde de la partie est testée côté serveur
 * (tests/Functional/PartieSeulTest.php) et dans la librairie.
 */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const EN_COURS = { etape: 'en_cours', groupe: 'g' };
let appels = [];
let attente = null;
let silencieuse = null;
const partie = {
    reprendre: async (options) => {
        appels.push(options?.forcer === true);
        return options?.forcer ? EN_COURS : silencieuse;
    },
    repriseEnAttente: () => attente,
};
class NavinumAPI {
    constructor() {
        this.multijoueur = { partie: () => partie };
        this.incidents = { repere() {} };
    }
}
NavinumAPI.erreurs = { est: (e, code) => e?.code === code };
globalThis.window = { NavinumAPI, location: { search: '' } };
globalThis.document = { title: 'Essai', getElementById: () => null };
const { preparerPartie, reprendrePartie } = await import('../src/partie.js');
preparerPartie('essai');

beforeEach(() => {
    appels = [];
    silencieuse = null;
    attente = { code: 'AAAA', nom: 'Ana', depuis: 20 * 60_000, seul: true };
});

test('mission en cours, page rouverte après des heures : la partie est reprise sans rien demander', async () => {
    assert.equal(await reprendrePartie({ seul: true }), EN_COURS);
    assert.deepEqual(appels, [false, true]);
});

test('retour rapide : la reprise silencieuse suffit', async () => {
    silencieuse = EN_COURS;
    assert.equal(await reprendrePartie({ seul: true }), EN_COURS);
    assert.deepEqual(appels, [false]);
});

test('partie à plusieurs, pas de mission en cours, ou rien de gardé : comme avant', async () => {
    attente.seul = false;
    assert.equal(await reprendrePartie({ seul: true }), null);
    attente.seul = true;
    assert.equal(await reprendrePartie(), null);
    attente = null;
    assert.equal(await reprendrePartie({ seul: true }), null);
    assert.ok(!appels.includes(true));
});

test('le jeu dit qu’une mission est en cours, et le manifeste garde la partie d’un joueur seul', () => {
    const lire = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.match(lire('../src/main.js'), /reprendrePartie\(\{ seul: Boolean\(jeu\.missions\.enCours\) \}\)/);
    const { delai, seul } = JSON.parse(lire('../public/navinum.json')).configSchema['x-navinum'].retour;
    assert.ok(seul >= 24 * 3600, 'une nuit entière');
    assert.equal(delai, 900, 'à plusieurs : inchangé');
});
