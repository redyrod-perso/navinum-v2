/*
 * Contenu d'une destination par niveau de difficulté (#573, src/logique/niveaux.js) : quartiers, lieux, monuments (dont
 * « vus de loin »), embarcadères, personnages, objets et missions ; absent = tous les niveaux. Quartiers fermés comptés
 * sur les missions du niveau, page gagnée à un niveau gardée aux autres. Données de Marseille : tout élément Découverte
 * est dans la zone Découverte, tout monument Découverte est découvrable, Explorateur garde le contenu d'avant.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DIFFICULTES } from '../outils/schema.js';
import { decouvrir, lireMemoire, memoireAEcrire, OPTIONS_PAR_DEFAUT } from '../src/logique/carnet.js';
import { RAYON_DECOUVERTE, lieuxDeLaCarte, lireLieux } from '../src/logique/carte.js';
import { lireVehicule } from '../src/logique/ferry.js';
import { BORNES_MISSIONS, cleEpreuve, lieuDeLEtape, personnageDeLEtape } from '../src/logique/missions.js';
import { lireMonuments, monumentsDuCarnet, pagesNouvelles } from '../src/logique/monuments.js';
import { contenuDuNiveau, estDuNiveau, planDuNiveau, quartiersHorsNiveau } from '../src/logique/niveaux.js';
import { distance } from '../src/logique/proximite.js';
import { lireQuartiers, quartierDe, quartierFermeProche, quartiersFermes, texteFerme } from '../src/logique/quartiers.js';
import { lireVoyage } from '../src/logique/voyage.js';

const dossier = new URL('../src/scenes/', import.meta.url);
const SCENES = Object.fromEntries(readdirSync(dossier, { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => [d.name, JSON.parse(readFileSync(new URL(`${d.name}/plan.json`, dossier)))]));
const manifeste = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url)));
const NIVEAUX = DIFFICULTES.niveaux.map((n) => n.id);
const ids = (elements) => elements.map((e) => e.id);

const quai = (id, x) => ({ id, nom: id, passeur: { x, z: 0 }, bateau: { x, z: 5 }, arrivee: { x, z: -2 } });
/** Plan d'essai : deux quartiers (x > 0, x < 0), le second réservé au niveau « long ». */
const PLAN = {
    id: 'essai',
    titre: 'Essai',
    evenementMonuments: 'essai.complet',
    depart: { x: 10, z: 0 },
    obstacles: [],
    quartiers: [
        { id: 'est', nom: 'Est', polygone: [[0, -500], [500, -500], [500, 500], [0, 500]] },
        { id: 'ouest', nom: 'Ouest', polygone: [[-500, -500], [0, -500], [0, 500], [-500, 500]], ouvreApres: 1, niveaux: ['long'] },
    ],
    lieux: [{ id: 'place', nom: 'La place', x: 10, z: 0 }, { id: 'tour', nom: 'La tour', x: -400, z: 0 }, { id: 'balcon', nom: 'Le balcon', x: 80, z: 0, niveaux: ['court'] }],
    reperes: [{ id: 'puits', nom: 'Le puits', x: -50, z: 0 }],
    monuments: [
        { id: 'tour', lieu: 'tour', nom: 'La tour', texte: 'Haute.', vue: { lieu: 'balcon', niveaux: ['court'], depuis: 'le balcon' } },
        { id: 'fontaine', lieu: 'place', nom: 'La fontaine', texte: 'Fraîche.' },
        { id: 'statue', lieu: 'place', nom: 'La statue', texte: 'Fière.', niveaux: ['long'] },
    ],
    emplacements: [
        { id: 'a', x: 20, z: 0, angle: 0, pour: ['pnj', 'objet'] }, { id: 'b', x: 30, z: 0, angle: 0, pour: ['pnj', 'objet'] },
        { id: 'c', x: -30, z: 0, angle: 0, pour: ['pnj', 'objet'] },
    ],
    ferry: { embarcaderes: [quai('sud', 40), quai('nord', 60)] },
};
const etape = { type: 'quiz', consigne: 'Réponds', texte: 'Pourquoi ?', choix: [{ texte: 'A' }, { texte: 'B' }] };
const mission = (id, extra = {}) => ({ id, pnj: 'essai/a', titre: id, introduction: 'Aide-moi !', etapes: [etape], ...extra });
const DESTINATION = {
    scene: 'essai',
    pnj: [{ emplacement: 'essai/a', nom: 'Ana' }, { emplacement: 'essai/b', nom: 'Léo', niveaux: ['court'] }, { emplacement: 'essai/b', nom: 'Max', niveaux: ['long'] }, { emplacement: 'essai/c', nom: 'Zoé' }],
    objets: [],
    missions: [mission('longue', { niveaux: ['long'] }), mission('courte', { niveaux: ['court'] }), mission('commune')],
};
const voyageAu = (niveau, signaler) => lireVoyage({ destinations: [DESTINATION] }, { essai: PLAN }, { parDefaut: 'essai', niveau, signaler });

