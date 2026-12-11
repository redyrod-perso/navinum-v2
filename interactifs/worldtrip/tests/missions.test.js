import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { lireVoyage } from '../src/logique/voyage.js';
import { lireMemoire, memoireAEcrire, OPTIONS_PAR_DEFAUT } from '../src/logique/carnet.js';
import {
    bandeauDeMission, choixEssaye, cleEpreuve, etapeDeLaPartie, etapeReussie, indiceRevele, lieuDeLEtape, missionAcceptee,
    missionAuPoint, missionDeLaPartie, missionReussie, missionsDuVoyage, tailleJson,
} from '../src/logique/missions.js';

const dossier = new URL('../src/scenes/', import.meta.url);
const SCENES = Object.fromEntries(readdirSync(dossier, { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => [d.name, JSON.parse(readFileSync(new URL(`${d.name}/plan.json`, dossier)))]));
const manifeste = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url)));
const lire = (config, signaler) => lireVoyage(config, SCENES, { parDefaut: 'marche', signaler });

/** Étape valable : 3 choix (les secrets n'arrivent jamais au navigateur : il n'y en a pas ici). */
const etape = (extra = {}) => ({
    type: 'quiz', consigne: 'Réponds à Rosa', texte: 'Pourquoi ?', choix: [{ texte: 'A' }, { texte: 'B', reaction: 'Non !' }, { texte: 'C' }], ...extra,
});
const mission = (id, extra = {}) => ({ id, pnj: 'marche/etal-poissons', titre: `Mission ${id}`, introduction: 'Aide-moi !', etapes: [etape()], ...extra });
const marche = (missions, extra = {}) => ({
    scene: 'marche',
    pnj: [{ emplacement: 'marche/etal-poissons', nom: 'Rosa' }, { emplacement: 'marche/sous-arcade', nom: 'Marius' }],
    objets: [{ emplacement: 'marche/devant-citrons', nom: 'Citrons', forme: 'cagette' }],
    missions,
    ...extra,
});

test('missions lues : étapes dans l’ordre, lieu par défaut (le PNJ de la mission), pointeur de l’épreuve aux rangs de la configuration', () => {
    const config = {
        destinations: [
            { scene: 'inconnue' }, // ignorée : la destination suivante garde son rang 1 dans la configuration
            marche([mission('sardines', {
                conclusion: 'Merci !',
                etapes: [etape({ emplacement: 'marche/devant-citrons' }), etape({ type: 'dialogue', texte: 'Il fait chaud…' })],
            }), mission('olives', { pnj: 'marche/sous-arcade' })]),
        ],
    };
    const voyage = lire(config);
    const [d] = voyage;
    assert.equal(d.index, 1);
    assert.deepEqual(d.missions.map((m) => [m.id, m.pnj, cleEpreuve(m)]), [
        ['sardines', 'etal-poissons', '/destinations/1/missions/0/etapes'],
        ['olives', 'sous-arcade', '/destinations/1/missions/1/etapes'],
    ]);
    const [sardines] = d.missions;
    assert.equal(sardines.conclusion, 'Merci !');
    assert.deepEqual(sardines.etapes.map((e) => [e.type, e.point]), [['quiz', 'devant-citrons'], ['dialogue', 'etal-poissons']]);
    assert.deepEqual(sardines.etapes[0].choix, [{ texte: 'A', reaction: '' }, { texte: 'B', reaction: 'Non !' }, { texte: 'C', reaction: '' }]);
    assert.deepEqual(missionsDuVoyage(voyage).map((m) => m.id), ['sardines', 'olives']);
});

