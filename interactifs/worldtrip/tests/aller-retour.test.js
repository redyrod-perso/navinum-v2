/* Voyage aller et retour à un seul arrêt (#866, src/logique/aller-retour.js), seul et à plusieurs (ferry.js). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { DUREE_ALLER_RETOUR, DUREE_ALLER_RETOUR_MAX, DUREE_ALLER_RETOUR_MIN, dansLeNoir, lireAllerRetour, verrouDuVehicule } from '../src/logique/aller-retour.js';
import {
    ATTENTE_DEPART, accelerer, attenteAuPasseur, destinationDe, embarquerCommun, finDeTraversee, lireFerryCommun, lireVehicule, partirCommun, passerCommun,
    phaseFerry, pointsDuFerry, positionBateau, texteDuTrajet, texteRefus, trajetCommun, traversee, traverseePermise, vueFerry,
} from '../src/logique/ferry.js';
import { raccourci, repliqueABord } from '../src/logique/ligne.js';
import { lieuxDeLaCarte, traitDeLigne } from '../src/logique/carte.js';
import { planDuNiveau } from '../src/logique/niveaux.js';
import { suiviVehicule, trajetConseille } from '../src/logique/vehicule-conseille.js';

const arret = (id, x = 10) => ({ id, nom: `Rue ${id}`, passeur: { x, z: 5, angle: 1 }, arrivee: { x: x + 2, z: 8, angle: 2 } });
const VEHICULE = {
    nom: 'La nacelle', passeur: 'L’employé', bout: 'la colline', duree: 20, apres: 'm2', son: 'cable', arrets: [arret('basse')],
    desserte: { court: [] }, lou: ['Un', 'Deux', { texte: 'Déjà ?', retour: true }, 3, { texte: '' }],
};
const PLAN = { vehicule: VEHICULE, lieux: [], depart: { x: 0, z: 0 } };
const avec = (v) => lireAllerRetour({ vehicule: { ...VEHICULE, ...v } });
const ferry = lireVehicule(PLAN);

test('plan : un seul arrêt et un bout ; sinon ce n’est pas un aller-retour, et une ligne reste une ligne', () => {
    assert.equal(ferry.allerRetour, true);
    assert.equal(ferry.forme, null, 'rien à dessiner');
    assert.equal(avec({ bout: '' }), null);
    assert.equal(avec({ arrets: [] }), null);
    assert.equal(avec({ arrets: [arret('a'), arret('b', 90)] }), null);
    assert.equal(avec({ arrets: null }), null);
    assert.equal(lireVehicule({ vehicule: { ...VEHICULE, bout: undefined } }), null, 'un seul arrêt sans bout : rien, comme avant');
    const ligne = lireVehicule({ vehicule: { ...VEHICULE, trace: [[0, 5], [200, 5]], arrets: [arret('a'), arret('b', 90)] } });
    assert.ok(ligne.trace && !ligne.allerRetour);
    for (const ville of ['bordeaux', 'nantes', 'paris', 'marseille']) {
        const plan = JSON.parse(readFileSync(new URL(`../src/scenes/${ville}/plan.json`, import.meta.url)));
        assert.equal(lireAllerRetour(plan), null, ville);
        assert.ok(lireVehicule(plan), ville);
    }
});

test('réglages : desserte du niveau, durée bornée, son connu seulement', () => {
    assert.equal(lireVehicule(PLAN, { niveau: 'court' }), null);
    assert.ok(lireVehicule(PLAN, { niveau: 'long' }));
    assert.equal(avec({ duree: undefined }).duree, DUREE_ALLER_RETOUR);
    assert.equal(avec({ duree: 1 }).duree, DUREE_ALLER_RETOUR_MIN);
    assert.equal(avec({ duree: 900 }).duree, DUREE_ALLER_RETOUR_MAX);
    assert.equal(avec({ son: 'autre' }).son, null);
    assert.ok(planDuNiveau(PLAN, 'long').vehicule.arrets.length === 1);
});

test('voyage : on revient d’où l’on part, sans rien qui bouge ; passer arrête tout de suite, rien à raccourcir', () => {
    const tr = traversee(ferry, 'basse');
    assert.equal(tr.depart, tr.arrivee);
    for (const s of [0, 7, 19]) assert.deepEqual([positionBateau(tr, s).x, positionBateau(tr, s).fini], [10, false]);
    assert.equal(positionBateau(tr, 20).fini, true);
    assert.deepEqual(finDeTraversee(tr).lieu, { x: 12, z: 8, angle: 2 });
    assert.equal(accelerer(tr, 3), null);
    assert.equal(raccourci(ferry, tr, 3), null);
    assert.equal(destinationDe(ferry, 'basse', 'ailleurs'), null);
    assert.equal(destinationDe(ferry, 'inconnu'), null);
    assert.equal(traverseePermise(ferry, 'basse', { quartiers: [] }).permis, true);
});

test('barre : le bout à l’aller, l’arrêt au retour', () => {
    const [vers] = ferry.embarcaderes;
    assert.equal(texteDuTrajet(ferry, vers, { secondes: 3, reste: 17 }), 'Vers la colline · 17\u00a0s');
    assert.equal(texteDuTrajet(ferry, vers, { secondes: 10, reste: 10 }), 'Retour : Rue basse · 10\u00a0s');
});

test('noir : seulement en route, et la parole au milieu de l’aller ; jamais pour un autre véhicule', () => {
    const tr = traversee(ferry, 'basse');
    assert.deepEqual(dansLeNoir(tr, null), { noir: false, parole: false });
    assert.deepEqual(dansLeNoir(tr, -2), { noir: false, parole: false }, 'on attend le départ à plusieurs');
    assert.deepEqual(dansLeNoir(tr, 0), { noir: true, parole: false });
    assert.deepEqual(dansLeNoir(tr, 5), { noir: true, parole: true });
    assert.deepEqual(dansLeNoir({ duree: 20 }, 5), { noir: false, parole: false });
    assert.deepEqual(dansLeNoir(null, 5), { noir: false, parole: false });
});

test('compagnon : la première phrase d’abord, celle du retour jamais en route', () => {
    assert.equal(repliqueABord(ferry, { longueur: 0 }), 'Un');
    for (const h of [0, 0.5, 0.99]) assert.equal(repliqueABord(ferry, { longueur: 0, deja: ['Un'], hasard: () => h }), 'Deux');
    assert.deepEqual(ferry.louRetour, ['Déjà ?']);
});

test('ouvert après sa mission ; une mission absente du niveau ne ferme rien', () => {
    const missions = [{ id: 'm1', titre: 'Une' }, { id: 'm2', titre: 'Deux' }];
    assert.deepEqual(verrouDuVehicule(ferry, { missions, reussies: ['m1'] }), { id: 'm2', titre: 'Deux' });
    assert.equal(verrouDuVehicule(ferry, { missions, reussies: ['m2'] }), null);
    assert.equal(verrouDuVehicule(ferry, { missions: [] }), null);
    assert.equal(verrouDuVehicule(null), null);
});

test('carte et personnage : un point, sans trait ; Lou ne le conseille jamais pour aller quelque part', () => {
    assert.deepEqual(lieuxDeLaCarte(PLAN, ferry).map(({ id, nom, type }) => [id, nom, type]), [['arret:basse', 'La nacelle', 'arret']]);
    assert.deepEqual(traitDeLigne(ferry), []);
    const [p] = pointsDuFerry(ferry);
    assert.deepEqual([p.libelle, p.verbe, p.vers], ['L’employé de la nacelle', 'Monter', 'basse']);
    const but = { position: { x: 10, z: 5 }, cible: { x: 900, z: 0 }, vehicule: ferry };
    assert.equal(trajetConseille(but), null);
    assert.equal(suiviVehicule().pas({ objectif: { type: 'offre', cible: but.cible, cle: 'a' }, position: but.position, vehicule: ferry, libre: true, maintenant: 0 }), null);
});

test('à plusieurs : lancer, rejoindre, partir, et le retard d’une page rechargée ; passer ramène tout le monde à la fois', () => {
    const T = 1_000_000;
    const c = { ferry, destination: 0 };
    let b = embarquerCommun(null, { ...c, depuis: 'basse', vers: 'basse', moi: 'Léa', maintenant: T });
    b = embarquerCommun(b, { ...c, depuis: 'basse', moi: 'Tom', maintenant: T + 1000 });
    let fc = lireFerryCommun(b, ferry, 0);
    assert.deepEqual([fc.passagers, fc.vers, fc.fin - fc.depart], [['Léa', 'Tom'], 'basse', 20000]);
    const vue = (moi, maintenant) => vueFerry(fc, { ferry, moi, maintenant, position: { x: 11, z: 5 } });
    assert.equal(vue('Tom', T + 2000).texte, `Départ dans ${ATTENTE_DEPART - 2}\u00a0s vers la colline · 2 à bord`);
    assert.match(vue('Zoé', T + 2000).texte, /^Léa part en nacelle vers la colline dans 6 s$/);
    assert.match(attenteAuPasseur(fc, { ferry, depuis: 'basse', moi: 'Zoé', maintenant: T + 2000 }), /La voiture de Léa attend au départ/);
    b = partirCommun(b, { ...c, moi: 'Léa', maintenant: T + 3000 });
    fc = lireFerryCommun(JSON.parse(JSON.stringify(b)), ferry, 0); // relu après un rechargement
    assert.equal(phaseFerry(fc, T + 15000), 'route');
    assert.equal(vue('Tom', T + 15000).texte, 'Retour : Rue basse · 8\u00a0s');
    assert.equal(vue('Tom', T + 15000).action, null, 'seul le lanceur passe');
    assert.equal(trajetCommun(ferry, fc).noir, true);
    fc = lireFerryCommun(passerCommun(b, { ...c, moi: 'Léa', maintenant: T + 15000 }), ferry, 0);
    assert.equal(phaseFerry(fc, T + 15000), 'fini');
});

test('refus accordé au nom du véhicule', () => {
    assert.equal(texteRefus(ferry, 'parti'), 'Trop tard : la nacelle est déjà partie. Attends son retour.');
    assert.equal(texteRefus(ferry, 'complet'), 'Pas de place : la nacelle est complète.');
    assert.match(texteRefus({ ...ferry, nom: 'Le ballon' }, 'complet'), /est complet\.$/);
});

test('son demandé par un plan : il est dans le build', () => {
    const sons = readFileSync(new URL('../src/affichage/sons.js', import.meta.url), 'utf8');
    assert.match(sons, /cable: new URL\('\.\.\/sons\/cable\.mp3'/);
    assert.ok(existsSync(new URL('../src/sons/cable.mp3', import.meta.url)));
});
