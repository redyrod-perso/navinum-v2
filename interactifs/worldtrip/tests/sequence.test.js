// Séquence du photographe (#655) : plans, pose, sons, cadres dans la ville, mouvement du joueur, écran.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { COMPTE, PLANS, durees, estUnMouvement, prendreLePlan, sequenceA, sonsEntre, versLeMonde } from '../src/logique/sequence.js';
import { TREMBLES, choisirPlace } from '../src/logique/photo.js';
import { creerSons } from '../src/affichage/sons.js';
import { indexer } from '../src/logique/grille.js';
import { obstaclesAuSol } from '../src/logique/deplacement.js';
import { fusionnerReliefs, hauteurSol, lireTerrain } from '../src/logique/terrain.js';
import PHOTOGRAPHE from '../src/photographe1880.json' with { type: 'json' };

const { gestes } = PHOTOGRAPHE;

test('cinq plans dans l’ordre des gestes, 21 s, chacun avec ses deux cadres et son texte', () => {
    assert.deepEqual(PLANS.map((p) => p.geste), ['voile', 'mise_au_point', 'bouchon', 'chassis', 'pose']);
    assert.deepEqual(durees(gestes), { debuts: [0, 4, 9, 11.5, 16], total: 21 });
    for (const p of PLANS) {
        assert.ok(p.texte.length > 20 && p.texte.length < 90, p.geste);
        for (const c of [p.large, p.portrait]) assert.ok(c.oeil.length === 3 && c.cible.length === 3 && c.champ > 0.3 && c.champ < 1.2, p.geste);
        for (const [a] of p.sons) assert.ok(a >= 0 && a < gestes[p.geste].duree);
    }
});

test('à chaque instant un plan ; avant le début et après la fin, rien ne casse', () => {
    const lu = (t) => { const s = sequenceA(t, gestes); return [s.plan.geste, s.instant, s.fini]; };
    assert.deepEqual(lu(-1), ['voile', 0, false]);
    assert.deepEqual(lu(3.9), ['voile', 3.9, false]);
    assert.deepEqual(lu(4), ['mise_au_point', 0, false]);
    assert.deepEqual(lu(20.9).slice(0, 1).concat(lu(20.9)[2]), ['pose', false]);
    assert.deepEqual(lu(21), ['pose', 5, true]);
    assert.deepEqual(lu(99), ['pose', 5, true]);
});

test('« Ne bougeons plus ! » est là avant l’ouverture ; ouvert un peu plus de trois secondes, « Un, deux, trois »', () => {
    const images = Array.from({ length: 21 * 30 + 1 }, (_, i) => sequenceA(i / 30, gestes));
    const ouvertes = images.filter((s) => s.ouvert);
    assert.ok(ouvertes.length / 30 >= 3 && ouvertes.length / 30 < 3.6);
    assert.ok(ouvertes.every((s) => s.plan.geste === 'pose' && s.consigne && s.compte));
    assert.deepEqual([...new Set(ouvertes.map((s) => s.compte))], [...COMPTE]);
    assert.ok(images[16 * 30].consigne && !images[16 * 30].ouvert, 'prévenu avant');
    assert.ok(images.every((s) => s.ouvert || s.compte === ''));
    assert.ok(images.filter((s) => s.plan.geste !== 'pose').every((s) => !s.consigne));
});

test('sons : chacun une fois à son instant, quel que soit le nombre d’images par seconde', () => {
    for (const ips of [60, 30, 7]) {
        const joues = [];
        let avant = -1;
        for (let i = 0; i <= 22 * ips; i += 1) {
            joues.push(...sonsEntre(avant, i / ips, gestes));
            avant = i / ips;
        }
        assert.deepEqual(joues, ['bouchon', 'tirette', 'bouchon', 'bouchon', 'tirette'], `${ips} images par seconde`);
    }
    const crees = [];
    const sons = creerSons({ actif: () => false, creer: (url) => { const s = { url, play() { this.joue = true; } }; crees.push(s); return s; } });
    for (const nom of ['bouchon', 'tirette']) sons.jouer(nom);
    assert.ok(crees.every((s) => s.muted), 'coupés par « Sons du jeu »');
    for (const s of crees) assert.ok(existsSync(new URL(s.url)), s.url);
});

const chambre = { x: 10, y: 2, z: -5, angle: 0.7 };
const ecart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

test('repère de la chambre : l’objectif est devant, à la hauteur du sol près', () => {
    const p = versLeMonde(chambre, [0, 1.36, 1]);
    assert.ok(ecart(p, { x: 10 + Math.sin(0.7), y: 3.36, z: -5 + Math.cos(0.7) }) < 1e-9);
});

