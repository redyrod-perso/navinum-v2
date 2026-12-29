/*
 * Objectif courant et ligne « À faire » (#690) : le vrai jeu de données est parcouru, toutes les villes, tous les niveaux, seul et à
 * plusieurs, en suivant seulement l'objectif.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from 'yaml';
import { decouvertsDe, decouvrir } from '../src/logique/carnet.js';
import { lieuxDecouverts, lireLieux } from '../src/logique/carte.js';
import { lireSuivi, marquesDeMission, missionAcceptee, missionAuPoint, missionReussie, etapeReussie, suiviDesOffres } from '../src/logique/missions.js';
import { LIGNE_MAX, aQui, choisirMonument, detailDeLObjectif, monumentsRestants, objectifCourant, paroleDeLObjectif, paroleDuPartage, parleDeLObjectif } from '../src/logique/objectif.js';
import { lireQuartiers, quartiersFermes } from '../src/logique/quartiers.js';
import { REPLIQUES, tireur } from '../src/logique/repliques.js';
import { lireVoyage } from '../src/logique/voyage.js';

const lire = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const NIVEAUX = JSON.parse(lire('../public/navinum.json')).configSchema['x-navinum'].difficultes.niveaux.map((n) => n.id);
const SCENES = Object.fromEntries(readdirSync(new URL('../src/scenes/', import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => [d.name, JSON.parse(lire(`../src/scenes/${d.name}/plan.json`))]));
const jeu = parse(lire('../../../data/jeux/worldtrip/jeu.yaml'));
const configs = Object.values(jeu.parcours).map((p) => p.interactifs[0].config);

/** État d'une partie menée en suivant l'objectif, comme src/main.js. */
function partie(d, { equipe = false, niveau = NIVEAUX[0] } = {}) {
    const lieux = lireLieux(d.plan);
    const p = { suivi: lireSuivi(null, [d]), faites: [], ramasses: [], carnet: { lieux: [], objets: [], decouverts: [] }, position: d.scene.depart };
    const quartiers = lireQuartiers(d.plan);
    p.aller = (ou) => {
        p.position = ou;
        const nouveaux = lieuxDecouverts(lieux, ou, decouvertsDe(p.carnet, d));
        if (nouveaux.length) p.carnet = decouvrir(p.carnet, d, nouveaux, [d]);
    };
    p.marques = () => marquesDeMission(d, suiviDesOffres(p.suivi, equipe ? p.faites : null), p.ramasses, decouvertsDe(p.carnet, d));
    p.objectif = (plus = {}) => {
        const reussies = p.suivi.reussies.map((r) => r.id);
        // Après le premier niveau, toute la ville est ouverte (#697)
        const fermes = NIVEAUX.indexOf(niveau) > 0 ? [] : quartiersFermes(quartiers, { missions: d.missions, reussies, depart: d.scene.depart });
        const monument = lieux.length ? choisirMonument(monumentsRestants(d, p.carnet), p.position, { quartiers, fermes }) : null;
        return objectifCourant({ destination: d, suivi: suiviDesOffres(p.suivi, equipe ? p.faites : null), marques: p.marques(), monument, lieux, quartiers, fermes, ...plus });
    };
    p.aller(d.scene.depart);
    return p;
}

const parcours = configs.flatMap((config, c) => NIVEAUX.flatMap((niveau) => lireVoyage(config, SCENES, { niveau }).filter((d) => d.missions.length)
    .flatMap((d) => [false, true].map((equipe) => ({ nom: `configuration ${c + 1}, ${d.scene.id}, ${niveau}, ${equipe ? 'à plusieurs' : 'seul'}`, d, equipe, niveau })))));

test('le jeu de données a toutes les grandes villes, à tous les niveaux', () => {
    for (const ville of ['bordeaux', 'la-rochelle', 'marseille', 'nantes']) for (const n of NIVEAUX) assert.ok(parcours.some((p) => p.nom.includes(`${ville}, ${n}`)), `${ville} ${n}`);
});

