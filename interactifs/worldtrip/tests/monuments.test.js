/*
 * Pages de monuments du carnet (#493) : monuments du plan relus (un monument abîmé ou sans lieu est ignoré), pages du
 * voyage découvertes avec leur lieu, événement de la médaille envoyé une seule fois par destination (quand sa dernière
 * page entre dans le carnet, #557), texte de la médaille ; Marseille : huit monuments, chacun sur un lieu nommé, une médaille par niveau ;
 * Bordeaux (#557) : neuf, dont trois en Découverte (#745) ; Nantes (#667) : dix, dont quatre en Découverte ; La Rochelle (#724) : huit, dont trois ;
 * Paris (#759) : dix, cinq puis huit puis dix, une médaille à chacun de ses trois niveaux. Lyon (#868) : douze, quatre nouveaux à chaque niveau.
 * Voyage par défaut : Marseille vers 1880, sans mission (tous les quartiers ouverts).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decouvrir } from '../src/logique/carnet.js';
import { lireLieux } from '../src/logique/carte.js';
import { evenementDuPlan, lieuxAVoir, lireMonuments, medailleDuPlan, monumentsDuCarnet, pagesNouvelles, texteMedaille } from '../src/logique/monuments.js';
import { planDuNiveau } from '../src/logique/niveaux.js';
import { lireQuartiers, quartierDe, quartiersFermes } from '../src/logique/quartiers.js';
import { lireVoyage } from '../src/logique/voyage.js';

const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, import.meta.url)));
const BORDEAUX = lire('../src/scenes/bordeaux/plan.json');
const NANTES = lire('../src/scenes/nantes/plan.json');
const LA_ROCHELLE = lire('../src/scenes/la-rochelle/plan.json');
const PARIS = lire('../src/scenes/paris/plan.json');
const LYON = lire('../src/scenes/lyon/plan.json');
const SCENES = { marche: lire('../src/scenes/marche/plan.json'), marseille: lire('../src/scenes/marseille/plan.json'), bordeaux: BORDEAUX, nantes: NANTES, 'la-rochelle': LA_ROCHELLE, paris: PARIS, lyon: LYON };
const manifeste = lire('../public/navinum.json');

const PLAN = {
    evenementMonuments: ' essai.complet ',
    lieux: [{ id: 'fort', nom: 'Le fort', x: 10, z: 0 }, { id: 'quai', nom: 'Le quai', x: 0, z: 0 }, { id: 'tour', nom: 'La tour', x: 5, z: 5 }],
    monuments: [
        { id: 'fort', lieu: 'fort', nom: ' Le fort ', texte: 'Un fort.', saviez: 'Très vieux.' },
        { id: 'tour', lieu: 'tour', nom: 'La tour', texte: 'Une tour.' },
        { id: 'fort', lieu: 'quai', nom: 'Doublon', texte: 'x' },
        { id: 'perdu', lieu: 'nulle-part', nom: 'Perdu', texte: 'x' },
        { id: 'muet', lieu: 'quai', nom: 'Muet', texte: '  ' },
        { id: '', lieu: 'quai', nom: 'Sans id', texte: 'x' },
        null, 'texte',
    ],
};

test('monuments du plan relus : nom et texte requis, lieu existant, identifiant unique ; « Le savais-tu ? » facultatif', () => {
    assert.deepEqual(lireMonuments(PLAN), [
        { id: 'fort', lieu: 'fort', nom: 'Le fort', texte: 'Un fort.', saviez: 'Très vieux.', x: 10, z: 0, lieuNom: 'Le fort' },
        { id: 'tour', lieu: 'tour', nom: 'La tour', texte: 'Une tour.', saviez: '', x: 5, z: 5, lieuNom: 'La tour' },
    ]);
    for (const plan of [{}, { monuments: 'x' }, { lieux: [], monuments: PLAN.monuments }]) assert.deepEqual(lireMonuments(plan), []);
});

/** Voyage d'essai : la scène d'essai, le marché (sans monuments), encore la scène d'essai. */
function voyageEssai() {
    const essai = { ...SCENES.marche, id: 'essai', ...PLAN };
    return lireVoyage({ destinations: [{ scene: 'essai' }, { scene: 'marche' }, { scene: 'essai' }] }, { essai, marche: SCENES.marche },
        { parDefaut: 'marche' });
}