test('un élément sans « niveaux », ou à la liste vide, est de tous les niveaux ; sans niveau joué, tout est là', () => {
    for (const element of [{}, { niveaux: [] }, { niveaux: 'court' }, null]) assert.equal(estDuNiveau(element, 'court'), true);
    assert.equal(estDuNiveau({ niveaux: ['long'] }, 'court'), false);
    assert.equal(estDuNiveau({ niveaux: ['court', 'long'] }, 'court'), true);
    assert.equal(estDuNiveau({ niveaux: ['long'] }, null), true);
});

test('contenu du niveau : un quartier absent emporte ses lieux, ses repères et ceux qui s’y trouvent', () => {
    const court = contenuDuNiveau(DESTINATION, PLAN, 'court');
    assert.deepEqual(ids(court.quartiers), ['est']);
    assert.deepEqual(ids(court.lieux), ['place', 'balcon']);
    assert.deepEqual(court.plan.reperes, []);
    assert.deepEqual(court.pnj.map((p) => p.nom), ['Ana', 'Léo'], 'Zoé est dans le quartier absent');
    assert.deepEqual(ids(court.missions), ['courte', 'commune']);
    assert.deepEqual(ids(court.embarcaderes), ['sud', 'nord']);
    const long = contenuDuNiveau(DESTINATION, PLAN, 'long');
    assert.deepEqual(ids(long.quartiers), ['est', 'ouest']);
    assert.deepEqual(ids(long.lieux), ['place', 'tour']);
    assert.deepEqual(long.pnj.map((p) => p.nom), ['Ana', 'Max', 'Zoé']);
    assert.deepEqual(ids(long.missions), ['longue', 'commune']);
    // Configuration ou plan sans rien : des listes vides ; le plan d'origine n'est jamais modifié
    assert.deepEqual(contenuDuNiveau(null, {}, 'court'), {
        plan: {}, quartiers: [], lieux: [], monuments: [], embarcaderes: [], pnj: [], objets: [], missions: [],
    });
    assert.equal(PLAN.lieux.length, 3);
});

test('monument vu de loin : découvert au point de vue de son niveau, sur place ailleurs', () => {
    const court = contenuDuNiveau(DESTINATION, PLAN, 'court').monuments;
    assert.deepEqual(court.map((m) => [m.id, m.lieu, m.depuis ?? null]), [['tour', 'balcon', 'le balcon'], ['fontaine', 'place', null]]);
    const long = contenuDuNiveau(DESTINATION, PLAN, 'long').monuments;
    assert.deepEqual(long.map((m) => [m.id, m.lieu, m.depuis ?? null]), [['tour', 'tour', null], ['fontaine', 'place', null], ['statue', 'place', null]]);
    // Un point de vue qui n'est pas un lieu du niveau : le monument n'est pas proposé (il serait introuvable)
    const abime = { ...PLAN, monuments: [{ ...PLAN.monuments[0], vue: { lieu: 'tour', niveaux: ['court'] } }] };
    assert.deepEqual(lireMonuments(planDuNiveau(abime, 'court')), []);
});