for (const { nom, d, equipe, niveau } of parcours) {
    test(`${nom} : suivre l’objectif finit toutes les missions dans l’ordre, puis les monuments ; chaque ligne se lit sans rien ouvrir`, () => {
        const p = partie(d, { equipe, niveau });
        const faites = [];
        const types = new Set();
        let avant = null;
        for (let tour = 0; tour < 200; tour++) {
            const o = p.objectif();
            types.add(o.type);
            assert.ok(o.texte && o.texte.length <= LIGNE_MAX, `« ${o.texte} » : ${o.texte.length} caractères`);
            assert.match(o.texte, /^(Va|Trouve|Cherche|Rapporte|Retourne|Montre|Réponds|Examine|Écoute|Aide|Raconte|Lis|Observe|Traverse|Découvre|Continue|Relis|Compare|Sépare|Tout est fait)/, 'un verbe d’abord');
            assert.notEqual(o.cle, avant, `bloqué sur « ${o.texte} »`);
            avant = o.cle;
            const detail = detailDeLObjectif(o, d, p.suivi, null);
            assert.ok(detail.titre && detail.liste.filter((l) => l.etat === 'en-cours').length === (o.mission ? 1 : 0));
            const parole = paroleDeLObjectif(o);
            if (parole) assert.ok(REPLIQUES[parole.situation], parole.situation);
            if (['libre', 'sortie'].includes(o.type)) break;
            if (o.type === 'offre') {
                assert.equal(o.mission, d.missions[faites.length], 'dans l’ordre de la configuration');
                assert.equal(missionAuPoint(d, o.cible, suiviDesOffres(p.suivi, equipe ? p.faites : null), p.ramasses).offre, o.mission, 'ce personnage la confie');
                p.aller(o.cible);
                p.suivi = missionAcceptee(p.suivi, o.mission);
            } else if (o.type === 'recherche') {
                const etape = o.mission.etapes[o.rang];
                if (o.cible) p.aller(o.cible);
                // Le bon objet, connu du serveur seul : ici, le plus proche de l'endroit dit, ou n'importe lequel
                const [objet] = d.points.filter((x) => x.type === 'objet' && !p.ramasses.includes(x.id))
                    .sort((a, b) => (o.cible ? Math.hypot(a.x - o.cible.x, a.z - o.cible.z) - Math.hypot(b.x - o.cible.x, b.z - o.cible.z) : 0));
                assert.ok(objet, `rien à ramasser : ${etape.consigne}`);
                p.aller(objet);
                p.ramasses = [...p.ramasses, objet.id];
            } else if (o.type === 'monument' || (o.type === 'voir' && o.cible.type === 'voir')) {
                p.aller(o.cible);
            } else {
                assert.deepEqual(missionAuPoint(d, o.cible, p.suivi, p.ramasses), { etape: o.rang, mission: o.mission }, 'l’étape se joue là');
                p.aller(o.cible);
                p.suivi = etapeReussie(p.suivi, '');
                if (p.suivi.enCours.etape === o.mission.etapes.length) {
                    faites.push(o.mission.id);
                    p.suivi = missionReussie(p.suivi);
                    p.faites = [...faites];
                }
            }
        }
        assert.deepEqual(faites, d.missions.map((m) => m.id));
        assert.ok(['libre', 'sortie'].includes(p.objectif().type) && !(d.plan.monuments?.length && !types.has('monument') && monumentsRestants(d, p.carnet).length));
    });
}

const bordeaux = lireVoyage(configs.find((c) => c.destinations.some((d) => d.scene === 'bordeaux')), SCENES, { niveau: 'decouverte' }).find((d) => d.scene.id === 'bordeaux');

test('Bordeaux, Découverte : les lignes, moment par moment', () => {
    const p = partie(bordeaux);
    const [jules, pierrot] = bordeaux.missions;
    const ligne = () => p.objectif().texte;
    assert.equal(ligne(), 'Va voir Jules · Esplanade des Quinconces');
    p.suivi = missionAcceptee(p.suivi, jules);
    assert.equal(ligne(), 'Trouve le billet de tramway');
    assert.equal(p.objectif().cible.type, 'recherche');
    p.ramasses = ['billet-quinconces'];
    assert.equal(ligne(), 'Réponds à Jules · Esplanade des Quinconces');
    p.suivi = etapeReussie(p.suivi, '');
    assert.equal(ligne(), 'Va voir les colonnes rostrales des Quinconces');
    p.aller(p.objectif().cible);
    assert.equal(ligne(), 'Réponds à Jules · Esplanade des Quinconces');
    p.suivi = missionReussie(etapeReussie(p.suivi, ''));
    assert.equal(p.objectif().mission, pierrot);
    p.suivi = missionAcceptee(p.suivi, pierrot);
    assert.match(ligne(), /^Trouve le baril de pruneaux/);
    p.ramasses.push('quai-de-la-douane');
    assert.match(ligne(), /^Rapporte le baril de pruneaux à Pierrot/);
    assert.deepEqual(detailDeLObjectif(p.objectif(), bordeaux, p.suivi).liste.map((l) => l.etat), ['en-cours', 'suivante']);
});

