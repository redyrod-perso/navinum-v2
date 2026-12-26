/*
 * Vues de l'essai « musée » (#672), sans DOM ni moteur 3D (testé par `npm test`) : centre et cercle du tour de drone de chaque
 * vue, vue à hauteur d'homme, lumière rasante. Le recul libre et l'orientation sont ceux du jeu (src/logique/camera.js), comme le
 * tour d'arrivée (#670) ; ici le tour est régulier et en boucle.
 */
import { directionRecul, reculLibre } from '../../src/logique/camera.js';

/** Durée d'un tour (s). */
export const DUREE_TOUR = 24;

/**
 * `centre` : point visé (altitude comprise) ; `recul`, `tangage` : cercle du tour ; `homme` : œil à 1,65 m du sol `sol`, qui regarde
 * vers `vers` ; `angles` : lacets (degrés) des images comparées.
 */
export const VUES = {
    bourse: {
        titre: 'Place de la Bourse',
        centre: { x: -64, y: 13.6, z: -10 }, recul: 42, reculMin: 14, tangage: 0.17,
        homme: { x: -26, z: 4, vers: { x: -64, y: 11, z: -10 } },
        angles: [270, 60, 180],
    },
    quinconces: {
        titre: 'Esplanade des Quinconces',
        centre: { x: -159.5, y: 15, z: -483.4 }, recul: 46, reculMin: 26, tangage: 0.2,
        homme: { x: -196, z: -470, vers: { x: -159, y: 14, z: -484 } },
        angles: [90, 320, 200],
    },
};
export const HAUTEUR_OEIL = 1.65;

/** Lumière en plus de celles du plan : matin d'hiver, soleil bas au sud-sud-est, presque dans le plan des façades du quai. */
export const RASANTE = {
    titre: 'Matin rasant',
    soleil: { direction: [-0.5, -0.36, -0.8], couleur: [1, 0.85, 0.66], intensite: 3.4 },
    hemisphere: 0.32, environnement: 0.95,
    ciel: { teinte: [1, 1, 1], clarte: 0.5, nuages: 0.45 },
    brume: 1, ombres: { obscurite: 0.12 },
    tons: { exposition: 1.45, contraste: 1.16, saturation: 24 },
};
export const LUMIERES = { actuelle: 'apres-midi', rasante: 'rasante' };

/**
 * Obstacles qui arrêtent la caméra : tous, sauf le monument au milieu du tour (fontaine, colonnes), qu'elle doit pouvoir laisser
 * passer devant elle ; elle reste à plus de `reculMin` m, donc au-delà de lui.
 */
export function obstaclesDuTour(vue, obstacles) {
    const { x, z } = vue.centre;
    const loin = (o, a, b) => Math.max(Math.abs(o.min[a] - b), Math.abs(o.max[a] - b));
    return obstacles.filter((o) => !o.min || !o.max || Math.hypot(loin(o, 0, x), loin(o, 2, z)) > vue.reculMin * Math.cos(vue.tangage));
}

/** Œil et cible du tour pour un `lacet` ; le recul est raccourci s'il touchait un obstacle (obstaclesDuTour(), liste indexée). */
export function oeilDuTour(vue, { lacet, tangage = vue.tangage, recul = vue.recul }, obstacles = []) {
    const d = directionRecul({ lacet, tangage });
    const libre = reculLibre(vue.centre, d, recul, obstacles);
    const { x, y, z } = vue.centre;
    return { oeil: { x: x + d.x * libre, y: y + d.y * libre, z: z + d.z * libre }, cible: { x, y: y - 4, z }, libre };
}

/** Lacet du tour à `t` secondes : régulier, la fin rejoint le début. */
export const lacetDuTour = (t) => (2 * Math.PI * t) / DUREE_TOUR;
