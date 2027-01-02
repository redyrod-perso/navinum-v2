/*
 * Progression ville par ville (#694) : toutes les villes sont le même interactif, donc la même mémoire. Le vrai jeu de données est
 * parcouru, toutes les villes, tous les niveaux réunis : une ville ajoutée est vérifiée sans rien changer ici.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from 'yaml';
import {
    OPTIONS_PAR_DEFAUT, TAILLE_MEMOIRE, cleVille, clesDuVoyage, decouvertsDe, estRecente, lireMemoire, memoireAEcrire, reunir,
} from '../src/logique/carnet.js';
import { voyageComplet } from '../src/logique/choix-niveau.js';
import { missionsDuVoyage, tailleJson } from '../src/logique/missions.js';
import { lireVoyage } from '../src/logique/voyage.js';

const lire = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const NIVEAUX = JSON.parse(lire('../public/navinum.json')).configSchema['x-navinum'].difficultes.niveaux.filter((n) => !n.optionnel).map((n) => n.id);
const SCENES = Object.fromEntries(readdirSync(new URL('../src/scenes/', import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => [d.name, JSON.parse(lire(`../src/scenes/${d.name}/plan.json`))]));
// Les villes du portail et les deux petits voyages des tests
const configs = ['voyages-test', 'worldtrip'].flatMap((j) => Object.values(parse(lire(`../../../data/jeux/${j}/jeu.yaml`)).parcours)).map((p) => p.interactifs[0].config);
const villes = configs.map((config) => {
    const voyage = voyageComplet((config.niveauxProposes ?? NIVEAUX).map((niveau) => lireVoyage(config, SCENES, { parDefaut: 'marche', niveau })));
    const explications = Object.fromEntries(config.destinations.flatMap((d) => d.missions ?? []).map((m) => [m.id, m.etapes.map((e) => e.explication).filter(Boolean)]));
    return { voyage, cle: cleVille(voyage), explications };
});
/** Ville à venir, de la taille de Nantes : de quoi savoir qu'une grande ville de plus tient encore. */
const nantes = villes.find((v) => v.cle === 'nantes');
const voyageFictif = nantes.voyage.map((d) => ({ ...d, scene: { ...d.scene, id: 'ville-fictive' } }));
const fictive = { ...nantes, voyage: voyageFictif, cle: cleVille(voyageFictif) };
const grandes = villes.filter((v) => v.voyage[0].scene.quartiers);
const relue = (memoire) => JSON.parse(JSON.stringify(memoire)); // ce que rend Navinum
const T0 = 1_800_000_000_000;

/** Ville finie à tous les niveaux : lieux, objets, monuments et missions, avec leurs explications. */
const finie = ({ voyage, explications }) => {
    const { lieux, objets, decouverts } = clesDuVoyage(voyage);
    return {
        carnet: { lieux, objets, decouverts }, dernierNiveau: NIVEAUX.at(-1), position: { x: -123.4, z: -456.7, angle: -1.57, destination: 0, niveau: NIVEAUX.at(-1) },
        missions: { reussies: missionsDuVoyage(voyage).map((m) => ({ id: m.id, i: 2, e: explications[m.id], x: 100 })), enCours: null },
    };
};
/** Ouvre `ville`, y joue (`change`), et rend la mémoire écrite. */
const jouer = (memoire, { voyage }, change = {}, quand = T0) => relue(memoireAEcrire({ ...lireMemoire(memoire, voyage), voyage, ...change }, quand));
const sansTextes = (missions) => ({ ...missions, reussies: missions.reussies.map(({ e, ...r }) => r) });

test('aller-retour entre toutes les villes : chacune retrouve missions, objets, lieux et niveau, aucune ne voit ceux d’une autre', () => {
    assert.ok(villes.length > 2);
    for (const a of villes) {
        for (const b of villes.filter((v) => v !== a)) {
            const etat = finie(a);
            const partie = jouer(null, a, etat);
            const neuve = lireMemoire(partie, b.voyage);
            assert.deepEqual(neuve.carnet, { lieux: [], objets: [], decouverts: [] }, `${a.cle} → ${b.cle}`);
            assert.deepEqual([neuve.missions, neuve.dernierNiveau, neuve.destination], [{ reussies: [], enCours: null }, null, 0]);
            for (const d of b.voyage) assert.deepEqual(decouvertsDe(neuve.carnet, d), []);
            const retour = lireMemoire(jouer(partie, b, finie(b)), a.voyage);
            assert.deepEqual(retour.carnet, etat.carnet, `${a.cle} → ${b.cle} → ${a.cle}`);
            assert.deepEqual(sansTextes(retour.missions), sansTextes(etat.missions));
            assert.equal(retour.dernierNiveau, etat.dernierNiveau);
        }
    }
});

