/*
 * Catalogue des scènes livrées avec le jeu (#387). Une scène est choisie par son identifiant, jamais par un chemin :
 * `src/scenes/<id>/plan.json` (limites, départ, obstacles, emplacements nommés, couleurs, texte décrivant la scène)
 * et son modèle `public/<plan.modele>`, construit par `outils/blender/<id>.py` à partir du même plan. Une grande scène
 * (`marseille`, #487, #488) a à la place des `quartiers` : modèles et terrains hors Git (ressources, #485), et une
 * `carte`, des `lieux` et des `plaques` de rue (#492, src/logique/carte.js).
 */
import marche from './marche/plan.json';
import planMarseille from './marseille/plan.json';
import plaquesMarseille from './marseille/plaques.json';
import village from './village/plan.json';

/** Marseille (#492) : plaques de rue des carrefours, écrites par outils/ign/carte.py à côté du plan. */
const marseille = { ...planMarseille, plaques: plaquesMarseille.plaques };

export const SCENES = { marche, village, marseille };
export const SCENE_PAR_DEFAUT = 'marche';

/** Scène d'identifiant `id`, ou null si le catalogue ne la connaît pas. */
export function scene(id) {
    return Object.hasOwn(SCENES, id) ? SCENES[id] : null;
}
