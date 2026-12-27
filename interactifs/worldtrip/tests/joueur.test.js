/*
 * Voyage commencé sans joueur (#677) : pseudo demandé à la première action à garder, voyage gardé en l'attendant, puis réuni
 * à celui du joueur. Fausse librairie : l'appareil (joueur), Navinum (mémoires) et l'onglet (attente).
 */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const navinum = { appareil: null, memoires: {}, attente: null, partis: [], panne: null };
class NavinumAPI {
    constructor() {
        this.poste = { actif: false };
        this.auth = {
            joueur: () => navinum.appareil,
            reprendre: async () => navinum.appareil,
            connecter: async ({ pseudo, memoriser }) => {
                assert.notEqual(memoriser, false, 'gardé sur l’appareil');
                navinum.appareil = { id: pseudo, pseudo, mode: 'invite' };
                return navinum.appareil;
            },
            allerSeConnecter: (options) => navinum.partis.push(options),
        };
        this.memoire = {
            lire: async () => {
                if (navinum.panne) throw navinum.panne;
                return navinum.memoires[navinum.appareil?.id] ?? null;
            },
            mettreEnAttente: (etat) => { navinum.attente = structuredClone(etat); return true; },
            attente: () => navinum.attente,
        };
    }
}
NavinumAPI.erreurs = {};
globalThis.window = { NavinumAPI, location: { search: '' } };
globalThis.document = { title: 'Essai', getElementById: () => null };

const { api, etatLocal } = await import('../src/etat.js');
const J = await import('../src/joueur.js');
const { lireMemoire, memoireAEcrire, reunir } = await import('../src/logique/carnet.js');

const destination = (rang, id) => ({ rang, scene: { id, lieux: [{ id: 'port' }, { id: 'phare' }] }, points: [{ type: 'objet', id: 'baril' }, { type: 'objet', id: 'corde' }], missions: [] });
const voyage = [destination(0, 'marche'), destination(1, 'quai')];
const etat = (plus = {}) => ({ ...lireMemoire(null, voyage), voyage, ...plus });

beforeEach(() => {
    Object.assign(navinum, { appareil: null, memoires: {}, attente: null, partis: [], panne: null });
    etatLocal.config = {};
    api.poste.actif = false;
});

test('pseudo : proposé, gardé sur l’appareil, espaces autour retirés, 2 à 40 caractères', async () => {
    assert.match(J.pseudoPropose(() => 0), /^Boussole 10$/);
    assert.ok(J.lirePseudo(J.pseudoPropose(() => 0.999)));
    assert.equal(J.lirePseudo('  Léa '), 'Léa');
    for (const non of ['', ' a ', null, 'x'.repeat(41)]) assert.equal(J.lirePseudo(non), null);
    assert.equal(await J.retrouverJoueur(), null);
    assert.deepEqual(await J.choisirPseudo('Léa'), { joueur: navinum.appareil, memoire: null });
    assert.equal((await J.retrouverJoueur()).joueur.pseudo, 'Léa', 'retrouvé après un rechargement');
    assert.equal(J.pseudoPropose(), 'Léa');
});

test('mémoire illisible : l’erreur remonte (rien n’est écrit par-dessus), sauf un jeu inconnu de Navinum', async () => {
    navinum.panne = Object.assign(new Error('coupé'), { code: 'RESEAU' });
    await assert.rejects(J.choisirPseudo('Léa'), { code: 'RESEAU' });
    navinum.panne = Object.assign(new Error('inconnu'), { code: 'INTROUVABLE' });
    assert.equal((await J.choisirPseudo('Léa')).memoire, null);
});

test('sans joueur, le voyage attend dans l’onglet ; aller se connecter le garde, avec sa ville', () => {
    const vu = memoireAEcrire(etat({ destination: 1, carnet: { lieux: ['1/quai'], objets: [], decouverts: ['1/phare'] } }));
    J.garderEnAttente(vu);
    const lu = lireMemoire(J.voyageEnAttente(), voyage);
    assert.deepEqual([lu.destination, lu.carnet.lieux, lu.carnet.decouverts], [1, ['1/quai'], ['1/phare']]);
    J.allerAuCompte(vu);
    assert.deepEqual(navinum.partis, [{ rubrique: 'compte' }]);
    assert.equal(J.voyageEnAttente().connexion, true);
    assert.equal(lireMemoire(J.voyageEnAttente(), voyage).destination, 1, 'connexion annulée : même ville');
});

test('appareil partagé (borne, écran du musée) : aucun pseudo demandé, rien ne reste', () => {
    const essai = () => { J.garderEnAttente(memoireAEcrire(etat())); return [J.pseudoPossible(), J.voyageEnAttente(), navinum.attente]; };
    etatLocal.config = { modeBorne: true };
    assert.deepEqual(essai(), [false, null, null]);
    etatLocal.config = {};
    api.poste.actif = true;
    assert.deepEqual(essai(), [false, null, null]);
});

test('retour de la connexion : les deux carnets réunis, missions du joueur, même ville sauf mission en cours', () => {
    const missions = { reussies: [{ id: 'm1' }], enCours: null };
    const compte = etat({ carnet: { lieux: ['0/marche'], objets: ['0/marche/baril'], decouverts: ['0/port'] }, missions, dernierNiveau: 'long', options: { couleur: 5 } });
    const visite = etat({ destination: 1, dernierNiveau: 'court', carnet: { lieux: ['0/marche', '1/quai'], objets: ['1/quai/corde'], decouverts: ['0/phare'] } });
    const r = reunir(compte, visite, voyage, { memeVille: true });
    assert.deepEqual(r.carnet, { lieux: ['0/marche', '1/quai'], objets: ['0/marche/baril', '1/quai/corde'], decouverts: ['0/port', '0/phare'] });
    assert.deepEqual([r.missions, r.options, r.destination, r.dernierNiveau], [missions, { couleur: 5 }, 1, 'court']);
    const ailleurs = reunir(compte, visite, voyage);
    assert.deepEqual([ailleurs.destination, ailleurs.dernierNiveau], [0, 'long'], 'connecté sans le demander ici : sa ville');
    const enCours = reunir({ ...compte, missions: { reussies: [], enCours: { id: 'm2' } } }, visite, voyage, { memeVille: true });
    assert.deepEqual([enCours.destination, enCours.dernierNiveau], [0, 'long'], 'la mission se joue dans sa ville');
});

test('main.js : mission et objet passent par le pseudo, jamais refusés faute de joueur', () => {
    const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
    assert.match(main, /avecJoueur\('Pour jouer cette mission et garder ta progression\.', \(\) => accepterMission\(/);
    assert.match(main, /surRamasser: \(\) => avecJoueur\(/);
    assert.match(main, /if \(!jeu\.garde && !pseudoPossible\(\)\) return 'Les missions/);
});
