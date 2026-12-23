/*
 * Voiture d'une ligne quand aucun joueur n'est à bord (#558) : elle va d'arrêt en arrêt, attend le joueur qui est à l'arrêt, ne
 * se retourne au terminus que sans être vue, et reprend sa ronde là où un trajet l'a laissée ; voyageurs assis à bord.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ASSISE, BANQUETTES, CAISSE, GABARITS, capALArrivee, lireVehicule, positionBateau, traversee } from '../src/logique/ferry.js';
import { PAUSE, PAUSE_MAX, PAUSE_MIN, lireLigne } from '../src/logique/ligne.js';
import { nouvelleRonde, pasRonde, positionRonde } from '../src/logique/ronde.js';

const arret = (id, x, z) => ({ id, nom: id, passeur: { x, z, angle: 0 }, arrivee: { x, z: z + 1, angle: 0 } });
const PLAN = { vehicule: { vitesse: 10, trace: [[0, 0], [300, 0], [300, 200]], arrets: [arret('a', 0, 3), arret('b', 200, 3), arret('c', 303, 200)] } };
const LIGNE = lireLigne(PLAN);
const PAS = 0.1;

/** Fait avancer la ronde de `secondes` ; rend { ronde, evenements: [[instant, evenement, arrêt], …] }. */
function avancer(ronde, secondes, options = {}, ligne = LIGNE) {
    const evenements = [];
    for (let k = 1; k * PAS <= secondes + 1e-9; k++) {
        const p = pasRonde(ronde, ligne, PAS, options);
        ronde = p.ronde;
        if (p.evenement) evenements.push([p.evenement, ligne.embarcaderes[ronde.arret].id]);
    }
    return { ronde, evenements };
}

test('ronde : d’arrêt en arrêt, une pause à chacun, puis retour ; jamais de saut', () => {
    let ronde = nouvelleRonde(LIGNE);
    let avant = positionRonde(ronde, LIGNE);
    const suite = [];
    for (let s = 0; s < 260; s += PAS) {
        const p = pasRonde(ronde, LIGNE, PAS);
        ronde = p.ronde;
        const ici = positionRonde(ronde, LIGNE);
        assert.ok(Math.hypot(ici.x - avant.x, ici.z - avant.z) < 1.2, `saut à ${s.toFixed(1)} s`);
        const tourne = Math.abs(Math.atan2(Math.sin(ici.angle - avant.angle), Math.cos(ici.angle - avant.angle)));
        assert.ok(p.evenement === 'demi-tour' ? tourne > 3 : tourne < 0.4, `cap à ${s.toFixed(1)} s : ${tourne}`);
        avant = ici;
        if (p.evenement) suite.push(`${p.evenement} ${LIGNE.embarcaderes[ronde.arret].id}`);
    }
    assert.deepEqual(suite.slice(0, 10), ['part a', 'arrive b', 'part b', 'arrive c', 'demi-tour c', 'part c', 'arrive b', 'part b', 'arrive a', 'demi-tour a']);
});

test('un joueur à l’arrêt retient la voiture ; il s’éloigne, elle part', () => {
    const attend = avancer(nouvelleRonde(LIGNE), 5 * PAUSE, { retenue: true });
    assert.deepEqual(attend.evenements, []);
    assert.deepEqual(avancer(attend.ronde, PAS).evenements, [['part', 'a']]);
    // En route, il ne l'arrête pas
    assert.deepEqual(avancer(avancer(attend.ronde, PAS).ronde, 60, { retenue: true }).evenements, [['arrive', 'b']]);
});

test('terminus : regardée, la voiture attend ; elle ne se retourne que sans être vue, puis marque une nouvelle pause', () => {
    const bout = nouvelleRonde(LIGNE, 'c');
    const vue = avancer(bout, 5 * PAUSE, { vue: true });
    assert.deepEqual(vue.evenements, []);
    assert.equal(vue.ronde.sens, 1);
    const tournee = avancer(vue.ronde, PAUSE - 1);
    assert.deepEqual(tournee.evenements, [['demi-tour', 'c']]);
    assert.deepEqual(avancer(tournee.ronde, 1.5).evenements, [['part', 'c']]);
});

test('après un trajet des joueurs, la ronde repart de l’arrêt d’arrivée, dans le même sens', () => {
    for (const [de, a, sens] of [['a', 'c', 1], ['c', 'b', -1]]) {
        const tr = traversee(LIGNE, de, a);
        assert.equal(tr.course.sens, sens);
        const p = positionRonde(nouvelleRonde(LIGNE, a, sens), LIGNE);
        const fin = positionBateau(tr, tr.duree);
        assert.ok(Math.hypot(p.x - fin.x, p.z - fin.z) < 1e-6, `${de} vers ${a}`);
        assert.ok(Math.abs(p.angle - capALArrivee(tr)) < 1e-6);
    }
    assert.equal(nouvelleRonde(LIGNE, 'inconnu').arret, 0);
});

test('plan : voyageurs et pause facultatifs, bornés ; un ferry n’en a pas', () => {
    assert.equal(LIGNE.pause, PAUSE);
    assert.deepEqual(LIGNE.voyageurs, []);
    const v = (options) => lireLigne({ vehicule: { ...PLAN.vehicule, ...options } });
    assert.equal(v({ pause: 0 }).pause, PAUSE_MIN);
    assert.equal(v({ pause: 1e6 }).pause, PAUSE_MAX);
    assert.deepEqual(v({ voyageurs: ['officier', 3, '', null, 'cordier'] }).voyageurs, ['officier', 'cordier']);
    assert.deepEqual(v({ voyageurs: 'officier' }).voyageurs, []);
    const e = (id, x) => ({ id, nom: id, passeur: { x, z: 0 }, bateau: { x, z: 5 }, arrivee: { x, z: 0 } });
    const ferry = lireVehicule({ ferry: { embarcaderes: [e('a', 0), e('b', 50)] } });
    assert.equal(ferry.voyageurs, undefined);
    assert.deepEqual(GABARITS.bateau.banquettes, []);
});

test('banquettes : dans la caisse, sur les bancs, sans toucher un voisin ni une place de joueur', () => {
    assert.ok(BANQUETTES.length >= 6);
    for (const [i, b] of BANQUETTES.entries()) {
        assert.ok(Math.abs(b.cote) < CAISSE.demiLargeur - 0.2 && b.avant > CAISSE.arriere + 0.3 && b.avant < CAISSE.avant - 0.3, `banquette ${i}`);
        // Tourné vers l'allée : un pas devant lui le rapproche du milieu
        assert.ok(Math.abs(b.cote + 0.3 * Math.sin(b.angle)) < Math.abs(b.cote), `banquette ${i} tournée vers la vitre`);
        for (const c of BANQUETTES.slice(i + 1)) if (c.cote === b.cote) assert.ok(Math.abs(c.avant - b.avant) > 0.55, `banquette ${i} trop serrée`);
        for (const p of GABARITS.voiture.places) assert.ok(Math.hypot(p.cote - b.cote, p.avant - b.avant) > 0.7, `banquette ${i} sur la place d’un joueur`);
    }
    assert.ok(ASSISE > 0.35 && ASSISE < 0.55);
});