test('mission en cours et date de reprise : propres à la ville ; les réglages sont communs', () => {
    const [a, b] = grandes;
    const enCours = { id: missionsDuVoyage(a.voyage)[0].id, etape: 1, essais: [2], indices: ['Un indice.'], e: ['Une explication.'], n: 1 };
    const partie = jouer(null, a, { missions: { reussies: [], enCours } });
    assert.equal(estRecente(partie, a.voyage, T0 + 60_000), true);
    assert.equal(estRecente(partie, b.voyage, T0 + 60_000), false, 'première arrivée dans l’autre ville');
    const ensuite = jouer(partie, b, { options: { ...OPTIONS_PAR_DEFAUT, couleur: 6 } }, T0 + 3_600_000);
    assert.deepEqual(ensuite.villes[a.cle], partie.villes[a.cle], 'réécrite telle quelle');
    const lu = lireMemoire(ensuite, a.voyage);
    assert.deepEqual([lu.missions.enCours, lu.options.couleur], [enCours, 6]);
    assert.equal(estRecente(ensuite, a.voyage, T0 + 3_600_000), false);
});

test('une ville absente de ce Navinum, ou une valeur abîmée, n’empêche rien et reste telle quelle', () => {
    const [a] = villes;
    const autres = { inconnue: { carnet: { lieux: ['0/inconnue'] }, futur: 1 }, nulle: null, texte: 'x', vide: { missions: { reussies: 'x', enCours: 3 } } };
    const ecrit = jouer({ version: 7, options: {}, villes: { ...autres, [a.cle]: 'x' } }, a);
    assert.deepEqual({ ...ecrit.villes, [a.cle]: undefined }, { ...autres, [a.cle]: undefined });
    for (const v of [null, [], 'x']) assert.deepEqual(lireMemoire({ version: 7, villes: v }, a.voyage).autresVilles, {});
    const longue = { missions: { reussies: [null, 'x', { id: 'm', e: ['é'.repeat(TAILLE_MEMOIRE / 6)] }], enCours: 'x' } };
    assert.ok(tailleJson(jouer({ version: 7, villes: { ...autres, longue } }, a)) <= TAILLE_MEMOIRE);
});

test('toutes les villes finies à tous les niveaux, et une de plus (#700) : sous la limite, avec toutes leurs explications', (t) => {
    for (const ordre of [villes, [...villes].reverse(), grandes, [...villes, fictive], [fictive, ...villes]]) {
        const memoire = ordre.reduce((m, v) => jouer(m, v, finie(v)), null);
        t.diagnostic(`${ordre.length} villes finies : ${tailleJson(memoire)} octets`);
        assert.ok(tailleJson(memoire) <= TAILLE_MEMOIRE, `${tailleJson(memoire)} octets`);
        for (const v of ordre) {
            const lu = lireMemoire(memoire, v.voyage);
            assert.deepEqual(lu.missions, finie(v).missions, v.cle);
            assert.deepEqual(lu.carnet, finie(v).carnet);
            assert.ok(lu.missions.reussies.every((m) => m.e.length > 0), `${v.cle} : une explication au moins par mission`);
        }
    }
});

test('au-delà de la limite : aucune mission perdue, explications de la ville ouverte gardées en dernier', () => {
    // Les explications cèdent la place dans l'autre ville d'abord, la plus ancienne en premier
    const [a, b] = grandes;
    const texte = (n) => ['é'.repeat(n)];
    const n = Math.ceil((TAILLE_MEMOIRE / 24) * 1.1); // quatre explications, 6 octets par « é » : un dixième de trop
    const deux = (v, n) => ({ missions: { reussies: missionsDuVoyage(v.voyage).slice(0, 2).map((m) => ({ id: m.id, i: 0, e: texte(n) })), enCours: null } });
    const memoire = jouer(jouer(null, a, deux(a, n)), b, deux(b, n));
    assert.deepEqual(memoire.villes[a.cle].missions.reussies.map((r) => r.e.length), [0, 1]);
    assert.deepEqual(memoire.villes[b.cle].missions.reussies.map((r) => r.e.length), [1, 1]);
});

