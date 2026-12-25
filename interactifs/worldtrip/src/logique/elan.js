/*
 * Super course : au bout de COURSE_AVANT s de course sans s'arrêter, si la voie est libre devant, le personnage court
 * très vite pendant DUREE s, puis reprend sa course normale (et peut recommencer COURSE_AVANT s plus tard). Pour les
 * longues distances d'une grande ville. Sans DOM ni moteur 3D (testé par `npm test`).
 */
import { RAYON, VITESSE_COURSE, libre } from './deplacement.js';

export const COURSE_AVANT = 5;
/** Durée (s) : celle du son (src/sons/elan.mp3). */
export const DUREE = 3.9;
/**
 * Vitesse (m/s). Pas plus : à plusieurs, les positions partent toutes les 250 ms, et deux positions trop éloignées passent pour
 * une téléportation (equipe.js, INTERPOLATION.teleport).
 */
export const VITESSE_ELAN = 12;
/** Voie libre (m) demandée pour s'élancer, puis gardée devant soi : en dessous, il ralentit avant l'obstacle. */
export const LIBRE_DEPART = 15;
export const LIBRE_PENDANT = 5;
/** Temps (s) pour atteindre la pleine vitesse, et pour revenir à la course normale. */
const MONTEE = 0.4;
const FACTEUR = VITESSE_ELAN / VITESSE_COURSE;

/** `couru` : s de course d'affilée ; `reste` : s d'élan restantes (0 : pas d'élan) ; `facteur` : multiplie la vitesse. */
export const sansElan = () => ({ couru: 0, reste: 0, facteur: 1 });

/** La voie est-elle libre sur `longueur` m depuis `position` dans la direction `angle` ? */
export function voieLibre(position, angle, longueur, obstacles, limites) {
    const dx = Math.sin(angle);
    const dz = Math.cos(angle);
    for (let d = RAYON; d <= longueur; d += RAYON) {
        const x = position.x + dx * d;
        const z = position.z + dz * d;
        if (x < limites.minX + RAYON || x > limites.maxX - RAYON || z < limites.minZ + RAYON || z > limites.maxZ - RAYON) return false;
        if (!libre(x, z, RAYON, obstacles)) return false;
    }
    return true;
}

/**
 * Une image : `court` (le joueur demande à courir et avance vraiment), `degage(m)` (voieLibre() devant lui). Rend
 * { elan (à garder), evenement: 'debut' | 'fin' | null }. S'arrêter de courir coupe l'élan aussitôt.
 */
export function pasElan(elan, { court, dt, degage }) {
    if (!court) return { elan: sansElan(), evenement: elan.reste > 0 ? 'fin' : null };
    let { couru, reste } = elan;
    let evenement = null;
    if (reste > 0) {
        reste = Math.max(0, reste - dt);
        if (reste > 0 && !degage(LIBRE_PENDANT)) reste = 0;
        if (reste === 0) {
            couru = 0;
            evenement = 'fin';
        }
    } else {
        couru += dt;
        if (couru >= COURSE_AVANT && degage(LIBRE_DEPART)) {
            reste = DUREE;
            evenement = 'debut';
        }
    }
    const pas = ((FACTEUR - 1) * dt) / MONTEE;
    const facteur = reste > 0 ? Math.min(FACTEUR, elan.facteur + pas) : Math.max(1, elan.facteur - pas);
    return { elan: { couru, reste, facteur }, evenement };
}
