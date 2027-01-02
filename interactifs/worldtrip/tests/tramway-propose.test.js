/* Véhicule proposé tout seul pour un long trajet (#830) : direction, arrêt où descendre et mètres de marche en moins ; toutes les villes. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NIVEAUX, SCENES, configs, parcours, partie, trajetsDe } from './aide-parcours.js';
import { terrainsDe } from './aide-terrains.js';
import { obstaclesDeLaVille } from './aide-temoins.js';
import { lireVehicule, pointsDuFerry, traversee } from '../src/logique/ferry.js';
import { raccourci } from '../src/logique/ligne.js';
import { LIGNE_MAX, NOTE_VEHICULE, detailDeLObjectif, parleDeLObjectif, paroleDeLObjectif } from '../src/logique/objectif.js';
import { distance } from '../src/logique/proximite.js';
import { lireQuartiers } from '../src/logique/quartiers.js';
import { REPLIQUES, tireur } from '../src/logique/repliques.js';
import { chemin } from '../src/logique/trajet.js';
import { obstaclesDesPoints } from '../src/logique/voyage.js';
import {
    CONSEIL, arretConseille, avecVehicule, mesureDuGain, metresDits, paroleDeLaDescente, sensDuTrajet, suiviVehicule, trajetConseille, valeursDeLArret,
} from '../src/logique/vehicule-conseille.js';

const ville = (scene, niveau) => parcours.find((p) => p.d.scene.id === scene && p.niveau === niveau && !p.equipe).d;
const [, N2] = NIVEAUX;
const nantes = ville('nantes', N2);
const tram = lireVehicule(nantes.plan, { niveau: N2 });
const arret = (v, id) => v.embarcaderes.find((e) => e.id === id);
const insecables = (t) => t.replaceAll('\u00a0', ' ');
/** Ce que Lou dit en deux bulles, tournures `n` ; `metres` : mesurés, ou null. */
function dit(o, { cote = 'à droite', metres = null, n = 0 } = {}) {
    const phrases = tireur(() => n);
    return [paroleDeLObjectif(o), paroleDeLaDescente(o, metres)].map(({ situation, valeurs }) => insecables(phrases.dire(situation, { ...valeurs, cote })));
}

/** Objectif vers la mission de `pnj`, les précédentes réussies. */
function vers(d, mission) {
    const p = partie(d, { niveau: N2 });
    p.suivi = { reussies: d.missions.slice(0, d.missions.findIndex((m) => m.id === mission)).map((m) => ({ id: m.id, i: 0, e: [], x: 0 })), enCours: null };
    const o = p.objectif();
    assert.equal(o.mission.id, mission);
    return { o, p };
}
const propose = (o, position, plus = {}) => suiviVehicule().pas({ objectif: o, position, vehicule: tram, ...plus });

test('cas du porteur : Nantes, fin du niveau 1, Les Salorges : le tramway, sa direction, où descendre et les mètres en moins', () => {
    const { o, p } = vers(nantes, 'boite-de-sardines');
    assert.equal(o.mission.proposerVehicule, undefined, 'aucun réglage');
    const trajet = propose(o, nantes.scene.depart);
    assert.deepEqual([trajet?.depuis.id, trajet?.vers.id], ['place-du-commerce', 'sainte-anne']);
    const v = avecVehicule(o, trajet, tram);
    assert.equal(v.texte, 'Prends le tramway, direction Sainte-Anne');
    assert.equal(insecables(detailDeLObjectif(v, nantes, p.suivi).note), `Descends au bout de la ligne, au 2e arrêt. ${NOTE_VEHICULE}`);
    assert.deepEqual(dit(v, { metres: 1153 }), [
        'Les Salorges, c’est loin ! Prenons le tramway, direction Sainte-Anne. C’est à droite.',
        'On descend au bout de la ligne, au 2e arrêt : 1 100 m de marche en moins !',
    ]);
    assert.match(dit(v)[1], /: environ 1 100 m de marche en moins !$/, 'pas encore mesurés : à vol d’oiseau, « environ »');
});

