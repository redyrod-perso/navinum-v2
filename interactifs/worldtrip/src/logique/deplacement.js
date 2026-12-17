/*
 * Déplacement du personnage sur la place, sans DOM ni moteur 3D (testé par `npm test`).
 *
 * Repère du jeu : mètres, x vers l'est, y vers le haut, z vers le sud. Un angle `a` (radians) désigne la direction
 * horizontale (sin a, cos a) : 0 = vers +z, π = vers -z. Le personnage est un cercle de rayon RAYON au sol ; les
 * obstacles sont des boîtes (min, max) ou, pour leur base, des cercles (`cercle: { x, z, r }`), des polygones
 * (`polygone`, boîte englobante en min/max) ou la mer d'un relief (`mer`, src/logique/terrain.js) : voir src/scenes/<id>/plan.json.
 * Une liste d'obstacles peut être indexée par `indexer()` (src/logique/grille.js) : même résultat, plus rapide.
 */
import { obstaclesPres } from './grille.js';
import { hauteurSol, NIVEAU_MER, touchePolygone } from './terrain.js';

export const RAYON = 0.35;
/** Hauteur du personnage : un obstacle qui commence plus haut (toit de l'arcade) ne l'arrête pas. */
export const HAUTEUR = 1.8;
export const VITESSE_MARCHE = 2.2;
export const VITESSE_COURSE = 4.6;
/** Pas de temps le plus long pris en compte (s) : après un onglet en arrière-plan, pas de saut à travers un mur. */
export const PAS_MAX = 0.1;
/** Vitesse de rotation du personnage vers sa direction de marche (radians par seconde). */
export const VITESSE_ROTATION = 10;

/**
 * Commande à l'écran (x vers la droite, y vers le bas, comme le joystick et les flèches) → direction au sol, selon
 * l'angle horizontal `lacet` de la caméra (direction dans laquelle elle regarde). Rend { x, z } de longueur ≤ 1.
 */
export function directionMonde(commande, lacet) {
    const avant = { x: Math.sin(lacet), z: Math.cos(lacet) };
    // Droite de la caméra en repère droit, y vers le haut : avant × haut
    const droite = { x: -Math.cos(lacet), z: Math.sin(lacet) };
    const x = commande.x * droite.x - commande.y * avant.x;
    const z = commande.x * droite.z - commande.y * avant.z;
    const longueur = Math.hypot(x, z);
    return longueur > 1 ? { x: x / longueur, z: z / longueur } : { x, z };
}

/** Obstacles qui arrêtent le personnage (leur bas est sous sa tête). */
export function obstaclesAuSol(obstacles) {
    return obstacles.filter((o) => o.mer || o.min[1] < HAUTEUR);
}

/** Sans les objets ramassés (obstacles marqués « objet », src/logique/voyage.js) : ils ont quitté la place. */
export function sansObjetsRamasses(obstacles, ramasses) {
    return obstacles.filter((o) => !o.objet || !ramasses.includes(o.objet));
}

/** Le cercle (x, z, rayon) touche-t-il l'obstacle ? */
export function touche(x, z, rayon, obstacle) {
    if (obstacle.polygone) return touchePolygone(x, z, rayon, obstacle);
    if (obstacle.mer) return hauteurSol(obstacle.mer, x, z) <= NIVEAU_MER;
    if (obstacle.cercle) {
        const { x: cx, z: cz, r } = obstacle.cercle;
        return Math.hypot(x - cx, z - cz) < r + rayon;
    }
    const px = Math.max(obstacle.min[0], Math.min(x, obstacle.max[0]));
    const pz = Math.max(obstacle.min[2], Math.min(z, obstacle.max[2]));
    return Math.hypot(x - px, z - pz) < rayon;
}

/** Le cercle (x, z, rayon) est-il libre ? Avec une liste indexée (grille.js), seuls les obstacles voisins sont testés. */
export function libre(x, z, rayon, obstacles) {
    return !obstaclesPres(obstacles, x, z, rayon).some((o) => touche(x, z, rayon, o));
}

/**
 * Avance de `deplacement` { x, z } (mètres) depuis `position` { x, z } : bloqué par les obstacles et les limites de la
 * place, en glissant le long d'un mur (l'axe libre continue). Le déplacement est découpé en petits pas pour ne jamais
 * traverser un obstacle mince. Rend la nouvelle position.
 */
export function avancer(position, deplacement, obstacles, limites, rayon = RAYON) {
    const longueur = Math.hypot(deplacement.x, deplacement.z);
    const pas = Math.max(1, Math.ceil(longueur / (rayon / 2)));
    let { x, z } = position;
    for (let i = 0; i < pas; i++) {
        const nx = borner(x + deplacement.x / pas, limites.minX + rayon, limites.maxX - rayon);
        if (libre(nx, z, rayon, obstacles)) x = nx;
        const nz = borner(z + deplacement.z / pas, limites.minZ + rayon, limites.maxZ - rayon);
        if (libre(x, nz, rayon, obstacles)) z = nz;
    }
    return { x, z };
}

/** Angle le plus court de `depuis` vers `vers`, ramené dans ]-π, π]. */
export function ecartAngle(depuis, vers) {
    let d = (vers - depuis) % (2 * Math.PI);
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d <= -Math.PI) d += 2 * Math.PI;
    return d;
}

/** Tourne l'angle `angle` vers `cible` d'au plus `vitesse × dt` radians. */
export function tournerVers(angle, cible, dt, vitesse = VITESSE_ROTATION) {
    const d = ecartAngle(angle, cible);
    const max = vitesse * dt;
    return Math.abs(d) <= max ? cible : angle + Math.sign(d) * max;
}

/**
 * Un pas de temps du personnage. `etat` = { x, z, angle } ; `commande` = { x, y, intensite } (0 à 1) à l'écran ;
 * `course` : Maj enfoncée (ou joystick poussé à fond). Rend { x, z, angle, vitesse, allure } où `allure` choisit
 * l'animation : 'repos', 'marche' ou 'course'.
 */
export function pasPersonnage(etat, commande, { lacet, course, dt, obstacles, limites }) {
    const temps = Math.min(Math.max(dt, 0), PAS_MAX);
    const intensite = Math.max(0, Math.min(1, commande.intensite ?? 0));
    const direction = directionMonde(commande, lacet);
    if (intensite === 0 || (direction.x === 0 && direction.z === 0) || temps === 0) {
        return { x: etat.x, z: etat.z, angle: etat.angle, vitesse: 0, allure: 'repos' };
    }
    const vitesseVoulue = (course ? VITESSE_COURSE : VITESSE_MARCHE) * intensite;
    const longueur = Math.hypot(direction.x, direction.z);
    const ux = direction.x / longueur;
    const uz = direction.z / longueur;
    const arrivee = avancer(etat, { x: ux * vitesseVoulue * temps, z: uz * vitesseVoulue * temps }, obstacles, limites);
    const vitesse = Math.hypot(arrivee.x - etat.x, arrivee.z - etat.z) / temps;
    const angle = tournerVers(etat.angle, Math.atan2(ux, uz), temps);
    return { ...arrivee, angle, vitesse, allure: allure(vitesse) };
}

/** Animation selon la vitesse réelle (m/s) : contre un mur, le personnage ne marche pas sur place. */
export function allure(vitesse) {
    if (vitesse < 0.2) return 'repos';
    return vitesse > (VITESSE_MARCHE + VITESSE_COURSE) / 2 ? 'course' : 'marche';
}

function borner(v, min, max) {
    return Math.max(min, Math.min(max, v));
}