test('embarcadères : un ferry privé d’un de ses quais disparaît (passeurs, carte) ; une ligne garde ses arrêts du niveau', () => {
    const plan = { ...PLAN, ferry: { embarcaderes: [quai('sud', 40), { ...quai('nord', 60), niveaux: ['long'] }] } };
    assert.equal(lireVehicule(planDuNiveau(plan, 'long')).embarcaderes.length, 2);
    assert.equal(lireVehicule(planDuNiveau(plan, 'court')), null);
    assert.ok(!lieuxDeLaCarte(planDuNiveau(plan, 'court')).some((l) => l.type === 'ferry'));
    // Un quai dans un quartier absent : pas de traversée vers lui
    assert.equal(lireVehicule(planDuNiveau({ ...PLAN, ferry: { embarcaderes: [quai('sud', 40), quai('nord', -60)] } }, 'court')), null);
    const ligne = { ...PLAN, ferry: undefined, vehicule: { trace: [[-200, 3], [200, 3]], arrets: [quai('o', -100), quai('p', 20), quai('q', 120)] } };
    assert.deepEqual(ids(contenuDuNiveau({}, ligne, 'court').embarcaderes), ['p', 'q']);
    assert.deepEqual(ids(contenuDuNiveau({}, ligne, 'long').embarcaderes), ['o', 'p', 'q']);
});

test('voyage au niveau : deux personnages sur un même emplacement à deux niveaux, rang des missions gardé pour le serveur', () => {
    const messages = [];
    const [court] = voyageAu('court', (m) => messages.push(m));
    assert.deepEqual(messages, []);
    assert.deepEqual(court.points.filter((p) => p.type === 'pnj').map((p) => p.donnees.nom), ['Ana', 'Léo']);
    assert.deepEqual(court.missions.map((m) => [m.id, cleEpreuve(m)]), [['courte', '/destinations/0/missions/1/etapes'], ['commune', '/destinations/0/missions/2/etapes']]);
    assert.equal(court.scene, PLAN, 'la 3D et la mémoire gardent le plan complet');
    const [long] = voyageAu('long');
    assert.deepEqual(long.points.filter((p) => p.type === 'pnj').map((p) => p.donnees.nom), ['Ana', 'Max', 'Zoé']);
    assert.deepEqual(long.missions.map((m) => [m.id, m.index]), [['longue', 0], ['commune', 2]]);
    // L'identifiant d'une mission d'un autre niveau reste pris : il garde la progression du joueur
    const doublon = { ...DESTINATION, missions: [mission('m', { niveaux: ['long'] }), mission('m', { niveaux: ['court'] })] };
    const lu = lireVoyage({ destinations: [doublon] }, { essai: PLAN }, { parDefaut: 'essai', niveau: 'court', signaler: (m) => messages.push(m) });
    assert.deepEqual(lu[0].missions, []);
    assert.ok(messages.some((m) => m.includes('« m » déjà pris')));
});

test('quartiers fermés : « ouvreApres » compté sur les missions du niveau joué', () => {
    const fermes = (niveau, reussies) => {
        const [d] = voyageAu(niveau);
        return ids(quartiersFermes(lireQuartiers(d.plan), { missions: d.missions, reussies, depart: PLAN.depart }));
    };
    assert.deepEqual(fermes('court', []), [], 'le quartier absent du niveau n’est pas un quartier fermé');
    assert.deepEqual(fermes('long', []), ['ouest']);
    assert.deepEqual(fermes('long', ['courte']), ['ouest'], 'une mission d’un autre niveau n’ouvre rien');
    assert.deepEqual(fermes('long', ['longue']), []);
});

test('bord de la zone du niveau (#574) : un quartier absent est barré, sa bulle nomme le niveau où il se visite', () => {
    const proposes = [{ id: 'court', nom: 'Court' }, { id: 'long', nom: 'Long' }];
    const absents = quartiersHorsNiveau(PLAN, 'court', proposes);
    assert.deepEqual(absents, [{ id: 'ouest', nom: 'Ouest', niveau: 'Long' }]);
    assert.equal(texteFerme(quartierFermeProche(lireQuartiers(PLAN), absents, { x: 3, z: 0 })), 'Au niveau Long, le voyage continue par ici.');
    assert.equal(quartierFermeProche(lireQuartiers(PLAN), absents, { x: 30, z: 0 }), null);
    // Le musée ne propose que ce niveau : la bulle n'en promet pas un autre
    assert.equal(texteFerme(quartiersHorsNiveau(PLAN, 'court', proposes.slice(0, 1))[0]), 'Le voyage s’arrête ici.');
    // Rien au niveau complet, sans niveaux, dans une petite scène ; jamais le quartier du départ
    assert.deepEqual(quartiersHorsNiveau(PLAN, 'long', proposes), []);
    assert.deepEqual(quartiersHorsNiveau(PLAN, null), []);
    assert.deepEqual(quartiersHorsNiveau(SCENES.marche, 'decouverte', proposes), []);
    assert.deepEqual(quartiersHorsNiveau({ ...PLAN, depart: { x: -10, z: 0 } }, 'court', proposes), []);
});

