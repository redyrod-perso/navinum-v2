/*
 * Barre du trajet et « Passer » en accéléré (#676) : barre présente du départ à l'arrivée, reste du trajet parcouru en
 * DUREE_PASSAGE s sur le vrai tracé, second appui, mouvements réduits, à plusieurs ; tous les véhicules de toutes les villes.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import {
    ATTENTE_DEPART, DUREE_PASSAGE, accelerer, barreTraversee, bulleFerry, dureeTrajet, embarquementEnCours, embarquementRefuse,
    embarquerCommun, issueEmbarquement, lireFerryCommun, lireVehicule, passerCommun, phaseFerry, positionBateau, resteTraversee,
    trajetCommun, traversee, vueFerry,
} from '../src/logique/ferry.js';
import { projeterSurTrace, raccourci } from '../src/logique/ligne.js';
import { distance } from '../src/logique/proximite.js';

const dossier = new URL('../src/scenes/', import.meta.url);
const vehicules = readdirSync(dossier).filter((v) => existsSync(new URL(`${v}/plan.json`, dossier)))
    .map((ville) => ({ ville, vehicule: lireVehicule(JSON.parse(readFileSync(new URL(`${ville}/plan.json`, dossier)))) }))
    .filter((v) => v.vehicule);
const T0 = 1_000_000;
const pas = 1 / 60;

test('des véhicules sont bien parcourus : un bateau et une ligne à plusieurs arrêts', () => {
    assert.ok(vehicules.some((v) => !v.vehicule.trace) && vehicules.some((v) => v.vehicule.embarcaderes.length > 2));
});

for (const { ville, vehicule } of vehicules) {
    const trajets = vehicule.embarcaderes.flatMap((a) => vehicule.embarcaderes.filter((b) => b !== a).map((b) => [a, b]));

    test(`${ville} : « Passer » accélère sans saut ni marche arrière, sur le tracé, jusqu'au bon arrêt`, () => {
        for (const [a, b] of trajets) {
            const tr = traversee(vehicule, a.id, b.id);
            for (const depuis of [0, 1, tr.duree / 2, tr.duree - DUREE_PASSAGE - 0.5]) {
                const nom = `${a.id} → ${b.id} à ${depuis.toFixed(1)} s`;
                const vite = accelerer(tr, depuis);
                assert.deepEqual(positionBateau(vite, depuis), positionBateau(tr, depuis), `${nom} : pas de saut`);
                const longueur = Math.max(1, distance(positionBateau(tr, depuis), b.bateau));
                // Avancée sur le tracé (m), et écart au tracé
                const ou = (p) => {
                    if (!tr.course) return { s: distance(p, tr.de), ecart: Math.abs(distance(p, tr.de) + distance(p, tr.a) - tr.longueur) };
                    const { s, ecart } = projeterSurTrace(tr.course.trace, p);
                    return { s: (s - tr.course.de) * tr.course.sens, ecart };
                };
                let fait = 0;
                for (let s = depuis + pas; s < depuis + DUREE_PASSAGE; s += pas) {
                    const p = positionBateau(vite, s);
                    const avant = positionBateau(vite, s - pas);
                    assert.equal(p.fini, false, nom);
                    assert.ok(ou(p).ecart < 1, `${nom} : sur le tracé`);
                    assert.ok(ou(p).s >= ou(avant).s - 0.05, `${nom} : recule`);
                    fait += distance(p, avant);
                }
                const fin = positionBateau(vite, depuis + DUREE_PASSAGE);
                assert.ok(fin.fini && distance(fin, positionBateau(tr, tr.duree)) < 1e-6, `${nom} : au bon arrêt`);
                assert.ok(fait >= longueur * 0.95, `${nom} : tracé parcouru`);
                assert.equal(resteTraversee(vite, depuis), Math.ceil(DUREE_PASSAGE));
            }
        }
    });

    test(`${ville} : à plusieurs, tous accélèrent ensemble et descendent au même arrêt`, () => {
        for (const [a, b] of trajets) {
            const ecrire = (brut, fn, o) => fn(brut, { ferry: vehicule, destination: 0, ...o });
            const lire = (brut) => lireFerryCommun(brut, vehicule, 0);
            let brut = ecrire(null, embarquerCommun, { depuis: a.id, vers: b.id, moi: 'Léa', maintenant: T0 });
            brut = ecrire(brut, embarquerCommun, { depuis: a.id, moi: 'Tom', maintenant: T0 + 100 });
            const avant = lire(brut);
            const appui = avant.depart + 4000;
            const passe = lire(ecrire(brut, passerCommun, { moi: 'Léa', maintenant: appui }));
            assert.equal(phaseFerry(passe, appui + DUREE_PASSAGE * 1000 - 1), 'route');
            assert.equal(phaseFerry(passe, appui + DUREE_PASSAGE * 1000), 'fini');
            const tr = trajetCommun(vehicule, passe);
            assert.deepEqual(tr, accelerer(traversee(vehicule, a.id, b.id), 4), 'le même trajet que seul');
            // Tom perd le réseau avant de recevoir l'accélération : il finit le trajet normal, au même arrêt
            const coupe = trajetCommun(vehicule, avant);
            assert.equal(coupe.arrivee.id, tr.arrivee.id);
            assert.equal(Math.round(dureeTrajet(coupe) * 1000), avant.fin - avant.depart);
            // Second appui du lanceur : arrivée aussitôt
            const presse = lire(ecrire({ ferry: passe }, passerCommun, { moi: 'Léa', maintenant: appui + 500 }));
            assert.equal(phaseFerry(presse, appui + 500), 'fini');
        }
    });
}

const { vehicule: ligne } = vehicules.find((v) => v.vehicule.embarcaderes.length > 2);
const { vehicule: ferry } = vehicules.find((v) => !v.vehicule.trace);
const [premier, , , dernier] = ligne.embarcaderes;

test('second appui, mouvements réduits, presque arrivé : on arrive tout de suite', () => {
    const tr = traversee(ligne, premier.id, dernier.id);
    assert.equal(accelerer(accelerer(tr, 5), 6), null);
    assert.equal(accelerer(tr, 5, { reduit: true }), null);
    assert.equal(accelerer(tr, tr.duree - 1), null);
});

test('« Descendre à » : le trajet raccourci s’accélère jusqu’à cet arrêt ; plus rien à raccourcir ensuite', () => {
    const court = raccourci(ligne, traversee(ligne, premier.id, dernier.id), 3);
    const vite = accelerer(court, 4);
    assert.ok(distance(positionBateau(vite, 4 + DUREE_PASSAGE), court.arrivee.bateau) < 0.5);
    assert.equal(raccourci(ligne, accelerer(traversee(ligne, premier.id, dernier.id), 3), 4), null);
});

test('presque arrivé, à plusieurs : « Passer » arrive aussitôt ; heure d’accélération abîmée : ignorée', () => {
    const [a] = ferry.embarcaderes;
    const brut = embarquerCommun(null, { ferry, depuis: a.id, moi: 'Léa', maintenant: T0, destination: 0 });
    const maintenant = brut.ferry.fin - 1000;
    assert.equal(passerCommun(brut, { ferry, moi: 'Léa', maintenant, destination: 0 }).ferry.fin, maintenant);
    for (const passe of ['x', brut.ferry.depart - 1, brut.ferry.fin + 1]) {
        assert.equal(lireFerryCommun({ ferry: { ...brut.ferry, passe } }, ferry, 0).passe, undefined);
    }
});

test('barre : à bord du départ à l’arrivée ; invitation, refus et échec gardent leur bulle', () => {
    const seul = { texte: 'Vers Place aux Huiles · 18 s', passer: () => {} };
    assert.deepEqual(barreTraversee(seul), { visible: true, aBord: true });
    assert.deepEqual(barreTraversee(null), { visible: false, aBord: false });
    const [a] = ferry.embarcaderes;
    let brut = embarquerCommun(null, { ferry, depuis: a.id, moi: 'Léa', maintenant: T0, destination: 0 });
    brut = embarquerCommun(brut, { ferry, depuis: a.id, moi: 'Tom', maintenant: T0 + 1, destination: 0 });
    const fc = lireFerryCommun(brut, ferry, 0);
    for (let t = T0 + 1; t < fc.fin; t += 500) {
        for (const moi of ['Léa', 'Tom']) {
            const vue = bulleFerry(vueFerry(fc, { ferry, moi, maintenant: t }), { ferry, maintenant: t });
            assert.deepEqual(barreTraversee(vue), { visible: true, aBord: true }, `${moi} à ${t - T0} ms`);
            const quai = t < fc.depart;
            assert.deepEqual([vue.bouton, vue.action], [quai ? 'Partir' : 'Passer', moi === 'Tom' ? null : quai ? 'partir' : 'passer']);
        }
    }
    const pres = { x: a.passeur.x + 2, z: a.passeur.z };
    const maintenant = T0 + ATTENTE_DEPART * 100;
    const autres = [
        bulleFerry(vueFerry(fc, { ferry, moi: 'Zoé', maintenant, position: pres }), { ferry, maintenant }),
        bulleFerry(null, { ferry, embarquement: embarquementEnCours(a.id, maintenant), maintenant }),
        bulleFerry(null, { ferry, embarquement: embarquementRefuse('parti', a.id, maintenant), maintenant }),
        bulleFerry(null, { ferry, embarquement: issueEmbarquement('echec', { choix: 'lancer', depuis: a.id, maintenant }), maintenant }),
    ];
    assert.deepEqual(autres.map((b) => b.role), ['invite', 'embarquement', 'refus', 'echec']);
    for (const b of autres) assert.deepEqual(barreTraversee(b), { visible: true, aBord: false }, b.role);
});
