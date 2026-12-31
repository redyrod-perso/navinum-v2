/*
 * Fin d'un niveau (#684) : photo à la dernière mission seulement, seul comme en équipe, niveau suivant pris dans la
 * configuration, panneau de fin. Toute ville du jeu de données qui a des missions est parcourue.
 */
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './faux-dom-images.js';
import { RienAEcrire, avecFinis, finisIci, lireVoyageCommun, missionLancee, missionsDeLEquipe } from '../src/logique/equipe.js';
import {
    avisQuartiersOuverts, bilanDuNiveau, derniereDuNiveau, niveauALArrivee, niveauFini, niveauSuivant, niveauxFinis, nomCourt, passerEquipeAuNiveau, verrouDuNiveau,
} from '../src/logique/fin-niveau.js';
import { lireMemoire, memoireAEcrire } from '../src/logique/carnet.js';
import { voyageComplet } from '../src/logique/choix-niveau.js';
import { missionsDuCarnet, voyageFini } from '../src/logique/missions.js';
import { LIGNE_MAX, detailDeLObjectif, objectifCourant, paroleDeLObjectif } from '../src/logique/objectif.js';
import { sansRefermer } from '../src/logique/quartiers.js';

globalThis.window ??= globalThis;
const { FERMER_APRES, ouvrirFin, texteNiveau } = await import('../src/ecrans/fin.js');
const { fermerPanneau, panneauOuvert } = await import('../src/ecrans/panneau.js');
const { choixDuNiveau } = await import('../src/ecrans/niveaux.js');
const { ouvrirCarnet } = await import('../src/ecrans/interactions.js');

const lire = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const { niveaux: tousDeclares, defaut } = JSON.parse(lire('../public/navinum.json')).configSchema['x-navinum'].difficultes;
/** Niveaux de toute ville ; les optionnels (#760) ne sont proposés que là où le musée les coche. */
const declares = tousDeclares.filter((n) => !n.optionnel);

/** Missions du jeu de données : [{ scene, missions: [{ id, titre, niveaux }] }]. */
const villes = ['voyages-test', 'worldtrip'].map((j) => lire(`../../../data/jeux/${j}/jeu.yaml`)).join('\n').split(/^ *- scene: /m).slice(1).map((bloc) => ({
    scene: bloc.match(/^[a-z0-9-]+/)[0],
    missions: [...(bloc.split(/^ *missions:\n/m)[1] ?? '').matchAll(/^ {16}- id: ([a-z0-9-]+)\n(?: {18}niveaux: \[([^\]]*)\]\n)?(?: {18}pnj: .*\n)? {18}titre: (.*)/gm)]
        .map(([, id, n, titre]) => ({ id, titre, niveaux: (n ?? '').split(',').map((x) => x.trim()).filter(Boolean) })),
}));
const destination = (ville, niveau) => ({
    rang: 0, titre: ville.scene, scene: { id: ville.scene }, plan: {}, points: [],
    missions: ville.missions.filter((m) => !m.niveaux.length || m.niveaux.includes(niveau)).map((m) => ({ ...m, etapes: [{}] })),
});
const niveauxDe = (ville, proposes = declares) => ({
    declares, proposes: { niveaux: proposes, defaut }, voyages: new Map(declares.map((n) => [n.id, [destination(ville, n.id)]])),
});

test('le jeu de données est bien lu : quatre villes à deux niveaux, des missions à chacun', () => {
    const aNiveaux = villes.filter((v) => v.missions.some((m) => m.niveaux.length));
    assert.ok(aNiveaux.length >= 4, `${aNiveaux.length} villes`);
    for (const v of villes) assert.ok(v.missions.length, v.scene);
});

for (const ville of villes) {
    test(`${ville.scene} : seul, une seule photo par niveau, à la dernière mission, dans n’importe quel ordre`, () => {
        for (const { id } of declares) {
            const d = destination(ville, id);
            for (const ordre of [d.missions, [...d.missions].reverse()]) {
                const reussies = [];
                const photos = ordre.map((m) => {
                    const photo = derniereDuNiveau(d, reussies, m.id);
                    reussies.push(m.id);
                    return photo;
                });
                assert.deepEqual(photos, ordre.map((_, i) => i === ordre.length - 1), `${id} : ${photos}`);
                assert.ok(niveauFini(d, reussies));
                assert.equal(derniereDuNiveau(d, reussies, ordre[0].id), false, 'une mission refaite ne la redonne pas');
            }
        }
    });

    test(`${ville.scene} : à plusieurs, au même moment chez tous, d’après l’état partagé`, () => {
        const d = destination(ville, defaut);
        let brut = {};
        d.missions.forEach((m, i) => {
            if (i) brut = missionLancee(brut, d.missions[i - 1].id);
            const { faites } = lireVoyageCommun(brut, 1);
            assert.equal(derniereDuNiveau(d, faites, m.id), i === d.missions.length - 1, m.id);
        });
        const commun = lireVoyageCommun(brut, 1);
        assert.ok(niveauFini(d, missionsDeLEquipe(commun, { fini: true, mission: d.missions.at(-1) })));
    });
}