test('Marseille : au premier niveau, le Panier et la rive sud sont barrés dès le départ et aucune mission ne les ouvre', () => {
    const d = lireVoyage({ destinations: [{ ...DEFAUT, missions: [] }] }, SCENES, { parDefaut: 'marseille', niveau: 'decouverte' })[0];
    const missions = [{ id: 'a', titre: 'A' }, { id: 'b', titre: 'B' }];
    assert.deepEqual(quartiersFermes(lireQuartiers(d.plan), { missions, reussies: [], depart: d.scene.depart }), []);
    assert.deepEqual(quartiersHorsNiveau(d.scene, 'decouverte', DIFFICULTES.niveaux).map((q) => [q.id, q.niveau]), [['q2', DIFFICULTES.niveaux[1].nom], ['q3', DIFFICULTES.niveaux[1].nom]]);
    assert.deepEqual(quartiersHorsNiveau(d.scene, 'explorateur', DIFFICULTES.niveaux), []);
});

test('carnet : une page gagnée à un niveau le reste à l’autre ; pas de page ni d’événement en double', () => {
    const [long] = [voyageAu('long')];
    const court = voyageAu('court');
    const vide = { lieux: [], objets: [], decouverts: [] };
    const compte = (voyage, carnet) => { const { faites, total } = monumentsDuCarnet(voyage, carnet); return `${faites}/${total}`; };
    // Tout découvert au niveau long, puis niveau court : tout est déjà là, le balcon ne redonne ni page ni médaille
    let carnet = decouvrir(vide, long[0], ['place', 'tour'], long);
    assert.equal(compte(long, carnet), '3/3');
    assert.equal(compte(court, carnet), '2/2');
    carnet = decouvrir(carnet, court[0], ['balcon'], court);
    assert.deepEqual(pagesNouvelles(carnet, court[0], ['balcon']), { pages: [], evenement: null });
    // Dans l'autre sens : la tour vue de loin reste au carnet ; la mémoire garde les lieux des deux niveaux
    carnet = decouvrir(vide, court[0], ['balcon'], court);
    assert.deepEqual(ids(pagesNouvelles(carnet, court[0], ['balcon']).pages), ['tour']);
    assert.equal(compte(long, carnet), '1/3');
    const memoire = memoireAEcrire({ carnet, destination: 0, options: OPTIONS_PAR_DEFAUT, voyage: long });
    assert.deepEqual(lireMemoire(JSON.parse(JSON.stringify(memoire)), long).carnet.decouverts, ['0/balcon']);
    // Dernière page du niveau court : l'événement, une fois
    carnet = decouvrir(carnet, court[0], ['place'], court);
    assert.deepEqual(pagesNouvelles(carnet, court[0], ['place']).evenement, { type: 'essai.complet', donnees: { scene: 'essai', decouverts: 2, total: 2 } });
});

test('manifeste : deux niveaux partout et un troisième optionnel (#760), « niveaux » des personnages, objets et missions pris dans leurs identifiants', () => {
    const schema = manifeste.configSchema;
    assert.deepEqual(schema['x-navinum'].difficultes, DIFFICULTES);
    assert.deepEqual(NIVEAUX, ['decouverte', 'explorateur', 'troisieme']);
    assert.deepEqual(DIFFICULTES.niveaux.map((n) => Boolean(n.optionnel)), [false, false, true]);
    assert.equal(DIFFICULTES.defaut, 'decouverte');
    // Bornes de App\Partie\Difficultes (l'import refuserait le manifeste)
    for (const n of DIFFICULTES.niveaux) {
        assert.match(n.id, /^[a-z0-9-]{1,30}$/);
        assert.ok(n.nom.length <= 40 && n.description.length <= 200 && n.duree.length <= 30, n.id);
        assert.ok(n.details.length <= 8 && n.details.every((l) => l && l.length <= 160), n.id);
    }
    const { pnj, objets, missions } = schema.properties.destinations.items.properties;
    for (const champ of [pnj, objets, missions]) {
        const { niveaux } = champ.items.properties;
        assert.deepEqual([niveaux.type, niveaux.uniqueItems, niveaux.items.enum], ['array', true, NIVEAUX]);
        assert.deepEqual(niveaux.items.options.enum_titles, DIFFICULTES.niveaux.map((n) => n.nom));
        assert.ok(!champ.items.required.includes('niveaux') && !('default' in niveaux), 'absent : tous les niveaux');
    }
    assert.equal(missions.maxItems, 8);
    assert.equal(missions.maxItems, BORNES_MISSIONS.parDestination);
});

