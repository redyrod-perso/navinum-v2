/*
 * Murs et caméra (#518) : on ne passe jamais derrière un mur, ni avec le personnage ni avec la caméra, et le recul de
 * la caméra ne fait plus d'aller-retour contre les obstacles. Cas unitaires (mur de biais, coin, pas de temps long,
 * arrivée dans un obstacle, faisceau, hystérésis), puis parcours le long des façades des vrais terrains de Marseille
 * (ressources hors Git : tests sautés s'ils sont absents).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import {
    DELAI_RETOUR, MARGE, PLAN_PROCHE, RECUL_COURT, RECUL_MIN, REGARD_MAX, TANGAGE_MAX, TANGAGE_MONTEE, directionRecul, distanceCylindre, distanceObstacle,
    distancePrisme, monteeVoulue, obstaclesPourCamera, placerCamera, planProche, reculDepart, reculLibre, regardReleve, suivreRecul, visee,
} from '../src/logique/camera.js';
import { PAS_MAX, RAYON, avancer, degager, libre, obstaclesAuSol, pasPersonnage } from '../src/logique/deplacement.js';
import { departDuRang } from '../src/logique/equipe.js';
import { indexer } from '../src/logique/grille.js';
import { dansPolygone } from '../src/logique/terrain.js';
import { terrainsDe } from './aide-terrains.js';

const proche = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
const limites = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };

/** Polygone au sol (prisme de 0 à `haut`), avec sa boîte englobante comme lireTerrain(). */
function polygone(points, haut = 12) {
    const xs = points.map((p) => p[0]);
    const zs = points.map((p) => p[1]);
    return { polygone: points, min: [Math.min(...xs), -1000, Math.min(...zs)], max: [Math.max(...xs), haut, Math.max(...zs)] };
}

/** Immeuble de biais : un losange (carré tourné de 45°) centré en (0, 0), de demi-diagonale 10. */
const losange = polygone([[0, -10], [10, 0], [0, 10], [-10, 0]]);

/** Le segment a → b traverse-t-il le prisme ? (échantillonné au centimètre) */
function traverse(a, b, o) {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 0.01);
    for (let i = 1; i <= n; i++) {
        const x = a.x + ((b.x - a.x) * i) / n;
        const y = a.y + ((b.y - a.y) * i) / n;
        const z = a.z + ((b.z - a.z) * i) / n;
        if (y >= o.min[1] && y <= o.max[1] && dansPolygone(x, z, o.polygone)) return true;
    }
    return false;
}

test('caméra : immeuble de biais, point visé dans sa boîte englobante mais hors de lui', () => {
    // (6, 6) est dans la boîte [-10, 10]² du losange, mais dehors (|x| + |z| = 12 > 10)
    const perso = { x: 6, z: 6 };
    assert.ok(!dansPolygone(6, 6, losange.polygone));
    // Caméra qui recule vers le centre du losange (lacet : elle regarde vers +x +z)
    const cam = { lacet: Math.PI / 4, tangage: 0.1 };
    const depuis = visee(perso);
    const recul = reculLibre(depuis, directionRecul(cam), 6, [losange]);
    assert.ok(recul < 6, `recul ${recul} : la caméra entrerait dans le mur`);
    const { position } = placerCamera(perso, cam, recul);
    assert.ok(!traverse(depuis, position, losange), 'aucun mur entre le personnage et la caméra');
    // Le mur est à 12/√2 − 10/√2 = √2 m (au sol) du personnage le long de la diagonale : recul ≈ √2 − marge
    assert.ok(recul <= Math.SQRT2 / Math.cos(cam.tangage) - MARGE + 1e-6, `recul ${recul}`);
});