test('niveau suivant : celui d’après dans le manifeste, s’il est proposé et change quelque chose ici', () => {
    const ville = villes.find((v) => v.missions.some((m) => m.niveaux.length));
    const [premier, second] = declares;
    assert.deepEqual(niveauSuivant(niveauxDe(ville), premier.id, 0), { id: second.id, nom: second.nom });
    assert.equal(niveauSuivant(niveauxDe(ville), second.id, 0), null, 'dernier niveau');
    assert.equal(niveauSuivant(niveauxDe(ville, [premier]), premier.id, 0), null, 'le musée ne propose que celui-ci');
    assert.equal(niveauSuivant(niveauxDe(villes.find((v) => v.scene === 'marche')), premier.id, 0), null, 'rien de différent au marché');
    assert.equal(niveauSuivant({ declares: [], proposes: { niveaux: [], defaut: null }, voyages: new Map([[null, [destination(ville, null)]]]) }, null, 0), null);
    // Trois niveaux, celui du milieu non proposé : on passe au troisième
    const trois = ['a', 'b', 'c'].map((id) => ({ id, nom: id.toUpperCase() }));
    const voyages = new Map(trois.map((n) => [n.id, [{ points: [], missions: [{ id: `m-${n.id}` }] }]]));
    assert.deepEqual(niveauSuivant({ declares: trois, proposes: { niveaux: [trois[0], trois[2]] }, voyages }, 'a', 0), { id: 'c', nom: 'C' });
    voyages.set('c', [{ points: [], missions: [] }]);
    assert.equal(niveauSuivant({ declares: trois, proposes: { niveaux: trois }, voyages }, 'b', 0), null, 'aucune mission à ce niveau');
});

test('une destination sans mission, ou une mission qui reste : le niveau n’est pas fini', () => {
    assert.equal(niveauFini({ missions: [] }, []), false);
    assert.equal(niveauFini(undefined, []), false);
    assert.equal(niveauFini({ missions: [{ id: 'a' }, { id: 'b' }] }, ['a']), false);
});

test('page rechargée, puis niveau suivant : missions, XP et niveau gardés, le niveau fini le reste, l’autre est à faire', () => {
    const ville = villes.find((v) => v.scene === 'bordeaux');
    const [premier, second] = declares.map((n) => destination(ville, n.id));
    const complet = voyageComplet([[premier], [second]]);
    const missions = { reussies: premier.missions.map((m) => ({ id: m.id, i: 0, e: [], x: 50 })), enCours: null };
    const { options, carnet } = lireMemoire(null, complet);
    const relire = (niveau) => lireMemoire(JSON.parse(JSON.stringify(memoireAEcrire({
        carnet, destination: 0, options, missions, voyage: complet, dernierNiveau: niveau,
    }))), complet);
    const recharge = relire(declares[0].id);
    assert.ok(voyageFini([premier], 0, recharge.missions), 'le bilan peut revenir');
    const passe = relire(declares[1].id);
    assert.equal(passe.dernierNiveau, declares[1].id);
    assert.deepEqual(passe.missions, missions);
    assert.equal(niveauFini(second, passe.missions.reussies.map((r) => r.id)), false);
});

test('bilan : les missions et les XP de ce niveau seulement, les monuments qui restent', () => {
    const d = { rang: 0, titre: 'Ville', scene: { id: 'v', lieux: [] }, missions: [{ id: 'a' }, { id: 'b' }], points: [] };
    d.plan = {
        lieux: ['un', 'deux'].map((id, i) => ({ id, nom: id, x: i, z: 0 })), medailles: [{ nom: 'Ville 1880' }],
        monuments: ['un', 'deux'].map((id) => ({ id: `m-${id}`, lieu: id, nom: id, texte: 'Texte.' })),
    };
    const suivi = { reussies: [{ id: 'a', x: 50 }, { id: 'b' }, { id: 'autre', x: 100 }], enCours: null };
    assert.deepEqual(bilanDuNiveau(d, suivi, { lieux: [], objets: [], decouverts: ['0/un'] }),
        { missions: 2, xp: 50, monuments: 'Encore 1 monument pour la médaille « Ville 1880 ».' });
    assert.equal(bilanDuNiveau(d, suivi, { lieux: [], objets: [], decouverts: ['0/un', '0/deux'] }).monuments, '');
    assert.equal(bilanDuNiveau({ ...d, plan: {} }, suivi, { lieux: [], objets: [], decouverts: [] }).monuments, '');
});

