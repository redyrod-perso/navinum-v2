/*
 * Aide aux tests (#810) : trajets témoins de la caméra dans les vraies villes, rejoués image par image sans le jeu, et ce qu'on y mesure.
 */
import { readFileSync } from 'node:fs';
import { terrainsDe } from './aide-terrains.js';
import { obstaclesPourCamera } from '../src/logique/camera.js';
import { degager, obstaclesAuSol, pasPersonnage } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { hauteurAffichee } from '../src/logique/terrain.js';

const DT = 1 / 30;
/** Rues étroites (`axe` : lacet dans l'axe de la rue) et monuments dont on fait le tour, par ville. */
export const TRAJETS = [
    { nom: 'Bordeaux, rue Saint-James', ville: 'bordeaux', x: -171, z: 662, axe: 0 },
    { nom: 'Bordeaux, tour de la Grosse Cloche', ville: 'bordeaux', x: -167.3, z: 680.5, centre: { x: -171, z: 692 } },
    { nom: 'Bordeaux, tour de Saint-Michel', ville: 'bordeaux', x: 225, z: 800, centre: { x: 238, z: 792 } },
    { nom: 'Marseille, rue du Panier', ville: 'marseille', x: -519, z: -448, axe: 2.749 },
    { nom: 'Nantes, passage vers Sainte-Croix', ville: 'nantes', x: 244, z: -222, axe: 2.356 },
    { nom: 'La Rochelle, rue de la Grosse Horloge', ville: 'la-rochelle', x: 0, z: 0, axe: 0.393 },
];

const villes = new Map();
/** { plan, sol, camera, pieds } d'une ville, ou null (terrains absents). */
export function villeDe(id) {
    if (!villes.has(id)) {
        const plan = JSON.parse(readFileSync(new URL(`../src/scenes/${id}/plan.json`, import.meta.url)));
        const terrains = terrainsDe(plan);
        const sol = terrains && ((x, z) => hauteurAffichee(terrains.relief, x, z));
        const tous = terrains && [...plan.obstacles, ...terrains.obstacles];
        villes.set(id, terrains && {
            plan, sol, camera: indexer(obstaclesPourCamera(tous, sol, plan.toits)),
            pieds: indexer([...obstaclesAuSol(tous), { nom: 'mer', mer: terrains.relief }]),
        });
    }
    return villes.get(id);
}

/**
 * Rejoue un trajet : marche dans l'axe en balayant du regard, demi-tour, retour, puis un tour complet sur place (ou marche autour du monument
 * en le regardant). `suivre(image)` : { vise, vue: { lacet, tangage }, distance, sol, obstacles, dt } → { recul, tangage, position }.
 */
export function rejouer(trajet, suivre, { distance = 6, tangage = 0.24 } = {}) {
    const { plan, sol, camera, pieds } = villeDe(trajet.ville);
    let p = { ...degager({ x: trajet.x, z: trajet.z }, pieds, plan.limites), angle: 0, vitesse: 0, allure: 'repos' };
    const images = [];
    let sens = 1;
    let repere = p;
    for (let i = 0; i * DT < 32; i += 1) {
        const t = i * DT;
        let lacet;
        let cap;
        if (trajet.centre) {
            lacet = Math.atan2(trajet.centre.x - p.x, trajet.centre.z - p.z);
            // Bloqué contre un mur : on repart de l'autre côté
            if (i % 15 === 14) {
                if (Math.hypot(p.x - repere.x, p.z - repere.z) < 0.3) sens = -sens;
                repere = p;
            }
            cap = { x: sens, y: 0, intensite: 1 };
        } else {
            const demi = Math.PI * Math.max(0, Math.min(1, (t - 11) / 1.5));
            const tour = 2 * Math.PI * Math.max(0, Math.min(1, (t - 23) / 8));
            lacet = trajet.axe + demi + tour + 0.4 * Math.sin(t * 0.9) * (t < 23 ? 1 : 0);
            cap = { x: 0, y: -1, intensite: t < 23 ? 1 : 0 };
        }
        p = { ...p, ...pasPersonnage(p, cap, { lacet, course: false, dt: DT, obstacles: pieds, limites: plan.limites }) };
        images.push({ t, ...suivre({ vise: { x: p.x, y: sol(p.x, p.z), z: p.z }, vue: { lacet, tangage }, distance, sol, obstacles: camera, dt: DT }) });
    }
    return images;
}

/** Mesures d'un trajet, par seconde : `sauts` (recul > 6 m/s ou angle > 45°/s), `retours` (l'angle repart dans l'autre sens d'au moins 3°), chemin de l'angle (°) et du recul (m) ; angle le plus haut (°). */
export function mesurer(images) {
    const duree = images.length * DT;
    const DEGRES = 180 / Math.PI;
    const m = { sauts: 0, retours: 0, angle: 0, recul: 0, haut: 0, reculMoyen: 0 };
    let [sens, extreme] = [0, images[0].tangage];
    let enSaut = false;
    images.forEach((v, i) => {
        m.haut = Math.max(m.haut, v.tangage * DEGRES);
        m.reculMoyen += v.recul / images.length;
        if (!i) return;
        const da = (v.tangage - images[i - 1].tangage) * DEGRES;
        const dr = v.recul - images[i - 1].recul;
        m.angle += Math.abs(da) / duree;
        m.recul += Math.abs(dr) / duree;
        const saut = Math.abs(dr) / DT > 6 || Math.abs(da) / DT > 45;
        if (saut && !enSaut) m.sauts += 1 / duree;
        enSaut = saut;
        const ecart = (v.tangage - extreme) * DEGRES;
        if (sens * ecart > 0 || (sens === 0 && Math.abs(ecart) >= 3)) {
            sens = Math.sign(ecart);
            extreme = v.tangage;
        } else if (sens * ecart <= -3) {
            m.retours += 1 / duree;
            sens = -sens;
            extreme = v.tangage;
        }
    });
    return m;
}