test('le retour, des Salorges à Anselme : arrêt à 285 m, Lou dit à combien il est', () => {
    const { o } = vers(nantes, 'visages-de-pierre');
    const perrine = nantes.points.find((p) => p.id === nantes.missions.find((m) => m.id === 'boite-de-sardines').pnj);
    const trajet = propose(o, perrine);
    assert.deepEqual([trajet?.depuis.id, trajet?.vers.id], ['sainte-anne', 'place-du-commerce']);
    const v = avecVehicule(o, trajet, tram);
    assert.equal(v.texte, 'Prends le tramway, direction Château');
    assert.deepEqual(dit(v, { metres: 1135, cote: 'devant nous' }), [
        'Île Feydeau, c’est loin ! Prenons le tramway, direction Château. L’arrêt est à 285 m, devant nous.',
        'On descend au 2e arrêt, Place du Commerce : 1 100 m de marche en moins !',
    ]);
    assert.equal(valeursDeLArret(CONSEIL.approche - 1).arret, 'C’est', 'tout près : pas de mètres');
    // En allant à l'arrêt par des rues qui s'en écartent d'abord : le vrai chemin compte, pas le vol d'oiseau
    const suivi = suiviVehicule();
    const passeur = trajet.depuis.passeur;
    const guide = (metres) => ({ etat: 'chemin', but: { x: passeur.x, z: passeur.z }, metres });
    const pas = (position, g) => suivi.pas({ objectif: o, position, vehicule: tram, guide: g });
    const ecarte = { x: perrine.x + (perrine.x - passeur.x) * 0.3, z: perrine.z + (perrine.z - passeur.z) * 0.3 };
    assert.ok(pas(perrine, null) && pas(perrine, guide(400)));
    assert.ok(pas(ecarte, guide(320)), 'il suit la flèche');
    assert.equal(pas(ecarte, guide(320 + CONSEIL.ecart + 1)), null, 'il lui tourne le dos : il marche');
});

test('refus en marchant, puis à la descente : tout mène au vrai but, et le tramway n’est plus proposé pour cet objectif', () => {
    const { o } = vers(nantes, 'boite-de-sardines');
    const suivi = suiviVehicule();
    const pas = (position, plus) => suivi.pas({ objectif: o, position, vehicule: tram, ...plus });
    const { depart } = nantes.scene;
    assert.ok(pas(depart));
    const loin = { x: depart.x - 40, z: depart.z + 45 };
    assert.equal(pas(loin), null);
    assert.equal(pas(depart), null);
    const autre = suiviVehicule();
    assert.ok(autre.pas({ objectif: o, position: depart, vehicule: tram }));
    assert.equal(autre.pas({ objectif: o, position: depart, vehicule: tram, libre: false }), null, 'à bord');
    assert.equal(autre.pas({ objectif: o, position: arret(tram, 'sainte-anne').arrivee, vehicule: tram, guide: null }), null, 'descendu : à pied');
    assert.equal(avecVehicule(o, null, tram).cible, o.cible);
});