test('le leader fait passer l’équipe : écrit une fois, la dernière mission entre dans les faites, prêts et proposition oubliés', () => {
    const brut = { destination: 1, vie: 5, faites: ['a'], prets: { depuis: 1 }, proposition: { mission: 'b', par: 'Tom' } };
    const apres = passerEquipeAuNiveau(brut, { niveau: 'explorateur', finie: 'b' });
    assert.deepEqual(apres, { destination: 1, vie: 5, faites: ['a', 'b'], niveau: 'explorateur' });
    assert.equal(lireVoyageCommun(apres, 2).niveau, 'explorateur');
    assert.throws(() => passerEquipeAuNiveau(apres, { niveau: 'explorateur', finie: 'b' }), RienAEcrire);
    assert.deepEqual(passerEquipeAuNiveau(null, { niveau: 'explorateur' }), { niveau: 'explorateur' });
    for (const niveau of [undefined, 3, '../x', '']) assert.equal(lireVoyageCommun({ niveau }, 1).niveau, null);
});

const app = document.getElementById('app');
const boutons = () => app.tous.filter((e) => e.nom === 'button').map((b) => b.textContent);
const bilan = { missions: 2, xp: 130, monuments: 'Encore 3 monuments à découvrir.' };

test('panneau : « Passer au niveau » pour qui décide, une phrase pour les autres ; toujours « Continuer la visite »', () => {
    let passes = 0;
    let fermes = 0;
    const ouvrir = (suivant) => ouvrirFin({ titre: 'Niveau Un terminé', lieu: 'Ville', bilan, suivant, surFermer: () => { fermes += 1; } });
    ouvrir({ nom: 'Deux', passer: () => { passes += 1; } });
    assert.match(app.textContent, /les 2 missions sont réussies · 130 XP/);
    assert.match(app.textContent, /Encore 3 monuments/);
    assert.ok(boutons().includes(texteNiveau('Deux')) && boutons().includes('Continuer la visite'), boutons().join());
    app.tous.find((e) => e.nom === 'button' && e.textContent === texteNiveau('Deux')).onclick?.();
    fermerPanneau();
    ouvrir({ nom: 'Deux', passer: null });
    assert.ok(!boutons().includes(texteNiveau('Deux')), 'pas au leader : pas de bouton');
    assert.match(app.textContent, /leader de l’équipe peut faire passer tout le monde au niveau Deux/);
    fermerPanneau();
    assert.ok(fermes >= 2 && passes <= 1);
    // À plusieurs (#697) : bouton inactif tant que le niveau est fermé, avec la raison, puis actif sans rouvrir le panneau
    const bouton = () => app.tous.filter((e) => e.nom === 'button' && e.textContent === texteNiveau('Deux')).at(-1);
    const panneau = ouvrirFin({ titre: 'Niveau Un terminé', lieu: 'Ville', bilan, suivant: { nom: 'Deux', passer: () => {}, verrou: '1 joueur sur 3 a fini Un : il en faut 2' }, surFermer: () => {} });
    assert.equal(bouton().disabled, true);
    assert.match(app.textContent, /Niveau Deux encore fermé\. 1 joueur sur 3 a fini Un : il en faut 2\./);
    panneau.verrouiller('');
    assert.equal(bouton().disabled, false);
    fermerPanneau();
});

test('appareil partagé : le panneau se referme seul ; sinon il reste', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
        for (const ephemere of [true, false]) {
            ouvrirFin({ titre: 'Voyage terminé', lieu: 'Ville', bilan, ephemere, surFermer: () => {} });
            mock.timers.tick(FERMER_APRES + 1);
            assert.equal(panneauOuvert(), !ephemere);
        }
    } finally {
        fermerPanneau();
        mock.timers.reset();
    }
});

test('branchements : photo et modèles à la dernière mission seulement, aucun niveau nommé dans le jeu', () => {
    const main = lire('../src/main.js');
    assert.match(main, /const photo = derniere \? prendreLaPhoto\(mission\) : null/);
    assert.match(main.match(/function preparerLaPhoto\([\s\S]*?\n\}/)[0], /derniereDuNiveau\(ici\(\), dejaFaitesEnGroupe\(\) \?\? reussiesSeul\(\), mission\.id\)/);
    assert.match(main.match(/const verrouIci = [\s\S]*?;/)[0], /equipe: finisDuGroupe\(jeu\.destination\), faites: faitesEnGroupe\(\)/, 'panneau de fin, menu et cartes : une seule règle (#702)');
    for (const f of ['main.js', 'groupe.js', 'ecrans/fin.js', 'ecrans/menu.js', 'logique/fin-niveau.js']) {
        const code = lire(`../src/${f}`).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
        for (const { id, nom } of declares) assert.ok(!code.includes(`'${id}'`) && !code.includes(nom), `${f} : ${nom}`);
    }
});