test('pages du carnet : tout le voyage, dans son ordre ; découvertes avec leur lieu, destination par destination', () => {
    const voyage = voyageEssai();
    const vide = { lieux: [], objets: [], decouverts: [] };
    const resume = (c) => monumentsDuCarnet(voyage, c).pages.map((p) => `${p.destination}/${p.monument.id}${p.decouvert ? '+' : ''}`);
    assert.deepEqual(resume(vide), ['0/fort', '0/tour', '2/fort', '2/tour']);
    const carnet = decouvrir(vide, voyage[2], ['tour', 'quai'], voyage);
    assert.deepEqual(resume(carnet), ['0/fort', '0/tour', '2/fort', '2/tour+']);
    assert.deepEqual({ ...monumentsDuCarnet(voyage, carnet), pages: undefined }, { faites: 1, total: 4, pages: undefined });
    // Un voyage sans monuments : pas de pages (pas d'onglet)
    const marche = lireVoyage({ destinations: [{ scene: 'marche' }] }, SCENES, { parDefaut: 'marche' });
    assert.deepEqual(monumentsDuCarnet(marche, vide), { faites: 0, total: 0, pages: [] });
});

test('nouvelles pages : celles des lieux découverts ; l’événement de la médaille quand la dernière de la destination arrive, sans attendre les autres (#557)', () => {
    const voyage = voyageEssai();
    let carnet = { lieux: [], objets: [], decouverts: [] };
    const ajouter = (d, ids) => {
        carnet = decouvrir(carnet, voyage[d], ids, voyage);
        return pagesNouvelles(carnet, voyage[d], ids);
    };
    // Un lieu sans monument : ni page ni événement
    assert.deepEqual(ajouter(0, ['quai']), { pages: [], evenement: null });
    const evenement = { type: 'essai.complet', donnees: { scene: 'essai', decouverts: 2, total: 2 } };
    const deux = ajouter(0, ['fort', 'tour']);
    assert.deepEqual(deux.pages.map((m) => m.id), ['fort', 'tour']);
    assert.deepEqual(deux.evenement, evenement, 'l’autre destination n’est pas visitée');
    assert.equal(ajouter(2, ['fort']).evenement, null);
    assert.deepEqual(ajouter(2, ['tour']), { pages: [lireMonuments(PLAN)[1]], evenement });
    // Déjà tout découvert : un lieu sans monument ne renvoie pas l'événement
    assert.equal(ajouter(2, ['quai']).evenement, null);
});

test('Marseille et Bordeaux dans un même voyage : chaque ville envoie son propre événement et compte ses pages (#557)', () => {
    const voyage = lireVoyage({ destinations: [{ scene: 'marseille' }, { scene: 'bordeaux' }] }, SCENES, { parDefaut: 'marche', niveau: 'explorateur' });
    const lieux = (d) => lireMonuments(voyage[d].plan).map((m) => m.lieu);
    let carnet = decouvrir({ lieux: [], objets: [], decouverts: [] }, voyage[1], lieux(1), voyage);
    assert.deepEqual(pagesNouvelles(carnet, voyage[1], lieux(1)).evenement,
        { type: 'monuments.decouverts.bordeaux', donnees: { scene: 'bordeaux', decouverts: 9, total: 9 } });
    const comptes = () => [...new Set(monumentsDuCarnet(voyage, carnet).pages.map((p) => `${p.medaille} ${p.faites}/${p.total}`))];
    assert.deepEqual(comptes(), ['Marseille 1880 0/8', 'Bordeaux 1880 9/9']);
    carnet = decouvrir(carnet, voyage[0], lieux(0), voyage);
    assert.deepEqual(pagesNouvelles(carnet, voyage[0], lieux(0)).evenement,
        { type: 'monuments.decouverts', donnees: { scene: 'marseille', decouverts: 8, total: 8 } });
    assert.deepEqual(comptes(), ['Marseille 1880 8/8', 'Bordeaux 1880 9/9']);
});

