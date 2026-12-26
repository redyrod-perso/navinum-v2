/*
 * Ferry-boat à plusieurs (#527) : un seul bateau pour l'équipe dans l'état partagé (lancer, rejoindre, partir, passer
 * pour tous), places à bord distinctes, arrivée de chacun en face, et arrivée après « Passer » seul.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    ATTENTE_DEPART, DUREE_PASSAGE, PASSAGERS_MAX, PLACES, PORTEE_INVITATION, aBord, choixEmbarquement, embarquerCommun, finDeTraversee,
    lireFerry, lireFerryCommun, partirCommun, passerCommun, phaseFerry, placeABord, positionBateau, traversee, vueFerry,
} from '../src/logique/ferry.js';
import { departDuRang, RienAEcrire } from '../src/logique/equipe.js';
import { distance } from '../src/logique/proximite.js';

const plan = JSON.parse(readFileSync(new URL('../src/scenes/marseille/plan.json', import.meta.url)));
const ferry = lireFerry(plan);
const [nord, sud] = ferry.embarcaderes;
const T0 = 1_000_000;
const D = 0; // destination jouée

/** L'état partagé après une suite d'écritures (chacune reçoit l'état d'avant, comme etatPartage.modifier()). */
const ecrire = (brut, fn, options) => fn(brut, { ferry, destination: D, ...options });

test('le premier qui monte lance le bateau : départ dans quelques secondes, lui seul à bord', () => {
    const b = ecrire({ destination: 0, avatars: {} }, embarquerCommun, { depuis: nord.id, moi: 'Léa', maintenant: T0 });
    const fc = lireFerryCommun(b, ferry, D);
    assert.deepEqual(fc.passagers, ['Léa']);
    assert.equal(fc.par, 'Léa');
    assert.equal(fc.depart, T0 + ATTENTE_DEPART * 1000);
    assert.equal(fc.fin - fc.depart, ferry.duree * 1000);
    assert.deepEqual(b.avatars, {}, 'le reste de l’état partagé est gardé');
    assert.equal(phaseFerry(fc, T0 + 1000), 'quai');
});

test('à deux : le second rejoint le même bateau, les deux passagers sont dans l’état partagé', () => {
    let b = ecrire(null, embarquerCommun, { depuis: nord.id, moi: 'Léa', maintenant: T0 });
    b = ecrire(b, embarquerCommun, { depuis: nord.id, moi: 'Tom', maintenant: T0 + 3000 });
    const fc = lireFerryCommun(b, ferry, D);
    assert.deepEqual(fc.passagers, ['Léa', 'Tom']);
    assert.equal(fc.depart, T0 + ATTENTE_DEPART * 1000, 'le départ ne bouge pas quand un passager monte');
    // Chacun a sa place, distincte, sur le même bateau
    const pos = positionBateau(traversee(ferry, nord.id), 10);
    const [a, c] = [0, 1].map((i) => aBord(pos, placeABord(fc.passagers.indexOf(['Léa', 'Tom'][i]))));
    assert.ok(distance(a, c) > 1, 'deux passagers ne sont pas à la même place');
    assert.ok(distance(a, pos) < 6 && distance(c, pos) < 6, 'tous deux sur le bateau');
    // Monter deux fois : rien à écrire
    assert.throws(() => ecrire(b, embarquerCommun, { depuis: nord.id, moi: 'Tom', maintenant: T0 + 4000 }), RienAEcrire);
});

test('bateau parti, ou qui attend en face : on ne monte pas ; fini : on en relance un', () => {
    const b = ecrire(null, embarquerCommun, { depuis: nord.id, moi: 'Léa', maintenant: T0 });
    const fc = lireFerryCommun(b, ferry, D);
    assert.equal(choixEmbarquement(fc, { depuis: nord.id, moi: 'Tom', maintenant: fc.depart + 1 }), 'parti');
    assert.equal(choixEmbarquement(fc, { depuis: sud.id, moi: 'Tom', maintenant: T0 + 1000 }), 'parti');
    assert.throws(() => ecrire(b, embarquerCommun, { depuis: nord.id, moi: 'Tom', maintenant: fc.depart + 1 }), RienAEcrire);
    const apres = ecrire(b, embarquerCommun, { depuis: sud.id, moi: 'Tom', maintenant: fc.fin + 1 });
    assert.deepEqual(lireFerryCommun(apres, ferry, D).passagers, ['Tom']);
    assert.equal(lireFerryCommun(apres, ferry, D).depuis, sud.id);
});

test('bateau complet au-delà des places', () => {
    let b = null;
    for (let i = 0; i < PASSAGERS_MAX; i++) b = ecrire(b, embarquerCommun, { depuis: nord.id, moi: `J${i}`, maintenant: T0 + i });
    const fc = lireFerryCommun(b, ferry, D);
    assert.equal(fc.passagers.length, PASSAGERS_MAX);
    assert.equal(choixEmbarquement(fc, { depuis: nord.id, moi: 'Zoé', maintenant: T0 + 10 }), 'complet');
    assert.equal(new Set(PLACES.map((p) => `${p.cote},${p.avant}`)).size, PLACES.length, 'places toutes distinctes');
});