/* Les niveaux se suivent (#697) : verrou ville par ville, seul et à plusieurs ; missions des deux niveaux dans le carnet (#695) */

const idsDe = (ville, niveau) => destination(ville, niveau).missions.map((m) => m.id);
const [UN, DEUX] = declares;

for (const ville of villes.filter((v) => v.missions.some((m) => m.niveaux.length))) {
    const niveaux = niveauxDe(ville);
    const avant = idsDe(ville, UN.id);
    const verrou = (reussies, n = niveaux) => verrouDuNiveau(n, DEUX.id, 0, { reussies });

    test(`${ville.scene} : le second niveau s’ouvre quand les missions du premier sont réussies ; missions toutes nouvelles`, () => {
        assert.equal(verrouDuNiveau(niveaux, UN.id, 0, {}), '', 'le premier est toujours ouvert');
        assert.equal(verrou([]), `Termine d’abord Premiers pas (0/${avant.length} missions)`);
        assert.equal(verrou(avant.slice(1)), `Termine d’abord Premiers pas (${avant.length - 1}/${avant.length} missions)`);
        assert.equal(verrou(avant), '');
        assert.notEqual(verrou(idsDe(ville, DEUX.id)), '', 'les missions du second ne comptent pas pour le premier');
        assert.equal(verrou([], niveauxDe(ville, [DEUX])), '', 'premier niveau non proposé par le musée : ouvert');
        assert.deepEqual(idsDe(ville, DEUX.id).filter((id) => avant.includes(id)), []);
        const titres = (n) => destination(ville, n).missions.map((m) => m.titre);
        assert.deepEqual(titres(DEUX.id).filter((t) => titres(UN.id).includes(t)), [], 'aucune mission refaite');
    });

    test(`${ville.scene} : niveau coché : visiteur neuf, premier fini, retour, ville recommencée`, () => {
        const arrivee = (dernier, reussies, ...suite) => niveauALArrivee(niveaux, dernier, 0, reussies, ...suite);
        assert.equal(arrivee(null, []), UN.id);
        assert.equal(arrivee(UN.id, avant.slice(1)), UN.id, 'commencé');
        assert.equal(arrivee(UN.id, avant), DEUX.id, 'fini, puis page quittée : le second est coché');
        assert.equal(arrivee(UN.id, avant, false), UN.id, 'retour d’une connexion : là où il jouait');
        assert.equal(arrivee(DEUX.id, avant), DEUX.id);
        assert.equal(arrivee(DEUX.id, [...avant, ...idsDe(ville, DEUX.id)]), DEUX.id, 'tout est fini');
        assert.equal(arrivee(DEUX.id, []), UN.id, 'ville recommencée, ou mémoire d’avant #697');
        const musee = { ...niveaux, proposes: { niveaux: declares, defaut: DEUX.id } };
        assert.equal(niveauALArrivee(musee, null, 0, []), UN.id, 'le niveau par défaut du musée est encore fermé');
        assert.equal(niveauALArrivee(niveauxDe(ville, [DEUX]), null, 0, []), DEUX.id);
    });
}

test('ville par ville : un niveau fini ailleurs n’ouvre rien ici ; rien à fermer là où le niveau ne change rien', () => {
    const [a, b] = ['marseille', 'bordeaux'].map((scene) => niveauxDe(villes.find((v) => v.scene === scene)));
    const deux = { ...a, voyages: new Map(declares.map((n) => [n.id, [a.voyages.get(n.id)[0], b.voyages.get(n.id)[0]]])) };
    const reussies = a.voyages.get(UN.id)[0].missions.map((m) => m.id);
    assert.deepEqual([0, 1].map((rang) => Boolean(verrouDuNiveau(deux, DEUX.id, rang, { reussies }))), [false, true]);
    assert.deepEqual([0, 1].map((rang) => niveauxFinis(deux, rang, reussies)), [[UN.id], []]);
    const marche = niveauxDe(villes.find((v) => v.scene === 'marche'));
    assert.equal(verrouDuNiveau(marche, DEUX.id, 0, {}), '');
    assert.equal(niveauALArrivee(marche, null, 0, idsDe(villes.find((v) => v.scene === 'marche'), UN.id)), UN.id);
    assert.equal(verrouDuNiveau({ declares: [], proposes: { niveaux: [] }, voyages: new Map() }, null, 0, {}), '', 'jeu sans niveaux');
    assert.equal(niveauALArrivee({ declares: [], proposes: { niveaux: [], defaut: null }, voyages: new Map() }, null, 0, []), null);
});

