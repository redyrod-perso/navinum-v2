// Partie seule hors ligne (#346) : tirage des objets, étiquettes, score, réglages ; et le pack voyage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { jouerAvecCoequipier, melanger, reglages, scoreEntrepot, tableDesZones, tirerLots } from '../src/logique/jeu.js';
import { creerEntrepot, verdictLocal } from '../src/logique/entrepot.js';

const pack = (f) => JSON.parse(readFileSync(new URL(`../src/themes/voyage/${f}`, import.meta.url)));

/** Hasard reproductible (suite congruentielle). */
function graine(n) {
    let s = n;
    return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}

test('tirage : objets sans remise, zones toutes différentes dans un entrepôt, étiquettes = zones des objets mélangées', () => {
    const { objets } = pack('objets.json');
    for (let n = 1; n <= 30; n++) {
        const lots = tirerLots(objets, [3, 4, 5], graine(n));
        assert.ok(lots, `tirage ${n}`);
        assert.deepEqual(lots.map(l => l.elements.length), [3, 4, 5]);
        const tous = lots.flatMap(l => l.elements);
        assert.equal(new Set(tous).size, 12, 'sans remise');
        for (const l of lots) {
            const zones = l.elements.map(r => objets[r].zone);
            assert.equal(new Set(zones).size, zones.length, 'une zone par caisse');
            assert.deepEqual([...l.etiquettes].sort(), [...zones].sort());
        }
    }
    assert.equal(tirerLots([{ zone: 'a' }, { zone: 'a' }], [2]), null, 'objets insuffisants');
});

test('mélange : une permutation de la liste, sans la modifier', () => {
    const liste = [1, 2, 3, 4, 5];
    const m = melanger(liste, graine(3));
    assert.deepEqual([...m].sort(), liste);
    assert.deepEqual(liste, [1, 2, 3, 4, 5]);
});

test('verdict hors ligne : la table élément → zone simule le serveur', () => {
    const table = tableDesZones([{ zone: 'chine' }, { zone: 'inde' }]);
    assert.equal(verdictLocal(table, 1, 'inde'), true);
    assert.equal(verdictLocal(table, 1, 'chine'), false);
});

test('score : 100 par caisse fixée, 50 du premier coup, bonus de rapidité si l\'entrepôt est rangé', () => {
    assert.equal(scoreEntrepot({ fixees: [0, 1], erreurs: { 1: 2 } }), 250);
    assert.equal(scoreEntrepot({ fixees: [0], range: true, restant: 61000 }), 180, '61 s restantes : 30 points');
    assert.equal(scoreEntrepot({ fixees: [0], range: false, restant: 61000 }), 150, 'temps écoulé : pas de bonus');
    assert.equal(scoreEntrepot({ fixees: [], range: true, restant: null }), 0);
});

test('réglages : valeurs du jeu par défaut, temps limite et annulations de la configuration', () => {
    assert.deepEqual(reglages({}), {
        difficultes: ['facile', 'moyen', 'difficile'], caisses: [3, 4, 5],
        tempsLimite: { facile: 180, moyen: 300, difficile: 420 }, annulations: 3,
    });
    const r = reglages({ difficultes: ['moyen'], tempsLimite: { moyen: 0 }, annulations: 1 });
    assert.deepEqual([r.caisses, r.tempsLimite.moyen, r.annulations], [[4], 0, 1]);
});

test('pack voyage : textes du thème, chaque objet a une zone connue et une fiche', () => {
    const textes = pack('textes.json');
    for (const cle of ['titre', 'consigne', 'docker', 'caisse', 'entrepot', 'tempsEcoule', 'fausse', 'lourde', 'coincee']) {
        assert.ok(textes[cle], cle);
    }
    assert.ok(textes.bots.length > 0);
    const { zones, objets } = pack('objets.json');
    const ids = new Set(zones.map(z => z.id));
    assert.ok(objets.length >= 12, 'assez d\'objets pour 3 + 4 + 5 caisses');
    for (const o of objets) {
        assert.ok(ids.has(o.zone), `${o.nom} : zone ${o.zone}`);
        assert.ok(o.nom && o.fiche, o.nom);
    }
});

/** Entrepôt de test à deux dockers : les lignes du bas, complétées par du vide en haut. */
const entrepot = (lignes) => creerEntrepot({ plan: [...Array(11 - lignes.length).fill('........'), ...lignes], nbDockers: 2 });
const position = (e, cle, id) => { const k = e.monde[cle].find(o => o.id === id); return [k.x, k.y]; };

test('coéquipier sur la même case : la caisse lourde avance, le joueur le rejoint', () => {
    const r = jouerAvecCoequipier(entrepot(['.d=.....', 'XXXXXXXX']), 0, 'droite', 1000);
    assert.equal(r.evenement, 'poussee');
    assert.equal(r.pousse, true);
    assert.deepEqual(position(r.entrepot, 'caisses', 0), [3, 9]);
    assert.deepEqual([position(r.entrepot, 'dockers', 0), position(r.entrepot, 'dockers', 1)], [[2, 9], [2, 9]]);
    assert.equal(r.entrepot.historique.length, 1, 'une poussée à annuler');
});

test('coéquipier ailleurs : la caisse lourde ne bouge pas (tentative)', () => {
    const r = jouerAvecCoequipier(entrepot(['.d=...d.', 'XXXXXXXX']), 0, 'droite', 1000);
    assert.equal(r.evenement, 'tentative');
    assert.equal(r.pousse, false);
    assert.deepEqual(position(r.entrepot, 'caisses', 0), [2, 9]);
});

test('bug : une caisse tombée dans la case du coéquipier n\'est pas poussée quand le joueur le rejoint', () => {
    // La caisse posée sur la lourde tombe à sa place quand la lourde part dans le trou : le joueur ne la pousse pas
    const r = jouerAvecCoequipier(entrepot(['..c.....', '.d=.....', '###.....', 'XXXXXXXX']), 0, 'droite', 1000);
    assert.equal(r.pousse, true);
    assert.deepEqual(position(r.entrepot, 'caisses', 1), [3, 9], 'la lourde est tombée');
    assert.deepEqual(position(r.entrepot, 'caisses', 0), [2, 8], 'la caisse du dessus a pris sa place, sans être poussée');
    assert.deepEqual(position(r.entrepot, 'dockers', 0), [1, 8], 'le joueur reste devant');
    assert.deepEqual(position(r.entrepot, 'dockers', 1), [2, 7], 'le coéquipier est posé sur la caisse tombée');
});