test('« Partir » : le lanceur seul fait partir le bateau sans attendre, la durée de traversée est gardée', () => {
    let b = ecrire(null, embarquerCommun, { depuis: nord.id, moi: 'Léa', maintenant: T0 });
    b = ecrire(b, embarquerCommun, { depuis: nord.id, moi: 'Tom', maintenant: T0 + 1000 });
    assert.throws(() => ecrire(b, partirCommun, { moi: 'Tom', maintenant: T0 + 2000 }), RienAEcrire);
    b = ecrire(b, partirCommun, { moi: 'Léa', maintenant: T0 + 2000 });
    const fc = lireFerryCommun(b, ferry, D);
    assert.equal(fc.depart, T0 + 2000);
    assert.equal(fc.fin, T0 + 2000 + ferry.duree * 1000);
    assert.equal(phaseFerry(fc, T0 + 2001), 'route');
});

test('« Passer » par le lanceur : tout le bateau arrive ; un passager seul ne passe pas pour les autres', () => {
    let b = ecrire(null, embarquerCommun, { depuis: nord.id, moi: 'Léa', maintenant: T0 });
    b = ecrire(b, embarquerCommun, { depuis: nord.id, moi: 'Tom', maintenant: T0 + 1000 });
    const route = T0 + ATTENTE_DEPART * 1000 + 5000;
    assert.throws(() => ecrire(b, passerCommun, { moi: 'Tom', maintenant: route }), RienAEcrire);
    b = ecrire(b, passerCommun, { moi: 'Léa', maintenant: route });
    assert.equal(phaseFerry(lireFerryCommun(b, ferry, D), route + DUREE_PASSAGE * 1000), 'fini');
});

test('arrivée de chacun : en face, à côté du point d’arrivée, pas au même endroit', () => {
    const { lieu, bateau } = finDeTraversee(traversee(ferry, nord.id));
    assert.deepEqual(bateau, sud.bateau);
    const poses = [0, 1, 2].map((rang) => departDuRang(lieu, rang, [], plan.limites));
    for (const p of poses) assert.ok(distance(p, sud.arrivee) < 4, 'posé sur le quai d’arrivée');
    assert.ok(distance(poses[0], poses[1]) > 0.5 && distance(poses[1], poses[2]) > 0.5);
});

test('« Passer » seul : le passager est posé sur l’embarcadère d’en face, ni au départ ni au départ de la scène', () => {
    for (const depuis of [nord, sud]) {
        const tr = traversee(ferry, depuis.id);
        const { lieu } = finDeTraversee(tr);
        const enFace = depuis === nord ? sud : nord;
        assert.deepEqual({ x: lieu.x, z: lieu.z }, { x: enFace.arrivee.x, z: enFace.arrivee.z });
        assert.ok(distance(lieu, depuis.arrivee) > 100);
        assert.ok(distance(lieu, plan.depart) > 100);
    }
});

test('état partagé abîmé, d’une autre destination ou d’un embarcadère inconnu : ignoré', () => {
    const b = ecrire(null, embarquerCommun, { depuis: nord.id, moi: 'Léa', maintenant: T0 });
    assert.equal(lireFerryCommun(b, ferry, 1), null);
    assert.equal(lireFerryCommun({ ferry: { ...b.ferry, depuis: 'ailleurs' } }, ferry, D), null);
    assert.equal(lireFerryCommun({ ferry: { ...b.ferry, depart: 'x' } }, ferry, D), null);
    assert.equal(lireFerryCommun({ ferry: { ...b.ferry, fin: b.ferry.depart - 1 } }, ferry, D), null);
    assert.equal(lireFerryCommun({ ferry: { ...b.ferry, par: '' } }, ferry, D), null);
    assert.deepEqual(lireFerryCommun({ ferry: { ...b.ferry, passagers: ['Tom', 3, 'Tom'] } }, ferry, D).passagers, ['Léa', 'Tom']);
});

test('panneau : départ puis route pour les passagers, boutons au lanceur seul, invitation près du passeur', () => {
    let b = ecrire(null, embarquerCommun, { depuis: nord.id, moi: 'Léa', maintenant: T0 });
    b = ecrire(b, embarquerCommun, { depuis: nord.id, moi: 'Tom', maintenant: T0 + 1000 });
    const fc = lireFerryCommun(b, ferry, D);
    const quai = T0 + 2000;
    const lea = vueFerry(fc, { ferry, moi: 'Léa', maintenant: quai });
    assert.equal(lea.action, 'partir');
    assert.match(lea.texte, /^Départ dans 6\s?s vers Place aux Huiles · 2 à bord$/);
    assert.equal(vueFerry(fc, { ferry, moi: 'Tom', maintenant: quai }).action, null);
    const route = fc.depart + 1000;
    assert.equal(vueFerry(fc, { ferry, moi: 'Léa', maintenant: route }).action, 'passer');
    const tom = vueFerry(fc, { ferry, moi: 'Tom', maintenant: route });
    assert.match(tom.texte, /^Vers Place aux Huiles · \d+\ss$/);
    assert.equal(tom.action, null, 'seul le lanceur passe');
    // Resté à quai : invité près du passeur pendant l'attente, rien loin de lui ou une fois le bateau parti
    const pres = { x: nord.passeur.x + 2, z: nord.passeur.z };
    const loin = { x: nord.passeur.x + PORTEE_INVITATION + 5, z: nord.passeur.z };
    assert.equal(vueFerry(fc, { ferry, moi: 'Zoé', maintenant: quai, position: pres }).action, 'monter');
    assert.equal(vueFerry(fc, { ferry, moi: 'Zoé', maintenant: quai, position: loin }), null);
    assert.equal(vueFerry(fc, { ferry, moi: 'Zoé', maintenant: route, position: pres }), null);
    assert.equal(vueFerry(fc, { ferry, moi: 'Léa', maintenant: fc.fin }), null);
});
