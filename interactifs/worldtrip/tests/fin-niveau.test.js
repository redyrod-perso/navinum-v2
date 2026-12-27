/*
 * Fin d'un niveau (#684) : photo à la dernière mission seulement, seul comme en équipe, niveau suivant pris dans la
 * configuration, panneau de fin. Toute ville du jeu de données qui a des missions est parcourue.
 */
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './faux-dom-images.js';
import { RienAEcrire, lireVoyageCommun, missionLancee, missionsDeLEquipe } from '../src/logique/equipe.js';
import {
    avisQuartiersOuverts, bilanDuNiveau, derniereDuNiveau, niveauFini, niveauPrecedentFini, niveauSuivant, passerEquipeAuNiveau,
} from '../src/logique/fin-niveau.js';
import { lireMemoire, memoireAEcrire } from '../src/logique/carnet.js';
import { voyageComplet } from '../src/logique/choix-niveau.js';
import { missionsDuCarnet, voyageFini } from '../src/logique/missions.js';
import { planDuNiveau } from '../src/logique/niveaux.js';
import { lireQuartiers, quartiersFermes, sansRefermer } from '../src/logique/quartiers.js';

globalThis.window ??= globalThis;
const { FERMER_APRES, ouvrirFin, texteNiveau } = await import('../src/ecrans/fin.js');
const { fermerPanneau, panneauOuvert } = await import('../src/ecrans/panneau.js');
const { ouvrirCarnet } = await import('../src/ecrans/interactions.js');

const lire = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const { niveaux: declares, defaut } = JSON.parse(lire('../public/navinum.json')).configSchema['x-navinum'].difficultes;

/** Missions du jeu de données : [{ scene, missions: [{ id, niveaux }] }]. */
const villes = lire('../../../data/jeux/worldtrip/jeu.yaml').split(/^ *- scene: /m).slice(1).map((bloc) => ({
    scene: bloc.match(/^[a-z0-9-]+/)[0],
    missions: [...(bloc.split(/^ *missions:\n/m)[1] ?? '').matchAll(/^ {16}- id: ([a-z0-9-]+)\n(?: {18}niveaux: \[([^\]]*)\])?/gm)]
        .map(([, id, n]) => ({ id, niveaux: (n ?? '').split(',').map((x) => x.trim()).filter(Boolean) })),
}));
const destination = (ville, niveau) => ({
    rang: 0, titre: ville.scene, scene: { id: ville.scene }, plan: {}, points: [],
    missions: ville.missions.filter((m) => !m.niveaux.length || m.niveaux.includes(niveau)).map((m) => ({ ...m, etapes: [{}] })),
});
const niveauxDe = (ville, proposes = declares) => ({
    declares, proposes: { niveaux: proposes, defaut }, voyages: new Map(declares.map((n) => [n.id, [destination(ville, n.id)]])),
});

test('le jeu de données est bien lu : trois villes à deux niveaux, des missions à chacun', () => {
    const aNiveaux = villes.filter((v) => v.missions.some((m) => m.niveaux.length));
    assert.ok(aNiveaux.length >= 3, `${aNiveaux.length} villes`);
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
    for (const f of ['main.js', 'groupe.js', 'ecrans/fin.js', 'ecrans/menu.js', 'logique/fin-niveau.js']) {
        const code = lire(`../src/${f}`).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
        for (const { id, nom } of declares) assert.ok(!code.includes(`'${id}'`) && !code.includes(nom), `${f} : ${nom}`);
    }
});

/* Niveau précédent fini : tous les quartiers ouverts, missions des deux niveaux dans le carnet (#695) */

