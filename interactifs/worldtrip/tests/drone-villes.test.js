/*
 * Plan de drone dans chaque ville (#670) : tour d'arrivée au point de départ, et trajets de tous les véhicules, sur les vrais
 * obstacles. Toute scène de src/scenes/ est parcourue, une ville nouvelle comprise ; sans ses terrains (dans Git, #794), seuls
 * les obstacles de son plan comptent.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import {
    RECUL_JOUEUR, TANGAGE_JOUEUR, TANGAGE_MAX, TANGAGE_MIN, directionRecul, lisserMontee, monteePente, monteeVoulue, obstaclesPourCamera, placerCamera, reculDepart, reculLibre, suivreRecul, visee,
} from '../src/logique/camera.js';
import { ecartAngle, libre, obstaclesAuSol } from '../src/logique/deplacement.js';
import { RACCORD_MAX, TANGAGE_DRONE, cercleDuTour, creerDrone, vueDeDrone } from '../src/logique/drone.js';
import { GABARITS, aBord, assiette, destinationsDepuis, finDeTraversee, lireVehicule, placeABord, positionBateau, toitDuBateau, traversee } from '../src/logique/ferry.js';
import { indexer } from '../src/logique/grille.js';
import { hauteurSol } from '../src/logique/terrain.js';
import { terrainsDe } from './aide-terrains.js';

const dossier = new URL('../src/scenes/', import.meta.url);
const villes = readdirSync(dossier).filter((v) => existsSync(new URL(`${v}/plan.json`, dossier)));
const dt = 1 / 20;

for (const ville of villes) {
    const plan = JSON.parse(readFileSync(new URL(`${ville}/plan.json`, dossier)));
    const terrains = terrainsDe(plan);
    const sol = terrains ? (x, z) => hauteurSol(terrains.relief, x, z) : () => 0;
    const obstacles = indexer(obstaclesPourCamera([...(plan.obstacles ?? []), ...(terrains?.obstacles ?? [])], sol, plan.toits));

    test(`${ville} : le tour d'arrivée fait 360° sans toucher un mur, plus haut et plus loin que la vue du joueur`, () => {
        const { x, z, angle } = plan.depart;
        const joueur = { x, z, angle, y: sol(x, z) };
        const cercle = cercleDuTour(joueur, obstacles, { sol });
        const depuis = visee(joueur);
        for (let a = 0; a < 2 * Math.PI; a += 0.05) {
            const d = directionRecul({ lacet: angle + a, tangage: cercle.tangage });
            assert.ok(reculLibre(depuis, d, cercle.distance, obstacles) > cercle.distance - 0.6, `mur à ${a.toFixed(2)} rad`);
            assert.ok(depuis.y + d.y * cercle.distance > sol(depuis.x + d.x * cercle.distance, depuis.z + d.z * cercle.distance) + 0.5, 'sous le sol');
        }
        assert.ok(cercle.distance >= 7 && cercle.tangage >= TANGAGE_DRONE, JSON.stringify(cercle));
    });

    if (plan.quartiers) test(`${ville} : à pied, la caméra reste au-dessus du sol dans les pentes, même rapprochée par un mur (#665, #678)`, { skip: terrains ? false : 'terrains absents (voir tests/terrains.test.js)' }, () => {
        const auSol = indexer(obstaclesAuSol([...plan.obstacles, ...terrains.obstacles, { nom: 'mer', mer: terrains.relief }]));
        const { minX, maxX, minZ, maxZ } = plan.limites;
        const points = [];
        // Partout où le sol monte de plus de 8 %, et tout le long des escaliers
        for (let x = minX; x < maxX; x += 9) for (let z = minZ; z < maxZ; z += 9) {
            if (Math.hypot(sol(x + 5, z) - sol(x - 5, z), sol(x, z + 5) - sol(x, z - 5)) > 0.8 && libre(x, z, 0.35, auSol)) points.push([x, z]);
        }
        for (const r of terrains.relief.rampes) for (let t = 0; t < r.longueur; t += 0.5) points.push([r.x + r.ux * t, r.z + r.uz * t]);
        for (const [x, z] of points) for (const [distance, tangage] of [[8, TANGAGE_MIN], [11, TANGAGE_DRONE]]) for (let k = 0; k < 8; k += 1) {
            const joueur = { x, z, y: sol(x, z) };
            const vue = { lacet: (k * Math.PI) / 4, tangage };
            const montee = Math.max(monteePente(visee(joueur), vue, distance, sol), monteeVoulue(visee(joueur), vue, distance, obstacles));
            const cam = { ...vue, tangage: Math.min(TANGAGE_MAX, tangage + montee) };
            const { position: p } = placerCamera(joueur, cam, reculLibre(visee(joueur), directionRecul(cam), distance, obstacles));
            assert.ok(p.y > sol(p.x, p.z) + 0.25, `${x.toFixed(1)}, ${z.toFixed(1)}, lacet ${k}, recul ${distance} : ${(p.y - sol(p.x, p.z)).toFixed(2)} m`);
        }
    });

    const ligne = lireVehicule(plan);
    if (!ligne) continue;
    const gabarit = GABARITS[ligne.forme];
    for (const depuis of ligne.embarcaderes) for (const vers of destinationsDepuis(ligne, depuis.id).map((d) => d.arret.id)) {
        test(`${ville}, ${ligne.nom}, ${depuis.id} → ${vers} : la caméra reste derrière le joueur, haute et reculée`, () => {
            const tr = traversee(ligne, depuis.id, vers);
            const drone = creerDrone();
            let lacet = 0;
            let montee = 0;
            let recul = reculDepart(RECUL_JOUEUR);
            let images = 0;
            let bonnes = 0;
            let avant = null;
            for (let t = 0; t < tr.duree; t += dt) {
                const b = positionBateau(tr, t);
                const y = gabarit.aTerre ? assiette(b, sol, gabarit.aTerre.demi).y : 0;
                const joueur = { ...aBord(b, placeABord(0, gabarit.places)), y: y + gabarit.plancher, angle: b.angle };
                const pas = drone.pas({ reste: 0, aBord: true, commande: { x: 0, y: 0, intensite: 0 }, lacet, angle: b.angle, dt, degagee: () => false });
                lacet = pas.lacet;
                const vue = { lacet, tangage: TANGAGE_JOUEUR };
                const plane = vueDeDrone(vue, RECUL_JOUEUR, pas.part);
                vue.tangage = plane.tangage;
                const mobiles = [toitDuBateau({ ...b, y }, gabarit.toit)];
                montee = lisserMontee(montee, monteeVoulue(visee(joueur), vue, plane.distance, obstacles, mobiles), dt);
                const cam = { ...vue, tangage: Math.min(TANGAGE_MAX, vue.tangage + montee) };
                recul = suivreRecul(recul, reculLibre(visee(joueur), directionRecul(cam), plane.distance, obstacles, mobiles), plane.distance, dt);
                if (t > 3) {
                    images += 1;
                    assert.ok(Math.abs(ecartAngle(lacet, b.angle)) < 0.6, `derrière lui à ${t.toFixed(1)} s`);
                    assert.ok(cam.tangage >= TANGAGE_DRONE - 1e-9);
                    if (recul.recul > 7) bonnes += 1;
                    assert.ok(Math.abs(ecartAngle(avant.lacet, lacet)) < 0.13, 'virage en douceur');
                }
                avant = { lacet };
            }
            const { lieu } = finDeTraversee(tr);
            const place = aBord(positionBateau(tr, tr.duree), placeABord(0, gabarit.places));
            assert.ok(Math.hypot(place.x - lieu.x, place.z - lieu.z) < RACCORD_MAX - 2, 'descente sans coupure de caméra');
            assert.ok(bonnes / images > 0.97, `reculée ${Math.round((100 * bonnes) / images)} % du trajet`);
        });
    }
}