test('plans : tout « niveaux » (et la desserte d’une ligne) est un niveau du manifeste', () => {
    const cites = (valeur) => {
        if (Array.isArray(valeur)) return valeur.flatMap(cites);
        if (!valeur || typeof valeur !== 'object') return [];
        return Object.entries(valeur).flatMap(([cle, v]) => {
            if (cle === 'niveaux') return v;
            return cle === 'desserte' ? Object.keys(v) : cites(v);
        });
    };
    // À la racine d'un plan, `niveaux` : les départs propres à un niveau (#760)
    const tous = ({ niveaux = [], ...plan }) => [...ids(niveaux), ...cites(plan)];
    for (const plan of Object.values(SCENES)) for (const n of tous(plan)) assert.ok(NIVEAUX.includes(n), `${plan.id} : ${n}`);
    assert.ok(cites(SCENES.marseille).length > 0);
});

test('départ par niveau (#760) : le sien, sinon celui de la ville ; son quartier reste ouvert', () => {
    const plan = { ...PLAN, texte: 'Sur la place.', niveaux: [{ id: 'long', depart: { x: -100, z: 3, angle: 1 }, texte: 'Près de la tour.' }] };
    const [court, long] = ['court', 'long'].map((n) => planDuNiveau(plan, n));
    assert.deepEqual([court.depart, court.texte], [PLAN.depart, 'Sur la place.']);
    assert.deepEqual([long.depart, long.texte], [plan.niveaux[0].depart, 'Près de la tour.']);
    assert.deepEqual(planDuNiveau(plan).depart, PLAN.depart, 'sans niveau');
    assert.deepEqual(planDuNiveau({ ...plan, niveaux: [{ id: 'long' }] }, 'long').depart, PLAN.depart, 'niveau sans départ à lui');
    // Départ dans un quartier absent du niveau (plan mal fait) : jamais barré sous les pieds du joueur
    const ailleurs = { ...plan, niveaux: [{ id: 'court', depart: { x: -100, z: 3, angle: 1 } }] };
    assert.deepEqual([ids(quartiersHorsNiveau(plan, 'court')), ids(quartiersHorsNiveau(ailleurs, 'court'))], [['ouest'], []]);
    // Les villes en ligne : un seul départ
    for (const scene of Object.values(SCENES).filter((s) => !s.enPreparation)) {
        for (const n of NIVEAUX) assert.deepEqual(planDuNiveau(scene, n).depart, scene.depart, `${scene.id} ${n}`);
    }
});

test('mission finie chez un autre personnage (#760) : il conclut, et l’on n’est jamais renvoyé à celui qui l’a confiée', () => {
    const d = {
        ...DESTINATION,
        pnj: [{ emplacement: 'essai/a', nom: 'Ana' }, { emplacement: 'essai/b', nom: 'Léo' }],
        objets: [{ emplacement: 'essai/c', nom: 'Le plan', forme: 'plan' }],
        missions: [mission('ailleurs', { etapes: [etape, { ...etape, emplacement: 'essai/b' }, { ...etape, emplacement: 'essai/c' }] }), mission('objet', { etapes: [etape, { ...etape, emplacement: 'essai/c' }] })],
    };
    const [{ missions: [ailleurs, objet] }] = lireVoyage({ destinations: [d] }, { essai: PLAN }, { parDefaut: 'essai', niveau: 'long' });
    assert.deepEqual([0, 1, 2].map((rang) => personnageDeLEtape(ailleurs, rang)), ['a', 'b', 'b']);
    assert.equal(lieuDeLEtape(ailleurs, 2, ['c']), 'b', 'objet déjà dans le carnet : chez le dernier personnage rencontré');
    assert.deepEqual([0, 1].map((rang) => personnageDeLEtape(objet, rang)), ['a', 'a'], 'un seul personnage : le sien');
    assert.equal(lieuDeLEtape(objet, 1, ['c']), 'a');
});

const DEFAUT = manifeste.configSchema.properties.destinations.default[0];
const MARSEILLE = SCENES.marseille;

