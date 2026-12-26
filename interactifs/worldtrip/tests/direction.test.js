/* Bulle de direction pendant la super course (#675) : src/logique/direction.js. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { directionMonde } from '../src/logique/deplacement.js';
import { DUREE_DIRECTION, ENTRE_DEUX, PORTEE_DEVANT, STABLE, coteOuAller, suiviDirection } from '../src/logique/direction.js';

const moi = { x: 0, z: 0 };
const marques = (m = {}) => ({ offres: new Set(), cible: null, ...m });
const pnj = (x, z, id = 'rosa') => ({ id, type: 'pnj', x, z });
/** Il court et regarde vers +z (angle 0) : la droite de l'écran est vers −x. */
const cote = (points, plus = {}) => coteOuAller({ position: moi, angle: 0, lacet: 0, points, marques: marques(), vus: new Set(), ...plus });

test('gauche, droite, demi-tour : le côté est celui de l’écran, comme au joystick', () => {
    for (const lacet of [0, 1, 2.5, -2, Math.PI]) {
        for (const [attendu, commande] of [['droite', { x: 1, y: 0 }], ['gauche', { x: -1, y: 0 }], ['demi-tour', { x: 0, y: 1 }], [null, { x: 0, y: -1 }]]) {
            const d = directionMonde(commande, lacet);
            assert.equal(cote([pnj(d.x * 40, d.z * 40)], { lacet, angle: lacet }), attendu, `${attendu} à ${lacet}`);
        }
    }
});

test('rien si un point utile est devant, jusqu’à 80 m ; un point déjà vu ne compte pas', () => {
    const derriere = pnj(0, -20, 'but');
    const plus = { marques: marques({ cible: 'but' }) };
    assert.equal(cote([derriere], plus), 'demi-tour');
    assert.equal(cote([derriere, pnj(10, 60)], plus), null);
    assert.equal(cote([derriere, pnj(0, PORTEE_DEVANT + 5)], plus), 'demi-tour');
    assert.equal(cote([derriere, pnj(60, 40)], plus), 'demi-tour', 'hors du cône');
    assert.equal(cote([derriere, pnj(10, 60)], { ...plus, vus: new Set(['rosa']) }), 'demi-tour');
    assert.equal(cote([derriere, pnj(10, 60)], { marques: marques({ cible: 'but', offres: new Set(['rosa']) }), vus: new Set(['rosa']) }), null, 'une mission à confier');
    assert.equal(cote([derriere, { ...pnj(10, 60), type: 'objet' }], { ...plus, vus: new Set(['rosa']) }), null, 'un objet à trouver');
});

test('rien si la cible est déjà dans cette direction, même loin, si tout est vu, ou si on ne sait pas où chercher', () => {
    assert.equal(cote([pnj(0, 200, 'but')], { marques: marques({ cible: 'but' }) }), null);
    assert.equal(cote([pnj(0, -20)], { vus: new Set(['rosa']) }), null);
    assert.equal(cote([]), null);
    assert.equal(cote([pnj(0, -20)], { marques: marques({ recherche: { lieu: null } }) }), null);
    assert.equal(cote([], { marques: marques({ recherche: { lieu: { x: 30, z: 0 } } }) }), 'gauche');
});

/** Suit la bulle de 0 à `duree` ms ; `a(t)` : ce qui change. Rend les périodes affichées { cote, de, a }. */
function suivre(duree, a = () => ({})) {
    const suivi = suiviDirection();
    const periodes = [];
    let avant = null;
    for (let t = 0; t <= duree; t += 20) {
        const c = suivi.pas({ maintenant: t, elan: true, libre: true, position: moi, angle: 0, lacet: 0, points: [pnj(0, -20)], marques: marques(), vus: new Set(), ...a(t) });
        if (c && !avant) periodes.push({ cote: c, de: t });
        if (c) Object.assign(periodes.at(-1), { fin: t });
        if (c && avant) assert.equal(c, avant, 'elle garde son côté');
        avant = c;
    }
    return periodes;
}

test('la bulle reste 2 à 3 s, puis une autre 20 s après au plus tôt', () => {
    const p = suivre(45000);
    assert.equal(p.length, 3);
    for (const { de, fin } of p) assert.ok(fin - de >= 2000 && fin - de <= 3000);
    assert.ok(p[1].de - p[0].de >= ENTRE_DEUX && p[1].de - p[0].de < ENTRE_DEUX + STABLE + 50);
    assert.ok(DUREE_DIRECTION < ENTRE_DEUX);
});

test('pas de bulle sans super course, ni avec un panneau ou une autre bulle ; un panneau qui s’ouvre la cache', () => {
    assert.deepEqual(suivre(3000, () => ({ elan: false })), []);
    assert.deepEqual(suivre(3000, () => ({ libre: false })), []);
    const [p, suivante] = suivre(10000, (t) => ({ libre: t < 1000 || t > 1500 }));
    assert.ok(p.fin < 1000 && !suivante);
});

test('elle finit son temps après la super course, et ne change pas de côté quand il tourne ; en plein virage, elle attend', () => {
    const [p] = suivre(6000, (t) => ({ elan: t < 1000, angle: t < 800 ? 0 : 1.5, lacet: t < 800 ? 0 : 1.5 }));
    assert.ok(p.cote === 'demi-tour' && p.fin - p.de >= 2000);
    const virage = suivre(3000, (t) => ({ points: [pnj(...(Math.floor(t / 200) % 2 ? [20, 0] : [-20, 0]))] }));
    assert.deepEqual(virage, []);
});

// Toutes les villes : depuis le départ, vers chaque emplacement, la bulle dit de tourner du bon côté
const dossier = new URL('../src/scenes/', import.meta.url);
for (const ville of readdirSync(dossier).filter((v) => existsSync(new URL(`${v}/plan.json`, dossier)))) {
    test(`${ville} : tourner du côté indiqué rapproche la vue de la cible, dans toutes les directions de course`, () => {
        const plan = JSON.parse(readFileSync(new URL(`${ville}/plan.json`, dossier)));
        const { x, z } = plan.depart;
        let dites = 0;
        for (const e of plan.emplacements.filter((p) => Math.hypot(p.x - x, p.z - z) > 1)) {
            const d = { x: (e.x - x) / Math.hypot(e.x - x, e.z - z), z: (e.z - z) / Math.hypot(e.x - x, e.z - z) };
            for (let lacet = -3; lacet <= 3; lacet += 0.37) {
                const c = coteOuAller({ position: { x, z }, angle: lacet, lacet, points: [pnj(e.x, e.z)], marques: marques(), vus: new Set() });
                const vers = (commande) => { const v = directionMonde(commande, lacet); return v.x * d.x + v.z * d.z; };
                const avant = vers({ x: 0, y: -1 });
                const droite = vers({ x: 1, y: 0 });
                assert.equal(c, avant >= Math.SQRT1_2 ? null : avant <= -Math.SQRT1_2 ? 'demi-tour' : droite > 0 ? 'droite' : 'gauche');
                if (c) dites += 1;
            }
        }
        assert.ok(dites > 0);
    });
}
