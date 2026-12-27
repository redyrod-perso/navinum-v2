/*
 * Position du joueur gardée dans la mémoire (#687), sans DOM ni moteur 3D (testé par `npm test`) : seul, il est replacé là où il était.
 *
 * En mémoire, dans la progression de la ville : `position: [x, z, angle, rang de la destination, niveau]` (décimètres, centièmes de
 * radian), environ 45 octets. Elle ne vaut que dans cette destination et à ce niveau. Toujours la dernière position à pied.
 */
import { degager, libre, RAYON } from './deplacement.js';
import { distance } from './proximite.js';

/** Temps le plus court entre deux écritures quand le joueur se promène (ms), et déplacement qui en vaut une (m). */
export const CADENCE = 15000;
export const BOUGE = 1;

const arrondi = (n, pas) => Math.round(n * pas) / pas;

/** { x, z, angle, destination, niveau } → valeur de la mémoire ; null : rien à garder. */
export const positionAEcrire = (p) => (p
    ? [arrondi(p.x, 10), arrondi(p.z, 10), arrondi(Math.atan2(Math.sin(p.angle), Math.cos(p.angle)), 100), p.destination, p.niveau] : null);

/** Valeur de la mémoire → { x, z, angle, destination, niveau }, ou null si elle est absente ou abîmée. */
export function lirePosition(valeur, voyage) {
    if (!Array.isArray(valeur)) return null;
    const [x, z, angle, destination, niveau] = valeur;
    if (![x, z, angle].every(Number.isFinite) || !Number.isInteger(destination) || !voyage[destination]) return null;
    return { x, z, angle, destination, niveau: typeof niveau === 'string' ? niveau : null };
}

/** `position` si elle vaut dans cette destination, à ce niveau ; sinon null. */
export const positionIci = (position, { destination, niveau }) => (
    position && position.destination === destination && position.niveau === (niveau ?? null) ? position : null);

/** Deux voyages réunis : la première position (celle qu'on vient de quitter d'abord) qui vaut où le voyage reprend. */
export const positionReunie = (positions, ou) => positions.find((p) => positionIci(p, ou)) ?? positions.find(Boolean) ?? null;

/** Position revérifiée dans la scène : elle-même, sinon le point libre le plus proche ; null : aucun, on part du départ. */
export function placeLibre({ x, z, angle }, obstacles, limites) {
    const p = degager({ x, z }, obstacles, limites);
    const dedans = p.x >= limites.minX + RAYON && p.x <= limites.maxX - RAYON && p.z >= limites.minZ + RAYON && p.z <= limites.maxZ - RAYON;
    return dedans && libre(p.x, p.z, RAYON, obstacles) ? { ...p, angle } : null;
}

/** Le lieu nommé le plus proche de `position` : son nom, ou null si la scène n'en a pas. */
export const lieuLePlusProche = (lieux, position) => (
    lieux.length ? lieux.reduce((a, b) => (distance(b, position) < distance(a, position) ? b : a)).nom : null);

/** Quand écrire : `ecrite(position, t)` à chaque sauvegarde ; `due(position, t, { depart })` : bougé depuis, et (sauf au départ) pas trop tôt. */
export function veillePosition() {
    let derniere = null;
    let quand = -Infinity;
    return {
        ecrite(position, maintenant) {
            derniere = position && { ...position };
            quand = maintenant;
        },
        due(position, maintenant, { depart = false } = {}) {
            if (!position || (!depart && maintenant - quand < CADENCE)) return false;
            return !derniere || derniere.niveau !== position.niveau || derniere.destination !== position.destination
                || distance(derniere, position) >= (depart ? 0.1 : BOUGE);
        },
    };
}
