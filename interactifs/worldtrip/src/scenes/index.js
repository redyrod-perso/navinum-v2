/*
 * Catalogue des scènes livrées avec le jeu (#387). Une scène est choisie par son identifiant, jamais par un chemin :
 * `src/scenes/<id>/plan.json` (limites, départ, obstacles, emplacements nommés, couleurs, texte décrivant la scène)
 * et son modèle `public/<plan.modele>`, construit par `outils/blender/<id>.py` à partir du même plan. Une grande scène
 * (`marseille`, #487, #488 ; `bordeaux`, #551 ; `nantes`, #659 ; `la-rochelle`, #717 ; `paris`, #750 ; `lyon`, #859 ; `strasbourg`, #885) a à la place des `quartiers` : modèles et terrains hors Git (ressources,
 * #485), et une
 * `carte`, des `lieux` et des `plaques` de rue (#492, src/logique/carte.js). `enPreparation` (#551) : scène pas encore
 * proposée dans l'admin (outils/schema.js), ouverte seulement par `?scene=<id>` (essais, recette).
 */
import { lirePlaques } from '../logique/carte.js';
import { avecCouloirs } from '../logique/couloirs.js';
import planBordeaux from './bordeaux/plan.json';
import plaquesBordeaux from './bordeaux/plaques.json';
import marche from './marche/plan.json';
import planLaRochelle from './la-rochelle/plan.json';
import plaquesLaRochelle from './la-rochelle/plaques.json';
import passagesLyon from './lyon/passages.json';
import planLyon from './lyon/plan.json';
import plaquesLyon from './lyon/plaques.json';
import planMarseille from './marseille/plan.json';
import plaquesMarseille from './marseille/plaques.json';
import planNantes from './nantes/plan.json';
import plaquesNantes from './nantes/plaques.json';
import planParis from './paris/plan.json';
import plaquesParis from './paris/plaques.json';
import reliefs from './relief.json';
import planStrasbourg from './strasbourg/plan.json';
import village from './village/plan.json';

/** Grandes scènes (#492, #556, #663) : plaques de rue des carrefours, écrites par outils/ign/carte.py à côté du plan. */
const { ambiances } = planBordeaux; // communes aux villes, sauf « matin-rasant » : le build ne les garde qu'une fois (vite.config.js)
const marseille = { ...planMarseille, ambiances: { ...ambiances, ...planMarseille.ambiances }, plaques: lirePlaques(plaquesMarseille) };
const bordeaux = { ...planBordeaux, plaques: lirePlaques(plaquesBordeaux) };
const nantes = { ...planNantes, ambiances: { ...ambiances, ...planNantes.ambiances }, plaques: lirePlaques(plaquesNantes) };
const laRochelle = { ...planLaRochelle, ambiances: { ...ambiances, ...planLaRochelle.ambiances }, plaques: lirePlaques(plaquesLaRochelle) };
const paris = { ...planParis, ambiances: { ...ambiances, ...planParis.ambiances }, plaques: lirePlaques(plaquesParis) };
const lyon = { ...avecCouloirs(planLyon, passagesLyon), ambiances: { ...ambiances, ...planLyon.ambiances }, plaques: lirePlaques(plaquesLyon), lueurs: () => import('./lyon/lueurs.json') }; // lueurs (#865) : 60 Ko, lus avec la ville seulement
const strasbourg = { ...planStrasbourg, ambiances: { ...ambiances, ...planStrasbourg.ambiances } }; // ni carte ni plaques encore (#886) : aucune plaque écrite dans cette ville

export const SCENES = { marche, village, marseille, bordeaux, nantes, 'la-rochelle': laRochelle, paris, lyon, strasbourg };
// Cases du sol dessinées autrement que la règle (#814, outils/relief.mjs) ; une ville relevée d'avance attend sa scène
for (const [id, releve] of Object.entries(reliefs)) if (SCENES[id]) SCENES[id].releveRelief = releve;
export const SCENE_PAR_DEFAUT = 'marche';

/** Scène d'identifiant `id`, ou null si le catalogue ne la connaît pas. */
export function scene(id) {
    return Object.hasOwn(SCENES, id) ? SCENES[id] : null;
}
