/*
 * Caméra à la 3e personne, sans DOM ni moteur 3D (testé par `npm test`). Repère et angles : voir deplacement.js.
 *
 * La caméra tourne autour d'un point au-dessus des épaules du personnage : `lacet` est la direction horizontale dans
 * laquelle elle regarde, `tangage` sa hauteur (0 = à l'horizontale, vers π/2 = au-dessus), `distance` son recul. Elle
 * ne passe jamais derrière un mur : son recul est raccourci jusqu'au premier obstacle sur la ligne de vue.
 */
import { obstaclesPres } from './grille.js';

export const HAUTEUR_VISEE = 1.5;
export const TANGAGE_MIN = 0.05;
export const TANGAGE_MAX = 1.25;
export const DISTANCE_MIN = 2;
export const DISTANCE_MAX = 9;
/** Écart gardé entre la caméra et le mur qui l'arrête (m), et recul minimal quand un mur est tout près. */
export const MARGE = 0.3;
export const RECUL_MIN = 0.6;

export function cameraDepart(angle) {
    return { lacet: angle, tangage: 0.35, distance: 5 };
}

/**
 * Tourne la caméra d'un glissement (dx, dy) en pixels (souris bouton enfoncé, ou doigt à droite de l'écran).
 * `sensibilite` : radians par pixel ; `inverser` : axe vertical inversé (réglage du menu).
 */
export function orbiter(camera, dx, dy, { sensibilite = 0.005, inverser = false } = {}) {
    const sens = inverser ? -1 : 1;
    return {
        ...camera,
        lacet: camera.lacet - dx * sensibilite,
        tangage: borner(camera.tangage + sens * dy * sensibilite, TANGAGE_MIN, TANGAGE_MAX),
    };
}

/** Zoom : `facteur` > 1 recule (molette vers soi, doigts qui se rapprochent), < 1 avance ; borné. */
export function zoomer(camera, facteur) {
    return { ...camera, distance: borner(camera.distance * facteur, DISTANCE_MIN, DISTANCE_MAX) };
}

/** Point visé (au-dessus des épaules du personnage en { x, z }). */
export function visee(personnage) {
    return { x: personnage.x, y: (personnage.y ?? 0) + HAUTEUR_VISEE, z: personnage.z };
}

/** Direction unitaire du point visé vers la caméra. */
export function directionRecul(camera) {
    const h = Math.cos(camera.tangage);
    return { x: -Math.sin(camera.lacet) * h, y: Math.sin(camera.tangage), z: -Math.cos(camera.lacet) * h };
}

/**
 * Distance parcourue depuis `origine` dans `direction` (unitaire) avant d'entrer dans une boîte (min, max), ou
 * Infinity. Méthode des tranches ; une origine déjà dans la boîte ne compte pas (0 serait un faux blocage).
 */
export function distanceBoite(origine, direction, boite) {
    let entree = -Infinity;
    let sortie = Infinity;
    const axes = ['x', 'y', 'z'];
    for (let i = 0; i < 3; i++) {
        const o = origine[axes[i]];
        const d = direction[axes[i]];
        if (Math.abs(d) < 1e-9) {
            if (o < boite.min[i] || o > boite.max[i]) return Infinity;
            continue;
        }
        let t1 = (boite.min[i] - o) / d;
        let t2 = (boite.max[i] - o) / d;
        if (t1 > t2) [t1, t2] = [t2, t1];
        entree = Math.max(entree, t1);
        sortie = Math.min(sortie, t2);
        if (entree > sortie) return Infinity;
    }
    return entree > 0 ? entree : Infinity;
}

/**
 * Recul possible sans traverser d'obstacle : `distance` voulue, raccourcie au premier obstacle moins la marge. Avec une
 * liste indexée (grille.js), seuls les obstacles à moins de `distance` du point visé sont testés.
 */
export function reculLibre(depuis, direction, distance, obstacles) {
    let libre = distance;
    for (const o of obstaclesPres(obstacles, depuis.x, depuis.z, distance + MARGE)) {
        if (!o.min) continue; // la mer n'arrête pas la caméra
        const t = distanceBoite(depuis, direction, o);
        if (t < libre + MARGE) libre = Math.min(libre, t - MARGE);
    }
    return Math.max(RECUL_MIN, Math.min(distance, libre));
}

/**
 * Recul affiché, d'une image à l'autre : il se raccourcit d'un coup (jamais un mur entre la caméra et le personnage),
 * et revient en douceur (sauf mouvements réduits, où il revient aussitôt).
 */
export function lisserRecul(actuel, voulu, dt, { reduit = false } = {}) {
    if (voulu <= actuel || reduit) return voulu;
    return actuel + (voulu - actuel) * Math.min(1, dt * 5);
}

/** Position de la caméra et point visé, pour un personnage en { x, z } et un recul donné. */
export function placerCamera(personnage, camera, recul) {
    const cible = visee(personnage);
    const d = directionRecul(camera);
    return { position: { x: cible.x + d.x * recul, y: cible.y + d.y * recul, z: cible.z + d.z * recul }, cible };
}

function borner(v, min, max) {
    return Math.max(min, Math.min(max, v));
}
