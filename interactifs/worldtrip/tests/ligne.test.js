/*
 * Ligne à plusieurs arrêts (#555) : plan relu (arrêts, niveau, tracé), voiture sur son tracé sans à-coup, trajet entre
 * deux arrêts quelconques, descente au prochain arrêt, quartiers fermés, un seul véhicule pour l'équipe jusqu'à l'arrêt
 * choisi par le lanceur, textes ; et rien de changé pour un ferry-boat (tests/ferry*.test.js, inchangés).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    ATTENTE_DEPART, CAISSE, GABARITS, PASSAGERS_MAX, PLACES, aBord, assiette, attenteAuPasseur, bulleFerry, 
    capALArrivee, choixEmbarquement, destinationDe, destinationsDepuis, duVehicule, embarquementRefuse, embarquerCommun,
    DUREE_PASSAGE, finDeTraversee, leVehicule, lireFerry, lireFerryCommun, lireVehicule, partirCommun, passerCommun, phaseFerry, placeABord,
    pointsDuFerry, positionBateau, sansArticle, toitDuBateau, traversee, traverseePermise, vueFerry,
} from '../src/logique/ferry.js';
import {
    ECART_ARRET, RAMPE, TRACTIONS, VITESSE_LIGNE, VITESSE_MAX, VITESSE_MIN, lireLigne, lireTrace, pointDuTrace, projeterSurTrace, raccourci, repliqueABord,
} from '../src/logique/ligne.js';
import { pasRonde, premierArret } from '../src/logique/ronde.js';
import { RienAEcrire, rejoindrePermis } from '../src/logique/equipe.js';
import { distance } from '../src/logique/proximite.js';
import { lireQuartiers, quartiersFermes } from '../src/logique/quartiers.js';
import { lireVoyage } from '../src/logique/voyage.js';
import { verbe } from '../src/ecrans/interactions.js';

const PROCHE = 1e-6;
/** Ligne en équerre : 300 m vers l'est, puis 300 m vers le sud ; arrêts à 0, 200, 400 et 600 m. */
const arret = (id, nom, x, z) => ({ id, nom, passeur: { x, z, angle: 1 }, arrivee: { x: x + 1, z: z + 1, angle: 2 } });
const PLAN = {
    vehicule: {
        nom: 'La diligence', passeur: 'Le postillon', histoire: 'Tous les jours.', vitesse: 10,
        trace: [[0, 0], [300, 0], [300, 300]],
        arrets: [arret('gare', 'Gare', 0, 3), arret('halle', 'Halle', 200, 3), arret('port', 'Port', 303, 100), arret('phare', 'Phare', 303, 300)],
        desserte: { facile: ['gare', 'halle'] },
    },
};
const LIGNE = lireLigne(PLAN);
const T0 = 1_000_000;
const D = 0;
const ecrire = (brut, fn, options) => fn(brut, { ferry: LIGNE, destination: D, ...options });

test('ligne : relue du plan, arrêts rangés le long du tracé ; plan abîmé : pas de ligne', () => {
    assert.deepEqual(LIGNE.embarcaderes.map((e) => [e.id, Math.round(e.s)]), [['gare', 0], ['halle', 200], ['port', 400], ['phare', 600]]);
    const melange = lireLigne({ vehicule: { ...PLAN.vehicule, arrets: [...PLAN.vehicule.arrets].reverse() } });
    assert.deepEqual(melange.embarcaderes.map((e) => e.id), ['gare', 'halle', 'port', 'phare']);
    for (const plan of [null, {}, { vehicule: {} }, { vehicule: { ...PLAN.vehicule, trace: [[0, 0]] } }, { vehicule: { ...PLAN.vehicule, trace: [[0, 0], [0, 0]] } },
        { vehicule: { ...PLAN.vehicule, trace: [[0, 0], ['a', 1]] } }, { vehicule: { ...PLAN.vehicule, arrets: null } },
        { vehicule: { ...PLAN.vehicule, arrets: [PLAN.vehicule.arrets[0]] } }]) assert.equal(lireLigne(plan), null);
    // Un arrêt incomplet, en double ou loin des rails est ignoré, les autres restent
    const reste = lireLigne({ vehicule: { ...PLAN.vehicule, arrets: [...PLAN.vehicule.arrets.slice(0, 2), arret('halle', 'Double', 100, 0),
        arret('loin', 'Loin', 100, ECART_ARRET + 1), { id: 'x', nom: 'X', passeur: { x: 50, z: 0 } }] } });
    assert.deepEqual(reste.embarcaderes.map((e) => e.nom), ['Gare', 'Halle']);
    const vitesse = (v) => lireLigne({ vehicule: { ...PLAN.vehicule, vitesse: v } }).vitesse;
    assert.deepEqual([vitesse(undefined), vitesse(0), vitesse(99)], [VITESSE_LIGNE, VITESSE_MIN, VITESSE_MAX]);
});