test('direction et nombre d’arrêts : dans les deux sens, sur la ligne desservie au niveau joué, comme le trajet les montre', () => {
    for (const [scene, plan] of Object.entries(SCENES)) for (const niveau of [...NIVEAUX, 'troisieme']) {
        const ligne = lireVehicule(plan, { niveau });
        if (!ligne) continue;
        const arrets = ligne.embarcaderes;
        for (const depuis of arrets) for (const la of arrets) {
            if (la === depuis) continue;
            const sens = sensDuTrajet(ligne, { depuis, vers: la });
            if (arrets.length < 3) {
                assert.equal(sens, null, `${scene}, ${niveau} : deux arrêts, ni direction ni nombre`);
                continue;
            }
            const vers1 = la.s > depuis.s;
            assert.equal(sens.direction, (vers1 ? arrets.at(-1) : arrets[0]).nom);
            assert.equal(sens.auBout, la === (vers1 ? arrets.at(-1) : arrets[0]));
            // Le trajet propose de descendre à chacun des arrêts d'avant, le premier d'abord, puis à celui-là
            const tr = traversee(ligne, depuis.id, la.id);
            const avant = arrets.filter((e) => (e.s - depuis.s) * tr.course.sens > 0 && (la.s - e.s) * tr.course.sens > 0).sort((a, b) => (a.s - b.s) * tr.course.sens);
            assert.equal(sens.nombre, avant.length + 1, `${scene} ${depuis.id} > ${la.id}`);
            if (!ligne.dureeMax) assert.equal(raccourci(ligne, tr, 0)?.arrivee.id, avant[0]?.id, `${scene} ${depuis.id} > ${la.id}`);
        }
    }
    const [sainteAnne, fosse, commerce, , chateau] = tram.embarcaderes;
    const ou = (depuis, la) => insecables(paroleDeLaDescente(avecVehicule(vers(nantes, 'boite-de-sardines').o, { depuis, vers: la, gain: 700, pied: 10 }, tram), 700).valeurs.descente);
    assert.equal(ou(commerce, fosse), 'au prochain arrêt, Quai de la Fosse');
    assert.equal(ou(fosse, sainteAnne), 'au bout de la ligne, au prochain arrêt');
    assert.equal(ou(sainteAnne, chateau), 'au bout de la ligne, au 4e arrêt');
});

test('ferry-boat de Marseille : le vrai chemin fait le tour du port ; ni direction ni nombre d’arrêts', () => {
    const d = ville('marseille', NIVEAUX[0]);
    const ferry = lireVehicule(d.plan, { niveau: NIVEAUX[0] });
    const mission = d.missions.find((m) => m.id === 'passeur-de-1880-decouverte');
    const cible = d.points.find((p) => p.id === mission.etapes[1].point);
    const o = { type: 'voir', cle: 'jarres', mission, rang: 1, cible, action: 'Examine les jarres', texte: 'Examine les jarres' };
    const position = arret(ferry, 'hotel-de-ville').arrivee;
    const suivi = suiviVehicule();
    const pas = (guide, maintenant) => suivi.pas({ objectif: o, position, vehicule: ferry, guide, maintenant });
    assert.equal(pas(null, 0), null, 'à vol d’oiseau, on gagne trop peu');
    assert.equal(suivi.attend, true, 'le chemin se calcule : Lou attend de savoir');
    const trajet = pas({ etat: 'chemin', but: { x: cible.x, z: cible.z }, metres: 558 }, 300);
    assert.equal(trajet?.vers.id, 'place-aux-huiles');
    assert.equal(suivi.attend, false);
    const v = avecVehicule(o, trajet, ferry);
    assert.equal(v.texte, 'Prends le ferry-boat jusqu’à la place aux Huiles');
    assert.deepEqual(dit(v, { metres: 539 }), ['C’est loin à pied ! Prenons le ferry-boat jusqu’à la place aux Huiles. C’est à droite.', 'On marchera 500 m de moins !']);
    assert.equal(detailDeLObjectif(v, d, { reussies: [], enCours: null }).note, NOTE_VEHICULE);
    // Le calcul s'éternise, ou il n'y a pas de chemin : elle n'attend plus
    const lent = suiviVehicule();
    lent.pas({ objectif: o, position, vehicule: ferry, guide: null, maintenant: 0 });
    lent.pas({ objectif: o, position, vehicule: ferry, guide: null, maintenant: CONSEIL.patience + 1 });
    assert.equal(lent.attend, false);
});