/** Quartiers fermés au niveau `id` de `ville`, comme quartiersIci() (src/main.js) : { fermes, selonMissions }. */
function quartiersAu(ville, id, reussies) {
    const plan = JSON.parse(lire(`../src/scenes/${ville.scene}/plan.json`));
    const niveaux = niveauxDe(ville);
    const selonMissions = quartiersFermes(lireQuartiers(planDuNiveau(plan, id)), { missions: niveaux.voyages.get(id)[0].missions, reussies, depart: plan.depart })
        .map((q) => q.id);
    return { selonMissions, fermes: niveauPrecedentFini(niveaux, id, 0, reussies) ? [] : selonMissions };
}
const idsDe = (ville, niveau) => destination(ville, niveau).missions.map((m) => m.id);

for (const ville of villes.filter((v) => v.missions.some((m) => m.niveaux.length))) {
    test(`${ville.scene} : niveau précédent fini → tout ouvert ; commencé, ou niveau joué directement → une mission après l’autre`, () => {
        const [premier, second] = declares.map((n) => n.id);
        const avant = idsDe(ville, premier);
        const apres = idsDe(ville, second);
        const direct = quartiersAu(ville, second, []);
        assert.ok(direct.fermes.length, 'la ville a des quartiers à ouvrir');
        assert.deepEqual(quartiersAu(ville, second, avant).fermes, [], 'niveau précédent fini');
        assert.deepEqual(quartiersAu(ville, second, avant.slice(1)).fermes, direct.fermes, 'commencé, pas fini');
        const [une] = apres.filter((id) => !avant.includes(id));
        assert.ok(quartiersAu(ville, second, [une]).fermes.length < direct.fermes.length, 'joué directement : la première mission ouvre');
        // Le niveau d'après fini n'ouvre rien à celui d'avant : la règle ne va que dans un sens
        const seconds = apres.filter((id) => !avant.includes(id));
        assert.deepEqual(quartiersAu(ville, premier, seconds).fermes, quartiersAu(ville, premier, []).fermes);
    });

    test(`${ville.scene} : à plusieurs, d’après les missions de l’équipe : mêmes quartiers pour tous`, () => {
        const [premier, second] = declares.map((n) => n.id);
        const avant = idsDe(ville, premier);
        // Partie commencée au premier niveau, puis passage de l'équipe : la dernière mission y entre avec le niveau
        const brut = passerEquipeAuNiveau({ faites: avant.slice(0, -1) }, { niveau: second, finie: avant.at(-1) });
        const equipe = missionsDeLEquipe(lireVoyageCommun(brut, 1), null);
        assert.deepEqual(quartiersAu(ville, second, equipe).fermes, []);
        // Partie neuve au second niveau : ce que chacun a fait seul ne compte pas
        assert.ok(quartiersAu(ville, second, missionsDeLEquipe(lireVoyageCommun(null, 1), null)).fermes.length);
    });
}

test('niveau précédent fini : le plus proche dans l’ordre du manifeste, ou null', () => {
    const trois = ['a', 'b', 'c'].map((id) => ({ id, nom: id.toUpperCase() }));
    const niveaux = { declares: trois, voyages: new Map(trois.map((n) => [n.id, [{ missions: [{ id: `m-${n.id}` }] }]])) };
    assert.deepEqual(niveauPrecedentFini(niveaux, 'c', 0, ['m-a']), { id: 'a', nom: 'A' });
    assert.deepEqual(niveauPrecedentFini(niveaux, 'c', 0, ['m-b', 'm-a']), { id: 'b', nom: 'B' });
    assert.equal(niveauPrecedentFini(niveaux, 'a', 0, ['m-a', 'm-b', 'm-c']), null, 'premier niveau');
    assert.equal(niveauPrecedentFini(niveaux, 'c', 1, ['m-a']), null, 'autre destination');
    assert.equal(niveauPrecedentFini({ declares: [], voyages: new Map([[null, [{ missions: [{ id: 'x' }] }]]]) }, null, 0, ['x']), null, 'jeu sans niveaux');
    assert.deepEqual(trois.map((n) => n.id), ['a', 'b', 'c'], 'ordre du manifeste intact');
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
