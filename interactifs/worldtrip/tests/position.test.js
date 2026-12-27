/*
 * Retrouver sa position en revenant dans le jeu (#687) : gardée par ville et par niveau, revérifiée, jamais prise à bord ni à plusieurs.
 * Les scènes du jeu sont toutes parcourues : une ville ajoutée est vérifiée sans rien changer ici.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import './faux-dom-images.js';
import { terrainsDe } from './aide-terrains.js';
import { lireMemoire, memoireAEcrire, memoireSansLaVille, OPTIONS_PAR_DEFAUT, reunir, villeNeuve } from '../src/logique/carnet.js';
import { libre, obstaclesAuSol, RAYON } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { CADENCE, lieuLePlusProche, lirePosition, placeLibre, positionAEcrire, positionIci, veillePosition } from '../src/logique/position.js';

const lire = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const plans = readdirSync(new URL('../src/scenes/', import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => ({ id: d.name, ...JSON.parse(lire(`../src/scenes/${d.name}/plan.json`)) }));
const voyageDe = (...scenes) => scenes.map((scene, rang) => ({ rang, scene, points: [], missions: [] }));
const relue = (m) => JSON.parse(JSON.stringify(m));
const P = { x: 12.34, z: -56.78, angle: 1.234, destination: 0, niveau: 'court' };
const garde = { x: 12.3, z: -56.8, angle: 1.23, destination: 0, niveau: 'court' };
const jeuA = (voyage, plus = {}) => ({ ...villeNeuve({ options: OPTIONS_PAR_DEFAUT }), voyage, dernierNiveau: 'court', position: P, ...plus });
const [a, b] = [voyageDe({ id: 'ici' }), voyageDe({ id: 'ailleurs' })];

test('toute ville : relue après la page rechargée, le portail ou la connexion ; quelques octets, une par ville', () => {
    for (const plan of plans) {
        const voyage = voyageDe(plan);
        const memoire = relue(memoireAEcrire(jeuA(voyage)));
        assert.deepEqual(lireMemoire(memoire, voyage).position, garde, plan.id);
        const sans = relue(memoireAEcrire(jeuA(voyage, { position: null })));
        assert.ok(JSON.stringify(memoire).length - JSON.stringify(sans).length < 60);
    }
    const deux = relue(memoireAEcrire({ ...lireMemoire(memoireAEcrire(jeuA(a)), b), voyage: b, position: { ...P, x: 1 } }));
    assert.deepEqual([lireMemoire(deux, a).position.x, lireMemoire(deux, b).position.x], [12.3, 1]);
    assert.equal(lireMemoire(memoireSansLaVille({ ...lireMemoire(deux, a), voyage: a }), a).position, null, 'recommencer la ville l’efface');
});

test('mémoire d’avant, valeur abîmée, autre destination ou autre niveau : pas de position', () => {
    assert.equal(lireMemoire(memoireAEcrire(jeuA(a, { position: null })), a).position, null);
    for (const v of [undefined, null, 'x', {}, [], [1, 2], [1, null, 0, 0, 'court'], [1, 'x', 0, 0, 'court'], [1, 2, 3, 1, 'court'], [1, 2, 3, 0.5, null]]) {
        assert.equal(lirePosition(v, a), null, JSON.stringify(v));
    }
    assert.equal(positionIci(garde, { destination: 0, niveau: 'court' }), garde);
    assert.equal(positionIci(garde, { destination: 0, niveau: 'long' }), null);
    assert.equal(positionIci(garde, { destination: 1, niveau: 'court' }), null);
    assert.ok(positionIci({ ...garde, niveau: null }, { destination: 0, niveau: undefined }), 'jeu sans niveaux');
    assert.equal(positionAEcrire(null), null);
    assert.equal(positionAEcrire({ ...P, angle: 1.234 + 4 * Math.PI })[2], 1.23, 'tours complets retirés');
});

test('revérifiée dans la scène : libre telle quelle, obstacle ou hors limites → point libre le plus proche, sinon le départ', () => {
    const limites = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 };
    const mur = { min: [-2, 0, -2], max: [2, 3, 2] };
    assert.deepEqual(placeLibre({ x: 5, z: 5, angle: 1 }, [mur], limites), { x: 5, z: 5, angle: 1 });
    const pres = placeLibre({ x: 1.5, z: 0, angle: 1 }, [mur], limites);
    assert.ok(libre(pres.x, pres.z, RAYON, [mur]) && Math.hypot(pres.x - 1.5, pres.z) < 1.5);
    assert.ok(placeLibre({ x: 21, z: 0, angle: 0 }, [], limites).x <= 20 - RAYON);
    assert.equal(placeLibre({ x: 900, z: 0, angle: 0 }, [], limites), null);
    assert.equal(placeLibre({ x: 0, z: 0, angle: 0 }, [{ min: [-50, 0, -50], max: [50, 3, 50] }], limites), null);
    for (const plan of plans) {
        const terrains = terrainsDe(plan);
        if (plan.quartiers && !terrains) continue; // ressources non générées (CI)
        const obstacles = indexer(obstaclesAuSol([...plan.obstacles, ...(terrains ? [...terrains.obstacles, { nom: 'mer', mer: terrains.relief }] : [])]));
        for (const l of [plan.depart, ...(plan.lieux ?? [])]) {
            const place = placeLibre({ x: l.x, z: l.z, angle: 0 }, obstacles, plan.limites);
            assert.ok(place && libre(place.x, place.z, RAYON, obstacles), `${plan.id} ${l.id ?? 'départ'}`);
        }
    }
});

test('voyage réuni à celui du compte : la position qu’on vient de quitter l’emporte, si elle vaut là où on reprend', () => {
    const visite = jeuA(a, { position: garde });
    const compte = jeuA(a, { position: { ...garde, x: 99 } });
    assert.equal(reunir(compte, visite, a, { memeVille: true }).position.x, 12.3);
    assert.equal(reunir(compte, { ...visite, position: null }, a, { memeVille: true }).position.x, 99);
    // La mission du compte se joue à son niveau : la position de la visite, à un autre, n'y vaut pas
    const enMission = { ...compte, dernierNiveau: 'long', position: { ...garde, x: 99, niveau: 'long' }, missions: { reussies: [], enCours: { id: 'm' } } };
    assert.equal(reunir(enMission, visite, a, { memeVille: true }).position.x, 99);
    // Ville non ouverte
    const autre = (x) => ({ ailleurs: { position: [x, 0, 0, 0, 'court'] } });
    assert.equal(reunir({ ...compte, autresVilles: autre(1) }, { ...visite, autresVilles: autre(2) }, a).autresVilles.ailleurs.position[0], 2);
    assert.equal(reunir({ ...compte, autresVilles: autre(1) }, { ...visite, autresVilles: { ailleurs: {} } }, a).autresVilles.ailleurs.position[0], 1);
});

test('écrite toutes les 15 s au plus, seulement si le joueur a bougé ; en partant, sans attendre', () => {
    const v = veillePosition();
    v.ecrite(P, 0);
    const plusLoin = { ...P, x: P.x + 3 };
    assert.equal(v.due(plusLoin, CADENCE - 1), false);
    assert.equal(v.due(plusLoin, CADENCE), true);
    assert.equal(v.due({ ...P }, 10 * CADENCE), false, 'immobile');
    assert.equal(v.due(plusLoin, 1, { depart: true }), true);
    assert.equal(v.due({ ...P }, 1, { depart: true }), false, 'déjà écrite');
    assert.equal(v.due(null, 10 * CADENCE, { depart: true }), false);
    assert.equal(v.due({ ...P, niveau: 'long' }, CADENCE), true);
});

test('« Te revoilà » : le lieu nommé le plus proche', () => {
    const lieux = [{ nom: 'Le port', x: 0, z: 0 }, { nom: 'La place', x: 10, z: 0 }];
    assert.equal(lieuLePlusProche(lieux, { x: 8, z: 1 }), 'La place');
    assert.equal(lieuLePlusProche([], P), null);
});

test('écran de chargement : « Reprendre où j’en étais » d’abord, « Repartir du début » à côté ; sans position, « Entrer » seul', async () => {
    const { ecranChargement } = await import('../src/ecrans/chargement.js');
    const appels = [];
    const ecran = ecranChargement({ titre: 'Ici' }, { entrer: () => appels.push('entrer'), duDebut: () => appels.push('duDebut'), choisir() {}, revoir() {} });
    const [entrer, debut] = ['entrer', 'debut'].map((n) => ecran.racine.querySelector(`.wt-chargement__${n}`));
    ecran.reprise(true);
    assert.deepEqual([entrer.textContent, debut.hidden, debut.getAttribute('disabled')], ['Reprendre où j’en étais', false, '']);
    ecran.pret();
    assert.deepEqual([entrer.disabled, debut.disabled], [false, false]);
    entrer.ecoutes.click();
    debut.ecoutes.click();
    assert.deepEqual(appels, ['entrer', 'duDebut']);
    ecran.occuper(true);
    assert.deepEqual([debut.getAttribute('data-attente'), entrer.disabled, debut.disabled], ['On y va…', true, false], 'le bouton touché garde le focus');
    debut.ecoutes.click();
    assert.equal(appels.length, 2, 'second appui ignoré');
    ecran.liberer();
    assert.deepEqual([debut.getAttribute('aria-busy'), entrer.disabled, debut.disabled], [null, false, false]);
    ecran.reprise(false);
    assert.deepEqual([entrer.textContent, debut.hidden], ['Entrer', true]);
});

test('main.js : jamais à bord, en séquence, à plusieurs ni sur un appareil partagé ; gardée au départ de la page et avant la connexion', () => {
    const main = lire('../src/main.js');
    assert.match(main, /if \(enGroupe\(\) \|\| appareilPartage\(\) \|\| enTraversee\(\) \|\| jeu\.sequence \|\| jeu\.photoOuverte\) return;/);
    assert.match(main, /const positionGardee = \(\) => \(enGroupe\(\) \|\| appareilPartage\(\) \? null/);
    for (const e of ['visibilitychange', 'pagehide']) assert.match(main, new RegExp(`'${e}', \\(\\) =>.*garderPosition\\(\\{ depart: true \\}\\)`));
    assert.match(main, /sauver\(\{ connexion: Boolean\(jeu\.monde\) \}\)/);
    assert.match(main, /allerAuCompte\(voyageAGarder\(\)\)/);
});