test('une mission invalide est ignorée entière (les rangs des étapes sont ceux du serveur) et signalée', () => {
    const messages = [];
    const voyage = lire({
        destinations: [marche([
            mission('Majuscules'),
            mission('sans-pnj', { pnj: 'marche/pres-fontaine' }), // aucun PNJ sur cet emplacement
            mission('ok'),
        ]), marche([
            mission('ok'), // déjà prise dans le voyage
            mission('dialogue-objet', { etapes: [etape(), etape({ type: 'dialogue', emplacement: 'marche/devant-citrons' })] }),
            mission('collecte', { etapes: [etape({ type: 'collecte' })] }),
            mission('en-trop'), // 4e mission de la destination
        ]), marche([
            mission('un-choix', { etapes: [etape({ choix: [{ texte: 'Seul' }] })] }),
            mission('choix-vide', { etapes: [etape({ choix: [{ texte: 'A' }, { texte: '  ' }] })] }),
            mission('six-etapes', { etapes: Array.from({ length: 6 }, () => etape()) }),
        ])],
    }, (m) => messages.push(m));
    assert.deepEqual(missionsDuVoyage(voyage).map((m) => m.id), ['ok']);
    const autre = lire({ destinations: [marche([
        mission('lieu-inconnu', { etapes: [etape({ emplacement: 'village/bout-ponton' })] }),
        mission('sans-consigne', { etapes: [etape({ consigne: '' })] }),
        mission('sans-etape', { etapes: [] }),
    ])] }, (m) => messages.push(m));
    assert.deepEqual(missionsDuVoyage(autre), []);
    for (const attendu of ['identifiant « Majuscules »', 'aucun personnage', '« ok » déjà pris', 'un dialogue se joue avec un personnage',
        'type « collecte » inconnu', 'au plus 3 missions', '2 à 4 choix', 'un choix sans texte', '1 à 5 étapes', 'sans personnage ni objet',
        'consigne ou texte vide']) {
        assert.ok(messages.some((m) => m.includes(attendu)), `${attendu} : ${messages.join(' | ')}`);
    }
});

test('ce que propose un point : mission à confier, étape en cours (objet ramassé : chez le PNJ), rien pour une mission réussie', () => {
    const [d] = lire({ destinations: [marche([
        mission('sardines', { etapes: [etape({ emplacement: 'marche/devant-citrons' }), etape({ type: 'dialogue' })] }),
        mission('olives', { pnj: 'marche/sous-arcade' }),
    ])] });
    const point = (id) => d.points.find((p) => p.id === id);
    const [sardines, olives] = d.missions;
    let suivi = { reussies: [], enCours: null };
    assert.equal(missionAuPoint(d, point('etal-poissons'), suivi).offre, sardines);
    assert.equal(missionAuPoint(d, point('devant-citrons'), suivi), null);

    suivi = missionAcceptee(suivi, sardines);
    assert.equal(missionAuPoint(d, point('etal-poissons'), suivi), null, 'l’étape 1 se joue devant les citrons');
    assert.deepEqual(missionAuPoint(d, point('devant-citrons'), suivi), { etape: 0, mission: sardines });
    // Les citrons déjà dans le carnet : la question est posée par Rosa
    assert.equal(lieuDeLEtape(sardines, 0, ['devant-citrons']), 'etal-poissons');
    assert.deepEqual(missionAuPoint(d, point('etal-poissons'), suivi, ['devant-citrons']), { etape: 0, mission: sardines });
    // L'autre PNJ propose toujours la sienne (le jeu dit d'abord finir celle en cours)
    assert.equal(missionAuPoint(d, point('sous-arcade'), suivi).offre, olives);

    suivi = etapeReussie(suivi, 'Le citronnier craint le gel.');
    assert.deepEqual(missionAuPoint(d, point('etal-poissons'), suivi), { etape: 1, mission: sardines });
    suivi = missionReussie(etapeReussie(suivi, ''));
    assert.equal(missionAuPoint(d, point('etal-poissons'), suivi), null, 'Rosa n’a plus de mission : son dialogue revient');
});

test('enchaînement d’une mission : essais grisés, indices gardés et comptés, explications, réussite ; bandeau', () => {
    const [d] = lire({ destinations: [marche([mission('sardines', { etapes: [etape({ consigne: 'Un' }), etape({ consigne: 'Deux' }), etape({ consigne: 'Trois' })] })])] });
    const [m] = d.missions;
    let suivi = missionAcceptee({ reussies: [], enCours: null }, m);
    assert.deepEqual(bandeauDeMission(m, suivi.enCours.etape), { titre: 'Mission sardines', etape: 1, total: 3, consigne: 'Un', faites: 0 });
    suivi = choixEssaye(choixEssaye(choixEssaye(suivi, 2), 3), 2);
    suivi = indiceRevele(suivi, 'Regarde la fiche.');
    assert.deepEqual(suivi.enCours, { id: 'sardines', etape: 0, essais: [2, 3], indices: ['Regarde la fiche.'], e: [], n: 1 });
    suivi = etapeReussie(suivi, 'Explication 1');
    assert.deepEqual(suivi.enCours, { id: 'sardines', etape: 1, essais: [], indices: [], e: ['Explication 1'], n: 1 }, 'étape suivante : essais et indices remis à zéro');
    assert.deepEqual(bandeauDeMission(m, 1), { titre: 'Mission sardines', etape: 2, total: 3, consigne: 'Deux', faites: 1 });
    suivi = etapeReussie(indiceRevele(suivi, 'Indice 2'), ''); // étape sans explication : rien à garder
    suivi = etapeReussie(suivi, 'Explication 3');
    assert.equal(bandeauDeMission(m, 3).faites, 3);
    suivi = missionReussie(suivi);
    assert.deepEqual(suivi, { reussies: [{ id: 'sardines', i: 2, e: ['Explication 1', 'Explication 3'] }], enCours: null });
    assert.equal(bandeauDeMission(null, 0), null);
});