test('trois niveaux fictifs : chacun attend celui d’avant ; un niveau non proposé ou sans mission ne ferme pas le suivant', () => {
    const trois = ['a', 'b', 'c'].map((id, i) => ({ id, nom: `${i + 1} · Niveau ${id}` }));
    const niveaux = (proposes = trois, vides = []) => ({
        declares: trois, proposes: { niveaux: proposes, defaut: proposes[0].id },
        voyages: new Map(trois.map((n) => [n.id, [{ points: [], missions: vides.includes(n.id) ? [] : [{ id: `m-${n.id}` }] }]])),
    });
    const ouverts = (reussies, n = niveaux()) => trois.filter(({ id }) => !verrouDuNiveau(n, id, 0, { reussies })).map((t) => t.id).join('');
    assert.deepEqual([[], ['m-a'], ['m-a', 'm-b'], ['m-a', 'm-b', 'm-c']].map((r) => ouverts(r)), ['a', 'ab', 'abc', 'abc']);
    assert.equal(verrouDuNiveau(niveaux(), 'c', 0, { reussies: ['m-a'] }), 'Termine d’abord Niveau b (0/1 mission)');
    assert.equal(ouverts([], niveaux([trois[0], trois[2]])), 'ac');
    assert.equal(ouverts([], niveaux(trois, ['b'])), 'ac');
    assert.deepEqual([[], ['m-a'], ['m-a', 'm-b'], ['m-a', 'm-b', 'm-c']].map((r) => niveauALArrivee(niveaux(), 'a', 0, r)), ['a', 'b', 'c', 'c']);
    assert.deepEqual(['1 · Premiers pas', '12 · Loin', 'Expert'].map(nomCourt), ['Premiers pas', 'Loin', 'Expert']);
});

test('à plusieurs : plus de la moitié des présents, de 2 à 6 joueurs, arrivée et départ compris', () => {
    const niveaux = niveauxDe(villes.find((v) => v.scene === 'marseille'));
    const verrou = (finis, presents) => verrouDuNiveau(niveaux, DEUX.id, 0, { reussies: idsDe(villes.find((v) => v.scene === 'marseille'), UN.id),
        equipe: Array.from({ length: presents }, (_, i) => (i < finis ? [UN.id] : [])) });
    for (const [presents, faut] of [[2, 2], [3, 2], [4, 3], [5, 3], [6, 4]]) {
        for (let finis = 0; finis <= presents; finis++) assert.equal(verrou(finis, presents) === '', finis >= faut, `${finis} sur ${presents}`);
        assert.match(verrou(0, presents), new RegExp(`^0 joueur sur ${presents} a fini Premiers pas : il en faut ${faut}$`));
    }
    assert.equal(verrou(1, 3), '1 joueur sur 3 a fini Premiers pas : il en faut 2');
    assert.equal(verrou(2, 5), '2 joueurs sur 5 ont fini Premiers pas : il en faut 3');
    // Annonces de chacun dans l'état partagé, comptées sur les présents
    let brut = avecFinis(null, 'Ana', [`0/${UN.id}`]);
    brut = avecFinis(brut, 'Tom', [`0/${UN.id}`, `1/${UN.id}`]);
    const equipe = (...noms) => verrouDuNiveau(niveaux, DEUX.id, 0, { equipe: finisIci(lireVoyageCommun(brut, 2).finis, noms, 0) });
    assert.equal(equipe('Ana', 'Tom'), '');
    assert.equal(equipe('Ana', 'Tom', 'Zoé'), '', 'Zoé arrive : 2 sur 3');
    assert.notEqual(equipe('Ana', 'Tom', 'Zoé', 'Léo'), '', 'Léo aussi : 2 sur 4');
    assert.notEqual(equipe('Ana', 'Zoé'), '', 'Tom part : 1 sur 2');
    assert.equal(equipe('Ana'), '', 'Zoé aussi');
    assert.deepEqual(finisIci(lireVoyageCommun(brut, 2).finis, ['Ana', 'Tom'], 1), [[], [UN.id]], 'autre ville');
    assert.throws(() => avecFinis(brut, 'Ana', [`0/${UN.id}`]), RienAEcrire);
    assert.throws(() => avecFinis(brut, 'Zoé', []), RienAEcrire);
    assert.deepEqual(avecFinis(brut, 'Ana', [`0/${DEUX.id}`]).finis.Ana, [`0/${UN.id}`, `0/${DEUX.id}`], 'ajoutés aux siens');
    for (const finis of [null, 3, [], 'x', { Ana: 'x' }, { Ana: [3, {}] }]) assert.deepEqual(finisIci(lireVoyageCommun({ finis }, 1).finis, ['Ana'], 0), [[]]);
});

