/*
 * Choix du niveau de difficulté (#574, src/logique/choix-niveau.js) : ce que montre l'écran de chargement (seul, hôte,
 * coéquipier, un seul niveau, destination suivante, rien à choisir), niveau coché au départ et à la reprise, mémoire
 * version 6 (dernier niveau, migration, rien de perdu d'un niveau à l'autre).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DIFFICULTES } from '../outils/schema.js';
import {
    OPTIONS_PAR_DEFAUT, lireMemoire, memoireAEcrire, objetsDe, ramasser, visiter,
} from '../src/logique/carnet.js';
import { niveauDeDepart, niveauxDifferents, niveauxDuVoyage, voyageComplet, vueDuNiveau } from '../src/logique/choix-niveau.js';
import { missionsDuVoyage } from '../src/logique/missions.js';
import { lireVoyage } from '../src/logique/voyage.js';

const dossier = new URL('../src/scenes/', import.meta.url);
const SCENES = Object.fromEntries(readdirSync(dossier, { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => [d.name, JSON.parse(readFileSync(new URL(`${d.name}/plan.json`, dossier)))]));
const declares = DIFFICULTES.niveaux.filter((n) => !n.optionnel);
const [COURT, LONG] = declares.map((n) => n.id);
const proposer = (...ids) => ({ niveaux: declares.filter((n) => ids.includes(n.id)), defaut: ids[0], choix: ids.length > 1 });
const vue = (options) => vueDuNiveau({ declares, proposes: proposer(COURT, LONG), ...options });
const ids = (elements) => elements.map((e) => e.id);

const etape = { type: 'quiz', consigne: 'Réponds', texte: 'Pourquoi ?', choix: [{ texte: 'A' }, { texte: 'B' }] };
const mission = (id, niveaux) => ({ id, pnj: 'marseille/quai-des-belges', titre: id, introduction: 'Aide-moi !', niveaux, etapes: [etape] });
const places = SCENES.marseille.emplacements.filter((e) => e.pour.includes('objet')).map((e) => e.id);
const lire = (config) => [COURT, LONG].map((niveau) => lireVoyage(config, SCENES, { parDefaut: 'marche', niveau }));

test('seul : une carte par niveau proposé, prêt seulement une fois le niveau choisi', () => {
    const v = vue({ choisi: LONG });
    assert.deepEqual([v.mode, v.id, ids(v.niveaux), v.pret], ['choix', LONG, [COURT, LONG], false]);
    assert.equal(vue({}).id, COURT, 'sans choix : le niveau par défaut du musée');
    const f = vue({ choisi: LONG, fixe: true });
    assert.deepEqual([f.mode, f.texte, f.pret], ['ligne', `Niveau : ${declares[1].nom}`, true], 'destination suivante');
});

test('un seul niveau proposé : une ligne avec sa durée, pas de carte', () => {
    const v = vue({ proposes: proposer(COURT) });
    assert.deepEqual([v.mode, v.texte, v.niveaux, v.pret], ['ligne', `Niveau : ${declares[0].nom} · ${declares[0].duree}`, [], true]);
});

test('à plusieurs : l’hôte choisit, ses coéquipiers voient son choix, puis le niveau est figé pour tous', () => {
    const partie = (p) => vue({ choisi: COURT, groupe: { id: LONG, figee: false, hote: false, ...p } });
    assert.deepEqual([partie({ hote: true }).mode, partie({ hote: true }).pret], ['choix', false]);
    const attente = partie({});
    assert.deepEqual([attente.mode, attente.id, attente.pret], ['attente', LONG, false], 'le niveau de la partie, pas le mien');
    assert.deepEqual([partie({ figee: true }).texte, partie({ figee: true }).pret], [`Niveau choisi par l’hôte : ${declares[1].nom}`, true]);
    assert.equal(partie({ figee: true, hote: true }).texte, `Niveau : ${declares[1].nom}`);
    // Lancement d'un autre placement, qui ne propose pas le niveau de la partie : montré quand même, en attente
    const autre = vue({ proposes: proposer(COURT), groupe: { id: LONG, figee: false, hote: false } });
    assert.deepEqual([autre.mode, autre.id, ids(autre.niveaux)], ['attente', LONG, [COURT, LONG]]);
    // Partie sans niveau (ouverte avant leur arrivée) : personne n'attend
    assert.equal(vue({ groupe: { id: null, figee: false, hote: false } }).pret, true);
});

test('niveau fermé (#697) : montré avec sa raison, jamais coché par qui choisit ; un niveau lancé ne se referme pas', () => {
    const verrous = { [LONG]: 'Termine d’abord' };
    const v = vue({ choisi: LONG, verrous, finis: [] });
    assert.deepEqual([v.mode, v.id, v.niveaux.map((n) => n.verrou), v.pret], ['choix', COURT, ['', 'Termine d’abord'], false]);
    assert.deepEqual(vue({ choisi: LONG, finis: [COURT] }).niveaux.map((n) => [n.verrou, n.fini]), [['', true], ['', false]]);
    const suite = vue({ choisi: LONG, fixe: true, verrous });
    assert.deepEqual([suite.mode, suite.id], ['choix', COURT], 'destination suivante, où il est fermé : à choisir de nouveau');
    const partie = (p) => vue({ verrous, groupe: { id: LONG, figee: false, hote: true, ...p } });
    assert.deepEqual([partie({}).mode, partie({}).id], ['choix', COURT], 'l’hôte : le premier niveau ouvert');
    assert.deepEqual([partie({ hote: false }).mode, partie({ hote: false }).id], ['attente', LONG], 'les autres voient celui de la partie');
    assert.deepEqual([partie({ figee: true }).mode, partie({ figee: true }).id], ['ligne', LONG], 'niveau lancé, arrivée en cours : sans condition');
    assert.equal(vue({ choisi: LONG, verrous, differents: false }).id, LONG, 'rien à choisir : rien de fermé');
});

test('rien à choisir : jeu sans niveaux, ou voyage que le niveau ne change pas', () => {
    const sans = vueDuNiveau({ declares: [], proposes: { niveaux: [], defaut: null, choix: false } });
    assert.deepEqual([sans.mode, sans.id, sans.pret], ['aucun', null, true]);
    for (const groupe of [null, { id: COURT, figee: false, hote: false }]) {
        assert.deepEqual([vue({ differents: false, groupe }).mode, vue({ differents: false, groupe }).pret], ['aucun', true]);
    }
    assert.equal(niveauxDifferents(lire({ destinations: [{ scene: 'marche' }, { scene: 'village' }] })), false);
    assert.equal(niveauxDifferents(lire({ destinations: [{ scene: 'marche' }, { scene: 'marseille' }] })), true);
    const perso = (nom, niveaux) => ({ emplacement: 'marche/place-nord', nom, niveaux });
    const libre = SCENES.marche.emplacements.find((e) => e.pour.includes('pnj')).id;
    const pnj = [COURT, LONG].map((n, i) => ({ ...perso(i ? 'Ana' : 'Zoé', [n]), emplacement: `marche/${libre}` }));
    assert.equal(niveauxDifferents(lire({ destinations: [{ scene: 'marche', pnj }] })), true, 'deux personnages au même endroit');
});

test('niveau coché au départ : le dernier joué s’il est encore proposé, sinon celui du musée', () => {
    assert.equal(niveauDeDepart(proposer(COURT, LONG), LONG), LONG);
    assert.equal(niveauDeDepart(proposer(COURT, LONG), null), COURT);
    assert.equal(niveauDeDepart(proposer(COURT), LONG), COURT);
    assert.equal(niveauDeDepart(proposer(COURT, LONG), 'inconnu'), COURT);
    assert.equal(niveauDeDepart({ niveaux: proposer(COURT, LONG).niveaux.slice(0, 1), defaut: LONG }, null), COURT, 'celui du musée est fermé');
    assert.equal(niveauDeDepart({ niveaux: [], defaut: null }, LONG), null);
});

test('mémoire : jouer un niveau n’efface ni les objets ni les missions d’un autre', () => {
    const objet = (emplacement, nom, niveaux) => ({ emplacement: `marseille/${emplacement}`, nom, texte: nom, forme: 'panier', niveaux });
    const pnjPlace = SCENES.marseille.emplacements.find((e) => e.pour.includes('pnj') && !e.niveaux).id;
    const m = (id, niveaux) => ({ ...mission(id, niveaux), pnj: `marseille/${pnjPlace}` });
    // Deux objets visibles aux deux niveaux, chacun réservé à un seul
    const communs = places.filter((id) => id !== pnjPlace && lire({ destinations: [{ scene: 'marseille', objets: [objet(id, 'x', [])] }] }).every((v) => v[0].points.some((p) => p.id === id)));
    const voyages = lire({ destinations: [{
        scene: 'marseille',
        pnj: [{ emplacement: `marseille/${pnjPlace}`, nom: 'Marco' }],
        objets: [objet(communs[0], 'court', [COURT]), objet(communs[1], 'long', [LONG])],
        missions: [m('courte', [COURT]), m('longue', [LONG])],
    }] });
    const complet = voyageComplet(voyages);
    assert.deepEqual(voyages.map((v) => ids(missionsDuVoyage(v))), [['courte'], ['longue']]);
    assert.deepEqual(ids(missionsDuVoyage(complet)), ['courte', 'longue']);
    assert.equal(new Set(complet[0].points.map((p) => p.id)).size, complet[0].points.length, 'un élément commun n’est pas en double');

    let carnet = { lieux: [], objets: [], decouverts: [] };
    carnet = visiter(carnet, voyages[1][0], complet);
    carnet = ramasser(carnet, voyages[1][0], communs[1], complet);
    const missions = { reussies: [{ id: 'longue', i: 0, e: [], x: 45 }], enCours: null };
    // Repris au niveau court : son objet s'ajoute, celui du niveau long reste
    const relu = lireMemoire(JSON.parse(JSON.stringify(memoireAEcrire({ carnet, destination: 0, options: OPTIONS_PAR_DEFAUT, missions, voyage: voyages[1], dernierNiveau: LONG }))), complet);
    assert.equal(relu.dernierNiveau, LONG);
    assert.deepEqual(objetsDe(relu.carnet, voyages[0][0]), { faites: 0, total: 1 }, 'l’objet d’un autre niveau ne compte pas');
    carnet = ramasser(relu.carnet, voyages[0][0], communs[0], complet);
    assert.deepEqual(objetsDe(carnet, voyages[0][0]), { faites: 1, total: 1 });
    assert.deepEqual(objetsDe(carnet, voyages[1][0]), { faites: 1, total: 1 });
    const fin = lireMemoire(JSON.parse(JSON.stringify(memoireAEcrire({ ...relu, carnet, voyage: voyages[0], dernierNiveau: COURT }))), complet);
    assert.deepEqual([fin.carnet.objets.length, ids(fin.missions.reussies), fin.dernierNiveau], [2, ['longue'], COURT]);
});

test('mémoire d’avant les niveaux (version 5) : tout est gardé, le niveau le plus complet est coché', () => {
    const [d] = lire({ destinations: [{ scene: 'marche' }] });
    const v5 = { version: 5, destination: 0, carnet: { lieux: ['0/marche'], objets: [], decouverts: [0] }, options: { couleur: 5 }, missions: { reussies: [], enCours: null } };
    const lu = lireMemoire(v5, d, { niveauAvant: LONG });
    assert.deepEqual([lu.dernierNiveau, lu.carnet.lieux, lu.options.couleur], [LONG, ['0/marche'], 5]);
    assert.equal(lireMemoire({ ...v5, carnet: {} }, d, { niveauAvant: LONG }).dernierNiveau, null, 'voyage jamais commencé');
    assert.equal(lireMemoire(null, d, { niveauAvant: LONG }).dernierNiveau, null);
    for (const niveau of [undefined, null, 7, '', {}]) assert.equal(lireMemoire({ ...v5, version: 6, niveau }, d, { niveauAvant: LONG }).dernierNiveau, null);
});

test('niveau optionnel (#760) coché par le musée dans une ville qui ne le prévoit pas : pas proposé', () => {
    const trois = DIFFICULTES.niveaux;
    const DERNIER = trois.at(-1).id;
    const PLACE = SCENES.marseille.emplacements.find((e) => e.pour.includes('pnj')).id;
    const reglage = (defaut = COURT) => ({ niveaux: trois, defaut, choix: true });
    const voyages = (d) => new Map(trois.map((n) => [n.id, lireVoyage({ destinations: [d] }, SCENES, { parDefaut: 'marche', niveau: n.id })]));
    const deMarseille = (...missions) => ({ scene: 'marseille', pnj: [{ emplacement: `marseille/${PLACE}`, nom: 'Honoré' }], missions: missions.map((m) => ({ ...m, pnj: `marseille/${PLACE}` })) });
    const sans = niveauxDuVoyage(reglage(DERNIER), voyages(deMarseille(mission('m1', [COURT]), mission('m2', [LONG]))));
    assert.deepEqual([ids(sans.niveaux), sans.defaut, sans.choix], [[COURT, LONG], COURT, true]);
    // Le musée y a écrit une mission, ou la scène a un départ à ce niveau : proposé
    assert.deepEqual(ids(niveauxDuVoyage(reglage(), voyages(deMarseille(mission('m3', [DERNIER])))).niveaux), ids(trois));
    assert.deepEqual(ids(niveauxDuVoyage(reglage(), voyages({ scene: 'paris' })).niveaux), ids(trois));
    // Jamais une liste vide, et un réglage sans niveau optionnel passe tel quel
    const seul = { niveaux: [trois.at(-1)], defaut: DERNIER, choix: false };
    assert.equal(niveauxDuVoyage(seul, voyages(deMarseille())), seul);
    const p = proposer(COURT, LONG);
    assert.equal(niveauxDuVoyage(p, voyages({ scene: 'paris' })), p);
});