test('Marseille, Découverte : le fond du port, 4 monuments, 5 personnages, 4 objets, le ferry-boat ; tout est dans la zone', () => {
    const c = contenuDuNiveau(DEFAUT, MARSEILLE, 'decouverte');
    assert.deepEqual(ids(c.quartiers), ['q1']);
    assert.deepEqual(ids(c.monuments), ['fort-saint-jean', 'hotel-de-ville', 'halles-de-noailles', 'notre-dame-de-la-garde']);
    assert.deepEqual(c.monuments.map((m) => m.depuis ?? null), ['le quai des Belges', null, null, 'la place aux Huiles']);
    assert.deepEqual(c.pnj.map((p) => p.nom), ['Marco', 'Honoré', 'Baptistin', 'Rosa', 'Fanny']);
    assert.deepEqual(c.objets.map((o) => o.emplacement), ['place-aux-huiles', 'etal-delacroix', 'etal-des-capucins', 'milieu-du-quai'].map((e) => `marseille/${e}`));
    assert.deepEqual(ids(c.embarcaderes), ['hotel-de-ville', 'place-aux-huiles']);
    const quartiers = lireQuartiers(MARSEILLE);
    const place = new Map(MARSEILLE.emplacements.map((e) => [`marseille/${e.id}`, e]));
    const poses = [...c.lieux, ...c.monuments, ...[...c.pnj, ...c.objets].map((e) => place.get(e.emplacement)), ...c.embarcaderes.map((e) => e.arrivee)];
    for (const p of poses) assert.equal(quartierDe(quartiers, p), 'q1', JSON.stringify(p));
    // Découvrables : chacun a son lieu, pas découvert dès le départ ; l'hôtel de ville, au pied du ferry-boat
    assert.equal(new Set(c.monuments.map((m) => m.lieu)).size, 4);
    for (const m of c.monuments) assert.ok(distance(m, MARSEILLE.depart) > RAYON_DECOUVERTE, m.id);
    assert.ok(distance(c.monuments[1], c.embarcaderes[0].arrivee) < RAYON_DECOUVERTE);
});

test('Marseille : personnages et objets hors de la zone Découverte marqués « explorateur » (pas seulement écartés par leur quartier)', () => {
    const c = contenuDuNiveau(DEFAUT, MARSEILLE, 'decouverte');
    for (const e of [...DEFAUT.pnj, ...DEFAUT.objets]) {
        // Liste vide écrite plutôt qu'absente : sinon l'admin ne montre pas les cases à cocher de cet élément
        assert.deepEqual(e.niveaux, [...c.pnj, ...c.objets].includes(e) ? [] : ['explorateur'], e.nom);
    }
});

test('Marseille, Explorateur : exactement le contenu d’avant les niveaux', () => {
    const c = contenuDuNiveau(DEFAUT, MARSEILLE, 'explorateur');
    assert.deepEqual(ids(c.quartiers), ['q1', 'q2', 'q3']);
    assert.deepEqual(ids(c.lieux), ['fraternite', 'canebiere', 'noailles', 'place-aux-huiles', 'hotel-de-ville', 'accoules', 'panier', 'chantier-de-la-major',
        'consigne-sanitaire', 'fort-saint-jean', 'rive-neuve', 'saint-victor', 'fort-saint-nicolas']);
    // Rang des lieux gardé en mémoire (masque de bits) : ceux des autres niveaux sont à la fin
    assert.deepEqual(ids(lireLieux(MARSEILLE)).slice(0, 13), ids(c.lieux));
    assert.deepEqual(c.monuments.map((m) => [m.id, m.lieu]), [
        ['fort-saint-jean', 'fort-saint-jean'], ['fort-saint-nicolas', 'fort-saint-nicolas'], ['consigne-sanitaire', 'consigne-sanitaire'],
        ['hotel-de-ville', 'hotel-de-ville'], ['chantier-de-la-major', 'chantier-de-la-major'], ['halles-de-noailles', 'noailles'],
        ['saint-victor', 'saint-victor'], ['notre-dame-de-la-garde', 'rive-neuve'],
    ]);
    assert.ok(c.monuments.every((m) => m.depuis === undefined));
    assert.equal(c.pnj.length, 7);
    assert.equal(c.objets.length, 6);
    assert.equal(c.embarcaderes.length, 2);
});
