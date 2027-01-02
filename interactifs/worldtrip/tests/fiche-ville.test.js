/*
 * Une ville ne montre qu'elle-même (#706) : fiche du portail (outils/fiches.js), choix du niveau (src/logique/programme.js) et tutoriel. Pour
 * chaque ville du jeu de données : aucun nom d'une autre, nombres et médailles égaux au contenu réel, personnages cités présents au niveau
 * dit, images livrées. Même chose sur une ville inventée, et la phrase de l'arrivée suit le plan. Niveaux finis gardés pour le portail.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { parse } from 'yaml';
import { TEXTES, compterMonuments, ficheDeLaScene, fiches } from '../outils/fiches.js';
import { DIFFICULTES, ECRANS_PAR_DEFAUT } from '../outils/schema.js';
import { lireMemoire, memoireAEcrire, reunir } from '../src/logique/carnet.js';
import { lireMonuments, medailleDuPlan } from '../src/logique/monuments.js';
import { planDuNiveau } from '../src/logique/niveaux.js';
import { programmeDuNiveau } from '../src/logique/programme.js';
import { lireVoyage } from '../src/logique/voyage.js';

const ici = (chemin) => new URL(chemin, import.meta.url);
const manifeste = JSON.parse(readFileSync(ici('../public/navinum.json')));
const FICHE = manifeste.configSchema['x-navinum'].fiche;
const SCENES = Object.fromEntries(readdirSync(ici('../src/scenes/'), { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => [d.name, JSON.parse(readFileSync(ici(`../src/scenes/${d.name}/plan.json`)))]));
const CONFIGS = Object.values(parse(readFileSync(ici('../../../data/jeux/worldtrip/jeu.yaml'), 'utf8')).parcours).map((p) => p.interactifs[0].config);
const TOUS = DIFFICULTES.niveaux.map((n) => n.id);
/** Niveaux de toute ville, sans les optionnels (#760). */
const NIVEAUX = DIFFICULTES.niveaux.filter((n) => !n.optionnel).map((n) => n.id);
const [UN, DEUX] = NIVEAUX;
/** Niveaux d'une ville : ceux que son étape propose, le troisième compris (#760). */
const niveauxDeLaVille = (ville) => ville.config.niveauxProposes ?? NIVEAUX;

/** Niveaux d'une configuration, comme lireLesNiveaux() (src/main.js). */
const niveauxDe = (config, scenes, proposes = config.niveauxProposes ?? NIVEAUX) => ({
    declares: DIFFICULTES.niveaux,
    proposes: { niveaux: proposes.map((id) => ({ id })) },
    voyages: new Map(proposes.map((niveau) => [niveau, lireVoyage(config, scenes, { parDefaut: Object.keys(scenes)[0], niveau })])),
});
const VILLES = CONFIGS.filter((c) => c.destinations.length === 1).map((config) => ({
    id: config.destinations[0].scene, config, plan: SCENES[config.destinations[0].scene], niveaux: niveauxDe(config, SCENES),
}));
const GRANDES = VILLES.filter((v) => TEXTES[v.id]?.etapes);

/** Noms propres d'une ville : son titre (« Le marché » et « Le village » sont des noms communs), ses personnages, ses monuments, ses médailles. */
const EPOQUE = /(?: vers|, juillet|, décembre) \d+$/;
const nomsDe = ({ id, plan, config, niveaux }) => new Set([
    id, EPOQUE.test(plan.titre) && plan.titre.replace(EPOQUE, ''), ...config.destinations[0].pnj.map((p) => p.nom),
    ...lireMonuments(plan).map((m) => m.nom), ...[...niveaux.voyages.values()].map(([d]) => medailleDuPlan(d.plan)),
].filter(Boolean));
// « Notre-Dame-de-la-Garde » n'est pas « Notre-Dame » : le nom s'arrête à un trait d'union aussi
const contient = (texte, nom) => new RegExp(`(?<![\\p{L}])${nom.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}]|-\\p{L})`, 'u').test(texte);
/** Noms des autres villes présents dans `texte`. */
const intrus = (texte, ville, villes) => {
    const siens = nomsDe(ville);
    return villes.filter((v) => v !== ville).flatMap((v) => [...nomsDe(v)]).filter((nom) => !siens.has(nom) && contient(texte, nom));
};
const programmes = (ville) => niveauxDeLaVille(ville).map((id) => programmeDuNiveau(ville.niveaux, id, 0));
const partie = (programme, motif) => programme.find((p) => motif.test(p.titre));