test('reprise : la partie retrouvée désigne la mission (épreuve et variante), l’étape est son score', () => {
    const voyage = lire({ destinations: [marche([mission('sardines', { etapes: [etape(), etape(), etape()] }), mission('olives', { pnj: 'marche/sous-arcade' })])] });
    const [sardines] = voyage[0].missions;
    const etat = { etape: 'en_cours', variante: 'sardines', score: 2, epreuve: { cle: '/destinations/0/missions/0/etapes' } };
    assert.equal(missionDeLaPartie(voyage, etat), sardines);
    assert.equal(etapeDeLaPartie(sardines, etat), 2);
    assert.equal(etapeDeLaPartie(sardines, { score: 9 }), 3);
    assert.equal(etapeDeLaPartie(sardines, {}), 0);
    // Configuration changée entre-temps : une autre mission à ce rang, ou une épreuve inconnue
    assert.equal(missionDeLaPartie(voyage, { ...etat, variante: 'olives' }), null);
    assert.equal(missionDeLaPartie(voyage, { ...etat, epreuve: { cle: '/destinations/0/missions/2/etapes' } }), null);
    assert.equal(missionDeLaPartie(voyage, { etape: 'en_cours' }), null);
});

test('mémoire : missions réussies et mission en cours relues à l’identique ; celles sorties de la configuration ignorées', () => {
    const voyage = lire({ destinations: [marche([mission('sardines', { etapes: [etape(), etape()] }), mission('olives', { pnj: 'marche/sous-arcade' })])] });
    const missions = {
        reussies: [{ id: 'olives', i: 0, e: ['Les olives vertes sont cueillies avant d’être mûres.'] }],
        enCours: { id: 'sardines', etape: 1, essais: [1], indices: ['Pense à la glace.'], e: ['Le citronnier craint le gel.'], n: 1 },
    };
    const ecrit = JSON.parse(JSON.stringify(memoireAEcrire({ carnet: { lieux: [], objets: [] }, destination: 0, options: OPTIONS_PAR_DEFAUT, missions })));
    assert.deepEqual(lireMemoire(ecrit, voyage).missions, missions);
    // Autre configuration : la mission en cours a disparu, l'autre a changé d'identifiant
    const autre = lire({ destinations: [marche([mission('olives-2')])] });
    assert.deepEqual(lireMemoire(ecrit, autre).missions, { reussies: [], enCours: null });
    // Valeurs abîmées : ignorées une à une
    const abime = { ...ecrit, missions: {
        reussies: [{ id: 'olives', i: -3, e: 'x' }, { id: 'olives', i: 1, e: [] }, 'x', { id: 'inconnue' }],
        enCours: { id: 'sardines', etape: 9, essais: [0, 2, 5, 'x'], indices: [3, 'ok'], e: null, n: 'deux' },
    } };
    assert.deepEqual(lireMemoire(abime, voyage).missions, {
        reussies: [{ id: 'olives', i: 0, e: [] }],
        enCours: { id: 'sardines', etape: 0, essais: [2], indices: ['ok'], e: [], n: 0 },
    });
    // Une mission réussie n'est plus en cours
    const fini = { ...ecrit, missions: { ...ecrit.missions, reussies: [{ id: 'sardines', i: 0, e: [] }] } };
    assert.equal(lireMemoire(fini, voyage).missions.enCours, null);
});

