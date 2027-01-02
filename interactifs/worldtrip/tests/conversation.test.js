/*
 * La conversation continue dans la même fenêtre (#712) : il fallait retoucher le personnage après « Accepter » et après chaque bonne
 * réponse, même quand la suite se passait avec lui. Toutes les missions de toutes les villes, puis une ville fictive.
 */
import { app } from './faux-dom-images.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from 'yaml';
import { autreMissionIci, etapeIci, suiteApresEtape, texteDeLaSuite } from '../src/logique/conversation.js';
import {
    etapeReussie, lireMissions, marquesDeMission, missionAcceptee, missionAuPoint, missionReussie, reponsesDeLEtape,
} from '../src/logique/missions.js';
import { lireVoyage } from '../src/logique/voyage.js';

const { GARDE, fermerPanneau } = await import('../src/ecrans/panneau.js');
const { ouvrirEtape, ouvrirMission, ouvrirReussite } = await import('../src/ecrans/missions.js');
const { ouvrirFiche } = await import('../src/ecrans/interactions.js');

const lire = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const NIVEAUX = JSON.parse(lire('../public/navinum.json')).configSchema['x-navinum'].difficultes.niveaux.filter((n) => !n.optionnel).map((n) => n.id);
const SCENES = Object.fromEntries(readdirSync(new URL('../src/scenes/', import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => [d.name, JSON.parse(lire(`../src/scenes/${d.name}/plan.json`))]));
const configs = Object.values(parse(lire('../../../data/jeux/worldtrip/jeu.yaml')).parcours).map((p) => p.interactifs[0].config);

/**
 * Joue toutes les missions de la destination `d` comme src/main.js, et rend les contacts : [{ point, ecrans }]. Entre deux contacts, le joueur ne
 * bouge que si le jeu le demande : objet à trouver, lieu à voir, autre point. `solutionDe(mission, etape)` : l'objet attendu d'une collecte, ou null.
 */
function jouer(d, { solutionDe, ramasses = [], decouverts = [], nom }) {
    let suivi = { reussies: [], enCours: null };
    const carnet = { ramasses: [...ramasses], decouverts: [...decouverts] };
    const contacts = [];
    let bouge = true;
    const pointDe = (id) => d.points.find((p) => p.id === id);
    const etapes = (point, ecrans, premiere) => {
        for (let s = premiere; s; ) {
            const { mission, etape: rang } = s;
            const etape = mission.etapes[rang];
            ecrans.push(`${mission.id}#${rang + 1}`);
            if (etape.type === 'collecte') {
                const objet = solutionDe(mission, rang);
                if (!carnet.ramasses.includes(objet)) return; // un autre objet du carnet a été essayé : la croix, puis chercher le bon
                assert.ok(reponsesDeLEtape(etape, d, carnet.ramasses).some((r) => r.objet === pointDe(objet).donnees), nom);
            }
            const avant = suivi;
            suivi = etapeReussie(suivi, '');
            let suite = suiteApresEtape(d, point, { mission, rang }, suivi, carnet);
            // À plusieurs, le verdict peut arriver avant l'état de la partie : même réponse
            assert.deepEqual(suiteApresEtape(d, point, { mission, rang }, avant, { ...carnet, equipe: { objets: [], lieu: false, refuses: [] } }), suite, `${nom} : état en retard`);
            ecrans.push(texteDeLaSuite(suite));
            if (suite.type === 'fiche') {
                carnet.ramasses.push(point.id);
                suite = suiteApresEtape(d, point, { mission, rang }, suivi, carnet);
                assert.notEqual(suite.type, 'fiche');
            }
            if (suite.type === 'fin') {
                suivi = missionReussie(suivi);
                ecrans.push('XP');
                const autre = autreMissionIci(d, point, suivi, carnet.ramasses);
                if (autre) offrir(point, ecrans, autre);
                return;
            }
            s = suite.type === 'etape' ? suite : null;
        }
    };
    const offrir = (point, ecrans, mission) => {
        ecrans.push(`offre ${mission.id}`);
        suivi = missionAcceptee(suivi, mission);
        etapes(point, ecrans, etapeIci(d, point, suivi, carnet));
    };
    const toucher = (point) => {
        const dernier = contacts.at(-1);
        assert.ok(bouge || dernier?.point !== point.id, `${nom} : ${point.id} touché deux fois de suite sans avoir à bouger (${dernier?.ecrans.join(', ')})`);
        const ecrans = [];
        contacts.push({ point: point.id, ecrans });
        bouge = false;
        const s = missionAuPoint(d, point, suivi, carnet.ramasses);
        if (s?.mission) etapes(point, ecrans, s);
        else if (s?.offre) offrir(point, ecrans, s.offre);
        else if (point.type === 'objet') carnet.ramasses.push(point.id);
    };
    for (let tours = 0; suivi.reussies.length < d.missions.length; tours += 1) {
        assert.ok(tours < 80, `${nom} : la partie n’avance plus`);
        const marques = marquesDeMission(d, suivi, carnet.ramasses, carnet.decouverts);
        const mission = d.missions.find((m) => m.id === suivi.enCours?.id);
        const objet = mission?.etapes[suivi.enCours.etape]?.type === 'collecte' || marques.recherche ? solutionDe(mission, suivi.enCours.etape) : null;
        if (objet && !carnet.ramasses.includes(objet)) {
            toucher(pointDe(objet));
            bouge = true;
        } else if (marques.voir) {
            carnet.decouverts.push(marques.voir.id);
            bouge = true;
        } else toucher(pointDe(marques.cible ?? d.missions.find((m) => !suivi.reussies.some((r) => r.id === m.id)).pnj));
    }
    return contacts;
}

/** Objet attendu : la solution d'une collecte, ou l'objet le plus proche de l'endroit où chercher (quiz, dialogue). */
function solutions(config, d) {
    const brutes = new Map(config.destinations.flatMap((x) => x.missions ?? []).map((m) => [m.id, m]));
    return (mission, rang) => {
        const etape = mission.etapes[rang];
        if (etape.type === 'collecte') return brutes.get(mission.id).etapes[rang].solution[0].split('/').at(-1);
        const ou = etape.ouChercher;
        return ou ? d.points.filter((p) => p.type === 'objet').toSorted((a, b) => Math.hypot(a.x - ou.x, a.z - ou.z) - Math.hypot(b.x - ou.x, b.z - ou.z))[0].id : null;
    };
}

test('toutes les missions de toutes les villes : jamais deux contacts de suite au même endroit sans avoir à bouger', () => {
    const vues = new Set();
    for (const config of configs) {
        for (const niveau of config.niveauxProposes ?? NIVEAUX) {
            for (const d of lireVoyage(config, SCENES, { niveau })) {
                const nom = `${d.scene.id}, ${niveau}`;
                const solutionDe = solutions(config, d);
                jouer(d, { solutionDe, nom });
                // Tous les objets déjà trouvés, tous les lieux déjà vus : chaque mission d'une traite avec son personnage
                const tout = {
                    ramasses: d.points.filter((p) => p.type === 'objet').map((p) => p.id),
                    decouverts: d.missions.flatMap((m) => m.etapes).map((e) => e.aVoir?.id).filter(Boolean),
                };
                const contacts = jouer(d, { solutionDe, ...tout, nom: `${nom}, tout trouvé` });
                // Qui confie chaque mission, puis devant qui chaque étape se joue : autant de contacts que de changements de place
                const places = d.missions.flatMap((m) => [m.pnj, ...m.etapes.map((e) => e.point)]).filter((id) => d.points.find((p) => p.id === id).type === 'pnj'); // les objets sont déjà ramassés
                assert.deepEqual(contacts.map((c) => c.point), places.filter((p, i) => p !== places[i - 1]), nom);
                d.missions.forEach((m) => vues.add(m.id));
            }
        }
    }
    const toutes = configs.flatMap((c) => c.destinations).flatMap((d) => d.missions ?? []).map((m) => m.id);
    assert.deepEqual([...vues].sort(), [...new Set(toutes)].sort());
});

/** Ville qui n'existe pas : deux missions chez le même personnage, une question devant un objet, un lieu à voir. */
const points = [
    { id: 'phare', type: 'pnj', x: 0, z: 0, donnees: { nom: 'Le gardien', metier: '' } },
    { id: 'cale', type: 'pnj', x: 200, z: 0, donnees: { nom: 'Ada', metier: '' } },
    { id: 'cle', type: 'objet', x: 50, z: 0, donnees: { nom: 'Une clé', texte: 'Rouillée.', forme: 'cle' } },
    { id: 'lentille', type: 'objet', x: 0, z: 90, donnees: { nom: 'La lentille', texte: 'En verre.', forme: 'cle' } },
];
const quiz = (plus) => ({ type: 'quiz', consigne: 'Réponds', texte: 'Alors ?', choix: [{ texte: 'A' }, { texte: 'B' }], ...plus });
const ville = { scene: { id: 'ile', lieux: [] }, points };
ville.missions = lireMissions([
    { id: 'feu', pnj: 'phare', titre: 'Le feu', introduction: 'Aide-moi !', etapes: [quiz(), quiz({ type: 'collecte', ouChercher: 'cle' }), quiz({ aVoir: 'digue' }), quiz({ emplacement: 'lentille' })] },
    { id: 'brume', pnj: 'phare', titre: 'La brume', introduction: 'Encore !', etapes: [quiz(), quiz({ emplacement: 'cale' }), quiz({ emplacement: 'cale' }), quiz()] },
    { id: 'corne', pnj: 'phare', titre: 'La corne', introduction: 'Et puis…', etapes: [quiz()] },
], { destination: 0, points, emplacementDe: (v) => v, emplacements: points, lieux: [{ id: 'digue', x: -80, z: 0, nom: 'La digue' }], signaler: assert.fail });
const cles = () => 'cle';

test('ville fictive : trois missions chez le même personnage, la suite se propose sans le retoucher', () => {
    const contacts = jouer(ville, { solutionDe: cles, nom: 'île' });
    assert.deepEqual(contacts.map((c) => [c.point, ...c.ecrans].join(' > ')), [
        'phare > offre feu > feu#1 > J’y vais',
        'cle',
        'phare > feu#2 > J’y vais',
        'phare > feu#3 > J’y vais', // la digue vue entre les deux
        'lentille > feu#4 > Voir l’objet > XP',
        'phare > offre brume > brume#1 > J’y vais',
        'cale > brume#2 > Question suivante > brume#3 > J’y vais',
        'phare > brume#4 > Terminer la mission > XP > offre corne > corne#1 > Terminer la mission > XP',
    ]);
    const tout = jouer(ville, { solutionDe: cles, ramasses: ['cle', 'lentille'], decouverts: ['digue'], nom: 'île, tout trouvé' });
    assert.deepEqual(tout.map((c) => c.point), ['phare', 'cale', 'phare']);
    assert.equal(tout[0].ecrans.slice(0, 5).join(' > '), 'offre feu > feu#1 > Continuer > feu#2 > Question suivante');
});

test('à plusieurs : trouvé par un coéquipier, l’équipe plus loin, ou mission finie entre-temps', () => {
    const [feu] = ville.missions;
    const enCours = (etape) => ({ reussies: [], enCours: { id: 'feu', etape, essais: [] } });
    const equipe = { objets: [{ id: 'cle', par: 'Léa' }], lieu: false, refuses: [] };
    assert.equal(suiteApresEtape(ville, points[0], { mission: feu, rang: 0 }, enCours(1), { equipe }).etape, 1);
    assert.equal(suiteApresEtape(ville, points[0], { mission: feu, rang: 0 }, enCours(0), { equipe }).type, 'bouger', 'trouvailles d’une autre étape');
    assert.equal(suiteApresEtape(ville, points[0], { mission: feu, rang: 0 }, enCours(2), { decouverts: ['digue'] }).etape, 2);
    assert.equal(suiteApresEtape(ville, points[0], { mission: feu, rang: 0 }, { reussies: [], enCours: null }, { fini: true }).type, 'fin');
    assert.equal(suiteApresEtape(ville, points[0], { mission: feu, rang: 0 }, { reussies: [], enCours: null }).type, 'bouger', 'groupe arrêté');
});

const boutons = () => app.tous.filter((n) => n.nom === 'button').map((n) => n.getAttribute('aria-label') ?? n.textContent);
const cliquer = (texte) => app.tous.find((n) => n.nom === 'button' && n.textContent === texte).ecoutes.click();

test('le même volet du début à la fin : titre, focus, second toucher ignoré, une seule fermeture', async () => {
    const [feu] = ville.missions;
    const journal = [];
    const rien = { essais: [], indices: [], demanderIndice: async () => null };
    const offre = ouvrirMission(points[0], feu, { surAccepter: () => journal.push('accepter'), surFermer: () => journal.push('offre fermée') });
    const { panneau } = offre;
    cliquer('Accepter la mission');
    offre.attendre('Un instant…');
    cliquer('Accepter la mission');
    assert.deepEqual(journal, ['accepter'], 'le panneau attend, ouvert, sans accepter deux fois');
    assert.ok(panneau.racine.open);

    let texte = 'J’y vais';
    const etape = ouvrirEtape(points[0], feu, 0, {
        ...rien, dans: panneau, pnj: points[0], reponses: reponsesDeLEtape(feu.etapes[0], ville), repondre: async () => ({ juste: true, explication: 'Oui.' }),
        texteSuite: () => texte, surSuite: () => journal.push('suite'), surFermer: () => journal.push('étape fermée'),
    });
    assert.equal(etape.panneau, panneau);
    assert.equal(app.tous.filter((n) => n.nom === 'dialog').length, 1);
    assert.equal(document.activeElement.textContent, 'Le gardien');
    assert.match(panneau.corps.textContent, /^Étape 1 sur 4 · Le feu/);
    assert.ok(!panneau.racine.textContent.includes('Nouvelle mission'));
    // Le second toucher d'un double toucher n'arrive pas aux réponses ; la croix marche toujours
    const toucher = (cible) => {
        let arrete = false;
        panneau.racine.ecoutes.click({ target: cible, preventDefault() {}, stopPropagation() { arrete = true; } });
        return arrete;
    };
    const reponse = app.tous.find((n) => n.nom === 'button' && n.textContent === 'A');
    const croix = app.tous.find((n) => n.getAttribute('aria-label') === 'Fermer');
    assert.deepEqual([toucher(reponse), toucher(croix)], [true, false]);
    await new Promise((r) => { setTimeout(r, GARDE + 20); });
    assert.equal(toucher(reponse), false);

    await reponse.ecoutes.click();
    assert.deepEqual(boutons(), ['Fermer', 'J’y vais']);
    assert.equal(toucher(app.tous.find((n) => n.textContent === 'J’y vais')), true, 'l’explication n’est pas sautée');
    texte = 'Question suivante'; // un coéquipier a trouvé l'objet
    etape.suivre();
    cliquer('Question suivante');
    assert.equal(journal.at(-1), 'suite');

    ouvrirFiche(points[3], { dans: panneau, surPrendre: () => journal.push('pris'), surFermer: () => journal.push('fiche fermée') });
    cliquer('Mettre dans le carnet');
    assert.ok(panneau.racine.open);
    const reussite = ouvrirReussite(feu, points[0], { dans: panneau, explications: [], indices: 0, suite: { etiquette: 'Prochaine mission', titre: 'La carte', texte: '' }, surFermer: () => journal.push('réussite fermée') });
    assert.deepEqual(boutons(), ['Fermer', 'En route'], 'l’autre mission attend la fin de celle-ci');
    reussite.gains(null, 45, () => journal.push('autre'));
    cliquer('Une autre mission');
    fermerPanneau();
    assert.deepEqual(journal, ['accepter', 'suite', 'pris', 'autre', 'réussite fermée']);
});

test('mission non commencée : le volet le dit et garde « Accepter »', () => {
    const { panneau } = ouvrirMission(points[0], ville.missions[0], { erreur: 'Vérifie la connexion.', surAccepter() {}, surFermer() {} });
    assert.match(panneau.racine.textContent, /Vérifie la connexion\./);
    assert.deepEqual(boutons(), ['Fermer', 'Accepter la mission']);
    fermerPanneau();
});