test('seuils : 500 m tout seul, 200 m avec le réglage de la mission ; arrêt lointain seulement pour un grand gain ; arrêt fermé : jamais', () => {
    const { depart } = nantes.scene;
    const base = vers(nantes, 'boite-de-sardines').o;
    const ici = arret(tram, 'place-du-commerce').passeur;
    const la = arret(tram, 'quai-de-la-fosse').arrivee;
    /** But dans l'axe, à `reste` m après l'arrêt d'arrivée. */
    const but = (reste) => {
        const l = distance(ici, la);
        return { x: la.x + ((la.x - ici.x) / l) * reste, z: la.z + ((la.z - ici.z) * reste) / l };
    };
    const essai = (plus, position = depart) => propose({ ...base, ...plus }, position);
    const total = distance(ici, la);
    // À l'arrêt d'en face, on gagne tout ; en retrait de lui, d'autant moins
    const devant = { x: la.x + (ici.x - la.x) * 0.5, z: la.z + (ici.z - la.z) * 0.5 };
    assert.ok(total > 800 && total * 0.5 < CONSEIL.gainSeul);
    assert.ok(essai({ cible: but(0) }));
    assert.equal(essai({ cible: devant }), null, 'moins de 500 m, sans réglage');
    const peu = { x: la.x + (ici.x - la.x) * 0.3, z: la.z + (ici.z - la.z) * 0.3 };
    assert.equal(essai({ cible: peu }), null);
    assert.ok(essai({ cible: peu, mission: { ...base.mission, proposerVehicule: true } }), 'dès 200 m avec le réglage');
    assert.equal(essai({ cible: { x: ici.x + 100, z: ici.z } }), null, 'but tout près');
    assert.equal(essai({ mission: undefined }), null, 'monument : hors mission');
    // Une longue marche jusqu'à l'arrêt doit rapporter au moins deux fois plus
    const { cible } = vers(nantes, 'visages-de-pierre').o;
    const recule = (m) => ({ x: ici.x, z: ici.z + m });
    for (const m of [130, 250, 400, 600]) {
        const t = trajetConseille({ position: recule(m), cible: base.cible, vehicule: tram, gain: CONSEIL.gainSeul });
        if (t && t.pied > CONSEIL.approche) assert.ok(t.gain >= CONSEIL.loin * t.pied, `${m} m`);
    }
    assert.ok(cible);
    const q = [{ id: 'x', nom: 'Ailleurs', zone: { minX: -1500, maxX: -1100, minZ: 700, maxZ: 1400 } }];
    const reel = lireQuartiers(nantes.plan);
    const ferme = (reel.length ? reel : q).map((x) => ({ id: x.id }));
    assert.equal(propose(base, depart, { quartiers: reel, fermes: ferme }), null);
});

test('au conducteur, l’arrêt conseillé pour l’objectif est signalé, même à un autre arrêt ou en marchant', () => {
    const { o } = vers(nantes, 'boite-de-sardines');
    const la = (depuis, objectif = o) => arretConseille({ depuis, objectif, vehicule: tram });
    assert.deepEqual(la('place-du-commerce'), { id: 'sainte-anne', texte: 'Pour Les Salorges' });
    assert.deepEqual(la('chateau'), { id: 'sainte-anne', texte: 'Pour Les Salorges' });
    assert.equal(la('sainte-anne'), null, 'on y est déjà');
    assert.equal(la('place-du-commerce', { ...o, cible: null }), null);
    assert.equal(la('place-du-commerce', { ...o, lieu: undefined }).texte, 'Pour Perrine');
    const ecran = readFileSync(new URL('../src/ecrans/interactions.js', import.meta.url), 'utf8');
    assert.match(ecran, /wt-ligne__pour/);
});