test('cadre : celui du format, la caméra avance un peu ; un mur la rapproche et le champ garde la taille du geste', () => {
    const rien = indexer([]);
    const [plan] = PLANS;
    for (const [rapport, cadre] of [[2.17, plan.large], [1, plan.large], [0.46, plan.portrait]]) {
        const p = prendreLePlan({ plan, part: 0 }, chambre, rapport, rien);
        assert.ok(ecart(p.oeil, versLeMonde(chambre, cadre.oeil)) < 1e-9);
        assert.equal(p.champ, cadre.champ);
    }
    const large = prendreLePlan({ plan, part: 0 }, chambre, 2, rien);
    const fin = prendreLePlan({ plan, part: 1 }, chambre, 2, rien);
    assert.ok(ecart(fin.oeil, fin.cible) < ecart(large.oeil, large.cible));
    // Un mur d'un côté : le même plan, pris de l'autre
    const m = versLeMonde(chambre, [-1.9, 0, -1.6]);
    const mur = indexer([{ min: [m.x - 0.3, 0, m.z - 0.3], max: [m.x + 0.3, 8, m.z + 0.3] }]);
    const [x, y, z] = plan.large.oeil;
    assert.ok(ecart(prendreLePlan({ plan, part: 0 }, chambre, 2, mur).oeil, versLeMonde(chambre, [-x, y, z])) < 1e-9);
    const pres = prendreLePlan({ plan: { ...plan, deuxCotes: false }, part: 0 }, chambre, 2, mur);
    assert.ok(ecart(pres.oeil, pres.cible) < ecart(large.oeil, large.cible) - 0.5, 'devant le mur');
    const taille = (p) => 1 / (Math.tan(p.champ / 2) * ecart(p.oeil, p.cible));
    assert.ok(Math.abs(taille(pres) - taille(large)) < 1e-6);
});

for (const ville of ['bordeaux', 'marseille']) {
    const scene = JSON.parse(readFileSync(new URL(`../src/scenes/${ville}/plan.json`, import.meta.url), 'utf8'));
    const fichiers = scene.quartiers.map((q) => new URL(`../ressources/${q.terrain}`, import.meta.url));
    test(`${ville} : chaque plan a de la place autour de la chambre, près de chaque emplacement`, { skip: fichiers.every(existsSync) ? false : 'terrains absents (hors Git)' }, () => {
        const lus = fichiers.map((f) => lireTerrain(readFileSync(f)));
        const relief = fusionnerReliefs(lus.map((t) => t.relief));
        const tous = [...scene.obstacles, ...lus.flatMap((t) => t.obstacles), { nom: 'mer', mer: relief }];
        const vue = indexer(tous);
        const lieu = { obstacles: indexer(obstaclesAuSol(tous)), vue, sol: (x, z) => hauteurSol(relief, x, z), limites: scene.limites, soleil: { x: -0.4, z: 0.5 } };
        for (const e of scene.emplacements) {
            for (const n of [1, 8]) {
                const p = choisirPlace({ centre: e, n, photographe: PHOTOGRAPHE, ...lieu });
                for (const plan of PLANS) {
                    for (const rapport of [0.46, 2]) {
                        const cadre = rapport < 1 ? plan.portrait : plan.large;
                        const loin = Math.hypot(...cadre.oeil.map((v, i) => v - cadre.cible[i]));
                        const { oeil, cible } = prendreLePlan({ plan, part: 0 }, p.chambre, rapport, vue);
                        const nom = `${e.id}, ${n}, ${plan.geste}, ${rapport}`;
                        assert.ok(ecart(oeil, cible) / loin >= 0.49, `${nom} : trop près`);
                        assert.ok(oeil.y > lieu.sol(oeil.x, oeil.z) + 0.5, `${nom} : sous le sol`);
                    }
                }
            }
        }
    });
}

test('bouger : une touche, un doigt posé ou glissé ; ni « Passer », ni Tab, ni une souris qui passe', () => {
    const oui = [[{ type: 'keydown', key: 'ArrowUp' }], [{ type: 'keydown', key: ' ' }], [{ type: 'pointerdown', buttons: 1 }], [{ type: 'pointermove', buttons: 1, movementX: 9 }], [{ type: 'keydown', key: 'z' }, true]];
    const non = [[{ type: 'keydown', key: 'Escape' }], [{ type: 'keydown', key: 'Tab' }], [{ type: 'keydown', key: 'Enter' }, true], [{ type: 'keydown', key: ' ' }, true],
        [{ type: 'pointerdown', buttons: 1 }, true], [{ type: 'pointermove', buttons: 0, movementX: 50 }], [{ type: 'pointermove', buttons: 1, movementX: 1 }], [{ type: 'pointerup' }]];
    for (const a of oui) assert.equal(estUnMouvement(...a), true, JSON.stringify(a));
    for (const a of non) assert.equal(estUnMouvement(...a), false, JSON.stringify(a));
});

test('flou léger : le corps se balance de moins de 6 cm, et reste le plus souvent en place', () => {
    const cotes = TREMBLES.map((t) => t.cote);
    assert.ok(Math.max(...cotes) - Math.min(...cotes) <= 0.06 && Math.max(...cotes) > Math.min(...cotes));
    assert.ok(TREMBLES.every((t) => Math.abs(t.angle) < 0.1));
    const poids = (liste) => liste.reduce((n, t) => n + t.poids, 0);
    assert.ok(poids(TREMBLES.filter((t) => t.cote === 0)) >= poids(TREMBLES) / 2);
});