test('scène à monuments sans événement dans son plan : rien n’est envoyé, jamais la médaille d’une autre ville (#557)', () => {
    const essai = { ...SCENES.marche, id: 'essai', ...PLAN, evenementMonuments: undefined };
    const voyage = lireVoyage({ destinations: [{ scene: 'essai' }] }, { essai }, { parDefaut: 'essai' });
    const carnet = decouvrir({ lieux: [], objets: [], decouverts: [] }, voyage[0], ['fort', 'tour'], voyage);
    assert.equal(pagesNouvelles(carnet, voyage[0], ['fort', 'tour']).evenement, null);
});

test('texte de la médaille : ce qui reste, au singulier et au pluriel, avec ou sans médaille ; complet : pas de médaille promise', () => {
    assert.equal(texteMedaille(3, 8, 'Tour du port'), 'Encore 5 monuments pour la médaille « Tour du port ».');
    assert.equal(texteMedaille(7, 8, 'Tour du port'), 'Encore 1 monument pour la médaille « Tour du port ».');
    assert.equal(texteMedaille(6, 8), 'Encore 2 monuments à découvrir.');
    // Complété par des pages d'un autre niveau, le carnet n'a pas forcément donné la médaille de celui-ci (#573)
    assert.equal(texteMedaille(8, 8, 'Tour du port'), 'Tous les monuments sont dans ton carnet.');
    // Une ville finie sur deux : la phrase dit laquelle (#557)
    assert.equal(texteMedaille(8, 8, 'Tour du port', 'Le port'), 'Tous les monuments de « Le port » sont dans ton carnet.');
});

test('nom de la médaille : celui du niveau joué, lu dans le plan, sur chaque page (#574)', () => {
    const medailles = [{ nom: ' Petite ', niveaux: ['court'] }, { nom: 'Grande', niveaux: ['long'] }];
    const noms = (niveau) => {
        const essai = { ...SCENES.marche, id: 'essai', ...PLAN, medailles };
        const voyage = lireVoyage({ destinations: [{ scene: 'essai' }] }, { essai }, { parDefaut: 'essai', niveau });
        return monumentsDuCarnet(voyage, { lieux: [], objets: [], decouverts: [] }).pages.map((p) => p.medaille);
    };
    assert.deepEqual(noms('court'), ['Petite', 'Petite']);
    assert.deepEqual(noms('long'), ['Grande', 'Grande']);
    for (const abime of [{}, { medailles: 'x' }, { medailles: [null, { nom: ' ' }] }]) assert.equal(medailleDuPlan(abime), '');
});

test('Marseille : huit monuments, chacun sur son propre lieu nommé, textes provisoires sans HTML', () => {
    const plan = SCENES.marseille;
    const monuments = lireMonuments(plan);
    assert.equal(monuments.length, plan.monuments.length, 'aucun monument ignoré');
    assert.equal(monuments.length, 8);
    assert.equal(new Set(monuments.map((m) => m.lieu)).size, monuments.length, 'un lieu par monument');
    const lieux = lireLieux(plan).map((l) => l.id);
    const quartiers = lireQuartiers(plan);
    for (const m of monuments) {
        assert.ok(lieux.includes(m.lieu), m.id);
        assert.ok(quartierDe(quartiers, m), `${m.id} : dans un quartier`);
        assert.ok(m.saviez, `${m.id} : « Le savais-tu ? »`);
        for (const t of [m.nom, m.texte, m.saviez]) assert.doesNotMatch(t, /[<>]/, m.id);
        assert.ok(m.texte.length <= 320 && m.saviez.length <= 320, `${m.id} : texte court`);
    }
    // Les monuments faits à la main (#490) ont leur page ; Notre-Dame-de-la-Garde, au loin, se découvre du quai de Rive-Neuve
    for (const id of ['fort-saint-jean', 'hotel-de-ville', 'consigne-sanitaire', 'chantier-de-la-major', 'notre-dame-de-la-garde']) {
        assert.ok(monuments.some((m) => m.id === id), id);
    }
    assert.equal(monuments.find((m) => m.id === 'notre-dame-de-la-garde').lieu, 'rive-neuve');
});