test('mètres mesurés sur le vrai chemin, un peu à chaque image, et arrondis vers le bas', (t) => {
    assert.deepEqual([1153, 1099, 540, 499, 130, 20].map((m) => insecables(metresDits(m))), ['1 100 m', '1 000 m', '500 m', '450 m', '100 m', '50 m']);
    const terrains = terrainsDe(nantes.plan);
    if (!terrains) return t.skip('terrains absents (voir tests/terrains.test.js)');
    // Personnages et passeurs compris, comme dans le jeu : on ne s'approche pas d'eux à moins de 2 m
    const gens = obstaclesDesPoints([...nantes.points, ...pointsDuFerry(tram)]);
    assert.ok(gens.length > 5);
    const contexte = { obstacles: obstaclesDeLaVille({ ...nantes.plan, obstacles: [...nantes.plan.obstacles, ...gens] }, terrains)([]), limites: nantes.plan.limites };
    const { o } = vers(nantes, 'boite-de-sardines');
    const mesure = mesureDuGain(propose(o, nantes.scene.depart), o.cible);
    assert.equal(mesure.metres, null);
    let images = 0;
    while (mesure.metres === null && images < 5000) {
        mesure.pas(contexte);
        images += 1;
    }
    assert.ok(images > 1, 'jamais d’un coup');
    assert.ok(mesure.metres > 1100 && mesure.metres < 1200, `${mesure.metres} m`);
    return undefined;
});

test('toutes les villes : où le véhicule est proposé, sur les vrais chemins ; phrases courtes, sans trou', () => {
    const vus = {};
    for (const { d, niveau, equipe, nom } of parcours) {
        const terrains = terrainsDe(d.plan);
        const vehicule = lireVehicule(d.plan, { niveau });
        if (equipe || !vehicule || (d.plan.quartiers && !terrains)) continue;
        const sol = obstaclesDeLaVille(d.plan, terrains);
        const metres = (de, cible, fermes) => {
            const etapes = chemin(de, cible, { obstacles: sol(fermes), limites: d.plan.limites, portee: 1.5 });
            return etapes && [de, ...etapes, cible].reduce((n, p, i, t) => n + (i ? distance(t[i - 1], p) : 0), 0);
        };
        for (const { objectif: o, vehicule: oui } of trajetsDe({ d, niveau, metres })) {
            if (!oui) continue;
            (vus[`${d.scene.id} ${niveau}`] ??= []).push(o.cle.split('|vehicule|')[0]);
            assert.ok(o.texte.length <= LIGNE_MAX, `${nom} : ${o.texte}`);
            for (const n of [0, 0.6, 0.99]) for (const bulle of dit(o, { cote: 'derrière nous', n })) {
                assert.ok(bulle.length <= 115, `${bulle.length} : ${bulle}`);
                assert.doesNotMatch(bulle, /[{}]|undefined|null| {2}|\bça\b/);
            }
        }
    }
    if (!Object.keys(vus).length) return;
    assert.deepEqual(vus, {
        'marseille decouverte': ['passeur-de-1880-decouverte|1'],
        'bordeaux decouverte': vus['bordeaux decouverte'],
        'nantes explorateur': ['offre|boite-de-sardines', 'offre|visages-de-pierre'],
        // Au Champ-de-Mars, les monuments restants sont sur une autre rive : le bateau, seul chemin (#759)
        'paris troisieme': ['offre|ville-brulee', 'offre|tour-introuvable', 'monument|8'],
    });
    assert.ok(vus['bordeaux decouverte'].every((c) => /premier-tramway-decouverte/.test(c)), 'Bordeaux : la mission déjà réglée, rien de plus');
});

test('la seconde bulle parle de l’objectif : elle disparaît avec lui ; chaque situation a ses phrases', () => {
    for (const s of ['objectifDescente', 'objectifGain']) {
        assert.ok(parleDeLObjectif(s));
        assert.ok(REPLIQUES[s].length);
    }
    // Aucun nom de ville dans le moteur
    const code = readFileSync(new URL('../src/logique/vehicule-conseille.js', import.meta.url), 'utf8');
    for (const c of configs) for (const { scene } of c.destinations) assert.ok(!code.toLowerCase().includes(scene.toLowerCase()), scene);
});
