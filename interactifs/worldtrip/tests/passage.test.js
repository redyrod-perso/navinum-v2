/*
 * Passages couverts où l'on marche (#864) : on les traverse ici sans 3D, sur les vrais terrains, aller et retour, seul, avec Lou et un coéquipier.
 * La caméra garde toujours le joueur en vue et ne tourne jamais seule. Hors d'un passage, et dans une ville sans passage, rien ne change.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { creerCadre } from '../src/logique/cadre.js';
import { TANGAGE_JOUEUR } from '../src/logique/camera.js';
import { avecCouloirs, dansCouloir, distancePassage } from '../src/logique/couloirs.js';
import { clarteEn, creerCadrePassage, creerSuiviPassage, opaciteCoequipier } from '../src/logique/passage.js';
import { chemin } from '../src/logique/trajet.js';
import { lirePlan } from '../outils/ign/trajets.mjs';
import { FACONS, TRAVERSEES, allerRetour, chargerVille, rejouer, relier } from '../outils/mesure/passages.mjs';

const lire = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const terrainsDeVille = (ville) => lirePlan(ville).quartiers.map((q) => readFileSync(new URL(`../ressources/${q.terrain}`, import.meta.url)));
const lyon = chargerVille('lyon', terrainsDeVille('lyon'));
const ign = new URL('../outils/ign/', import.meta.url).pathname;
let absent = false;
try {
    execFileSync('python3', ['--version']);
} catch {
    absent = 'python3 absent';
}
const python = (script) => execFileSync('python3', ['-c', `import json, sys\nsys.path.insert(0, ${JSON.stringify(ign)})\nimport villes\nvilles.choisir('lyon')\nimport passages, terrain\nd, _ = terrain.charger()\n${script}`],
    { encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'pipe'] });

for (const [id, points] of Object.entries(TRAVERSEES.lyon)) {
    const tour = allerRetour(points);
    const etapes = relier(tour, lyon);
    for (const [nom, options] of Object.entries(FACONS)) {
        test(`${id}, ${nom} : on traverse et on revient, joueur toujours en vue, Lou et un coéquipier suivent`, () => {
            const r = rejouer(lyon, tour[0], etapes, options);
            assert.ok(r.fini, 'bloqué en route');
            assert.ok(!r.dansUnMur, 'dans un mur');
            assert.equal(r.louSauts + r.amiSauts, 0);
            assert.ok(r.louLoin < 2 && r.amiLoin < 4, `Lou à ${r.louLoin} m, coéquipier à ${r.amiLoin} m`);
            const dedans = r.images.filter((i) => i.part > 0.95);
            assert.ok(dedans.length > 60, `${dedans.length} images sous les maisons`);
            assert.ok(r.images.filter((i) => i.masque).length / r.images.length < 0.01, 'joueur caché');
            for (const i of dedans) assert.ok(i.recul > 0.7, `caméra à ${i.recul.toFixed(2)} m`);
            r.images.forEach((i, k) => {
                const avant = r.images[k - 1];
                if (!(avant?.part > 0 && i.part > 0)) return;
                assert.ok(Math.abs(i.recul - avant.recul) < 0.2, `recul : ${Math.abs(i.recul - avant.recul).toFixed(2)} m d'un coup`);
                assert.ok(Math.abs(i.tangage - avant.tangage) < 0.035, 'hauteur : à-coup');
            });
        });
    }
}

test('caméra : joystick seul, elle garde la direction choisie ; mouvements réduits : aucun glissement', () => {
    const points = TRAVERSEES.lyon['cour-de-la-galerie'];
    const etapes = relier(points, lyon);
    const r = rejouer(lyon, points[0], etapes, { doigt: false });
    assert.equal(new Set(r.images.map((i) => i.lacet)).size, 1);
    const reduit = rejouer(lyon, points[0], etapes, { reduit: true });
    assert.ok(reduit.fini);
    for (const i of reduit.images) assert.ok(i.part === 0 || i.part === 1, `part ${i.part}`);
});

test('sans le suivi des passages, Lou prendrait du retard : c\'est lui qui la garde tout près', () => {
    const tour = allerRetour(TRAVERSEES.lyon['longue-allee']);
    const etapes = relier(tour, lyon);
    const habituel = rejouer(lyon, tour[0], etapes, { course: true, doigt: false, dansLesPas: false });
    assert.ok(habituel.louLoin > 2 || habituel.louSauts > 0, `${habituel.louLoin} m`);
});

test('hors d\'un passage, la caméra est celle d\'avant, à l\'identique ; Lou suit comme d\'habitude', () => {
    const [avant, apres] = [creerCadre(6), creerCadrePassage(creerCadre(6), lyon.plan.couloirs)];
    const suivi = creerSuiviPassage(lyon.plan.couloirs);
    for (let k = 0; k < 300; k += 1) {
        const p = { x: 11 + k * 0.01, z: -150 + k * 0.1 }; // rue Saint-Jean, devant la porte puis plus loin
        assert.ok(!dansCouloir(p, lyon.plan.couloirs, 0.6));
        const args = { vise: { ...p, y: lyon.sol(p.x, p.z) }, vue: { lacet: k * 0.02, tangage: TANGAGE_JOUEUR }, plane: { distance: 6, regard: 0.15 }, sol: lyon.sol, obstacles: lyon.camera, dt: 1 / 30 };
        const { part, ...place } = apres.pas(args);
        assert.equal(part, 0);
        assert.deepEqual(place, avant.pas(args));
        assert.equal(suivi.pas({ ...p, mode: 'suivre' }, { ...p, angle: 0, vitesse: 2 }, { dt: 1 / 30, obstacles: lyon.pieds, limites: lyon.plan.limites }), false);
    }
});

test('seules les villes qui ont des passages en reçoivent ; la marge réduite des chemins ne vaut que près d\'eux', () => {
    for (const id of ['marseille', 'bordeaux', 'nantes', 'la-rochelle', 'paris']) {
        const plan = lirePlan(id);
        assert.ok(!plan.couloirs && !plan.limites.etroits && !plan.modelePassages, id);
    }
    // Un trou de 1,44 m dans un long mur : infranchissable par un chemin, sauf s'il est dans un couloir
    const obstacles = [{ min: [-50, 0, -0.2], max: [-0.72, 3, 0.2] }, { min: [0.72, 0, -0.2], max: [50, 3, 0.2] }];
    const limites = { minX: -50, maxX: 50, minZ: -50, maxZ: 50 };
    const [de, a] = [{ x: 0, z: -4 }, { x: 0, z: 4 }];
    assert.equal(chemin(de, a, { obstacles, limites, portee: 1 }), null);
    const couloir = (x) => avecCouloirs({ limites }, { clarte: [], passages: [{ id: 'essai', haut: 2.7, emprise: [[x - 1, -3], [x + 1, -3], [x + 1, 3], [x - 1, 3]] }] });
    assert.ok(chemin(de, a, { obstacles, limites: couloir(0).limites, portee: 1 }));
    assert.equal(chemin(de, a, { obstacles, limites: couloir(20).limites, portee: 1 }), null);
});

test('clarté : entière dehors et dans les cours, plus basse sous les maisons, jamais noire ; un coéquipier collé à la caméra s\'efface', () => {
    const { plan } = lyon;
    const cour = plan.emplacements.find((e) => e.id === 'cour-de-la-longue-allee');
    assert.equal(clarteEn(plan.depart, plan), 1);
    assert.equal(clarteEn(cour, plan), 1);
    const dedans = plan.clarte.map(([x, z]) => clarteEn({ x, z }, plan));
    assert.ok(Math.min(...dedans) >= 0.28 && Math.min(...dedans) < 0.7, `${Math.min(...dedans)}`);
    assert.equal(opaciteCoequipier(0.5), 0);
    assert.equal(opaciteCoequipier(3), 1);
    assert.ok(opaciteCoequipier(1.4) > 0 && opaciteCoequipier(1.4) < 1);
    assert.ok(distancePassage(plan.depart, plan.couloirs, 'longue-allee') > 45, 'pas dessiné depuis le départ');
    assert.equal(distancePassage({ x: -10, z: -160.7 }, plan.couloirs, 'longue-allee'), 0);
});

test('passages.json est à jour avec 1880.json ; un couloir qui n\'en touche aucun autre est refusé', { skip: absent }, () => {
    const ecrit = JSON.parse(python("print(json.dumps(passages.scene(d)))"));
    const { passages, clarte } = lire('../src/scenes/lyon/passages.json');
    assert.deepEqual({ passages: ecrit.passages, clarte: ecrit.clarte }, { passages, clarte });
    assert.throws(() => python("d['passages'][0]['couloirs'][2]['a'] = [-41.5, -174.5]\npassages.lire(d)"), /ne débouche pas/);
});

test('angles (retouches.py) : un angle est déplacé ou ôté, un point qui ne tombe sur aucun est refusé', { skip: absent }, () => {
    const bouger = (points) => python(`import retouches\nb = [{'emprise': [[0, 0], [4, 0], [4, 3], [0, 3]]}, {'emprise': [[9, 9], [10, 9], [10, 10]]}]
print(json.dumps(retouches.bouger_angles(b, {'id': 'essai', 'points': json.loads('${JSON.stringify(points)}')})))`);
    assert.deepEqual(JSON.parse(bouger([[[4, 3], [5, 3]], [[0, 3], null]])).map((b) => b.emprise), [[[0, 0], [4, 0], [5, 3]], [[9, 9], [10, 9], [10, 10]]]);
    assert.throws(() => bouger([[[7, 7], null]]), /aucun angle/);
});