test('caméra : prisme exact (devant, à côté, au-dessus du toit, depuis l’intérieur, polygone en L)', () => {
    const o = { x: -20, y: 1.5, z: 0 };
    proche(distancePrisme(o, { x: 1, y: 0, z: 0 }, losange), 10);
    assert.equal(distancePrisme({ x: -20, y: 1.5, z: 20 }, { x: 1, y: 0, z: 0 }, losange), Infinity);
    assert.equal(distancePrisme({ x: -20, y: 13, z: 0 }, { x: 1, y: 0, z: 0 }, losange), Infinity, 'au-dessus du toit');
    assert.equal(distancePrisme({ x: 0, y: 1.5, z: 0 }, { x: 1, y: 0, z: 0 }, losange), Infinity, 'depuis l’intérieur');
    // Rayon qui monte et passe au-dessus du toit (12 m) avant d'atteindre le mur
    const monte = { x: -0.8, y: 0.6, z: 0 };
    assert.equal(distancePrisme({ x: -20, y: 10, z: 0 }, monte, losange), Infinity);
    // Polygone en L : le rayon traverse le creux du L sans s'arrêter, puis entre dans la seconde branche
    const l = polygone([[0, 0], [10, 0], [10, 2], [2, 2], [2, 10], [0, 10]]);
    proche(distancePrisme({ x: 5, y: 1, z: 5 }, { x: -1, y: 0, z: 0 }, l), 3);
    assert.equal(distanceObstacle({ x: 5, y: 1, z: 5 }, { x: 0, y: 0, z: 1 }, l), Infinity);
    // Cylindre (pilier, tonneau)
    const pilier = { cercle: { x: 5, z: 0, r: 1 }, min: [4, 0, -1], max: [6, 4, 1] };
    proche(distanceCylindre({ x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, pilier), 4);
    assert.equal(distanceCylindre({ x: 0, y: 1, z: 1.5 }, { x: 1, y: 0, z: 0 }, pilier), Infinity);
    assert.equal(distanceObstacle({ x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, { mer: {} }), Infinity, 'la mer n’arrête pas la caméra');
});

test('caméra : le bord de l’écran ne traverse pas un mur que le rayon central évite', () => {
    // Mur fin au nord-ouest, dont l'arête passe à 0,15 m de l'axe du recul (vers -z) : le rayon central passe à côté
    const mur = polygone([[-5, -4], [-0.15, -4], [-0.15, -3.8], [-5, -3.8]]);
    const cam = { lacet: 0, tangage: 0 };
    const recul = reculLibre({ x: 0, y: 1.5, z: 0 }, directionRecul(cam), 6, [mur]);
    assert.ok(recul < 3.8, `recul ${recul} : le bord gauche de l'image entrerait dans le mur`);
});

test('caméra le long d’un mur : le recul ne fait pas d’aller-retour (hystérésis)', () => {
    // Façade irrégulière : le recul libre alterne entre 2 m (un pilastre) et 5 m (le retrait) toutes les 0,2 s
    const dt = 1 / 60;
    let etat = reculDepart(5);
    const vus = [];
    for (let i = 0; i < 132; i++) {
        const voulu = Math.floor(i / 12) % 2 === 0 ? 2 : 5;
        etat = suivreRecul(etat, voulu, 5, dt);
        if (i >= 60) vus.push(etat.recul); // une fois l'approche finie
    }
    assert.ok(Math.max(...vus) - Math.min(...vus) < 1e-2, `recul entre ${Math.min(...vus)} et ${Math.max(...vus)}`);
    // Une fois le mur passé, le recul revient après le délai, en douceur, jusqu'au zoom du joueur
    etat = { ...etat, recul: 2 };
    let t = 0;
    while (etat.recul < 5 && t < 5) {
        const avant = etat.recul;
        etat = suivreRecul(etat, 5, 5, dt);
        t += dt;
        if (t < DELAI_RETOUR - dt) assert.equal(etat.recul, 2, 'pas de retour avant le délai');
        assert.ok(etat.recul - avant < 0.2, 'retour sans saut (une image : quelques centimètres)');
    }
    assert.equal(etat.recul, 5);
    // Sans mur, le recul suit le zoom du joueur sans délai, dans les deux sens
    assert.equal(suivreRecul(etat, 6, 6, dt).recul, 6);
    assert.equal(suivreRecul(etat, 4, 4, dt).recul, 4);
    // Mouvements réduits : après le délai, retour d'un coup
    let r = suivreRecul(reculDepart(5), 2, 5, dt);
    for (let k = 0; k * dt < DELAI_RETOUR + dt; k++) r = suivreRecul(r, 5, 5, dt, { reduit: true });
    r = suivreRecul(r, 5, 5, dt, { reduit: true });
    assert.equal(r.recul, 5);
});

test('caméra : un mur qui surgit la rapproche en douceur, sans bond dans le dos du personnage', () => {
    const dt = 1 / 60;
    let etat = reculDepart(5);
    let i = 0;
    for (; etat.recul > 1.05 && i < 60; i++) {
        const avant = etat.recul;
        etat = suivreRecul(etat, 1, 5, dt);
        assert.ok(avant - etat.recul < 0.75, 'quelques dizaines de centimètres par image au plus');
        // Pendant ce temps, le mur traversé n'est pas dessiné, le personnage si
        const proche = planProche(etat.recul, 1);
        assert.ok(proche >= etat.recul - 1 && proche <= etat.recul - 0.5);
    }
    assert.ok(i * dt < 0.5, 'dégagée en moins d’une demi-seconde');
    assert.equal(planProche(3, 3), PLAN_PROCHE);
    assert.equal(suivreRecul(reculDepart(5), 1, 5, dt, { reduit: true }).recul, 1, 'mouvements réduits : aussitôt');
});

test('caméra : dos à une haute façade, elle monte, garde du recul et regarde les lieux, pas le sol', () => {
    const facade = polygone([[-10, 2.5], [10, 2.5], [10, 12], [-10, 12]], 15);
    const cam = { lacet: Math.PI, tangage: 0.35 };
    const depuis = visee({ x: 0, z: 0 });
    for (const distance of [5, 9]) {
        const montee = monteeVoulue(depuis, cam, distance, [facade]);
        const recul = reculLibre(depuis, directionRecul({ ...cam, tangage: cam.tangage + montee }), distance, [facade]);
        assert.ok(montee > 0 && recul >= RECUL_COURT, `${distance} m : recul ${recul}`);
    }
    // Collé à la façade : montée bornée, regard relevé, la caméra ne change pas de place
    const collee = polygone([[-10, 0.6], [10, 0.6], [10, 12], [-10, 12]], 15);
    const montee = monteeVoulue(depuis, cam, 5, [collee]);
    assert.ok(cam.tangage + montee <= TANGAGE_MONTEE + 1e-9);
    const haute = { ...cam, tangage: cam.tangage + montee };
    const sans = placerCamera({ x: 0, z: 0 }, haute, 2);
    const avec = placerCamera({ x: 0, z: 0 }, haute, 2, regardReleve(montee));
    assert.deepEqual(avec.position, sans.position);
    const pente = ({ position, cible }) => Math.asin((position.y - cible.y) / 2);
    proche(pente(sans) - pente(avec), REGARD_MAX);
    assert.equal(regardReleve(0), 0);
});

test('caméra : recul trop court contre un mur bas → elle monte au lieu de se coller au dos', () => {
    // Muret de 3 m de haut juste derrière le personnage (vers +z)
    const muret = polygone([[-10, 1], [10, 1], [10, 3], [-10, 3]], 3);
    const perso = { x: 0, z: 0 };
    const cam = { lacet: Math.PI, tangage: 0.2 }; // regarde vers -z : la caméra recule vers +z, dans le muret
    const depuis = visee(perso);
    assert.ok(reculLibre(depuis, directionRecul(cam), 5, [muret]) < RECUL_COURT);
    const montee = monteeVoulue(depuis, cam, 5, [muret]);
    assert.ok(montee > 0 && cam.tangage + montee <= TANGAGE_MAX + 1e-9);
    const haute = { ...cam, tangage: cam.tangage + montee };
    assert.ok(reculLibre(depuis, directionRecul(haute), 5, [muret]) >= RECUL_COURT);
    // Rien derrière : pas de montée
    assert.equal(monteeVoulue(depuis, { lacet: 0, tangage: 0.2 }, 5, [muret]), 0);
});

test('personnage : glisse le long d’un mur de biais au lieu de s’y arrêter', () => {
    // Façade orientée à 30° de l'axe x, personnage au sud ; on pousse vers -x, à 30° contre elle : les deux
    // composantes du pas (x seul, z seul) entrent dans le mur, seul un pas de biais le longe
    const a = Math.PI / 6;
    const mur = polygone([[0, 0], [40 * Math.cos(a), -40 * Math.sin(a)], [40 * Math.cos(a), -40 * Math.sin(a) - 5], [0, -5]]);
    const n = { x: Math.sin(a), z: Math.cos(a) }; // normale sortante (vers le sud-est)
    const depart = { x: 20 * Math.cos(a) + n.x * 0.36, z: -20 * Math.sin(a) + n.z * 0.36 };
    assert.ok(libre(depart.x, depart.z, RAYON, [mur]));
    let p = depart;
    for (let i = 0; i < 50; i++) p = avancer(p, { x: -0.1, z: 0 }, [mur], limites);
    assert.ok(depart.x - p.x > 2, `avancé de ${(depart.x - p.x).toFixed(2)} m seulement`);
    assert.ok(libre(p.x, p.z, RAYON, [mur]), 'jamais dans le mur');
});

test('personnage : dans un coin rentrant, il s’arrête sans entrer dans les murs', () => {
    // Coin en V (deux façades de biais qui se rejoignent en (0, -2)), on pousse droit dans la pointe depuis le creux
    const gauche = polygone([[0, 0], [-20, -12], [-20, -14], [0, -2]]);
    const droite = polygone([[0, 0], [20, -12], [20, -14], [0, -2]]);
    const obstacles = [gauche, droite];
    let p = { x: 0.3, z: -10 };
    for (let i = 0; i < 400; i++) {
        p = avancer(p, { x: 0, z: 0.05 }, obstacles, limites);
        assert.ok(libre(p.x, p.z, RAYON, obstacles), `dans un mur en (${p.x}, ${p.z})`);
    }
    assert.ok(p.z < -2 && p.z > -4, `arrêté devant la pointe (z=${p.z})`);
});

test('personnage : un pas de temps long ne traverse pas un mur mince', () => {
    const mur = polygone([[-10, -0.05], [10, -0.05], [10, 0.05], [-10, 0.05]]);
    const etat = { x: 0, z: 0.5, angle: Math.PI };
    // 5 s d'onglet en arrière-plan, en courant vers le nord, droit dans le mur
    const suite = pasPersonnage(etat, { x: 0, y: -1, intensite: 1 }, { lacet: Math.PI, course: true, dt: 5, obstacles: [mur], limites });
    assert.ok(suite.z > 0.05 + RAYON - 1e-9, `traversé : z=${suite.z}`);
    assert.ok(Math.hypot(suite.x - etat.x, suite.z - etat.z) <= 4.6 * PAS_MAX + 1e-9);
});

test('téléportation dans un obstacle : le personnage est posé sur le point libre le plus proche', () => {
    const halle = polygone([[-3, -3], [3, -3], [3, 3], [-3, 3]]);
    const obstacles = [halle];
    // Arrivée au milieu de la halle (voyage rapide, ferry-boat, départ mal placé)
    const p = departDuRang({ x: 0.5, z: 2.5, angle: 0 }, 0, obstacles, limites);
    assert.ok(libre(p.x, p.z, RAYON, obstacles), `posé dans l'obstacle en (${p.x}, ${p.z})`);
    assert.ok(Math.hypot(p.x - 0.5, p.z - 2.5) < 1.2, 'au plus près de l’arrivée voulue (bord sud)');
    // Et il peut repartir
    const suite = avancer(p, { x: 0, z: 1 }, obstacles, limites);
    assert.ok(suite.z > p.z);
    // À plusieurs : chacun est libre
    for (let rang = 1; rang < 4; rang++) {
        const q = departDuRang({ x: 0, z: 0, angle: 0 }, rang, obstacles, limites);
        assert.ok(libre(q.x, q.z, RAYON, obstacles));
    }
    // Arrivée libre : inchangée
    assert.deepEqual(degager({ x: 10, z: 10 }, obstacles, limites), { x: 10, z: 10 });
});

/* --------------------------------------------------------------------------------------------------------------
 * Vrais terrains de Marseille
 * ------------------------------------------------------------------------------------------------------------ */

const plan = JSON.parse(readFileSync(new URL('../src/scenes/marseille/plan.json', import.meta.url)));
const terrains = terrainsDe(plan);
const absent = !terrains && 'ressources/terrains absent (blender -b -P outils/blender/marseille.py)';

test('Marseille : en longeant les façades (quai des Belges, Canebière, halles), jamais dans un mur ni caméra derrière', { skip: absent }, () => {
    const camera = indexer(terrains.obstacles);
    const sol = indexer([...obstaclesAuSol(terrains.obstacles), { nom: 'mer', mer: terrains.relief }]);
    const polygones = terrains.obstacles.filter((o) => o.polygone);
    const departs = ['fraternite', 'canebiere', 'noailles'].map((id) => plan.lieux.find((l) => l.id === id))
        .concat(plan.emplacements.filter((e) => /halle|capucins|delacroix/.test(e.id)).slice(0, 4));
    assert.ok(departs.length >= 3);
    let pas = 0;
    let gene = 0;
    for (const lieu of departs) {
        let etat = { ...departDuRang({ x: lieu.x, z: lieu.z, angle: lieu.angle ?? 0 }, 0, sol, plan.limites), angle: 0 };
        assert.ok(libre(etat.x, etat.z, RAYON, sol), `départ ${lieu.id} dans un obstacle`);
        // Marche puis course, en changeant de direction toutes les 2 s (le personnage finit contre les façades)
        for (let i = 0; i < 1200; i++) {
            const lacet = Math.floor(i / 120) * 2.3 + lieu.x;
            const suite = pasPersonnage(etat, { x: 0, y: -1, intensite: 1 }, {
                lacet, course: i % 240 >= 120, dt: 1 / 30, obstacles: sol, limites: plan.limites,
            });
            etat = { ...etat, ...suite };
            pas++;
            assert.ok(libre(etat.x, etat.z, RAYON, sol), `${lieu.id} : dans un obstacle en (${etat.x}, ${etat.z})`);
            // Caméra derrière le personnage (lacet de la marche), aucun bâtiment entre elle et la visée
            const cam = { lacet, tangage: 0.35 };
            const depuis = { ...visee(etat), y: 1.5 };
            const recul = reculLibre(depuis, directionRecul(cam), 6, camera);
            if (recul < 6) gene++;
            const { position } = placerCamera({ ...etat, y: 0 }, cam, recul);
            if (recul > RECUL_MIN) {
                const x0 = Math.min(depuis.x, position.x) - 1;
                const x1 = Math.max(depuis.x, position.x) + 1;
                const z0 = Math.min(depuis.z, position.z) - 1;
                const z1 = Math.max(depuis.z, position.z) + 1;
                for (const o of polygones.filter((q) => q.min[0] <= x1 && q.max[0] >= x0 && q.min[2] <= z1 && q.max[2] >= z0)) {
                    assert.ok(!traverse(depuis, position, o), `${lieu.id} : caméra derrière ${o.nom} en (${etat.x}, ${etat.z})`);
                }
            }
        }
    }
    assert.ok(gene > 0, 'le parcours a bien longé des murs');
    assert.ok(pas > 0);
});

test('place de la Bourse : frôler un réverbère ou une pile de barriques ne bouge pas la caméra', () => {
    // La pile : 1,6 m de haut, 10 cm de plus que le point visé
    const pile = { ...polygone([[1, 0], [4, 0], [4, 3], [1, 3]], 1.6) };
    const reverbere = { cercle: { x: 0, z: 8, r: 0.2 }, min: [-0.2, 0, 7.8], max: [0.2, 4.5, 8.2] };
    const camera = indexer(obstaclesPourCamera([pile, reverbere], () => 0));
    for (let z = -4; z < 12; z += 0.05) {
        const depuis = visee({ x: 0.5, z });
        for (let k = 0; k < 24; k++) {
            const vue = { lacet: (k * Math.PI) / 12, tangage: 0.35 };
            assert.equal(monteeVoulue(depuis, vue, 5, camera), 0);
            assert.equal(reculLibre(depuis, directionRecul(vue), 5, camera), 5);
        }
    }
});

test('toute ville : chaque tente ou baraque de ses règles (`abris`) a son toit en pente dans son plan (`toits`)', () => {
    const lire = (url) => JSON.parse(readFileSync(url));
    const ign = new URL('../outils/ign/', import.meta.url);
    // La première ville, Marseille, a ses règles à la racine ; les autres, dans un dossier à leur nom
    const villes = [['marseille', new URL('1880.json', ign)], ...readdirSync(ign, { withFileTypes: true })
        .filter((d) => d.isDirectory() && existsSync(new URL(`${d.name}/1880.json`, ign)))
        .map((d) => [d.name, new URL(`${d.name}/1880.json`, ign)])];
    assert.ok(villes.some(([ville]) => ville === 'bordeaux'));
    for (const [ville, regles] of villes) {
        const places = (liste = []) => liste.map(({ id, x, z }) => [id, x, z]);
        const { toits } = lire(new URL(`../src/scenes/${ville}/plan.json`, import.meta.url));
        assert.deepEqual(places(toits), places(lire(regles).abris), `${ville} : recopiez \`abris\` dans \`toits\` du plan (outils/README.md)`);
        for (const t of toits ?? []) assert.ok(t.bas > 0 && t.haut > t.bas, `${ville}, ${t.id} : bas et haut du toit`);
    }
});

test('tentes du quai : la caméra suit la toile en pente, sans mur invisible au bord', () => {
    // Tente de 15 × 8 m, faîte le long de z, en terrain à 3 m ; le personnage au pied du long côté (x = 4)
    const tente = { polygone: [[-4, -7.5], [-4, 7.5], [4, 7.5], [4, -7.5]], min: [-4, -1000, -7.5], max: [4, 7.8, 7.5] };
    const [pente] = obstaclesPourCamera([tente], () => 3, [{ x: 0, z: 0, bas: 0.35, haut: 4.8 }]);
    const depuis = visee({ x: 4.4, y: 3, z: 0 });
    const vers = (lacet, tangage) => reculLibre(depuis, directionRecul({ lacet, tangage }), 5, [pente]);
    assert.ok(reculLibre(depuis, directionRecul({ lacet: Math.PI / 2, tangage: 0.35 }), 5, [tente]) < 0.7, 'avant : collée au dos');
    assert.ok(vers(Math.PI / 2, 0.35) > 1.5, `dos à la tente : ${vers(Math.PI / 2, 0.35)}`);
    assert.equal(vers(Math.PI / 2, 0.95), 5, 'un peu plus haut, elle passe au-dessus de la toile');
    assert.equal(vers(-Math.PI / 2, 0.35), 5, 'face à la tente, rien ne la gêne');
    // Un pignon, lui, est droit
    const pignon = visee({ x: 0, y: 3, z: 8 });
    assert.ok(reculLibre(pignon, directionRecul({ lacet: 0, tangage: 0.35 }), 5, [pente]) < 0.7);
    // La hauteur du toit est juste : sous la toile à 2 m du bord (2,6 m), pas au-dessus
    const a = distanceObstacle({ x: 2, y: 9, z: 0 }, { x: 0, y: -1, z: 0 }, pente);
    proche(9 - a, 3 + 0.35 + 4.45 / 2);
});