test('l’ordre est conseillé, pas imposé : une autre mission acceptée devient l’objectif ; un quartier fermé passe après', () => {
    const p = partie(bordeaux);
    const [jules, pierrot] = bordeaux.missions;
    p.suivi = missionAcceptee(p.suivi, pierrot);
    assert.equal(p.objectif().mission, pierrot);
    p.suivi = missionReussie(p.suivi);
    assert.equal(p.objectif().mission, jules);
    p.suivi = lireSuivi(null, [bordeaux]);
    const chez = bordeaux.points.find((x) => x.id === jules.pnj);
    const ailleurs = { id: 'ouvert', polygone: [] };
    const ferme = { id: 'q', polygone: [[chez.x - 5, chez.z - 5], [chez.x + 5, chez.z - 5], [chez.x + 5, chez.z + 5], [chez.x - 5, chez.z + 5]] };
    assert.equal(p.objectif({ quartiers: [ailleurs, ferme], fermes: [ferme] }).mission, pierrot);
});

test('après les missions : monuments, niveau suivant (bouton au leader), départ, et jamais de ligne vide', () => {
    const d = { ...bordeaux, missions: [], points: [] };
    const base = { destination: d, suivi: { reussies: [], enCours: null }, marques: { offres: new Set(), cible: null, recherche: null, voir: null } };
    const cailhau = { id: 'c', nom: 'La porte Cailhau', lieuNom: 'Porte Cailhau', x: 0, z: 0 };
    const suivant = { nom: 'Explorateur' };
    const o = (plus) => objectifCourant({ ...base, ...plus });
    assert.equal(o({ monument: { reste: 2, monument: cailhau }, suivant }).texte, 'Découvre la porte Cailhau');
    assert.equal(o({ monument: { reste: 2, monument: { ...cailhau, nom: `La ${'très '.repeat(12)}grande tour` } } }).texte, 'Découvre un monument · Porte Cailhau');
    assert.equal(o({ monument: { reste: 2, monument: null } }).cible, null);
    assert.equal(o({ suivant }).texte, 'Passe au niveau Explorateur');
    assert.match(o({ suivant, leader: false }).texte, /leader/);
    assert.equal(o({ destination: { ...d, points: [{ id: 'sortie', type: 'sortie', libelle: 'Prendre le bateau', x: 1, z: 1 }] } }).texte, 'Continue le voyage · Prendre le bateau');
    assert.equal(o({ objets: 1 }).texte, 'Il te reste 1 objet à trouver');
    assert.equal(o({}).texte, 'Tout est fait ici : promène-toi !');
    // Un autre monument plus proche n'est pas un autre objectif : ni animation, ni annonce, à chaque pas
    assert.equal(o({ monument: { reste: 2, monument: cailhau } }).cle, o({ monument: { reste: 2, monument: { ...cailhau, id: 'd' } } }).cle);
});

test('configuration d’avant #690, sans `aChercher` ni `aVoir` : la ligne se lit, sans rien révéler ; `aVoir` absent de ce niveau ignoré', () => {
    const config = structuredClone(configs.find((c) => c.destinations.some((d) => d.scene === 'bordeaux')));
    for (const m of config.destinations.flatMap((d) => d.missions ?? [])) for (const e of m.etapes) { delete e.aChercher; delete e.aVoir; if (e.type !== 'collecte') delete e.ouChercher; }
    const d = lireVoyage(config, SCENES, { niveau: 'decouverte' }).find((x) => x.scene.id === 'bordeaux');
    const p = partie(d);
    p.suivi = missionAcceptee(p.suivi, d.missions[0]);
    assert.equal(p.objectif().texte, 'Lis le billet de tramway, puis réponds à Jules');
    p.suivi = missionAcceptee(p.suivi, d.missions[1]);
    assert.match(p.objectif().texte, /^Cherche ce que Pierrot demande/);
    // Élision (#767)
    const lignePour = (nom) => {
        p.suivi = missionAcceptee(lireSuivi(null, [d]), d.missions[1]);
        const points = d.points.map((x) => (x.id === d.missions[1].pnj ? { ...x, donnees: { ...x.donnees, nom } } : x));
        return objectifCourant({ destination: { ...d, points }, suivi: p.suivi, marques: p.marques() }).texte;
    };
    assert.deepEqual(['Armand', 'Honoré', 'Le passeur', "L'officier de santé"].map(lignePour),
        ['Cherche ce qu’Armand demande', 'Cherche ce qu’Honoré demande', 'Cherche ce que le passeur demande', "Cherche ce que l'officier de santé demande"]);
    const dits = [];
    config.destinations.find((x) => x.scene === 'bordeaux').missions.find((m) => m.niveaux?.includes('decouverte')).etapes[0].aVoir = 'bordeaux/gare-d-orleans';
    lireVoyage(config, SCENES, { niveau: 'decouverte', signaler: (m) => dits.push(m) });
    assert.ok(dits.some((m) => m.includes('gare-d-orleans')), dits.join(' ; '));
    assert.deepEqual(["L'officier de santé", 'Le passeur', 'Les pêcheurs', 'Rosa', 'La marchande'].map(aQui), ["à l'officier de santé", 'au passeur', 'aux pêcheurs', 'à Rosa', 'à la marchande']);
});