test('niveau de difficulté : les arrêts desservis viennent des données ; un niveau inconnu les dessert tous', () => {
    assert.deepEqual(lireLigne(PLAN, { niveau: 'facile' }).embarcaderes.map((e) => e.id), ['gare', 'halle']);
    for (const niveau of [null, undefined, 'expert', 'toString']) assert.equal(lireLigne(PLAN, { niveau }).embarcaderes.length, 4, String(niveau));
    const seul = { vehicule: { ...PLAN.vehicule, desserte: { facile: ['gare'] } } };
    assert.equal(lireLigne(seul, { niveau: 'facile' }), null, 'un seul arrêt : pas de ligne à ce niveau');
    const scenes = { s: { id: 's', titre: 'S', depart: { x: 0, z: 0 }, emplacements: [], ...PLAN } };
    const points = (niveau) => lireVoyage({ destinations: [{ scene: 's' }] }, scenes, { parDefaut: 's', niveau })[0].points.map((p) => p.id);
    assert.deepEqual(points('facile'), ['ferry-gare', 'ferry-halle']);
    assert.equal(points(null).length, 4);
});

test('véhicule de la scène : le ferry-boat s’il y en a un, sinon la ligne', () => {
    const quai = (id, z) => ({ id, nom: id, passeur: { x: 0, z }, bateau: { x: 0, z }, arrivee: { x: 0, z } });
    const ferry = { embarcaderes: [quai('a', 0), quai('b', 50)] };
    assert.equal(lireVehicule({ ferry, ...PLAN }).forme, 'bateau');
    assert.equal(lireVehicule(PLAN).forme, 'voiture');
    assert.equal(lireVehicule({}), null);
    assert.equal(lireFerry(PLAN), null);
});

test('tracé : point à une distance, prolongé aux deux bouts, projection', () => {
    const t = lireTrace(PLAN.vehicule.trace);
    assert.equal(t.longueur, 600);
    assert.deepEqual(pointDuTrace(t, 450), { x: 300, z: 150 });
    assert.deepEqual(pointDuTrace(t, -5), { x: -5, z: 0 });
    assert.deepEqual(pointDuTrace(t, 605), { x: 300, z: 305 });
    const p = projeterSurTrace(t, { x: 304, z: 120 });
    assert.ok(Math.abs(p.s - 420) < PROCHE && Math.abs(p.ecart - 4) < PROCHE);
});

test('trajet entre deux arrêts, dans les deux sens : arrivée à l’arrêt, sur les rails, sans saut de position ni de cap', () => {
    for (const [de, a] of [['gare', 'phare'], ['phare', 'gare'], ['halle', 'port'], ['port', 'halle']]) {
        const tr = traversee(LIGNE, de, a);
        const proche = (p, q) => distance(p, q) < PROCHE;
        assert.ok(proche(positionBateau(tr, 0), tr.depart.bateau), `${de} : départ`);
        const fin = positionBateau(tr, tr.duree);
        assert.ok(proche(fin, tr.arrivee.bateau) && fin.fini, `${a} : arrivée`);
        assert.ok(Math.abs(fin.angle - capALArrivee(tr)) < PROCHE && Math.abs(positionBateau(tr, 0).angle - tr.angle) < PROCHE);
        assert.deepEqual(finDeTraversee(tr).lieu, tr.arrivee.arrivee);
        assert.ok(!positionBateau(tr, tr.duree - 0.1).fini);
        let avant = positionBateau(tr, 0);
        const dt = 1 / 30;
        for (let s = dt; s <= tr.duree; s += dt) {
            const b = positionBateau(tr, s);
            assert.ok(distance(b, avant) <= LIGNE.vitesse * dt * 1.01, `saut à ${s.toFixed(1)} s`);
            const cap = Math.abs(Math.atan2(Math.sin(b.angle - avant.angle), Math.cos(b.angle - avant.angle)));
            assert.ok(cap < 0.12, `cap : ${cap.toFixed(2)} rad d'un coup à ${s.toFixed(1)} s`);
            assert.ok(projeterSurTrace(LIGNE.trace, b).ecart < 1.6, 'loin des rails');
            avant = b;
        }
    }
    // Vitesse de croisière au milieu, durée = longueur / vitesse + démarrage et arrêt
    const tr = traversee(LIGNE, 'gare', 'halle');
    assert.ok(Math.abs(tr.duree - (200 / 10 + RAMPE)) < PROCHE);
    assert.ok(Math.abs(distance(positionBateau(tr, 10), positionBateau(tr, 11)) - 10) < PROCHE);
});

