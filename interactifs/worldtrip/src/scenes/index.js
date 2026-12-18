/*
 * Catalogue des scènes livrées avec le jeu (#387). Une scène est choisie par son identifiant, jamais par un chemin :
 * `src/scenes/<id>/plan.json` (limites, départ, obstacles, emplacements nommés, couleurs, texte décrivant la scène)
 * et son modèle `public/<plan.modele>`, construit par `outils/blender/<id>.py` à partir du même plan. Une grande scène
 * (`marseille`, #487, #488) a à la place des `quartiers` : modèles et terrains hors Git (ressources, #485).
 */
import marche from './marche/plan.json';
import marseille from './marseille/plan.json';
import village from './village/plan.json';

export const SCENES = { marche, village, marseille };
export const SCENE_PAR_DEFAUT = 'marche';

/** Scène d'identifiant `id`, ou null si le catalogue ne la connaît pas. */
export function scene(id) {
    return Object.hasOwn(SCENES, id) ? SCENES[id] : null;
}