/** Ce qui vaut pour toute ville, réelle ou inventée. */
function verifier(ville, fiche, villes) {
    const texte = JSON.stringify([fiche, programmes(ville)]);
    assert.deepEqual(intrus(texte, ville, villes), [], `${ville.id} : noms d'une autre ville`);
    const dernier = niveauxDeLaVille(ville).at(-1);
    // Ceux de tous ses niveaux : un niveau peut n'avoir que les siens (#869)
    const complet = [...new Map(niveauxDeLaVille(ville).flatMap((n) => lireMonuments(planDuNiveau(ville.plan, n))).map((m) => [m.id, m])).values()];
    // « Douze monuments, … », ou « Trois balades, douze monuments, … » (`avant`, #869)
    const { avant } = TEXTES[ville.id] ?? {};
    const compte = compterMonuments(complet.length);
    assert.ok(fiche.arrivee.texte.startsWith(avant ? `${avant}, ${compte.toLowerCase()}, ` : `${compte}, `), fiche.arrivee.texte);
    assert.ok(fiche.arrivee.texte.includes(`« ${medailleDuPlan(planDuNiveau(ville.plan, dernier))} »`));
    programmes(ville).forEach((programme, i) => {
        const voyage = ville.niveaux.voyages.get(niveauxDeLaVille(ville)[i])[0];
        const missions = partie(programme, /^\d+ missions?$/);
        assert.equal(parseInt(missions.titre, 10), voyage.missions.length);
        voyage.missions.forEach((m, k) => assert.ok(missions.lignes[k].includes(`« ${m.titre} »`)));
        assert.equal(parseInt(partie(programme, /^\d+ monument/).titre, 10), lireMonuments(voyage.plan).length);
        assert.ok(partie(programme, /gagner/).lignes[0].includes(medailleDuPlan(voyage.plan)));
    });
    // Les monuments du niveau d'avant ne sont pas répétés ; à eux tous, les niveaux citent toute la ville
    const cites = programmes(ville).flatMap((p) => partie(p, /^\d+ monument/).lignes);
    assert.deepEqual([...cites].sort(), complet.map((m) => m.nom).sort());
}

for (const ville of VILLES) {
    const fiche = FICHE.versions[ville.id];
    test(`${ville.id} : fiche, choix du niveau et tutoriel sans rien d'une autre ville, images livrées`, () => {
        assert.ok(fiche, 'une version par ville');
        assert.deepEqual(intrus(JSON.stringify([fiche, FICHE.texte, FICHE.duree, DIFFICULTES, programmes(ville)]), ville, VILLES), []);
        assert.deepEqual(intrus(JSON.stringify([ECRANS_PAR_DEFAUT, ville.config.tutoriel ?? {}, ville.config.destinations[0].accueilTutoriel ?? {}]), ville, VILLES), []);
        for (const image of [fiche.image, ...(fiche.etapes ?? []).map((e) => e.image), ...(fiche.arrivee?.image ? [fiche.arrivee.image] : []), ...Object.values(fiche.niveaux ?? {}).map((n) => n.image)]) {
            assert.ok(image.fichier.startsWith(`fiche/${ville.id}-`) && image.texteAlternatif, 'une image de cette ville, décrite');
            assert.ok(existsSync(ici(`../public/${image.fichier}`)), image.fichier);
            assert.ok(statSync(ici(`../public/${image.fichier}`)).size < 600_000, `${image.fichier} : trop lourde`);
        }
    });
}

for (const ville of GRANDES) {
    const fiche = FICHE.versions[ville.id];
    test(`${ville.id} : nombres, médailles, missions et personnages égaux au contenu réel`, () => {
        verifier(ville, fiche, VILLES);
        assert.ok(fiche.arrivee.image, 'une image à l\'arrivée (#707)');
        assert.deepEqual(fiche.etapes.map((e) => [e.niveau, e.apres ?? null]), niveauxDeLaVille(ville).map((n, i, tous) => [n, tous[i - 1] ?? null]));
        const tous = new Set(ville.config.destinations[0].pnj.map((p) => p.nom));
        fiche.etapes.forEach((etape) => {
            const presents = ville.niveaux.voyages.get(etape.niveau)[0].points.map((p) => p.donnees?.nom);
            const cites = [...tous].filter((nom) => contient(`${etape.titre} ${etape.texte}`, nom));
            assert.ok(cites.length || contient(etape.texte, 'Lou'), 'au moins un habitant, ou Lou');
            for (const nom of cites) assert.ok(presents.includes(nom), `${nom} n'est pas au niveau ${etape.niveau}`);
        });
    });
}