test('Bordeaux : neuf monuments, chacun sur son propre lieu ; en Découverte, les trois du nord ; une médaille par niveau', () => {
    const ids = (niveau) => lireMonuments(planDuNiveau(BORDEAUX, niveau)).map((m) => m.id);
    assert.equal(lireMonuments(BORDEAUX).length, BORDEAUX.monuments.length, 'aucun monument ignoré');
    assert.deepEqual(ids('decouverte'), ['place-de-la-bourse', 'grand-theatre', 'colonnes-rostrales']);
    assert.deepEqual(ids('explorateur'), [...ids('decouverte'), 'porte-cailhau', 'pont-de-pierre', 'grosse-cloche', 'fleche-saint-michel', 'gare-d-orleans', 'tour-pey-berland']);
    const monuments = lireMonuments(BORDEAUX);
    assert.equal(new Set(monuments.map((m) => m.lieu)).size, 9, 'un lieu par monument');
    for (const m of monuments) {
        assert.ok(m.saviez, `${m.id} : « Le savais-tu ? »`);
        for (const t of [m.nom, m.texte, m.saviez]) assert.doesNotMatch(t, /[<>]/, m.id);
        assert.ok(m.texte.length <= 440 && m.saviez.length <= 320, `${m.id} : texte court`);
    }
    assert.equal(medailleDuPlan(planDuNiveau(BORDEAUX, 'decouverte')), 'Premiers pas à Bordeaux');
    assert.equal(medailleDuPlan(planDuNiveau(BORDEAUX, 'explorateur')), 'Bordeaux 1880');
});

test('Nantes : dix monuments, chacun sur son propre lieu ; en Découverte, les quatre du cœur du port ; une médaille par niveau', () => {
    const ids = (niveau) => lireMonuments(planDuNiveau(NANTES, niveau)).map((m) => m.id);
    assert.equal(lireMonuments(NANTES).length, NANTES.monuments.length, 'aucun monument ignoré');
    assert.deepEqual(ids('decouverte'), ['palais-de-la-bourse', 'ile-feydeau', 'marche-de-la-petite-hollande', 'eglise-sainte-croix']);
    assert.deepEqual(ids('explorateur'), [...ids('decouverte'), 'escalier-sainte-anne', 'passage-pommeraye', 'place-royale', 'theatre-graslin',
        'chateau-des-ducs', 'cathedrale']);
    const monuments = lireMonuments(NANTES);
    assert.equal(new Set(monuments.map((m) => m.lieu)).size, 10, 'un lieu par monument');
    for (const m of monuments) {
        assert.ok(m.saviez, `${m.id} : « Le savais-tu ? »`);
        for (const t of [m.nom, m.texte, m.saviez]) assert.doesNotMatch(t, /[<>]/, m.id);
        assert.ok(m.texte.length <= 440 && m.saviez.length <= 320, `${m.id} : texte court`);
    }
    assert.equal(medailleDuPlan(planDuNiveau(NANTES, 'decouverte')), 'Premiers pas à Nantes');
    assert.equal(medailleDuPlan(planDuNiveau(NANTES, 'explorateur')), 'Nantes 1880');
});

test('La Rochelle : huit monuments, chacun sur son propre lieu ; au premier niveau, trois sur le port ; une médaille par niveau (#724)', () => {
    const ids = (niveau) => lireMonuments(planDuNiveau(LA_ROCHELLE, niveau)).map((m) => m.id);
    assert.equal(lireMonuments(LA_ROCHELLE).length, LA_ROCHELLE.monuments.length, 'aucun monument ignoré');
    assert.deepEqual(ids('decouverte'), ['grosse-horloge', 'tour-de-la-chaine', 'bassin-a-flot']);
    assert.deepEqual(ids('explorateur'), ['grosse-horloge', 'tour-de-la-chaine', 'tour-saint-nicolas', 'tour-de-la-lanterne', 'bassin-a-flot',
        'hotel-de-ville', 'hotel-de-la-bourse', 'hotel-fleuriau']);
    const monuments = lireMonuments(LA_ROCHELLE);
    assert.equal(new Set(monuments.map((m) => m.lieu)).size, 8, 'un lieu par monument');
    for (const m of monuments) {
        assert.ok(m.saviez, `${m.id} : « Le savais-tu ? »`);
        for (const t of [m.nom, m.texte, m.saviez]) assert.doesNotMatch(t, /[<>]/, m.id);
        assert.ok(m.texte.length <= 440 && m.saviez.length <= 320, `${m.id} : texte court`);
    }
    assert.equal(medailleDuPlan(planDuNiveau(LA_ROCHELLE, 'decouverte')), 'Premiers pas à La Rochelle');
    assert.equal(medailleDuPlan(planDuNiveau(LA_ROCHELLE, 'explorateur')), 'La Rochelle 1880');
});