test('taille de la mémoire mesurée comme Navinum (json_encode de PHP : « / » et caractères accentués échappés)', () => {
    assert.equal(tailleJson('é/a'), 11); // "é\/a"
    assert.equal(tailleJson({ a: '😀' }), 20); // {"a":"😀"}
});

test('mémoire sous 4 Ko avec 3 destinations pleines et toutes leurs missions réussies : les plus vieilles explications cèdent la place', () => {
    const objets = (id) => SCENES[id].emplacements.filter((e) => e.pour.includes('objet')).slice(0, 6);
    const pnj = (id) => SCENES[id].emplacements.filter((e) => e.pour.includes('pnj') && !objets(id).includes(e)).slice(0, 4);
    const destination = (id, n) => ({
        scene: id,
        pnj: pnj(id).map((e) => ({ emplacement: e.id, nom: 'P' })),
        objets: objets(id).map((e) => ({ emplacement: e.id, nom: 'O', forme: 'coquillage' })),
        missions: [0, 1, 2].map((k) => ({
            id: `mission-${n}-${k}-${'x'.repeat(18)}`, pnj: `${id}/${pnj(id)[0].id}`, titre: 'M', introduction: 'I',
            etapes: Array.from({ length: 5 }, () => etape({ emplacement: '' })),
        })),
    });
    const voyage = lire({ destinations: [destination('village', 0), destination('marche', 1), destination('village', 2)] });
    const toutes = missionsDuVoyage(voyage);
    assert.equal(toutes.length, 9);
    const explication = 'Une explication accentuée, très longue : « é à ç ».'.padEnd(600, 'é');
    const missions = {
        reussies: toutes.slice(0, 8).map((m) => ({ id: m.id, i: 3, e: Array(5).fill(explication) })),
        enCours: { id: toutes[8].id, etape: 4, essais: [1, 2, 3], indices: Array(3).fill('é'.repeat(300)), e: Array(4).fill(explication), n: 12 },
    };
    const carnet = { lieux: voyage.map((d) => `${d.rang}/${d.scene.id}`), objets: [] };
    const ecrit = memoireAEcrire({ carnet, destination: 2, options: OPTIONS_PAR_DEFAUT, missions });
    assert.ok(tailleJson(ecrit) <= 4096, `${tailleJson(ecrit)} octets`);
    const relu = lireMemoire(JSON.parse(JSON.stringify(ecrit)), voyage).missions;
    assert.deepEqual(relu.reussies.map((r) => [r.id, r.i]), toutes.slice(0, 8).map((m) => [m.id, 3]), 'toutes les réussites restent');
    assert.equal(relu.enCours.id, toutes[8].id);
    // Peu d'explications : tout est gardé
    const petit = memoireAEcrire({ carnet, destination: 2, options: OPTIONS_PAR_DEFAUT, missions: { reussies: [{ id: toutes[0].id, i: 0, e: ['Court.'] }], enCours: null } });
    assert.deepEqual(petit.missions.reussies[0].e, ['Court.']);
});

test('schéma : missions et étapes ; solution, indices et explication secrets, sans valeur par défaut ; reprise pendant 15 min', () => {
    const { configSchema } = manifeste;
    assert.deepEqual(configSchema['x-navinum'], { retour: { delai: 900 } });
    const missions = configSchema.properties.destinations.items.properties.missions;
    assert.equal(missions.maxItems, 3);
    const etapeSchema = missions.items.properties.etapes.items;
    assert.deepEqual(missions.items.properties.etapes.maxItems, 5);
    assert.deepEqual(etapeSchema.properties.type.enum, ['quiz', 'dialogue']);
    const { solution, indices, explication } = etapeSchema.properties;
    assert.deepEqual(solution['x-navinum'], { secret: true, verification: { type: 'egalite' }, revele: ['explication'], epreuve: { partage: false } });
    for (const champ of [solution, indices, explication]) {
        assert.equal(champ['x-navinum'].secret, true);
        assert.equal(champ.default, undefined);
    }
    // Le manifeste est public : aucune mission (donc aucune solution) dans les valeurs par défaut
    assert.ok(configSchema.properties.destinations.default.every((d) => !d.missions?.length));
    assert.ok(!JSON.stringify(configSchema.properties.destinations.default).includes('solution'));
    assert.deepEqual(etapeSchema.properties.emplacement.enum[0], '');
});
