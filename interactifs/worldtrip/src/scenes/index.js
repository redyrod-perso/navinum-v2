/*
 * Catalogue des scènes livrées avec le jeu (#387). Une scène est choisie par son identifiant, jamais par un chemin :
 * `src/scenes/<id>/plan.json` (limites, départ, obstacles, emplacements nommés, couleurs, texte décrivant la scène)
 * et son modèle `public/<plan.modele>`, construit par `outils/blender/<id>.py` à partir du même plan.
 */
import marche from './marche/plan.json';
import village from './village/plan.json';

export const SCENES = { marche, village };
export const SCENE_PAR_DEFAUT = 'marche';

/** Scène d'identifiant `id`, ou null si le catalogue ne la connaît pas. */
export function scene(id) {
    return Object.hasOwn(SCENES, id) ? SCENES[id] : null;
}
