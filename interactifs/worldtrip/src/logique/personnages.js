/**
 * Personnages réalistes (#519) : modèles MakeHuman générés par outils/blender/humains.py (ressources hors du build),
 * décrits par src/personnages.json (animations, foulées, triangles par matière), que le jeu passe ici.
 *
 * Les animations `marche` et `course` sont des captures de mouvement en boucle qui n'avancent pas : le jeu déplace le
 * personnage. Pour que les pieds ne glissent pas, l'animation est jouée à la vitesse du personnage : une foulée (deux
 * pas) par cycle, donc une vitesse de lecture `vitesse / (foulée / durée)`.
 */
import { VITESSE_COURSE, VITESSE_MARCHE } from './deplacement.js';

/** Animations attendues de tout personnage humain (mêmes noms que le personnage low poly d'avant). */
export const ANIMATIONS = Object.freeze(['repos', 'marche', 'course', 'interaction']);

/** Vitesse de lecture bornée : un personnage à peine poussé ne piétine pas au ralenti extrême. */
export const CADENCE_MIN = 0.3;
export const CADENCE_MAX = 2.5;

const NOMINALE = { marche: VITESSE_MARCHE, course: VITESSE_COURSE };

/** Vitesse au sol (m/s) de l'animation `allure` jouée telle quelle : foulée / durée ; null sans foulée. */
export function vitesseAuSol(allure, animations) {
    const a = animations?.[allure];
    return a?.foulee > 0 && a?.duree > 0 ? a.foulee / a.duree : null;
}

/**
 * Vitesse de lecture (speedRatio de Babylon.js) de l'animation `allure` d'un personnage qui avance à `vitesse` m/s (à
 * défaut, ou à l'arrêt : la vitesse de cette allure dans le jeu). 1 pour une animation sans foulée (repos,
 * interaction) ; bornée par CADENCE_MIN et CADENCE_MAX.
 */
export function cadence(allure, vitesse, animations) {
    const auSol = vitesseAuSol(allure, animations);
    if (!auSol) return 1;
    const v = vitesse > 0 ? vitesse : (NOMINALE[allure] ?? auSol);
    return Math.min(CADENCE_MAX, Math.max(CADENCE_MIN, v / auSol));
}