test('« Descendre au prochain arrêt » : le premier où l’on peut encore freiner ; la voiture ne saute pas', () => {
    const tr = traversee(LIGNE, 'gare', 'phare');
    assert.equal(raccourci(LIGNE, tr, 0).arrivee.id, 'halle');
    for (const t of [0, 8, 14, 19.9]) {
        const court = raccourci(LIGNE, tr, t);
        assert.equal(court.arrivee.id, 'halle', `${t} s`);
        assert.ok(distance(positionBateau(court, t), positionBateau(tr, t)) < PROCHE, `saut à ${t} s`);
    }
    assert.equal(raccourci(LIGNE, tr, 20.1).arrivee.id, 'port', 'trop tard pour la halle : le suivant');
    assert.equal(raccourci(LIGNE, tr, 40.1), null, 'plus d’arrêt avant le terminus');
    assert.equal(raccourci(LIGNE, traversee(LIGNE, 'phare', 'gare'), 0).arrivee.id, 'port', 'au retour, dans l’autre sens');
    assert.equal(raccourci(LIGNE, traversee(LIGNE, 'gare', 'halle'), 0), null);
    // Un raccourci se raccourcit encore, et un ferry-boat n'a pas d'arrêt en route
    assert.equal(raccourci(LIGNE, raccourci(LIGNE, tr, 20.1), 21), null);
    assert.equal(raccourci(LIGNE, { duree: 30 }, 0), null);
});

test('cocher : un par arrêt, « Monter », sans arrêt imposé ; destinations et leur durée', () => {
    const points = pointsDuFerry(LIGNE);
    assert.deepEqual(points.map((p) => [p.id, p.type, p.vers]), [['ferry-gare', 'ferry', null], ['ferry-halle', 'ferry', null], ['ferry-port', 'ferry', null], ['ferry-phare', 'ferry', null]]);
    assert.equal(points[0].libelle, 'Le postillon de la diligence');
    assert.equal(verbe(points[0]), 'Monter');
    assert.deepEqual(destinationsDepuis(LIGNE, 'halle').map((a) => [a.arret.id, a.duree, a.ferme]), [['gare', 25, null], ['port', 25, null], ['phare', 45, null]]);
    assert.equal(destinationDe(LIGNE, 'gare'), null, 'plusieurs arrêts : il faut choisir');
    assert.equal(destinationDe(LIGNE, 'gare', 'gare'), null);
    assert.equal(destinationDe(LIGNE, 'gare', 'ailleurs'), null);
    assert.equal(destinationDe(lireLigne(PLAN, { niveau: 'facile' }), 'gare').id, 'halle', 'deux arrêts : celui d’en face');
});

test('quartier fermé : ses arrêts sont refusés avec la mission qui l’ouvre, les autres restent', () => {
    const quartiers = lireQuartiers({ quartiers: [
        { id: 'n', nom: 'Le nord', modele: 'a', terrain: 'a', polygone: [[-50, -50], [400, -50], [400, 50], [-50, 50]] },
        { id: 's', nom: 'Le sud', modele: 'b', terrain: 'b', ouvreApres: 1, polygone: [[-50, 50], [400, 50], [400, 400], [-50, 400]] },
    ] });
    const fermes = quartiersFermes(quartiers, { missions: [{ id: 'm1', titre: 'Le billet' }], reussies: [], depart: { x: 0, z: 0 } });
    const q = { quartiers, fermes };
    assert.deepEqual(destinationsDepuis(LIGNE, 'gare', q).map((a) => a.ferme?.mission.titre ?? null), [null, 'Le billet', 'Le billet']);
    assert.equal(traverseePermise(LIGNE, 'gare', { ...q, vers: 'halle' }).permis, true);
    assert.equal(traverseePermise(LIGNE, 'gare', { ...q, vers: 'port' }).permis, false);
    assert.equal(traverseePermise(LIGNE, 'gare', q).permis, false, 'sans arrêt choisi');
});