/* Équipe qui finit le niveau ensemble, avec un joueur arrivé après la première mission (#702) */
for (const ville of villes.filter((v) => v.missions.some((m) => m.niveaux.length))) {
    test(`${ville.scene} : l’équipe finit le niveau, le suivant s’ouvre pour tous, même arrivés en route (#702)`, () => {
        const niveaux = niveauxDe(ville);
        const missions = destination(ville, UN.id).missions;
        for (const [anciens, nouveaux] of [[['Ana'], ['Zoé']], [['Ana'], ['Zoé', 'Léo']], [['Ana', 'Tom'], ['Zoé']]]) {
            const presents = [...anciens, ...nouveaux];
            const etat = (brut, mission = null) => {
                const commun = lireVoyageCommun(JSON.parse(JSON.stringify(brut)), 1);
                return { equipe: finisIci(commun.finis, presents, 0), faites: missionsDeLEquipe(commun, mission) };
            };
            const verrou = (...e) => verrouDuNiveau(niveaux, DEUX.id, 0, etat(...e));
            let brut = {};
            assert.notEqual(verrou(brut), '', 'équipe neuve : fermé');
            missions.forEach((m, i) => {
                if (i) brut = missionLancee(brut, missions[i - 1].id);
                assert.notEqual(verrou(brut, { fini: false, mission: m }), '', `${m.id} en cours : fermé`);
            });
            // Seuls les joueurs du début ont toutes les missions en mémoire, et le disent
            for (const nom of anciens) brut = avecFinis(brut, nom, [`0/${UN.id}`]);
            const derniere = { fini: true, mission: missions.at(-1) };
            assert.equal(verrou(brut, derniere), '', `${presents.length} joueurs : ouvert`);
            assert.deepEqual(finisIci(lireVoyageCommun(brut, 1).finis, nouveaux, 0), nouveaux.map(() => []), 'rien d’inventé pour qui arrive en route');
            brut = passerEquipeAuNiveau(brut, { niveau: DEUX.id, finie: derniere.mission.id });
            assert.equal(verrou(brut), '', 'page rechargée au niveau suivant : toujours ouvert');
        }
    });
}

test('missions de l’équipe : celles d’une autre ville, ou d’une partie du niveau, n’ouvrent rien ; trois niveaux fictifs (#702)', () => {
    const trois = ['a', 'b', 'c'].map((id, i) => ({ id, nom: `${i + 1} · Niveau ${id}` }));
    const ville = (n, v) => ({ points: [], missions: [1, 2].map((k) => ({ id: `${v}-${n.id}${k}` })) });
    const niveaux = { declares: trois, proposes: { niveaux: trois }, voyages: new Map(trois.map((n) => [n.id, [ville(n, 'x'), ville(n, 'y')]])) };
    const ouverts = (rang, faites) => trois.filter(({ id }) => !verrouDuNiveau(niveaux, id, rang, { equipe: [[], []], faites })).map((n) => n.id).join('');
    assert.deepEqual([[], ['x-a1'], ['x-a1', 'x-a2'], ['x-a1', 'x-a2', 'x-b1', 'x-b2']].map((f) => ouverts(0, f)), ['a', 'a', 'ab', 'abc']);
    assert.equal(ouverts(1, ['x-a1', 'x-a2']), 'a');
    assert.match(verrouDuNiveau(niveaux, 'b', 0, { equipe: [['a'], []], faites: ['x-a1'] }), /^1 joueur sur 2/, 'sinon, la majorité');
});

test('à plusieurs, un pseudo comme « constructor » n’arrête pas le compte des niveaux finis (#697)', () => {
    for (const nom of ['constructor', 'toString', '__proto__']) {
        assert.deepEqual(finisIci(lireVoyageCommun(null, 1).finis, [nom, 'Ana'], 0), [[], []], nom);
        const brut = JSON.parse(JSON.stringify(avecFinis(null, nom, [`0/${UN.id}`])));
        assert.deepEqual(finisIci(lireVoyageCommun(brut, 1).finis, [nom, 'Ana'], 0), [[UN.id], []], nom);
    }
});