test('toute ville du jeu de données a sa fiche, sans exception', () => {
    assert.deepEqual(VILLES.filter((v) => !TEXTES[v.id]).map((v) => v.id), []);
});

test('manifeste à jour des plans ; une scène sans texte n’a pas de version', () => {
    const plans = Object.values(SCENES);
    assert.deepEqual(fiches(plans, TOUS).versions, FICHE.versions, 'relancer node outils/schema.js');
    assert.deepEqual(fiches([{ ...SCENES.bordeaux, id: 'ailleurs' }], NIVEAUX).versions, {});
    assert.deepEqual([compterMonuments(0), compterMonuments(1), compterMonuments(9), compterMonuments(13)], ['Zéro monument', 'Un monument', 'Neuf monuments', '13 monuments']);
});

/** Ville inventée : deux monuments au niveau 1, trois en tout. */
const lieu = (id, x) => ({ id, nom: `Lieu ${id}`, x, z: 0 });
const PLAN = {
    id: 'cite', titre: 'Citéneuve vers 1880', evenementMonuments: 'cite.complet', depart: { x: 0, z: 0 }, obstacles: [],
    medailles: SCENES.bordeaux.medailles, lieux: [lieu('a', 10), lieu('b', 40), lieu('c', 80)],
    monuments: ['a', 'b', 'c'].map((id) => ({ id, lieu: id, nom: `Tour ${id}`, texte: 'Haute.', ...(id === 'c' ? { niveaux: [DEUX] } : {}) })),
    emplacements: [{ id: 'p', x: 5, z: 0, angle: 0, pour: ['pnj', 'objet'] }, { id: 'q', x: 30, z: 0, angle: 0, pour: ['pnj', 'objet'] }],
};
const nommer = (plan) => JSON.parse(JSON.stringify(plan).replaceAll('Bordeaux', 'Citéneuve'));
const etape = { type: 'quiz', consigne: 'Réponds', texte: 'Pourquoi ?', choix: [{ texte: 'A' }, { texte: 'B' }] };
const mission = (titre, pnj, niveau) => ({ id: titre.toLowerCase().replaceAll(' ', '-'), pnj: `cite/${pnj}`, titre, introduction: 'Aide-moi !', etapes: [etape], niveaux: [niveau] });
const CONFIG = { destinations: [{
    scene: 'cite', objets: [], pnj: [{ emplacement: 'cite/p', nom: 'Ursule', metier: 'horlogère' }, { emplacement: 'cite/q', nom: 'Gaspard' }],
    missions: [mission('La roue', 'p', UN), mission('La cloche', 'q', DEUX), mission('Le pont', 'p', DEUX)],
}] };
const NOUVEAUX = {
    affiche: 'Une ville inventée.', etapes: [['La roue', 'Ursule a perdu une roue.'], ['La cloche', 'Gaspard attend.']], du: 'de la tour a à la tour c',
    niveaux: ['Autour de la tour.', 'Toute la ville.'], images: ['A', 'B', 'C'], sujets: ['a', 'b', 'c'],
};
const inventee = (plan) => ({ id: 'cite', config: CONFIG, plan, niveaux: niveauxDe(CONFIG, { cite: plan }) });

test('ville inventée : mêmes règles, et la phrase de l’arrivée suit le plan', () => {
    const plan = nommer(PLAN);
    const ville = inventee(plan);
    const fiche = ficheDeLaScene(plan, NOUVEAUX, NIVEAUX);
    verifier(ville, fiche, [...VILLES, ville]);
    assert.match(fiche.arrivee.texte, /^Trois monuments, de la tour a/);
    assert.deepEqual(partie(programmes(ville)[0], /mission/), { titre: '1 mission', lignes: ['« La roue », avec Ursule, horlogère'] });
    assert.equal(partie(programmes(ville)[1], /monument/).titre, '3 monuments, dont 2 du niveau d’avant');
    // Niveau 1 non proposé par le musée : le second cite tout
    const seul = programmeDuNiveau({ ...ville.niveaux, proposes: { niveaux: [{ id: DEUX }] } }, DEUX, 0);
    assert.deepEqual(partie(seul, /monument/), { titre: '3 monuments', lignes: ['Tour a', 'Tour b', 'Tour c'] });
    // Un monument de moins : la phrase et le programme changent seuls
    const reduit = { ...plan, monuments: plan.monuments.filter((m) => m.id !== 'b') };
    assert.match(ficheDeLaScene(reduit, NOUVEAUX, NIVEAUX).arrivee.texte, /^Deux monuments, /);
    verifier(inventee(reduit), ficheDeLaScene(reduit, NOUVEAUX, NIVEAUX), [...VILLES, ville].filter((v) => v !== ville).concat(inventee(reduit)));
    // Le garde-fou voit bien un nom étranger
    assert.deepEqual(intrus('Va voir Ursule au port', VILLES[0], [...VILLES, ville]), ['Ursule']);
    assert.deepEqual(programmeDuNiveau(ville.niveaux, 'inconnu', 0), []);
});