test('à plusieurs : le lanceur choisit l’arrêt, tous y vont ; partir, passer, arrêt abîmé', () => {
    assert.throws(() => ecrire(null, embarquerCommun, { depuis: 'gare', moi: 'Léa', maintenant: T0 }), RienAEcrire, 'sans arrêt');
    let b = ecrire(null, embarquerCommun, { depuis: 'halle', vers: 'phare', moi: 'Léa', maintenant: T0 });
    b = ecrire(b, embarquerCommun, { depuis: 'halle', vers: 'gare', moi: 'Tom', maintenant: T0 + 2000 });
    const fc = lireFerryCommun(b, LIGNE, D);
    assert.deepEqual([fc.vers, fc.passagers], ['phare', ['Léa', 'Tom']]);
    const tr = traversee(LIGNE, fc.depuis, fc.vers);
    assert.equal(fc.depart, T0 + ATTENTE_DEPART * 1000);
    assert.equal(fc.fin - fc.depart, tr.duree * 1000);
    assert.equal(choixEmbarquement(fc, { depuis: 'gare', moi: 'Zoé', maintenant: T0 + 3000 }), 'parti');
    assert.throws(() => ecrire(b, partirCommun, { moi: 'Tom', maintenant: T0 + 3000 }), RienAEcrire);
    const parti = lireFerryCommun(ecrire(b, partirCommun, { moi: 'Léa', maintenant: T0 + 3000 }), LIGNE, D);
    assert.deepEqual([parti.vers, parti.fin - parti.depart], ['phare', tr.duree * 1000]);
    const passe = lireFerryCommun(ecrire(b, passerCommun, { moi: 'Léa', maintenant: T0 + 20000 }), LIGNE, D);
    assert.equal(phaseFerry(passe, T0 + 20000 + DUREE_PASSAGE * 1000), 'fini');
    // État partagé jamais de confiance : arrêt absent, inconnu ou celui du départ
    for (const vers of [undefined, 'ailleurs', 'halle', 3]) assert.equal(lireFerryCommun({ ferry: { ...b.ferry, vers } }, LIGNE, D), null, String(vers));
    // Un arrêt que mon niveau ne dessert pas : ignoré
    assert.equal(lireFerryCommun(b, lireLigne(PLAN, { niveau: 'facile' }), D), null);
});

test('textes : les mots de la ligne, jamais ceux du bateau', () => {
    let b = ecrire(null, embarquerCommun, { depuis: 'halle', vers: 'port', moi: 'Léa', maintenant: T0 });
    b = ecrire(b, embarquerCommun, { depuis: 'halle', moi: 'Tom', maintenant: T0 + 1 });
    const fc = lireFerryCommun(b, LIGNE, D);
    const options = { ferry: LIGNE, maintenant: T0 + 2000 };
    const invite = vueFerry(fc, { ...options, moi: 'Zoé', position: { x: 200, z: 4 } });
    assert.deepEqual([invite.texte, invite.bouton], ['Léa part en diligence vers Port dans 6 s', 'Monter']);
    const route = { ferry: LIGNE, maintenant: fc.depart + 1000 };
    assert.equal(vueFerry(fc, { ...route, moi: 'Léa' }).nom, 'Passer le trajet');
    const textes = [
        invite.texte, vueFerry(fc, { ...options, moi: 'Léa' }).texte, vueFerry(fc, { ...route, moi: 'Tom' }).texte,
        attenteAuPasseur(fc, { ...options, depuis: 'halle', moi: 'Zoé' }), attenteAuPasseur(fc, { ...options, depuis: 'gare', moi: 'Zoé' }),
        attenteAuPasseur({ ...fc, passagers: Array.from({ length: PASSAGERS_MAX }, (_, i) => `J${i}`) }, { ...options, depuis: 'halle', moi: 'Zoé' }),
        ...['parti', 'complet'].map((r) => bulleFerry(null, { ferry: LIGNE, embarquement: embarquementRefuse(r, 'halle', T0), maintenant: T0 }).texte),
        rejoindrePermis({ enTraversee: true, maintenant: 0, trajet: LIGNE.mots.trajet }).raison,
        rejoindrePermis({ aBord: true, maintenant: 0, bord: duVehicule(LIGNE) }).raison,
    ];
    for (const t of textes) assert.doesNotMatch(t, /bateau|ferry|quai|traversée|undefined/i, t);
    assert.match(textes[3], /^La voiture de Léa attend à l’arrêt : départ dans 6 s vers Port\. « Monter »/);
    const noms = (nom) => [leVehicule({ nom }), duVehicule({ nom }), sansArticle({ nom })];
    assert.deepEqual(noms('Le tramway'), ['le tramway', 'du tramway', 'tramway']);
    assert.deepEqual(noms('L’omnibus'), ['l’omnibus', 'de l’omnibus', 'omnibus']);
    assert.deepEqual(noms('Lento'), ['Lento', 'de Lento', 'Lento']);
});