test('mémoire d’avant (une seule ville) : attribuée à la ville visitée, même ouverte dans une autre ; ignorée si aucune n’est connue', () => {
    const sceneConnue = (id) => Object.hasOwn(SCENES, id);
    for (const a of villes) {
        const etat = finie(a);
        const { villes: { [a.cle]: ville }, options } = jouer(null, a, { ...etat, options: { ...OPTIONS_PAR_DEFAUT, couleur: 5 } });
        const v6 = { version: 6, options, ...ville };
        assert.deepEqual(lireMemoire(v6, a.voyage).carnet, etat.carnet);
        assert.equal(estRecente(v6, a.voyage, T0), true);
        for (const b of villes.filter((v) => v !== a)) {
            const chezB = lireMemoire(v6, b.voyage, { sceneConnue });
            assert.deepEqual([chezB.carnet, chezB.options.couleur], [{ lieux: [], objets: [], decouverts: [] }, 5]);
            assert.equal(estRecente(v6, b.voyage, T0), false);
            const retour = lireMemoire(jouer(v6, b), a.voyage);
            assert.deepEqual([retour.carnet, retour.dernierNiveau], [etat.carnet, etat.dernierNiveau], `${a.cle}, ouverte à ${b.cle}`);
            assert.deepEqual(sansTextes(retour.missions), sansTextes(etat.missions));
        }
    }
    // Avant les niveaux (version 5), avant les lieux (4), les missions (3) : ce qui n'existait pas n'est pas lu
    const [a, b] = grandes;
    const ancienne = (version) => lireMemoire(jouer(null, b, lireMemoire({
        version, ...jouer(null, a, finie(a)).villes[a.cle],
    }, b.voyage, { niveauAvant: 'complet' })), a.voyage);
    assert.deepEqual([5, 4, 3, 2].map((v) => {
        const lu = ancienne(v);
        return [lu.dernierNiveau, lu.carnet.decouverts.length > 0, lu.missions.reussies.length > 0];
    }), [['complet', true, true], ['complet', false, true], ['complet', false, true], ['complet', false, false]]);
    // Lot 1 : le marché
    const marche = villes.find((v) => v.cle === 'marche');
    const lot1 = jouer({ version: 1, carnet: { lieux: ['marche'], objets: ['objet1'] } }, a);
    assert.deepEqual(lireMemoire(lot1, marche.voyage).carnet.lieux, ['0/marche']);
    // Aucune ville connue
    for (const lieux of [['0/lune'], ['lune', 3, null], [], 'x', undefined]) {
        assert.deepEqual(lireMemoire({ version: 6, carnet: { lieux }, missions: { reussies: [{ id: 'm' }] } }, a.voyage, { sceneConnue }).autresVilles, {});
    }
});

test('voyage de plusieurs destinations : un seul voyage, distinct de celui de chacune de ses villes', () => {
    const voyage = lireVoyage({ destinations: [{ scene: 'marche' }, { scene: 'village' }] }, SCENES, { parDefaut: 'marche' });
    const carnet = { lieux: ['0/marche', '1/village'], objets: [], decouverts: [] };
    const ecrit = jouer(null, { voyage }, { carnet, destination: 1 });
    assert.deepEqual(Object.keys(ecrit.villes), ['marche+village']);
    const marche = villes.find((v) => v.cle === 'marche');
    assert.deepEqual(lireMemoire(ecrit, marche.voyage).carnet.lieux, []);
    // Ancienne mémoire, une seule des destinations visitée : c'est bien ce voyage
    assert.deepEqual(lireMemoire({ version: 6, carnet: { lieux: ['0/marche'] } }, voyage).carnet.lieux, ['0/marche']);
});