test('Paris (#759) : dix monuments, chacun sur son propre lieu et dans un quartier ouvert à son niveau ; trois médailles', () => {
    const [quartiers, lieux] = [lireQuartiers(PARIS), lireLieux(PARIS)];
    const attendus = { decouverte: ['pont-neuf', 'tour-de-l-horloge', 'sainte-chapelle', 'hotel-dieu', 'notre-dame'], explorateur: ['hotel-de-ville', 'tour-saint-jacques', 'place-du-chatelet'], troisieme: ['ruines-des-tuileries', 'trocadero'] };
    const ouverts = { decouverte: ['q1'], explorateur: ['q1', 'q2'], troisieme: ['q1', 'q2', 'q3', 'q4'] };
    const vus = [];
    for (const [niveau, nouveaux] of Object.entries(attendus)) {
        vus.push(...nouveaux);
        const monuments = lireMonuments(planDuNiveau(PARIS, niveau));
        assert.deepEqual(monuments.map((m) => m.id), vus, niveau);
        assert.equal(new Set(monuments.map((m) => m.lieu)).size, monuments.length, 'un lieu par monument');
        for (const m of monuments) {
            assert.ok(m.texte && m.saviez, m.id);
            assert.ok(ouverts[niveau].includes(quartierDe(quartiers, lieux.find((l) => l.id === m.lieu))), `${niveau} : ${m.id}`);
        }
    }
    assert.deepEqual(Object.keys(attendus).map((n) => medailleDuPlan(planDuNiveau(PARIS, n))), ['Premiers pas à Paris', 'Paris se refait', 'Paris 1880']);
});

test('Lyon (#868) : quatre monuments à chaque niveau, jamais les mêmes, chacun sur son propre lieu et dans un quartier ouvert ; trois médailles', () => {
    const [quartiers, lieux] = [lireQuartiers(LYON), lireLieux(LYON)];
    const attendus = {
        decouverte: ['cathedrale-saint-jean', 'palais-de-justice', 'longue-allee', 'temple-du-change'],
        explorateur: ['cour-de-la-galerie', 'saint-paul', 'fourviere', 'saint-nizier'],
        troisieme: ['hotel-de-ville', 'palais-saint-pierre', 'statue-de-jacquard', 'gare-de-la-ficelle'],
    };
    const ouverts = { decouverte: ['q1'], explorateur: ['q1', 'q2'], troisieme: ['q1', 'q2', 'q3'] };
    for (const [niveau, siens] of Object.entries(attendus)) {
        const monuments = lireMonuments(planDuNiveau(LYON, niveau));
        assert.deepEqual(monuments.map((m) => m.id), siens, niveau);
        for (const m of monuments) {
            assert.ok(m.texte && m.saviez, m.id);
            assert.ok(ouverts[niveau].includes(quartierDe(quartiers, lieux.find((l) => l.id === m.lieu))), `${niveau} : ${m.id}`);
        }
    }
    const tous = lireMonuments(LYON);
    assert.equal(new Set(tous.map((m) => m.lieu)).size, 12, 'un lieu par monument');
    assert.equal(tous.find((m) => m.id === 'fourviere').depuis, 'le pont La Feuillée');
    assert.deepEqual(Object.keys(attendus).map((n) => medailleDuPlan(planDuNiveau(LYON, n))), ['Premiers pas à Lyon', "D'une rive à l'autre", 'Lyon 1880']);
});