test('mémoire : niveaux finis de chaque ville, répétés pour le portail ; perdus avec la ville recommencée', () => {
    const [a, b] = GRANDES;
    const voyage = (v) => v.niveaux.voyages.get(UN);
    const vide = { carnet: { lieux: [], objets: [] }, destination: 0, options: {}, missions: { reussies: [], enCours: null } };
    const premiere = memoireAEcrire({ ...vide, voyage: voyage(a), finis: [UN] });
    assert.deepEqual(premiere.niveauxFinis, { [a.id]: [UN] });
    // Dans l'autre ville : celle d'avant garde les siens
    const { autresVilles } = lireMemoire(premiere, voyage(b));
    const seconde = memoireAEcrire({ ...vide, voyage: voyage(b), autresVilles, finis: [UN, DEUX] });
    assert.deepEqual(seconde.niveauxFinis, { [a.id]: [UN], [b.id]: [UN, DEUX] });
    const recommencee = memoireAEcrire({ ...vide, voyage: voyage(b), autresVilles });
    assert.deepEqual(recommencee.niveauxFinis, { [a.id]: [UN] });
    assert.equal(memoireAEcrire({ ...vide, voyage: voyage(b) }).niveauxFinis, undefined, 'rien de fini : pas de clé');
});

test('ville à trois niveaux (#760) : trois étapes qui s’ouvrent l’une après l’autre, noms et durées à elle ; les autres villes en gardent deux', () => {
    const [, , TROIS] = TOUS;
    const plan = { ...nommer(PLAN), medailles: [{ nom: 'Fin du voyage', niveaux: [TROIS] }] };
    const textes = {
        ...NOUVEAUX, etapes: [...NOUVEAUX.etapes, ['Le pont', 'Ursule attend.']], niveaux: [...NOUVEAUX.niveaux, 'Après le pont.'],
        noms: ['1 · La tour', null, '3 · Le pont'], durees: [null, null, 'environ 10 min'], images: ['A', 'B', 'C', 'D', 'E'], sujets: ['a', 'b', 'c', 'd', 'e'],
    };
    const fiche = ficheDeLaScene(plan, textes, TOUS);
    assert.deepEqual(fiche.etapes.map((e) => [e.niveau, e.apres ?? null]), [[UN, null], [DEUX, UN], [TROIS, DEUX]]);
    assert.deepEqual([fiche.arrivee.niveau, fiche.arrivee.image.fichier], [TROIS, 'fiche/cite-e.webp']);
    assert.match(fiche.arrivee.texte, /Fin du voyage/);
    assert.deepEqual(Object.entries(fiche.niveaux).map(([id, n]) => [id, n.nom ?? null, n.duree ?? null, n.image.fichier]), [
        [UN, '1 · La tour', null, 'fiche/cite-b.webp'], [DEUX, null, null, 'fiche/cite-c.webp'], [TROIS, '3 · Le pont', 'environ 10 min', 'fiche/cite-d.webp'],
    ]);
    for (const v of GRANDES) assert.deepEqual(Object.keys(FICHE.versions[v.id].niveaux), ['paris', 'lyon'].includes(v.id) ? TOUS : [UN, DEUX], v.id);
    assert.deepEqual([FICHE.versions.paris.sousTitre, FICHE.versions.marseille.sousTitre], ['juillet 1880', 'vers 1880']);
    assert.deepEqual(Object.values(FICHE.versions.paris.niveaux).map((n) => n.nom), ['1 · L\'île de la Cité', '2 · La ville qui se refait', '3 · Au fil de la Seine']);
});
