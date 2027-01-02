import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { lireVoyage } from '../src/logique/voyage.js';
import { lireMemoire, memoireAEcrire, OPTIONS_PAR_DEFAUT, TAILLE_MEMOIRE } from '../src/logique/carnet.js';
import {
    REACTION_COLLECTE, choixEssaye, cleEpreuve, etapeDeLaPartie, etapeReussie, indiceRevele, lieuDeLEtape,
    RAYON_RECHERCHE, marquesDeMission, missionAcceptee, missionAuPoint, missionDeLaPartie, missionReussie, missionsDuCarnet, missionsDuVoyage,
    rechercheDeLEtape, reponsesDeLEtape, tailleJson, xpDeMission, xpDesGains, xpDuVoyage, progressionDuVoyage,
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
            mission('collecte-objet', { etapes: [etape({ type: 'collecte', emplacement: 'marche/devant-citrons' })] }),
            ...Array.from({ length: 5 }, (_, n) => mission(`sans-etape-${n}`, { etapes: [] })), // 8e : la dernière permise (#573)
            mission('en-trop'), // 9e mission de la destination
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
    ]), marche([mission('collecte-sans-objet', { etapes: [etape({ type: 'collecte' })] }), mission('inconnu', { etapes: [etape({ type: 'cuisine' })] })], { objets: [] })] }, (m) => messages.push(m));
    assert.deepEqual(missionsDuVoyage(autre), []);
    for (const attendu of ['identifiant « Majuscules »', 'aucun personnage', '« ok » déjà pris', 'étape « dialogue » se joue avec un personnage',
        'étape « collecte » se joue avec un personnage', 'type « cuisine » inconnu', 'une collecte demande au moins un objet', 'au plus 8 missions', '2 à 4 choix', 'un choix sans texte', '1 à 5 étapes', 'sans personnage ni objet',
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

test('enchaînement d’une mission : essais grisés, indices gardés et comptés, explications, réussite', () => {
    const [d] = lire({ destinations: [marche([mission('sardines', { etapes: [etape({ consigne: 'Un' }), etape({ consigne: 'Deux' }), etape({ consigne: 'Trois' })] })])] });
    const [m] = d.missions;
    let suivi = missionAcceptee({ reussies: [], enCours: null }, m);
    suivi = choixEssaye(choixEssaye(choixEssaye(suivi, 2), 3), 2);
    suivi = indiceRevele(suivi, 'Regarde la fiche.');
    assert.deepEqual(suivi.enCours, { id: 'sardines', etape: 0, essais: [2, 3], indices: ['Regarde la fiche.'], e: [], n: 1 });
    suivi = etapeReussie(suivi, 'Explication 1');
    assert.deepEqual(suivi.enCours, { id: 'sardines', etape: 1, essais: [], indices: [], e: ['Explication 1'], n: 1 }, 'étape suivante : essais et indices remis à zéro');
    suivi = etapeReussie(indiceRevele(suivi, 'Indice 2'), ''); // étape sans explication : rien à garder
    suivi = etapeReussie(suivi, 'Explication 3');
    suivi = missionReussie(suivi);
    assert.deepEqual(suivi, { reussies: [{ id: 'sardines', i: 2, e: ['Explication 1', 'Explication 3'] }], enCours: null });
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
    const ecrit = JSON.parse(JSON.stringify(memoireAEcrire({ carnet: { lieux: [], objets: [] }, destination: 0, options: OPTIONS_PAR_DEFAUT, missions, voyage })));
    assert.deepEqual(lireMemoire(ecrit, voyage).missions, missions);
    // Autre configuration : la mission en cours a disparu, l'autre a changé d'identifiant
    const autre = lire({ destinations: [marche([mission('olives-2')])] });
    assert.deepEqual(lireMemoire(ecrit, autre).missions, { reussies: [], enCours: null });
    // Valeurs abîmées : ignorées une à une
    const abime = { ...ecrit, villes: { marche: { missions: {
        reussies: [{ id: 'olives', i: -3, e: 'x' }, { id: 'olives', i: 1, e: [] }, 'x', { id: 'inconnue' }],
        enCours: { id: 'sardines', etape: 9, essais: [0, 2, 5, 'x'], indices: [3, 'ok'], e: null, n: 'deux' },
    } } } };
    assert.deepEqual(lireMemoire(abime, voyage).missions, {
        reussies: [{ id: 'olives', i: 0, e: [] }],
        enCours: { id: 'sardines', etape: 0, essais: [2], indices: ['ok'], e: [], n: 0 },
    });
    // Une mission réussie n'est plus en cours
    const fini = { ...ecrit, villes: { marche: { missions: { ...ecrit.villes.marche.missions, reussies: [{ id: 'sardines', i: 0, e: [] }] } } } };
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
    const ecrit = memoireAEcrire({ carnet, destination: 2, options: OPTIONS_PAR_DEFAUT, missions, voyage });
    assert.ok(tailleJson(ecrit) <= TAILLE_MEMOIRE, `${tailleJson(ecrit)} octets`);
    const relu = lireMemoire(JSON.parse(JSON.stringify(ecrit)), voyage).missions;
    assert.deepEqual(relu.reussies.map((r) => [r.id, r.i]), toutes.slice(0, 8).map((m) => [m.id, 3]), 'toutes les réussites restent');
    assert.equal(relu.enCours.id, toutes[8].id);
    // Peu d'explications : tout est gardé
    const petit = memoireAEcrire({ carnet, destination: 2, options: OPTIONS_PAR_DEFAUT, missions: { reussies: [{ id: toutes[0].id, i: 0, e: ['Court.'] }], enCours: null }, voyage });
    assert.deepEqual(petit.villes['village+marche+village'].missions.reussies[0].e, ['Court.']);
});

test('schéma : missions et étapes ; solution, indices et explication secrets, sans valeur par défaut ; reprise pendant 15 min (47 h seul, 2 h avec l’équipe), missions enchaînées à plusieurs', () => {
    const { configSchema } = manifeste;
    // Ressources lourdes : tests/terrain.test.js ; niveaux de difficulté : tests/niveaux.test.js ; aperçu : tests/apercu.test.js ; fiche : tests/fiche-ville.test.js
    const { ressources, difficultes, apercu, fiche, ...xNavinum } = configSchema['x-navinum'];
    assert.ok(ressources && difficultes && apercu && fiche);
    assert.deepEqual(xNavinum, { decouvertes: { 'objet.trouve': { champ: 'objet', parmi: '/destinations/*/missions/*/etapes/*/ouChercher', premier: true } }, joueurs: { min: 1, max: 8, seul: true }, retour: { delai: 900, equipe: 7200, inactivite: 900, seul: 169200 }, partie: { enchainement: true }, ui: { onglets: [{ id: 'destinations', titre: 'Destinations', champs: ['destinations'] }, { id: 'compagnon', titre: 'Compagnon', champs: ['compagnon'] }, { id: 'tutoriel', titre: 'Tutoriel', champs: ['tutoriel'] }] } });
    const missions = configSchema.properties.destinations.items.properties.missions;
    assert.equal(missions.maxItems, 8, "8 missions, tous niveaux compris (#573)");
    const etapeSchema = missions.items.properties.etapes.items;
    assert.deepEqual(missions.items.properties.etapes.maxItems, 5);
    assert.deepEqual(etapeSchema.properties.type.enum, ['quiz', 'dialogue', 'collecte', 'mini-jeu']);
    // Bonne réponse : un numéro de choix ou l'emplacement d'un objet (collecte), choisi dans une liste
    const reponses = etapeSchema.properties.solution.items.enum;
    assert.deepEqual(reponses.slice(0, 4), ['1', '2', '3', '4']);
    assert.ok(reponses.includes('marche/pres-fontaine') && !reponses.includes('marche/etal-poissons'), 'objets seulement');
    assert.deepEqual(etapeSchema.required, ['type', 'consigne', 'texte', 'solution']);
    const { solution, indices, explication } = etapeSchema.properties;
    assert.deepEqual(solution['x-navinum'], { secret: true, verification: { type: 'egalite' }, revele: ['solution', 'explication'], epreuve: { partage: true, indices: { equipe: true }, activite: { champ: 'type', valeur: 'mini-jeu', dureeMin: 15 } } });
    for (const champ of [solution, indices, explication]) {
        assert.equal(champ['x-navinum'].secret, true);
        assert.equal(champ.default, undefined);
    }
    // Le manifeste est public : aucune mission (donc aucune solution) dans les valeurs par défaut
    assert.ok(configSchema.properties.destinations.default.every((d) => !d.missions?.length));
    assert.ok(!JSON.stringify(configSchema.properties.destinations.default).includes('solution'));
    assert.deepEqual(etapeSchema.properties.emplacement.enum[0], '');
    // Réplique du compagnon (#484) : facultative, publique (pas de x-navinum), 200 caractères au plus, aide visible
    const { replique } = etapeSchema.properties;
    assert.equal(replique.maxLength, 200);
    assert.equal(replique['x-navinum'], undefined);
    assert.match(replique.description, /Visible par le joueur : n'y mettez jamais la réponse\./);
});

test('réplique d’étape du compagnon (#484) : lue et bornée à 200 caractères, absente si vide', () => {
    const [d] = lire({ destinations: [marche([mission('sardines', { etapes: [
        etape({ replique: '  Regarde bien les citrons !  ' }), etape({ replique: 'x'.repeat(250) }), etape({ replique: '   ' }), etape({ replique: 42 }),
    ] })])] });
    const etapes = d.missions[0].etapes;
    assert.equal(etapes[0].replique, 'Regarde bien les citrons !');
    assert.equal(etapes[1].replique.length, 200);
    assert.ok(!('replique' in etapes[2]) && !('replique' in etapes[3]));
});

const collecte = (extra = {}) => etape({
    type: 'collecte', consigne: 'Rapporte à Rosa ce qui conserve l’huile', texte: 'Tu m’as trouvé quelque chose ?', choix: undefined,
    reaction: 'Non, pas ça.', ...extra,
});
const marcheDeuxObjets = (missions) => marche(missions, {
    objets: [
        { emplacement: 'marche/devant-citrons', nom: 'Citrons', forme: 'cagette' },
        { emplacement: 'marche/pres-fontaine', nom: 'Amphore', forme: 'amphore' },
    ],
});

test('collecte : jouée chez un personnage ; « Donner… » propose les objets du carnet de ce lieu, chacun avec sa réaction', () => {
    const [d] = lire({ destinations: [marcheDeuxObjets([mission('huile', {
        etapes: [collecte({ reactions: [
            { objet: 'marche/devant-citrons', reaction: 'Des citrons ? Pour l’huile ?' },
            { objet: 'marche/etal-poissons', reaction: 'ignorée : pas un objet' },
            { objet: 'marche/pres-fontaine', reaction: '' },
        ] })],
    })])] });
    const [m] = d.missions;
    const [e] = m.etapes;
    assert.deepEqual([e.type, e.point, e.choix, e.reaction, e.reactions], ['collecte', 'etal-poissons', [], 'Non, pas ça.', { 'devant-citrons': 'Des citrons ? Pour l’huile ?' }]);
    assert.deepEqual(reponsesDeLEtape(e, d, []), [], 'rien dans le carnet : rien à donner');
    const donner = reponsesDeLEtape(e, d, ['pres-fontaine', 'devant-citrons']);
    assert.deepEqual(donner.map((r) => [r.valeur, r.texte, r.reaction, r.objet.forme]), [
        ['marche/devant-citrons', 'Citrons', 'Des citrons ? Pour l’huile ?', 'cagette'],
        ['marche/pres-fontaine', 'Amphore', 'Non, pas ça.', 'amphore'],
    ], 'valeur envoyée au serveur : « scène/emplacement », comme la solution choisie dans l’admin');
    const sansReaction = { ...e, reaction: '', reactions: {} };
    assert.equal(reponsesDeLEtape(sansReaction, d, ['pres-fontaine'])[0].reaction, REACTION_COLLECTE);
    // Quiz, dialogue : les choix, numérotés
    const [q] = lire({ destinations: [marche([mission('q')])] })[0].missions[0].etapes;
    assert.deepEqual(reponsesDeLEtape(q, d).map((r) => [r.valeur, r.texte]), [[1, 'A'], [2, 'B'], [3, 'C']]);
    // Objet donné à tort : grisé, gardé en mémoire
    let suivi = choixEssaye(missionAcceptee({ reussies: [], enCours: null }, m), 'marche/devant-citrons');
    suivi = choixEssaye(suivi, 'marche/devant-citrons');
    assert.deepEqual(suivi.enCours.essais, ['marche/devant-citrons']);
    const ecrit = JSON.parse(JSON.stringify(memoireAEcrire({ carnet: { lieux: [], objets: [] }, destination: 0, options: OPTIONS_PAR_DEFAUT, missions: suivi, voyage: [d] })));
    assert.deepEqual(lireMemoire(ecrit, [d]).missions.enCours.essais, ['marche/devant-citrons']);
    ecrit.villes.marche.missions.enCours.essais = ['marche/devant-citrons', '<img>', 'a/b/c', 7];
    assert.deepEqual(lireMemoire(ecrit, [d]).missions.enCours.essais, ['marche/devant-citrons']);
});

test('repères de mission : « ! » sur les personnages qui en confient une (sans mission en cours), cible de l’étape en cours', () => {
    const [d] = lire({ destinations: [marcheDeuxObjets([
        mission('sardines', { etapes: [etape({ emplacement: 'marche/devant-citrons' }), collecte()] }),
        mission('olives', { pnj: 'marche/sous-arcade' }),
    ])] });
    const [sardines, olives] = d.missions;
    let suivi = { reussies: [], enCours: null };
    assert.deepEqual(marquesDeMission(d, suivi), { offres: new Set(['etal-poissons', 'sous-arcade']), cible: null, recherche: null, voir: null });
    suivi = missionAcceptee(suivi, sardines);
    assert.deepEqual(marquesDeMission(d, suivi), { offres: new Set(), cible: 'devant-citrons', recherche: null, voir: null }, 'une mission à la fois : pas d’autre « ! »');
    assert.equal(marquesDeMission(d, suivi, ['devant-citrons']).cible, 'etal-poissons', 'objet ramassé : chez le PNJ de la mission');
    suivi = etapeReussie(suivi, '');
    assert.deepEqual(marquesDeMission(d, suivi), { offres: new Set(), cible: null, recherche: { lieu: null }, voir: null }, 'collecte sans objet : il reste à trouver (#673)');
    assert.equal(marquesDeMission(d, suivi, ['devant-citrons']).cible, 'etal-poissons', 'un objet à montrer : le personnage à qui rapporter');
    suivi = missionReussie(etapeReussie(suivi, ''));
    assert.deepEqual(marquesDeMission(d, suivi), { offres: new Set([olives.pnj]), cible: null, recherche: null, voir: null });
});

test('collecte (#673) : on cherche à l’endroit dit par la mission, puis on va chez le personnage ; un mauvais objet n’y ramène pas', () => {
    const signales = [];
    const lireAvec = (ouChercher) => lire({ destinations: [marcheDeuxObjets([mission('huile', { etapes: [collecte({ ouChercher })] })])] }, (m) => signales.push(m))[0];
    const d = lireAvec('marche/pres-fontaine');
    const e = SCENES.marche.emplacements.find((x) => x.id === 'pres-fontaine');
    const lieu = { id: e.id, x: e.x, z: e.z };
    let suivi = missionAcceptee({ reussies: [], enCours: null }, d.missions[0]);
    const bon = d.points.find((p) => p.type === 'objet' && Math.hypot(p.x - e.x, p.z - e.z) <= RAYON_RECHERCHE).id;
    assert.deepEqual(marquesDeMission(d, suivi), { offres: new Set(), cible: null, recherche: { lieu }, voir: null }, 'rien ramassé : où chercher, pas Rosa');
    assert.equal(marquesDeMission(d, suivi, [bon]).cible, 'etal-poissons', 'objet ramassé là : chez Rosa');
    // Refusé par le serveur : ce n'était pas lui, on cherche encore
    suivi = choixEssaye(suivi, `marche/${bon}`);
    assert.deepEqual(marquesDeMission(d, suivi, [bon]).recherche, { lieu });
    // Un objet ramassé ailleurs ne compte pas (endroit connu)
    const loin = { ...d, points: d.points.map((p) => (p.type === 'objet' ? { ...p, x: e.x + RAYON_RECHERCHE + 1, z: e.z } : p)) };
    assert.deepEqual(rechercheDeLEtape(loin, d.missions[0].etapes[0], { ramasses: [bon] }), { lieu });
    // Sans endroit : tout objet pas encore refusé vaut d'être montré
    const sans = lireAvec(undefined);
    assert.deepEqual(rechercheDeLEtape(sans, sans.missions[0].etapes[0], {}), { lieu: null });
    assert.equal(rechercheDeLEtape(sans, sans.missions[0].etapes[0], { ramasses: [bon] }), null);
    assert.deepEqual(rechercheDeLEtape(sans, sans.missions[0].etapes[0], { ramasses: [bon], essais: [`marche/${bon}`] }), { lieu: null });
    // On peut toujours parler au personnage de l'étape, même les mains vides
    assert.equal(missionAuPoint(sans, sans.points.find((p) => p.id === 'etal-poissons'), missionAcceptee({ reussies: [], enCours: null }, sans.missions[0])).etape, 0);
    // Endroit d'une autre scène : signalé, la mission reste jouable
    assert.equal(signales.length, 0);
    assert.equal(lireAvec('marseille/milieu-du-quai').missions[0].etapes[0].ouChercher, null);
    assert.equal(signales.length, 1);
});

test('carnet, onglet « Missions » : par destination, réussies (XP, choses apprises), en cours, à découvrir', () => {
    const voyage = lire({ destinations: [
        marche([mission('sardines', { etapes: [etape({ consigne: 'Un' }), etape({ consigne: 'Deux' })] }), mission('olives', { pnj: 'marche/sous-arcade' }), mission('sel')]),
        { scene: 'village' }, // sans mission : pas de section
        marche([mission('thon')]),
    ] });
    const suivi = {
        reussies: [{ id: 'olives', i: 1, e: ['Les olives vertes…'], x: 30 }, { id: 'thon', i: 0, e: [] }],
        enCours: { id: 'sardines', etape: 1, essais: [], indices: [], e: [], n: 0 },
    };
    const vue = missionsDuCarnet(voyage, suivi);
    assert.equal(vue.faites, 2);
    assert.equal(vue.total, 4);
    assert.deepEqual(vue.destinations.map((d) => d.missions.map((m) => [m.id, m.etat])), [
        [['sardines', 'en-cours'], ['olives', 'reussie'], ['sel', 'a-decouvrir']],
        [['thon', 'reussie']],
    ]);
    const [[sardines, olives], [thon]] = vue.destinations.map((d) => d.missions);
    assert.deepEqual([sardines.etape, sardines.total, sardines.consigne], [2, 2, 'Deux']);
    assert.deepEqual([olives.xp, olives.indices, olives.explications], [30, 1, ['Les olives vertes…']]);
    assert.deepEqual([thon.xp, thon.explications], [null, []], 'explications retirées (4 Ko) ou XP non comptés : la réussite seule');
    assert.deepEqual(missionsDuCarnet(lire({ destinations: [{ scene: 'marche' }] }), { reussies: [], enCours: null }), { faites: 0, total: 0, destinations: [] });
});

test('XP d’une mission : somme des gains rendus par Navinum, gardée dans la mémoire (rien si rien n’est compté)', () => {
    assert.equal(xpDesGains({ xp: [{ typologie: 'Joueur', points: 30 }, { typologie: 'Joueur', points: 20 }], medailles: [] }), 50);
    assert.equal(xpDesGains({ xp: [], medailles: [] }), 0);
    assert.equal(xpDesGains(null), null);
    const voyage = lire({ destinations: [marche([mission('sardines')])] });
    const suivi = missionReussie(etapeReussie(missionAcceptee({ reussies: [], enCours: null }, voyage[0].missions[0]), ''));
    assert.equal(xpDeMission(suivi, 'sardines', null), suivi);
    const avecXp = xpDeMission(suivi, 'sardines', 35);
    assert.deepEqual(avecXp.reussies, [{ id: 'sardines', i: 0, e: [], x: 35 }]);
    const ecrit = JSON.parse(JSON.stringify(memoireAEcrire({ carnet: { lieux: [], objets: [] }, destination: 0, options: OPTIONS_PAR_DEFAUT, missions: avecXp, voyage })));
    assert.deepEqual(lireMemoire(ecrit, voyage).missions.reussies, [{ id: 'sardines', i: 0, e: [], x: 35 }]);
    ecrit.villes.marche.missions.reussies[0].x = -4;
    assert.deepEqual(lireMemoire(ecrit, voyage).missions.reussies, [{ id: 'sardines', i: 0, e: [] }]);
});

test('XP du voyage (capsule du HUD, #513) : somme des XP comptés des missions réussies, 0 sans mission', () => {
    assert.equal(xpDuVoyage({ reussies: [], enCours: null }), 0);
    assert.equal(xpDuVoyage(null), 0);
    assert.equal(xpDuVoyage({ reussies: [{ id: 'a', x: 35 }, { id: 'b' }, { id: 'c', x: 20 }], enCours: null }), 55, 'mission sans XP comptés : 0');
});

test('progression du voyage (barre du HUD, #513) : un segment par mission, étapes de la mission en cours comptées', () => {
    const m = (id, n) => ({ id, etapes: Array.from({ length: n }, () => ({})) });
    const voyage = [{ missions: [m('a', 2), m('b', 3)] }, { missions: [] }, {}, { missions: [m('c', 1), m('d', 4)] }];
    const p = progressionDuVoyage(voyage, { reussies: [{ id: 'a' }], enCours: { id: 'b', etape: 2 } });
    assert.deepEqual(p.segments.map((s) => s.etat), ['reussie', 'en-cours', 'a-faire', 'a-faire']);
    assert.equal(p.segments[1].fraction, 2 / 3);
    assert.equal(p.faites, 1);
    assert.equal(p.total, 4);
    assert.equal(p.pourcent, 41, '(1 + 2/3) / 4 = 41,6 %, arrondi en dessous');
    assert.equal(progressionDuVoyage(voyage, { reussies: ['a', 'b', 'c', 'd'].map((id) => ({ id })), enCours: null }).pourcent, 100);
    assert.deepEqual(progressionDuVoyage([{}], null), { segments: [], faites: 0, total: 0, pourcent: 0 }, 'voyage sans mission');
    assert.equal(progressionDuVoyage(voyage, { reussies: [], enCours: { id: 'b', etape: 9 } }).segments[1].fraction, 1, 'étape hors bornes');
    assert.equal(progressionDuVoyage(voyage, { reussies: [{ id: 'inconnue' }], enCours: null }).faites, 0, 'mission retirée de la configuration');
});

test('manifeste : XP et médailles des missions par les règles, résultat repris de la partie par le serveur (scoreSession)', () => {
    const { regles, medailles } = manifeste.gamification;
    assert.deepEqual(regles.scoreSession, ['mission.terminee']);
    // #530 : indices de l'équipe, chacun compté une fois (seul : ceux du joueur)
    assert.deepEqual(regles.xp.map((r) => [r.points, r.si]), [['max(10, (total - activitesReussies - activitesPassees) * 15 - indicesEquipe * 5)', 'termine'],
        ['50 * activitesReussies', 'termine and activitesReussies > 0'], // mini-jeu réussi (#850) ; passé : rien
        ['20', 'termine and indicesEquipe == 0'],
        ['20', 'termine and joueurs > 1'], // bonus « En équipe » (#502)
        ['5', undefined]]); // premier à trouver l'objet (#770), jugé par x-navinum.decouvertes
    assert.deepEqual(regles.medailles.map((r) => [r.medaille, r.si]), [
        ['Première mission', 'termine'], ['Mission sans indice', 'termine and indicesEquipe == 0'],
        // Monuments du carnet (#493), une médaille par niveau (#573) : tests/monuments.test.js
        ['Premiers pas à Marseille', "difficulte == 'decouverte'"], ['Marseille 1880', "difficulte == 'explorateur'"],
        ['Premiers pas à Bordeaux', "difficulte == 'decouverte'"], ['Bordeaux 1880', "difficulte == 'explorateur'"],
        ['Premiers pas à Nantes', "difficulte == 'decouverte'"], ['Nantes 1880', "difficulte == 'explorateur'"],
        ['Premiers pas à La Rochelle', "difficulte == 'decouverte'"], ['La Rochelle 1880', "difficulte == 'explorateur'"],
        ['Premiers pas à Paris', "difficulte == 'decouverte'"], ['Paris se refait', "difficulte == 'explorateur'"], ['Paris 1880', "difficulte == 'troisieme'"],
        ['Premiers pas à Lyon', "difficulte == 'decouverte'"], ["D'une rive à l'autre", "difficulte == 'explorateur'"], ['Lyon 1880', "difficulte == 'troisieme'"],
        ['En équipe', 'termine and joueurs > 1'],
    ]);
    assert.deepEqual(medailles.map((m) => [m.libelle, m.unique]), [['Première mission', true], ['Mission sans indice', true],
        ['Premiers pas à Marseille', true], ['Marseille 1880', true], ['Premiers pas à Bordeaux', true], ['Bordeaux 1880', true],
        ['Premiers pas à Nantes', true], ['Nantes 1880', true], ['Premiers pas à La Rochelle', true], ['La Rochelle 1880', true],
        ['Premiers pas à Paris', true], ['Paris se refait', true], ['Paris 1880', true], ['Premiers pas à Lyon', true], ["D'une rive à l'autre", true], ['Lyon 1880', true], ['En équipe', true]]);
    assert.deepEqual(manifeste.events.map((e) => e.type), ['mission.terminee', 'objet.trouve', 'monuments.decouverts', 'monuments.decouverts.bordeaux', 'monuments.decouverts.nantes', 'monuments.decouverts.la-rochelle', 'monuments.decouverts.paris', 'monuments.decouverts.lyon']);
});