test('cartes : un niveau fermé est montré avec un cadenas et sa raison, sans pouvoir être coché ; un niveau fini le dit', () => {
    const choix = choixDuNiveau({ surChoisir: () => {} });
    const cartes = (verrou, fini) => ({ mode: 'choix', id: UN.id, texte: '', niveaux: declares.map((n, i) => ({ ...n, verrou: i ? verrou : '', fini: !i && fini })) });
    choix.montrer(cartes('Termine d’abord Premiers pas (0/2 missions)', false));
    const radios = () => choix.racine.tous.filter((e) => e.attributs.type === 'radio');
    const classe = (c) => choix.racine.tous.filter((e) => e.classes.includes(c));
    assert.deepEqual(radios().map((r) => r.disabled), [false, true]);
    assert.match(choix.racine.textContent, /Termine d’abord Premiers pas \(0\/2 missions\)/);
    assert.deepEqual(classe('wt-niveau__verrou').map((e) => e.hidden), [true, false]);
    choix.montrer(cartes('', true));
    assert.deepEqual(radios().map((r) => r.disabled), [false, false]);
    assert.deepEqual(classe('wt-niveau__verrou').map((e) => e.hidden), [true, true]);
    assert.deepEqual(classe('wt-niveau__fini').map((e) => e.hidden), [false, true]);
});

test('objectif : niveau terminé, le suivant encore fermé pour l’équipe, avec ce qui manque ; puis ouvert', () => {
    const d = destination(villes.find((v) => v.scene === 'marseille'), UN.id);
    const suivi = { reussies: d.missions.map((m) => ({ id: m.id })), enCours: null };
    const objectif = (verrou) => objectifCourant({ destination: { ...d, points: [] }, suivi, marques: { offres: new Set() }, suivant: { nom: DEUX.nom, verrou } });
    const ferme = objectif('1 joueur sur 3 a fini Premiers pas : il en faut 2');
    assert.deepEqual([ferme.type, ferme.texte], ['ferme', 'Niveau terminé, le suivant est encore fermé']);
    assert.ok(ferme.texte.length <= LIGNE_MAX);
    assert.equal(detailDeLObjectif(ferme, d, suivi).note, '1 joueur sur 3 a fini Premiers pas : il en faut 2.');
    assert.equal(paroleDeLObjectif(ferme), null, 'Lou ne propose pas un niveau fermé');
    assert.deepEqual([objectif('').type, objectif('').texte], ['niveau', `Passe au niveau ${DEUX.nom}`]);
    assert.notEqual(objectif('').cle, ferme.cle);
});

test('un quartier ouvert ne se referme pas pendant la visite', () => {
    const [b, c] = [{ id: 'b' }, { id: 'c' }];
    assert.deepEqual(sansRefermer([b, c], [c]), [c]);
    assert.deepEqual(sansRefermer([c], [b, c]), [c]);
    assert.deepEqual(sansRefermer([b, c], []), []);
});

test('phrase d’arrivée : seulement si le niveau fini a ouvert des quartiers et qu’il reste des missions', () => {
    const d = { missions: [{ id: 'a' }, { id: 'b' }] };
    const ouverts = [{ id: 'q2' }];
    assert.deepEqual(avisQuartiersOuverts(d, [], { ouverts, niveau: 'Deux' }), { titre: 'Tous les quartiers sont ouverts', detail: 'Il reste 2 missions au niveau Deux' });
    assert.equal(avisQuartiersOuverts(d, ['a'], { ouverts, niveau: 'Deux' }).detail, 'Il reste 1 mission au niveau Deux');
    assert.equal(avisQuartiersOuverts(d, ['a', 'b'], { ouverts, niveau: 'Deux' }), null);
    assert.equal(avisQuartiersOuverts(d, [], { ouverts: [], niveau: 'Deux' }), null);
});

test('carnet : une ligne par niveau de la ville, missions réussies de l’autre niveau relisibles', () => {
    const ville = villes.find((v) => v.scene === 'marseille');
    const [premier, second] = declares;
    const niveaux = niveauxDe(ville);
    const [avant, apres] = [idsDe(ville, premier.id), idsDe(ville, second.id)];
    const suivi = { reussies: avant.map((id) => ({ id, i: 0, e: ['Appris.'], x: 50 })), enCours: null };
    const lignes = (actuel, choix = niveaux, s = suivi) => missionsDuCarnet(niveaux.voyages.get(actuel), s, { ...choix, actuel }).destinations[0].niveaux
        .map((n) => [n.nom, `${n.faites}/${n.total}`, n.joue, n.reussies.length]);
    const n = avant.length;
    assert.deepEqual(lignes(second.id), [[premier.nom, `${n}/${n}`, false, n], [second.nom, `0/${apres.length}`, true, 0]]);
    assert.deepEqual(lignes(premier.id), [[premier.nom, `${n}/${n}`, true, 0], [second.nom, `0/${apres.length}`, false, 0]]);
    // Niveau non proposé : pas de ligne, sauf s'il y a des missions à relire
    const seul = { ...niveaux, proposes: { niveaux: [second], defaut: second.id } };
    assert.deepEqual(lignes(second.id, seul).map((l) => l[0]), [premier.nom, second.nom]);
    assert.deepEqual(lignes(second.id, seul, { reussies: [], enCours: null }).map((l) => l[0]), [second.nom]);
    // Mêmes missions aux deux niveaux : rien à distinguer
    const marche = niveauxDe(villes.find((v) => v.scene === 'marche'));
    assert.deepEqual(missionsDuCarnet(marche.voyages.get(second.id), suivi, { ...marche, actuel: second.id }).destinations[0].niveaux, []);

    const missions = missionsDuCarnet(niveaux.voyages.get(second.id), suivi, { ...niveaux, actuel: second.id });
    ouvrirCarnet({ lieux: [], objets: [], decouverts: [] }, niveaux.voyages.get(second.id), { garde: true, missions, onglet: 'missions', surFermer: () => {} });
    assert.ok(app.textContent.includes(`${premier.nom} ${n}/${n} · terminé`), app.textContent);
    assert.ok(app.textContent.includes(`${second.nom} 0/${apres.length} · ton niveau`));
    assert.match(app.textContent, /Choses apprises/);
    fermerPanneau();
});