test('manifeste : un événement par ville, une médaille unique par ville et par niveau de difficulté', () => {
    const { regles, medailles } = manifeste.gamification;
    const tous = manifeste.configSchema['x-navinum'].difficultes.niveaux;
    // Un niveau optionnel (#760) ne vaut que pour la ville qui le prévoit dans son plan
    const niveauxDe = (v) => tous.filter((n) => !n.optionnel || v.niveaux?.some((x) => x.id === n.id));
    const villes = Object.values(SCENES).filter((plan) => lireMonuments(plan).length);
    assert.deepEqual(villes.map((v) => v.id), ['marseille', 'bordeaux', 'nantes', 'la-rochelle', 'paris', 'lyon']);
    const evenements = villes.map(evenementDuPlan);
    assert.equal(new Set(evenements).size, villes.length, 'jamais le même événement : une ville donnerait la médaille de l’autre');
    // #477 : les règles ne lisent que les valeurs contrôlées par le serveur, ici le niveau (#573) ; jamais la scène ni le compte
    assert.deepEqual(regles.medailles.filter((r) => evenements.includes(r.evenement)).map((r) => [r.medaille, r.evenement, r.si]),
        villes.flatMap((v) => niveauxDe(v).map(({ id }) => [medailleDuPlan(planDuNiveau(v, id)), evenementDuPlan(v), `difficulte == '${id}'`])));
    for (const ville of villes) {
        const type = evenementDuPlan(ville);
        assert.ok(manifeste.events.some((e) => e.type === type), type);
        // L'événement n'est pas repris d'une partie (pas de scoreSession) : le jeu le déclare
        assert.ok(!regles.scoreSession.includes(type), type);
        for (const { id } of niveauxDe(ville)) {
            // Médaille citée dans les pages du carnet à ce niveau (#574), avec le bon nombre de monuments
            const { unique, condition } = medailles.find((m) => m.libelle === medailleDuPlan(planDuNiveau(ville, id)));
            assert.equal(unique, true);
            assert.match(condition, new RegExp(`\\b${lireMonuments(planDuNiveau(ville, id)).length} monuments`));
        }
    }
    // Le détail des niveaux du manifeste est commun à toutes les villes : il n'en cite aucune (#706 ; celle de la ville est dans « Au programme »)
    for (const { id, details } of tous) {
        for (const ville of villes.filter((v) => niveauxDe(v).some((n) => n.id === id))) assert.ok(!details.join(' ').includes(ville.titre) && !details.join(' ').includes(medailleDuPlan(planDuNiveau(ville, id))), `${id} : ${ville.id}`);
    }
});

test('voyage par défaut : Marseille vers 1880, ses personnages et ses objets, sans mission ni secret, tous les quartiers ouverts', () => {
    const { destinations } = manifeste.configSchema.properties;
    assert.equal(destinations.items.properties.scene.default, 'marseille');
    const signales = [];
    const voyage = lireVoyage({ destinations: destinations.default }, SCENES, { parDefaut: 'marche', signaler: (m) => signales.push(m) });
    assert.deepEqual(signales, []);
    assert.equal(voyage.length, 1);
    const [marseille] = voyage;
    assert.equal(marseille.scene.id, 'marseille');
    assert.equal(marseille.points.filter((p) => p.type === 'pnj').length, 7);
    assert.equal(marseille.points.filter((p) => p.type === 'objet').length, 6);
    assert.deepEqual(marseille.missions ?? [], []);
    assert.doesNotMatch(JSON.stringify(destinations.default), /solution|indices|explication/);
    assert.deepEqual(quartiersFermes(lireQuartiers(marseille.scene), { missions: [], reussies: [] }), []);
    assert.equal(monumentsDuCarnet(voyage, { lieux: [], objets: [], decouverts: [] }).total, 8);
});

test('`court` d’un monument (#852) : son nom pour la ligne « À faire » ; facultatif, le carnet garde `nom`', () => {
    const plan = (court) => ({ ...PLAN, monuments: [{ id: 'm', lieu: 'tour', nom: 'La tour et la cathédrale', texte: 'Un texte.', ...court }] });
    const noms = (p) => [lieuxAVoir(p).find((l) => l.id === 'tour').nom, lireMonuments(p)[0].nom];
    assert.deepEqual(noms(plan({ court: ' La tour ' })), ['La tour', 'La tour et la cathédrale']);
    for (const sans of [{}, { court: ' ' }, { court: 3 }]) assert.deepEqual(noms(plan(sans)), ['La tour et la cathédrale', 'La tour et la cathédrale']);
    assert.deepEqual(Object.entries(SCENES).flatMap(([id, p]) => lireMonuments(p).filter((m) => m.court).map((m) => `${id}/${m.id}`)), ['bordeaux/tour-pey-berland']);
});
