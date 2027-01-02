/*
 * Lou sait ce qui est fait et propose ce qu'il reste à faire (#708). À Bordeaux, le billet déjà dans le carnet, elle disait encore « Cherchons
 * d'abord ce billet ». Toutes les étapes de toutes les villes, à tous les niveaux, puis une ville fictive.
 */
import './faux-dom-images.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from 'yaml';
import { RAYON_RECHERCHE, lireMissions, marquesDeMission, missionAuPoint, objetsAvantLEtape } from '../src/logique/missions.js';
import {
    dejaFaitPour, faitDeLObjectif, objectifCourant, paroleDeLEtape, paroleDeLObjectif, paroleDuFait, parleDeLObjectif, sujetDeLObjectif,
} from '../src/logique/objectif.js';
import { REPLIQUES, tireur } from '../src/logique/repliques.js';
import { lireVoyage } from '../src/logique/voyage.js';

const { ouvrirEtape, ouvrirMission } = await import('../src/ecrans/missions.js');

const lire = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const NIVEAUX = JSON.parse(lire('../public/navinum.json')).configSchema['x-navinum'].difficultes.niveaux.filter((n) => !n.optionnel).map((n) => n.id);
const SCENES = Object.fromEntries(readdirSync(new URL('../src/scenes/', import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => [d.name, JSON.parse(lire(`../src/scenes/${d.name}/plan.json`))]));
// Les villes du portail et les deux petits voyages des tests
const configs = ['voyages-test', 'worldtrip'].flatMap((j) => Object.values(parse(lire(`../../../data/jeux/${j}/jeu.yaml`)).parcours)).map((p) => p.interactifs[0].config);

/** Objectif de l'étape `rang`, comme src/main.js ; `fait` : { ramasses, decouverts, equipe, essais }. */
function objectif(d, mission, rang, { ramasses = [], decouverts = [], equipe = null, essais = [] } = {}) {
    const suivi = { reussies: [], enCours: { id: mission.id, etape: rang, essais } };
    return objectifCourant({ destination: d, suivi, marques: marquesDeMission(d, suivi, ramasses, decouverts, equipe) });
}

/** Les phrases du panneau, toutes : celle de la configuration, ou chaque tirage possible. */
function phrases({ texte, situation, valeurs, avant }) {
    if (!situation) return [texte];
    return REPLIQUES[situation].map((_, i) => [avant?.situation && tireur(() => i / 5).dire(avant.situation, avant.valeurs), tireur(() => i / 5).dire(situation, valeurs)]
        .filter(Boolean).join(' '));
}

/** Tout ce que demande l'étape : objets et lieux qui la rendent prête, ou null si elle ne demande rien avant de répondre. */
function pretPour(d, etape) {
    const objets = d.points.filter((p) => p.type === 'objet');
    const { ouChercher: ou, aVoir } = etape;
    const surPlace = objets.find((p) => p.id === etape.point);
    if (etape.type !== 'collecte' && !ou && !aVoir && !surPlace) return null;
    const proche = ou && objets.toSorted((a, b) => Math.hypot(a.x - ou.x, a.z - ou.z) - Math.hypot(b.x - ou.x, b.z - ou.z))[0];
    return { ramasses: [proche ?? surPlace ?? (etape.type === 'collecte' ? objets[0] : null)].filter(Boolean).map((p) => p.id), decouverts: aVoir ? [aVoir.id] : [] };
}

/** Vérifie la règle sur une étape. */
function verifier(d, mission, rang, nom) {
    const etape = mission.etapes[rang];
    const avant = objectif(d, mission, rang);
    assert.deepEqual(paroleDeLEtape(avant), { texte: etape.replique ?? '' }, `${nom} : rien de fait, la phrase de la configuration`);
    assert.equal(faitDeLObjectif(avant), null, nom);
    const pret = pretPour(d, etape);
    if (!pret) return false;
    const o = objectif(d, mission, rang, pret);
    assert.ok(['etape', 'rapport'].includes(o.type), `${nom} : ${o.type}`);
    assert.notEqual(sujetDeLObjectif(o), etape.point === mission.pnj ? sujetDeLObjectif(avant) : null, `${nom} : la bulle d’avant disparaît`);
    // L'étape se joue bien là où mène la ligne « À faire »
    assert.equal(missionAuPoint(d, o.cible, { reussies: [], enCours: { id: mission.id, etape: rang } }, pret.ramasses)?.etape, rang, nom);
    const pnj = o.cible.donnees.nom.replace(/^(Le|La|Les|L['’]) ?/, '');
    for (const phrase of phrases(paroleDeLEtape(o))) {
        assert.ok(phrase && phrase !== etape.replique, `${nom} : « ${phrase} »`);
        assert.ok(phrase.includes(pnj), `${nom} : « ${phrase} » ne parle pas de ${pnj}, la cible de « ${o.texte} »`);
        assert.ok(!/[Cc]herch|[Tt]rouvons|\{|undefined/.test(phrase), `${nom} : « ${phrase} »`);
    }
    // Hors du panneau : la même cible aussi
    assert.ok(['objectifEtape', 'objectifRapport'].includes(paroleDeLObjectif(o).situation), nom);
    return true;
}

test('le billet déjà dans le carnet : Lou ne dit plus de le chercher, à Bordeaux ni à Nantes', async () => {
    for (const [scene, billet] of [['bordeaux', 'arret-de-la-bourse'], ['nantes', 'billet-commerce']]) {
        const d = configs.flatMap((c) => lireVoyage(c, SCENES, { niveau: 'decouverte' })).find((x) => x.scene.id === scene);
        const mission = d.missions[0];
        const pnj = d.points.find((p) => p.id === mission.pnj);
        const bulle = async (fait) => {
            const parole = phrases(paroleDeLEtape(objectif(d, mission, 0, fait)))[0];
            const { panneau } = ouvrirEtape(pnj, mission, 0, {
                pnj, reponses: [], essais: [], indices: [], surFermer() {}, compagnon: { nom: 'Lou', cout: '', parole, reagir: () => null },
            });
            await new Promise((r) => { setTimeout(r, 320); });
            return panneau.racine.querySelector('.wt-etape__bulle').textContent;
        };
        assert.match(await bulle({}), /Cherchons d'abord ce billet/);
        const dite = await bulle({ ramasses: [billet] });
        assert.match(dite, new RegExp(`^Lou : Tu as trouvé le billet de tramway ! .*${pnj.donnees.nom}`));
        assert.ok(!dite.includes('Cherchons'));
        // Trouvé par un coéquipier : pareil
        assert.equal(objectif(d, mission, 0, { equipe: { objets: [{ id: billet, par: 'Léa' }], lieu: false, refuses: [] } }).type, mission.etapes[0].type === 'collecte' ? 'rapport' : 'etape');
    }
});

test('toutes les étapes de toutes les villes, à tous les niveaux : déjà fait, jamais la phrase « à faire »', () => {
    const vues = new Set();
    for (const [c, config] of configs.entries()) {
        for (const niveau of config.niveauxProposes ?? NIVEAUX) {
            for (const d of lireVoyage(config, SCENES, { niveau })) {
                for (const m of d.missions) m.etapes.forEach((_, i) => { if (verifier(d, m, i, `${c + 1}, ${d.scene.id}, ${niveau}, ${m.id}, étape ${i + 1}`)) vues.add(d.scene.id); });
            }
        }
    }
    assert.deepEqual([...vues].sort(), ['bordeaux', 'la-rochelle', 'lyon', 'marche', 'marseille', 'nantes', 'paris', 'village']);
});

/** Ville qui n'existe pas : une étape de chaque sorte. */
const points = [
    { id: 'phare', type: 'pnj', x: 0, z: 0, donnees: { nom: 'Le gardien' } },
    { id: 'cle', type: 'objet', x: 50, z: 0, donnees: { nom: 'Une clé rouillée' } },
    { id: 'lentille', type: 'objet', x: 0, z: 90, donnees: { nom: 'La lentille' } },
];
const etape = (plus) => ({ type: 'quiz', consigne: 'Réponds au gardien', texte: 'Alors ?', choix: [{ texte: 'A' }, { texte: 'B' }], replique: 'Cherchons encore !', ...plus });
const ville = { scene: { id: 'ile', lieux: [] }, points };
const mission = (id, etapes) => ({ id, pnj: 'phare', titre: 'Le feu', introduction: 'Aide-moi !', etapes });
ville.missions = lireMissions([
    mission('feu', [etape({ ouChercher: 'cle', aChercher: 'la clé' }), etape({ aVoir: 'digue' }), etape({ emplacement: 'lentille' }), etape({ type: 'collecte', ouChercher: 'cle' })]),
    mission('brume', [etape({ type: 'collecte' }), etape({ ouChercher: 'cle', aVoir: 'digue' }), etape({})]),
], {
    destination: 0, points, emplacementDe: (v) => v, emplacements: points, lieux: [{ id: 'digue', x: -80, z: 0, nom: 'La digue' }], signaler: assert.fail,
});
const [feu, brume] = ville.missions;

test('ville fictive : la même règle, sans rien y déclarer', () => {
    assert.deepEqual(feu.etapes.map((_, i) => verifier(ville, feu, i, `étape ${i + 1}`)), [true, true, true, true]);
    assert.deepEqual(brume.etapes.map((_, i) => verifier(ville, brume, i, `brume, étape ${i + 1}`)), [true, true, false]);
    // Objet à examiner déjà dans le carnet : la ligne ne dit plus de l'examiner
    assert.equal(objectif(ville, feu, 2, { ramasses: ['lentille'] }).texte, 'Réponds au gardien');
    // Une moitié faite : ce qui est fait, puis ce qui reste, comme la ligne
    const moitie = objectif(ville, brume, 1, { ramasses: ['cle'] });
    assert.equal(moitie.texte, 'Va voir la digue');
    for (const p of phrases(paroleDeLEtape(moitie))) assert.match(p, /trouvé l’objet demandé ! .*voir la digue/);
    // Objet refusé par le personnage : il reste à chercher
    assert.deepEqual(paroleDeLEtape(objectif(ville, feu, 3, { ramasses: ['cle'], essais: ['ile/cle'] })), { texte: 'Cherchons encore !' });
    assert.match(phrases(paroleDuFaitSeul(objectif(ville, feu, 0, { ramasses: ['cle'] })))[0], /^On a trouvé la clé !/);
});
const paroleDuFaitSeul = (o) => paroleDuFait(o, { equipe: true });

test('mission proposée, en partie faite : les étapes le disent, et Lou aussi ; rien de fait, rien de plus', () => {
    assert.deepEqual(dejaFaitPour(ville, feu), feu.etapes.map(() => null));
    const faites = dejaFaitPour(ville, feu, { ramasses: ['cle'] });
    assert.deepEqual(faites.map((f) => f?.type ?? null), ['objet', null, null, 'objet']);
    assert.deepEqual(dejaFaitPour(ville, brume, { ramasses: ['cle'] }), [null, null, null], 'endroit inconnu ou moitié faite : rien');
    const ouvrir = (plus) => ouvrirMission(points[0], feu, { surAccepter() {}, surFermer() {}, ...plus }).panneau.racine;
    const racine = ouvrir({ faites, compagnon: { nom: 'Lou', phrase: 'Tu as trouvé la clé !' } });
    assert.equal(racine.textContent.match(/ · déjà trouvé/g).length, 2);
    assert.equal(racine.querySelector('.wt-etape__bulle').textContent, 'Lou : Tu as trouvé la clé !');
    assert.ok(!/déjà|Lou/.test(ouvrir({ faites: dejaFaitPour(ville, feu) }).textContent));
});

test('une bulle qui parle de l’objectif disparaît avec lui ; les autres restent', () => {
    for (const s of ['objectifRecherche', 'objectifMonument', 'guideRecherche', 'arriveRecherche', 'rechercheSansLieu', 'detour', 'immobile', 'attente']) {
        assert.ok(REPLIQUES[s] && parleDeLObjectif(s), s);
    }
    for (const s of ['arrivee', 'arrive', 'objet', 'erreur', 'missionReussie', 'rien', 'pasDeChemin', 'toutVu']) assert.ok(REPLIQUES[s] && !parleDeLObjectif(s), s);
    // Un autre monument est montré sans que l'objectif change : la bulle qui nommait le premier s'en va aussi
    const monument = (id) => ({ cle: 'monument|2', cible: { monument: id } });
    assert.notEqual(sujetDeLObjectif(monument('a')), sujetDeLObjectif(monument('b')));
    const main = lire('../src/main.js');
    assert.match(main, /if \(sujet && sujet !== sujetDeLObjectif\(o\)\) \{\s+jeu\.ecran\.bulle\?\.cacher\(\);/);
    assert.match(main, /parole: aPlusieurs \? null : paroleALOuverture\(\)/);
    assert.ok(!/etape\.replique/.test(lire('../src/ecrans/missions.js')), 'le panneau ne lit plus la phrase fixe');
});

test('fausses pistes : les objets déjà au carnet au début de l’étape n’envoient jamais au personnage ; un objet ramassé pendant l’étape, si', () => {
    let vues = 0;
    // Le jeu de données dit toujours où chercher (#767) ; une exposition enregistrée avant, non
    const sansEndroit = structuredClone(configs);
    for (const m of sansEndroit.flatMap((c) => c.destinations).flatMap((d) => d.missions ?? [])) for (const e of m.etapes) if (e.type === 'collecte') delete e.ouChercher;
    for (const config of [...configs, ...sansEndroit]) for (const niveau of NIVEAUX) {
        for (const d of lireVoyage(config, SCENES, { niveau })) for (const mission of d.missions ?? []) mission.etapes.forEach((etape, rang) => {
            if (etape.type !== 'collecte') return;
            const nom = `${d.scene.id}, ${mission.id}, étape ${rang + 1}`;
            const ou = etape.ouChercher;
            const objets = d.points.filter((p) => p.type === 'objet');
            const autres = objets.filter((p) => !ou || Math.hypot(p.x - ou.x, p.z - ou.z) > RAYON_RECHERCHE).map((p) => p.id);
            const suivi = { reussies: [], enCours: { id: mission.id, etape: rang, essais: [] } };
            const avant = objetsAvantLEtape(null, suivi, autres);
            const type = (ramasses) => objectifCourant({ destination: d, suivi, marques: marquesDeMission(d, suivi, ramasses, [], null, objetsAvantLEtape(avant, suivi, ramasses).ids) });
            const o = type(autres);
            assert.deepEqual([o.type, Boolean(o.cible)], ['recherche', Boolean(ou)], nom);
            if (ou) return;
            const [neuf, ...deja] = autres;
            const sansLui = objetsAvantLEtape(null, suivi, deja);
            assert.equal(objectifCourant({ destination: d, suivi, marques: marquesDeMission(d, suivi, [...deja, neuf], [], null, objetsAvantLEtape(sansLui, suivi, [...deja, neuf]).ids) }).type, 'rapport', nom);
            vues += 1;
        });
    }
    assert.ok(vues >= 10, `${vues} collectes sans endroit`);
    const etape = (n) => ({ enCours: { id: 'm', etape: n } });
    assert.deepEqual(objetsAvantLEtape({ cle: 'm|0', ids: ['a'] }, etape(1), ['a', 'b']).ids, ['a', 'b'], 'étape suivante : on repart du carnet');
    assert.match(lire('../src/main.js'), /marquesDeMission\(.*jeu\.objetsAvant\.ids\)/);
});