test('toutes les villes (#767) : une étape de recherche nomme l’objet et dit où aller (flèche), à tous les niveaux', () => {
    for (const { nom, d } of parcours) for (const m of d.missions) for (const [i, e] of m.etapes.entries()) {
        if (e.type !== 'collecte' && !e.ouChercher && !e.aChercher) continue;
        assert.ok(e.aChercher && e.ouChercher, `${nom}, ${m.id}, étape ${i + 1}`);
    }
});

test('se répartir la recherche (#767) : à plusieurs, une fois par mission, selon les monuments restants et le ton', () => {
    const o = { type: 'recherche', mission: { id: 'cartes' }, quoi: 'la carte des fonds' };
    const dire = (objectif, plus, sobre) => {
        const p = paroleDuPartage(objectif, plus);
        return p && tireur().dire(p.situation, p.valeurs, { sobre });
    };
    assert.equal(dire(o, { presents: 2, monuments: true }), 'On se partage le travail ? Qui cherche la carte des fonds ? Qui va voir les monuments ?');
    assert.equal(dire(o, { presents: 8 }), 'Partez chacun de votre côté : le premier qui trouve la carte des fonds aide toute l’équipe !');
    for (const monuments of [true, false]) assert.equal(dire(o, { presents: 3, monuments }, true), 'Vous pouvez vous partager les recherches. Ce que l’un trouve compte pour tous.');
    assert.equal(dire({ ...o, quoi: null }, { presents: 2, monuments: true }), 'On se partage le travail ? Qui cherche ce qu’on nous demande ? Qui va voir les monuments ?');
    assert.equal(paroleDuPartage(o, { presents: 1 }), null, 'seul, ou resté seul');
    assert.equal(paroleDuPartage(o, { presents: 2, propose: 'cartes' }), null, 'déjà proposé pour cette mission');
    assert.ok(paroleDuPartage(o, { presents: 2, propose: 'autre' }));
    for (const type of ['voir', 'etape', 'rapport', 'offre', 'monument']) assert.equal(paroleDuPartage({ ...o, type }, { presents: 2 }), null, type);
    assert.ok(parleDeLObjectif('partageObjet'), 'la bulle part avec l’objectif');
});

test('branchements : une seule source, l’objectif courant ; annoncé une fois ; Lou se tait si on le lui demande', () => {
    const main = lire('../src/main.js');
    assert.match(main, /const cible = jeu\.objectif\?\.cible;/, 'but des cartes');
    assert.match(main, /choisirCible\(\{[^}]*objectif: jeu\.objectif/, '« Où aller ? »');
    assert.match(main, /principal: p\.id === but\?\.id/, 'repère');
    assert.equal(main.match(/nouvelObjectif\(/g).length, 1);
    assert.match(main, /if \(partage && jeu\.ecran\.aFaireOuvert\) return;/, 'le bloc déplié couvrirait la bulle (#767)');
    assert.match(main, /direCompagnon\(parole\.situation,.*spontanee: true, cadence: false/);
    assert.ok(!/annoncer\([^)]*consigne/.test(main), 'la consigne n’est plus annoncée à part');
    assert.match(lire('../src/styles.css'), /\.wt-jeu--reduit \.wt-mission--nouveau \{ animation: none; \}/);
});
