/*
 * Bordeaux en deux moitiés (#745) : la progression gardée avant le changement (missions de l'autre niveau, étape retirée, rang d'épreuve
 * changé) se relit avec le vrai jeu de données ; aucune mission réussie ne se perd.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NIVEAUX, SCENES, configs } from './aide-parcours.js';
import { lireMemoire, memoireAEcrire } from '../src/logique/carnet.js';
import { voyageComplet } from '../src/logique/choix-niveau.js';
import { niveauALArrivee, niveauxFinis, verrouDuNiveau } from '../src/logique/fin-niveau.js';
import { etapeDeLaPartie, missionDeLaPartie, missionsDuCarnet, progressionDuVoyage } from '../src/logique/missions.js';
import { lireVoyage } from '../src/logique/voyage.js';

const config = configs.find((c) => c.destinations.some((d) => d.scene === 'bordeaux'));
const declares = NIVEAUX.map((id) => ({ id, nom: id }));
const voyages = new Map(NIVEAUX.map((niveau) => [niveau, lireVoyage(config, SCENES, { niveau })]));
const complet = voyageComplet([...voyages.values()]);
const niveaux = { declares, proposes: { niveaux: declares, defaut: NIVEAUX[0] }, voyages };
const [un, deux] = NIVEAUX;

/** Mémoire écrite par la version d'avant : missions `ids` réussies (50 XP), `enCours`, dernier niveau joué. */
const relire = (ids, { enCours = null, niveau = deux } = {}) => lireMemoire({
    version: 7, options: {}, villes: { bordeaux: {
        destination: 0, niveau, carnet: { lieux: ['0/quinconces'], objets: ['0/quai-de-la-douane'], decouverts: [] },
        missions: { reussies: ids.map((id) => ({ id, i: 1, e: ['Une explication'], x: 50 })), enCours },
    } },
}, complet);
const ids = (lu) => lu.missions.reussies.map((r) => r.id);

test('toutes les missions d’avant, réussies : gardées avec leurs XP et leurs explications, relisibles, et encore là une fois réécrites', () => {
    const avant = ['premier-tramway-decouverte', 'gabarrier-decouverte', 'chai-du-negociant', 'cloche-de-la-ville'];
    const lu = relire(avant);
    assert.deepEqual(ids(lu), avant);
    assert.ok(lu.missions.reussies.every((r) => r.x === 50 && r.e.length === 1));
    const reecrit = lireMemoire(JSON.parse(JSON.stringify(memoireAEcrire({ ...lu, voyage: complet }))), complet);
    assert.deepEqual(reecrit.missions, lu.missions);
    // Il ne reste que Madeleine : elle seule rouvre le second niveau
    assert.match(verrouDuNiveau(niveaux, deux, 0, { reussies: ids(lu) }), /\(2\/3 missions\)$/);
    assert.equal(niveauALArrivee(niveaux, lu.dernierNiveau, 0, ids(lu)), un);
    assert.equal(verrouDuNiveau(niveaux, deux, 0, { reussies: [...ids(lu), 'lever-de-rideau'] }), '');
    assert.deepEqual(progressionDuVoyage(voyages.get(un), lu.missions).segments.map((s) => s.etat), ['reussie', 'reussie', 'a-faire']);
    const [carnet] = missionsDuCarnet(voyages.get(un), lu.missions, { ...niveaux, actuel: un }).destinations;
    assert.deepEqual(carnet.niveaux.find((n) => n.id === deux).reussies.map((m) => m.id), ['gabarrier-decouverte', 'cloche-de-la-ville']);
});

test('ancien premier niveau fini : le joueur revient au premier niveau, à la mission de Monsieur Delmas, celle de Pierrot reste faite', () => {
    const lu = relire(['premier-tramway-decouverte', 'gabarrier-decouverte']);
    assert.equal(niveauALArrivee(niveaux, lu.dernierNiveau, 0, ids(lu)), un);
    assert.deepEqual(niveauxFinis(niveaux, 0, ids(lu)), []);
    assert.deepEqual(progressionDuVoyage(voyages.get(un), lu.missions).segments.map((s) => s.etat), ['reussie', 'a-faire', 'a-faire']);
    assert.deepEqual(progressionDuVoyage(voyages.get(deux), lu.missions).segments.map((s) => s.etat), ['reussie', 'a-faire', 'a-faire']);
});

test('mission en cours à une étape qui n’existe plus : reprise au début ; une partie d’avant n’est reprise que si son épreuve est la même', () => {
    const lu = relire([], { enCours: { id: 'chai-du-negociant', etape: 3, essais: [], indices: [], e: [], n: 0 } });
    assert.equal(lu.missions.enCours.etape, 0);
    const partie = (index, id, score) => ({ variante: id, score, epreuve: { cle: `/destinations/0/missions/${index}/etapes` } });
    // Le chai a changé de rang : pas repris avec les étapes d'une autre mission
    assert.equal(missionDeLaPartie(complet, partie(0, 'chai-du-negociant', 3)), null);
    // Le gabarrier a gardé le sien
    const gabarrier = missionDeLaPartie(complet, partie(3, 'gabarrier-decouverte', 1));
    assert.equal(gabarrier?.id, 'gabarrier-decouverte');
    assert.equal(etapeDeLaPartie(gabarrier, partie(3, 'gabarrier-decouverte', 1)), 1);
});

test('mission du sonneur ajoutée au niveau 2 (#852) : niveau déjà fini ou commencé, rien de perdu, rien de fermé, la nouvelle mission se propose', () => {
    const premier = ['premier-tramway-decouverte', 'chai-du-negociant', 'lever-de-rideau'];
    const fini = relire([...premier, 'gabarrier-decouverte', 'cloche-de-la-ville']);
    assert.equal(fini.missions.reussies.length, 5);
    assert.ok(fini.missions.reussies.every((r) => r.x === 50));
    assert.deepEqual(niveauxFinis(niveaux, 0, ids(fini)), [un]);
    assert.equal(verrouDuNiveau(niveaux, deux, 0, { reussies: ids(fini) }), '');
    assert.equal(niveauALArrivee(niveaux, fini.dernierNiveau, 0, ids(fini)), deux);
    assert.deepEqual(progressionDuVoyage(voyages.get(deux), fini.missions).segments.map((s) => s.etat), ['reussie', 'a-faire', 'reussie']);
    assert.deepEqual(niveauxFinis(niveaux, 0, [...ids(fini), 'jambes-du-sonneur']), [un, deux]);
    // Mission de Baptiste en cours : gardée à son étape, dans la mémoire du joueur
    const enCours = relire([...premier, 'gabarrier-decouverte'], { enCours: { id: 'cloche-de-la-ville', etape: 1, essais: [], indices: [], e: ['Le beffroi'], n: 0 } });
    assert.deepEqual([enCours.missions.enCours.id, enCours.missions.enCours.etape], ['cloche-de-la-ville', 1]);
});
