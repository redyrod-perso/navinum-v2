/*
 * Mission gagnée, mission proposée, nouvelle mission et notifications d'équipe (#769) : à deux, le passage d'une mission à l'autre ne se
 * voyait pas. Textes de toutes les missions de toutes les villes, cartes et écrans dans un faux DOM.
 */
import { app } from './faux-dom-images.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from 'yaml';
import { DUREE_BANDEAU, notificationDe, resumeDeLaMission, suiteDeLaMission, textesDeLaProposition } from '../src/logique/annonces.js';
import { suiviAvis } from '../src/logique/avis.js';
import { marquesDeMission } from '../src/logique/missions.js';
import { objectifCourant } from '../src/logique/objectif.js';
import { lireVoyage } from '../src/logique/voyage.js';

globalThis.window ??= {};
const { GARDE, fermerPanneau } = await import('../src/ecrans/panneau.js');
const { ouvrirReussite } = await import('../src/ecrans/missions.js');
const { bandeauMission, carteProposition } = await import('../src/ecrans/annonces.js');
const { carteAvis } = await import('../src/ecrans/avis.js');

const lire = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const NIVEAUX = JSON.parse(lire('../public/navinum.json')).configSchema['x-navinum'].difficultes.niveaux.filter((n) => !n.optionnel).map((n) => n.id);
const SCENES = Object.fromEntries(readdirSync(new URL('../src/scenes/', import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => [d.name, JSON.parse(lire(`../src/scenes/${d.name}/plan.json`))]));
const configs = Object.values(parse(lire('../../../data/jeux/worldtrip/jeu.yaml')).parcours).map((p) => p.interactifs[0].config);
const objectif = (d, suivi) => objectifCourant({ destination: d, suivi, marques: marquesDeMission(d, suivi, [], []) });
const boutons = () => app.tous.filter((n) => n.nom === 'button').map((n) => n.getAttribute('aria-label') ?? n.textContent);
const attendre = (ms) => new Promise((r) => { setTimeout(r, ms); });
const lea = { nom: 'Léa', initiale: 'L', couleur: 2 };
const tom = { nom: 'Tom', initiale: 'T', couleur: 1 };

test('toutes les villes : la mission finie annonce la suivante, son titre et le personnage à voir', () => {
    let n = 0;
    for (const config of configs) {
        for (const niveau of NIVEAUX) {
            for (const d of lireVoyage(config, SCENES, { niveau })) {
                d.missions.forEach((m, i) => {
                    const reussies = d.missions.slice(0, i + 1).map(({ id }) => ({ id, i: 0 }));
                    const o = objectif(d, { reussies, enCours: null });
                    const suite = suiteDeLaMission(o, { derniere: i === d.missions.length - 1, photo: Boolean(d.photo) });
                    const suivante = d.missions[i + 1];
                    if (suivante) {
                        const { nom } = d.points.find((p) => p.id === suivante.pnj).donnees;
                        assert.deepEqual([suite.etiquette, suite.titre], ['Prochaine mission', suivante.titre]);
                        assert.ok(suite.texte.startsWith(`Va voir ${nom}`), suite.texte);
                    } else assert.equal(suite.texte, 'Toutes les missions de ce niveau sont réussies.');
                    n += 1;
                });
            }
        }
    }
    assert.ok(n >= 12, `${n} missions`);
});

const ville = lireVoyage(configs[0], SCENES, { niveau: NIVEAUX.at(-1) })[0];

test('suite : mission déjà commencée par l’équipe, photo ou bilan du niveau, monument', () => {
    const [a, b] = ville.missions;
    const commencee = suiteDeLaMission(objectif(ville, { reussies: [{ id: a.id, i: 0 }], enCours: { id: b.id, etape: 0, essais: [], indices: [] } }));
    assert.deepEqual([commencee.etiquette, commencee.titre], ['Mission déjà commencée', b.titre]);
    const libre = { type: 'libre', action: 'Tout est fait ici', texte: 'Tout est fait ici', cible: null };
    assert.deepEqual(suiteDeLaMission(libre), { etiquette: 'Et maintenant ?', titre: 'Tout est fait ici', texte: '' });
    assert.deepEqual([true, false].map((photo) => suiteDeLaMission(libre, { derniere: true, photo }).titre), ['La photo souvenir', 'Le bilan du niveau']);
    assert.match(resumeDeLaMission(a, ville.points.find((p) => p.id === a.pnj)), /^Avec .+, .+ · \d étapes?$/);
});

test('proposition : le leader sait qu’il décide pour tous, les autres qui ils attendent', () => {
    const p = { par: 'Léa', moi: false, lancer: true, leader: 'Tom', presents: 2 };
    assert.deepEqual(textesDeLaProposition(p), { qui: 'Léa propose une mission à l’équipe', suite: 'C’est toi qui décides : elle commencera pour vous deux.' });
    assert.deepEqual(textesDeLaProposition({ ...p, moi: true, lancer: false }), { qui: 'Tu proposes cette mission', suite: 'Tom la lance pour vous deux' });
    assert.equal(textesDeLaProposition({ ...p, lancer: false, presents: 3 }).suite, 'Tom la lance pour toute l’équipe');
    assert.equal(textesDeLaProposition({ ...p, lancer: false, leader: null }).suite, 'En attente du leader');
});

test('notifications : étape, objet et lieu d’un coéquipier ; ce qui ne sert pas à l’étape ne dit rien', () => {
    const m = { etape: 1, mission: { etapes: [{}, { ouChercher: { id: 'x' }, aChercher: 'la carte des fonds' }, { aVoir: { nom: 'La tour' } }] } };
    assert.deepEqual(notificationDe({ type: 'etape', joueur: 'Léa' }, m, 2), { titre: 'Léa a réussi l’étape 1 !', detail: 'Ça compte pour vous deux.' });
    assert.deepEqual(notificationDe({ type: 'objet', joueur: 'Léa' }, m, 3), { titre: 'Léa a trouvé la carte des fonds !', detail: 'Ça compte pour toute l’équipe.' });
    assert.equal(notificationDe({ type: 'lieu', joueur: 'Léa' }, { ...m, etape: 2 }, 2).titre, 'Léa a vu la tour !');
    assert.equal(notificationDe({ type: 'objet', joueur: 'Léa' }, { ...m, etape: 0 }, 2), null);
});

test('joueur occupé : fête puis nouvelle mission, dans l’ordre, une fois l’écran libre ; ville quittée : rendues à l’appelant', () => {
    const file = suiviAvis({ duree: DUREE_BANDEAU });
    let t = 0;
    const image = (libre) => { t += 100; return file.pas({ libre, maintenant: t }); };
    const [fete, mission] = [{ fete() {} }, { mission: { id: 'b' } }];
    file.ajouter(fete, t);
    file.ajouter(mission, t);
    for (let i = 0; i < 600; i += 1) assert.equal(image(false), null);
    assert.equal(image(true), fete);
    file.retirer(fete);
    assert.equal(image(false), null, 'la fête est ouverte');
    assert.equal(image(true), mission);
    // Page en arrière-plan : une seule image, plusieurs minutes plus tard
    t += 300000;
    assert.equal(image(true), mission);
    assert.equal(file.premier, mission);
    file.ajouter(fete, t);
    assert.deepEqual(file.vider(), [mission, fete]);
    assert.equal(file.attend, false);
});

test('carte du leader : deux boutons, un toucher aussitôt arrivé ne compte pas, un double toucher ne lance qu’une fois', async () => {
    const carte = carteProposition({ quitter() {} });
    let lances = 0;
    const p = { titre: 'Un port pour demain', resume: 'Avec Armand', qui: 'Léa propose', suite: 'Tu décides', par: lea, refuser: async () => {} };
    carte.montrer({ ...p, lancer: async () => { lances += 1; await attendre(20); } });
    assert.deepEqual([carte.noeud.hidden, carte.attente.hidden], [false, true]);
    assert.match(carte.noeud.getAttribute('style'), /--nv-joueur-2/);
    const actions = carte.noeud.enfants.at(-1).enfants;
    assert.deepEqual(actions.map((b) => b.textContent), ['Lancer pour l’équipe', 'Plus tard']);
    let arrete = false;
    carte.noeud.ecoutes.click({ stopPropagation() { arrete = true; } });
    assert.equal(arrete, true);
    await attendre(GARDE + 20);
    arrete = false;
    carte.noeud.ecoutes.click({ stopPropagation() { arrete = true; } });
    assert.equal(arrete, false);
    const premier = actions[0].ecoutes.click();
    actions[0].ecoutes.click();
    await premier;
    assert.equal(lances, 1);
    // Chez les autres : aucun bouton, et rien par-dessus le jeu
    carte.montrer({ ...p, lancer: null });
    assert.deepEqual([carte.noeud.hidden, carte.attente.hidden], [true, false]);
    assert.doesNotMatch(carte.attente.textContent, /Lancer|Plus tard/);
    carte.montrer(null);
    assert.deepEqual([carte.noeud.hidden, carte.attente.hidden], [true, true]);
});

test('bandeau « Nouvelle mission » : titre et premier objectif ; notification : à la couleur du joueur, un toucher la ferme sans rien ouvrir', () => {
    let fermes = 0;
    const bandeau = bandeauMission({ surFermer: () => { fermes += 1; } });
    bandeau.montrer({ cle: 'b', etiquette: 'Nouvelle mission', titre: 'Un port pour demain', resume: 'Avec Armand · 4 étapes', objectif: 'À faire : Réponds à Armand' });
    assert.equal(bandeau.noeud.hidden, false);
    assert.match(bandeau.noeud.textContent, /Un port pour demain.*Réponds à Armand/);
    bandeau.noeud.ecoutes.click();
    assert.equal(fermes, 1);
    bandeau.montrer(null);
    assert.equal(bandeau.noeud.hidden, true);

    const touches = [];
    const carte = carteAvis({ surOuvrir: (a) => touches.push(a) });
    const avis = { titre: 'Léa a trouvé la carte !', joueur: lea };
    carte.montrer(avis);
    assert.ok(carte.noeud.classes.includes('wt-avis--joueur'));
    assert.match(carte.noeud.getAttribute('style'), /--nv-joueur-2/);
    carte.noeud.ecoutes.click();
    assert.deepEqual(touches, [avis]);
    carte.montrer({ titre: 'Monument découvert' });
    assert.deepEqual([carte.noeud.classes.includes('wt-avis--joueur'), carte.noeud.getAttribute('style')], [false, '']);
});

test('mission réussie : bravo à l’équipe, gains, suite ; seul, sans l’équipe ; mission sobre, sans fête', () => {
    const mission = ville.missions[0];
    const pnj = ville.points.find((p) => p.id === mission.pnj);
    const commun = { explications: ['Une explication.'], indices: 1, surFermer() {}, suite: { etiquette: 'Prochaine mission', titre: 'La suite', texte: 'Va voir Armand' } };
    const ouvrir = (plus = {}, m = mission) => { fermerPanneau(); return ouvrirReussite(m, pnj, { ...commun, ...plus }); };
    const classe = (c) => app.tous.filter((n) => n.classes?.includes(c)).length;

    const equipe = ouvrir({ equipe: [tom, lea], compagnon: { nom: 'Lou', phrase: 'On a réussi !' } });
    equipe.gains({ medailles: [{ libelle: 'En équipe', description: 'À deux' }] }, 100);
    const texte = app.textContent;
    for (const t of ['Mission réussie !', 'Bravo à l’équipe !', '+100 XP', 'Médaille « En équipe »', 'On a réussi !', 'Prochaine mission', 'La suite', mission.conclusion, 'Une explication.', '1 indice']) assert.ok(texte.includes(t), t);
    assert.deepEqual([classe('wt-equipe__pastille'), classe('wt-fete__confettis')], [2, 1]);
    assert.deepEqual(boutons(), ['Fermer', 'En route']);

    ouvrir();
    assert.match(app.textContent, /Bravo !/);
    assert.doesNotMatch(app.textContent, /équipe/);
    assert.equal(classe('wt-equipe__pastille'), 0);

    ouvrir({ equipe: [tom, lea] }, { ...mission, sobre: true, titre: 'Mission sobre', conclusion: 'Merci.' });
    assert.match(app.textContent, /Mission terminée/);
    assert.doesNotMatch(app.textContent, /Bravo|réussie/);
    assert.equal(classe('wt-fete__confettis'), 0);
    fermerPanneau();
});

test('mouvements réduits : ni confettis, ni entrée animée', () => {
    const css = lire('../src/styles.css');
    assert.match(css, /#app:has\(> \.wt-jeu--reduit\) \.wt-fete__confettis \{ display: none; \}/);
    assert.match(css, /prefers-reduced-motion: reduce\) \{ \.wt-fete__confettis \{ display: none; \}/);
    assert.match(css, /\.wt-jeu--reduit :is\(\.wt-proposition, \.wt-nouvelle\) \{ animation: none; \}/);
    assert.match(css, /prefers-reduced-motion: reduce\) \{ \.wt-proposition, \.wt-nouvelle \{ animation: none; \} \}/);
});