test('voyage commencé sans joueur : réuni ville par ville à celui du joueur, dont les missions restent les premières', () => {
    const [a, b, c] = grandes;
    const cles = (v) => clesDuVoyage(v.voyage);
    const partiel = (v, n) => ({ carnet: { lieux: cles(v).lieux, objets: [cles(v).objets[n]], decouverts: [cles(v).decouverts[n]], nouveaux: [cles(v).decouverts[n]] } });
    const missions = { reussies: [{ id: missionsDuVoyage(a.voyage)[0].id, i: 0, e: [], x: 50 }], enCours: null };
    const chezVisite = { id: missionsDuVoyage(b.voyage)[0].id, i: 0, e: [], x: 50 };
    const joueur = jouer(jouer(null, a, { ...partiel(a, 0), missions, dernierNiveau: NIVEAUX[0] }), c, partiel(c, 0));
    const visite = jouer(jouer(jouer(null, a, { ...partiel(a, 1), dernierNiveau: NIVEAUX.at(-1) }), b, { ...partiel(b, 1), missions: { reussies: [chezVisite], enCours: null } }), c, partiel(c, 1));
    // La page est ouverte dans la troisième ville
    const reunis = relue(memoireAEcrire({ ...reunir(lireMemoire(joueur, c.voyage), lireMemoire(visite, c.voyage), c.voyage, { memeVille: true }), voyage: c.voyage }, T0));
    for (const v of [a, c]) {
        const { carnet } = lireMemoire(reunis, v.voyage);
        assert.deepEqual([carnet.objets, carnet.decouverts, carnet.nouveaux], [cles(v).objets.slice(0, 2), cles(v).decouverts.slice(0, 2), cles(v).decouverts.slice(0, 2)], v.cle);
    }
    const chezA = lireMemoire(reunis, a.voyage);
    assert.deepEqual([chezA.missions, chezA.dernierNiveau], [missions, NIVEAUX[0]]);
    // Ville vue sans joueur seulement : son carnet et sa mission réussie arrivent (#698)
    const chezB = lireMemoire(reunis, b.voyage);
    assert.deepEqual(chezB.carnet.objets, [cles(b).objets[1]]);
    assert.deepEqual(chezB.missions, { reussies: [chezVisite], enCours: null });
});

test('invité qui rejoint un compte (#698) : ses missions réussies le suivent, ville par ville, sans toucher à celles du compte', () => {
    const [a, b, c] = grandes;
    const ids = (memoire, ville) => lireMemoire(memoire, ville.voyage).missions.reussies.map((r) => r.id);
    const toutes = (ville) => finie(ville).missions.reussies;
    // Le compte : la ville `a` commencée ; l'invité : `a` finie, puis `b`, et il se connecte depuis `b` ou depuis `c`
    const [premiere] = toutes(a);
    const compte = jouer(null, a, { missions: { reussies: [{ ...premiere, x: 7 }], enCours: null } });
    const invite = jouer(jouer(null, a, finie(a)), b, finie(b));
    for (const ici of [b, c]) {
        const reunis = relue(memoireAEcrire({ ...reunir(lireMemoire(compte, ici.voyage), lireMemoire(invite, ici.voyage), ici.voyage, { memeVille: true }), voyage: ici.voyage }, T0));
        assert.deepEqual(ids(reunis, a), toutes(a).map((r) => r.id), `${a.cle}, depuis ${ici.cle}`);
        assert.deepEqual(ids(reunis, b), toutes(b).map((r) => r.id), `${b.cle}, depuis ${ici.cle}`);
        assert.equal(lireMemoire(reunis, a.voyage).missions.reussies[0].x, 7, 'déjà réussie par le compte : la sienne');
    }
    // Mission en cours du compte : elle se joue encore ; celle de l'invité, dont la partie n'est pas au compte, ne suit pas
    const enCours = (r) => ({ id: r.id, etape: 0, essais: [], indices: [], e: [], n: 0 });
    const [une, deux] = toutes(a);
    const joueur = lireMemoire(jouer(null, a, { missions: { reussies: [], enCours: enCours(une) } }), a.voyage);
    const visite = lireMemoire(jouer(null, a, { missions: { reussies: [une], enCours: enCours(deux) } }), a.voyage);
    const { missions } = reunir(joueur, visite, a.voyage, { memeVille: true });
    assert.deepEqual([missions.reussies, missions.enCours.id], [[], une.id]);
    assert.equal(reunir(lireMemoire(null, a.voyage), visite, a.voyage).missions.enCours, null);
});