test('troisième niveau (#760) : invisible dans une ville qui en a deux ; ailleurs, il s’ouvre après le deuxième, seul comme en équipe', () => {
    const [un, deux, trois] = tousDeclares;
    assert.deepEqual([tousDeclares.length, trois.optionnel, trois.id], [3, true, 'troisieme']);
    // Placement en ligne : rien de réglé, donc deux niveaux proposés sur trois déclarés
    for (const ville of villes.filter((v) => v.missions.some((m) => m.niveaux.length) && !v.missions.some((m) => m.niveaux.includes(trois.id)))) {
        const niveaux = { declares: tousDeclares, proposes: { niveaux: declares, defaut }, voyages: new Map(tousDeclares.map((n) => [n.id, [destination(ville, n.id)]])) };
        const toutes = ville.missions.map((m) => m.id);
        assert.equal(niveauSuivant(niveaux, un.id, 0).id, deux.id, ville.scene);
        assert.equal(niveauSuivant(niveaux, deux.id, 0), null, `${ville.scene} : le voyage finit au deuxième`);
        assert.equal(niveauALArrivee(niveaux, deux.id, 0, toutes), deux.id);
        assert.ok(!niveauxFinis(niveaux, 0, toutes).includes(trois.id), ville.scene);
    }
    // Ville à trois niveaux, deux missions à chacun
    const missions = tousDeclares.flatMap((n) => [1, 2].map((k) => ({ id: `${n.id}-${k}`, titre: `M${k}`, niveaux: [n.id] })));
    const ville = { scene: 'trois', missions };
    const niveaux = { declares: tousDeclares, proposes: { niveaux: tousDeclares, defaut }, voyages: new Map(tousDeclares.map((n) => [n.id, [destination(ville, n.id)]])) };
    const faites = (n) => missions.slice(0, n).map((m) => m.id);
    const ouverts = (options) => tousDeclares.filter((n) => !verrouDuNiveau(niveaux, n.id, 0, options)).length;
    assert.deepEqual([0, 1, 2, 3, 4, 6].map((n) => ouverts({ reussies: faites(n) })), [1, 1, 2, 2, 3, 3]);
    assert.deepEqual([0, 2, 4, 6].map((n) => niveauALArrivee(niveaux, null, 0, faites(n))), [un.id, deux.id, trois.id, trois.id]);
    assert.deepEqual([un, deux, trois].map((n) => niveauSuivant(niveaux, n.id, 0)?.id ?? null), [deux.id, trois.id, null]);
    assert.match(verrouDuNiveau(niveaux, trois.id, 0, { reussies: faites(3) }), new RegExp(`^Termine d’abord ${nomCourt(deux.nom)} \\(1/2 missions\\)$`));
    // Majorité de l'équipe, niveau par niveau
    const [a, b] = [[un.id], [un.id, deux.id]];
    assert.deepEqual([[[], a, b], [a, a, b], [a, b, b], [b, b, b]].map((equipe) => ouverts({ equipe })), [2, 2, 3, 3]);
    // Carnet : les niveaux d'avant à relire, celui d'après annoncé
    const carnet = missionsDuCarnet([destination(ville, deux.id)], { reussies: faites(3).map((id) => ({ id, i: 0, e: [] })), enCours: null }, { ...niveaux, actuel: deux.id });
    assert.deepEqual(carnet.destinations[0].niveaux.map((n) => [n.id, n.faites, n.total, n.joue]), [[un.id, 2, 2, false], [deux.id, 1, 2, true], [trois.id, 0, 2, false]]);
});
