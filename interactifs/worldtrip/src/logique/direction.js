/*
 * Bulle de direction (#675), sans DOM ni moteur 3D (testé par `npm test`) : pendant la super course (elan.js), si le joueur
 * file vers un endroit où il n'y a rien à voir, une petite bulle lui montre de quel côté aller. Affichage :
 * src/ecrans/direction.js.
 */
import { choisirCible } from './compagnon.js';
import { ecartAngle } from './deplacement.js';
import { angleVers, distance } from './proximite.js';

/** Un point utile est « devant » dans ce cône (radians, de chaque côté de la course), jusqu'à cette distance (m). */
export const CONE = Math.PI / 4;
export const PORTEE_DEVANT = 80;
/** Au-delà de cet écart (radians) avec la vue, la cible est dans le dos : demi-tour. */
const DOS = (3 * Math.PI) / 4;
/** Temps d'affichage (ms), et temps entre le début de deux bulles. */
export const DUREE_DIRECTION = 2500;
export const ENTRE_DEUX = 20000;
/** La même réponse doit tenir ce temps (ms) avant de se montrer : le joueur est peut-être en train de tourner. */
export const STABLE = 300;

/** Ce qui vaut le détour : la cible de l'objectif, les missions à confier, ce qui reste à découvrir, sans ordre. */
export function pointsUtiles({ points, marques, objectif = null, vus }) {
    const utiles = points.filter((p) => marques.offres?.has(p.id) || p.type === 'objet' || !vus.has(p.id));
    return objectif?.cible ? [...utiles, objectif.cible] : utiles;
}

/**
 * Côté où aller, vu de la caméra (`lacet`) : 'gauche', 'droite' ou 'demi-tour' ; null s'il n'y a rien à dire : un point utile
 * est devant, la cible de « Où aller ? » est déjà dans cette direction (même plus loin) ou en face de la caméra, ou il n'y a pas
 * de cible. `angle` : direction de la course.
 */
export function coteOuAller({ position, angle, lacet, points, marques, objectif = null, vus }) {
    const devant = (p) => Math.abs(ecartAngle(angle, angleVers(position, p))) <= CONE;
    if (pointsUtiles({ points, marques, objectif, vus }).some((p) => distance(position, p) <= PORTEE_DEVANT && devant(p))) return null;
    const cible = choisirCible({ position, points, objectif, vus })?.point;
    if (!cible || devant(cible)) return null;
    const ecart = ecartAngle(lacet, angleVers(position, cible));
    if (Math.abs(ecart) <= CONE) return null;
    if (Math.abs(ecart) >= DOS) return 'demi-tour';
    return ecart > 0 ? 'gauche' : 'droite'; // la droite de l'écran est à −90° de la vue (deplacement.js directionMonde())
}

/**
 * Suivi de la bulle : `pas({ maintenant, elan, libre, ...ce que demande coteOuAller() })`, à chaque image, rend le côté à montrer
 * ou null. `elan` : super course en cours ; `libre` : ni panneau, ni autre bulle. Une bulle montrée garde son côté.
 */
export function suiviDirection() {
    let montree = null;
    let attendue = null;
    let derniere = -Infinity;
    return {
        pas({ maintenant, elan, libre, ...course }) {
            if (montree && (!libre || maintenant - derniere >= DUREE_DIRECTION)) montree = null;
            if (montree) return montree;
            const cote = elan && libre && maintenant - derniere >= ENTRE_DEUX ? coteOuAller(course) : null;
            if (!cote) attendue = null;
            else if (attendue?.cote !== cote) attendue = { cote, depuis: maintenant };
            else if (maintenant - attendue.depuis >= STABLE) {
                montree = cote;
                derniere = maintenant;
                attendue = null;
            }
            return montree;
        },
    };
}