test('voiture : autant de places que le ferry-boat, distinctes, sur la plate-forme derrière la caisse ; Lou et le cocher aussi à leur place', () => {
    const { places, compagnon, conducteur, aTerre } = GABARITS.voiture;
    assert.equal(places.length, PLACES.length);
    assert.deepEqual(placeABord(99, places), places.at(-1));
    for (const [i, p] of places.entries()) {
        assert.ok(Math.abs(p.cote) < CAISSE.demiLargeur && p.avant < CAISSE.arriere && p.avant > aTerre.emprise.arriere, `place ${i}`);
        for (const q of places.slice(i + 1)) assert.ok(Math.hypot(p.cote - q.cote, p.avant - q.avant) > 0.3, `place ${i} trop près d'une autre`);
    }
    assert.ok(Math.hypot(compagnon.cote - places[0].cote, compagnon.avant - places[0].avant) > 0.6, 'Lou à côté du joueur');
    assert.ok(conducteur.avant > CAISSE.avant && conducteur.avant < aTerre.emprise.avant);
});

test('voiture sur le relief : altitude et pente sous ses essieux ; toit et emprise à la même altitude', () => {
    const monte = (x, z) => 4 + z * 0.1;
    const a = assiette({ x: 0, z: 10, angle: 0 }, monte, 3);
    assert.ok(Math.abs(a.y - 5) < PROCHE && Math.abs(a.pente - 0.1) < PROCHE);
    assert.ok(Math.abs(assiette({ x: 0, z: 10, angle: Math.PI }, monte, 3).pente + 0.1) < PROCHE, 'descend dans l’autre sens');
    const toit = toitDuBateau({ x: 0, y: 5, z: 0, angle: 0 }, CAISSE);
    assert.deepEqual([toit.min[1], toit.max[1]], [5 + CAISSE.bas, 5 + CAISSE.haut]);
    const coin = aBord({ x: 0, z: 0, angle: 0 }, { cote: CAISSE.demiLargeur, avant: CAISSE.avant });
    assert.deepEqual([toit.max[0], toit.max[2]], [coin.x, coin.z]);
});

test('traction (#662) : des chevaux par défaut, ou une automotrice ; seule la voiture change', () => {
    const avec = (traction) => lireLigne({ vehicule: { ...PLAN.vehicule, traction } });
    const attelee = lireLigne(PLAN);
    assert.equal(attelee.forme, 'voiture');
    for (const t of [undefined, null, '', 'chevaux', 'toString', 3, {}]) assert.deepEqual(avec(t), attelee, `${t} : des chevaux`);
    const seule = avec('automotrice');
    assert.deepEqual({ ...seule, forme: 'voiture' }, attelee, 'mêmes arrêts, mots et tracé');
    assert.deepEqual(traversee(seule, 'gare', 'phare'), traversee(attelee, 'gare', 'phare'));
    for (const forme of Object.values(TRACTIONS)) assert.ok((GABARITS[forme].aTerre ?? GABARITS[forme]).emprise, `${forme} sans gabarit`);
});

test('bateau d’une ligne (#756) : mêmes arrêts et même tracé, sur l’eau, avec les mots d’un bateau', () => {
    const attelee = lireLigne(PLAN);
    const bateau = lireLigne({ vehicule: { ...PLAN.vehicule, traction: 'vapeur' } });
    assert.equal(bateau.forme, 'vapeur');
    assert.equal(GABARITS.vapeur.aTerre, null, 'à plat sur l’eau, jamais un obstacle');
    assert.equal(bateau.mots.monter, 'Monter à bord');
    assert.deepEqual(Object.keys(bateau.mots).sort(), Object.keys(attelee.mots).sort());
    assert.deepEqual({ ...bateau, forme: 'voiture', mots: attelee.mots }, attelee);
});

test('`dureeMax` (#756) : un long trajet tient dans le temps voulu, les courts et la ronde gardent la vitesse de la ligne', () => {
    const vehicule = { nom: 'Le bateau', traction: 'vapeur', vitesse: 6, dureeMax: 90, trace: [[0, 0], [0, 4000]], arrets: [0, 200, 1500, 4000].map((z) => ({
        id: `a${z}`, nom: `A${z}`, passeur: { x: 3, z }, arrivee: { x: 5, z } })) };
    const ligne = lireLigne({ vehicule });
    const lente = lireLigne({ vehicule: { ...vehicule, dureeMax: undefined } });
    assert.deepEqual(traversee(ligne, 'a0', 'a200').duree, traversee(lente, 'a0', 'a200').duree);
    for (const vers of ['a1500', 'a4000']) {
        const tr = traversee(ligne, 'a0', vers);
        assert.ok(Math.abs(tr.duree - 90) < 1e-6, `${vers} : ${tr.duree} s`);
        // Démarrage : jamais plus de 3 m/s²
        let avant = 0;
        for (let t = 0.5; t < 20; t += 0.5) {
            const v = (positionBateau(tr, t).z - positionBateau(tr, t - 0.5).z) / 0.5;
            assert.ok((v - avant) / 0.5 < 3.05, `${((v - avant) / 0.5).toFixed(2)} m/s² à ${t} s`);
            avant = v;
        }
        // Descendre avant : le même trajet, sans saut
        const court = raccourci(ligne, tr, 3);
        // À 200 m, il n'aurait pas la place de freiner : il démarrerait plus doucement, et sauterait
        assert.equal(court?.arrivee.id, vers === 'a4000' ? 'a1500' : 'a200');
        for (const t of [0, 1, 3]) assert.ok(Math.abs(positionBateau(court, t).z - positionBateau(tr, t).z) < 1e-6, `${vers}, ${t} s`);
    }
    const [ici, , , fin] = ligne.embarcaderes;
    assert.ok(pasRonde({ arret: 0, sens: 1, trajet: null, t: 99 }, { ...ligne, embarcaderes: [ici, fin] }, 1).ronde.trajet.duree > 600, 'sans les joueurs, il va lentement');
    for (const [d, lu] of [[5, 30], [999, 180], ['90', null], [NaN, null]]) assert.equal(lireLigne({ vehicule: { ...vehicule, dureeMax: d } }).dureeMax, lu);
});

test('à bord (#756) : la première phrase d’abord, puis les autres sans se répéter, et seulement si le trajet est assez long', () => {
    const lou = ['Un.', { texte: 'Long.', metres: 500 }, 'Trois.', { texte: '' }, 7];
    const ligne = lireLigne({ vehicule: { ...PLAN.vehicule, lou } });
    assert.equal(ligne.lou.length, 3);
    assert.equal(repliqueABord(ligne, { longueur: 100 }), 'Un.');
    assert.equal(repliqueABord(ligne, { longueur: 100, deja: ['Un.'], hasard: () => 0.99 }), 'Trois.');
    assert.equal(repliqueABord(ligne, { longueur: 600, deja: ['Un.'], hasard: () => 0 }), 'Long.');
    assert.equal(repliqueABord(ligne, { longueur: 100, deja: ['Un.', 'Trois.'] }), null, 'rien plutôt que deux fois de suite');
    assert.equal(repliqueABord(lireLigne(PLAN), { longueur: 100 }), null);
});

test('le véhicule attend à l’arrêt où est le joueur, sinon au premier (#756)', () => {
    const ligne = lireLigne(PLAN);
    const dernier = ligne.embarcaderes.at(-1);
    assert.equal(premierArret(ligne, { x: dernier.passeur.x + 2, z: dernier.passeur.z }), dernier.id);
    assert.equal(premierArret(ligne, { x: 9999, z: 9999 }), ligne.embarcaderes[0].id);
});

test('gabarits : l’automotrice garde les places de la voiture attelée, sans la longueur de l’attelage', () => {
    const { voiture, automotrice } = GABARITS;
    for (const cle of ['plancher', 'places', 'compagnon', 'toit', 'conducteur', 'banquettes']) assert.deepEqual(automotrice[cle], voiture[cle], cle);
    assert.equal(voiture.aTerre.emprise.avant, 6.9);
    const { emprise } = automotrice.aTerre;
    assert.ok(emprise.avant < voiture.aTerre.emprise.avant - 2);
    const { reservoir: r, proue, conducteur, plancher } = automotrice;
    assert.ok(proue <= emprise.avant && r.avant + r.rayon < proue, 'réservoir sur la plate-forme avant');
    assert.ok(r.avant - r.rayon > conducteur.avant + 0.3, 'le conducteur tient derrière');
    assert.ok(plancher + r.haut < CAISSE.haut - 0.3, 'sous le toit : pas de cheminée');
});
