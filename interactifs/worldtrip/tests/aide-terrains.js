/*
 * Aide aux tests : terrains d'une grande scène, dans Git depuis #794 (les modèles 3D restent hors Git, #485). Absents, les tests
 * qui en ont besoin sont ignorés ; en CI, terrains.test.js échoue alors.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { obstaclesAuSol } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { casesDuRelief, fusionnerReliefs, hauteurAffichee, lireRampes, lireTerrain } from '../src/logique/terrain.js';
import { lireVie, obstaclesDesPostes } from '../src/logique/vie.js';

const releves = JSON.parse(readFileSync(new URL('../src/scenes/relief.json', import.meta.url), 'utf8'));

/** { relief, obstacles } des quartiers de `scene`, ou null (petite scène, ou terrains absents). */
export function terrainsDe(scene) {
    if (!scene.quartiers) return null;
    const fichiers = scene.quartiers.map((q) => new URL(`../ressources/${q.terrain}`, import.meta.url));
    if (!fichiers.every((f) => existsSync(f))) return null;
    const lus = fichiers.map((f) => lireTerrain(readFileSync(f)));
    const grille = fusionnerReliefs(lus.map((t) => t.relief));
    const relief = { ...grille, rampes: lireRampes(scene.rampes), cases: casesDuRelief(grille, releves[scene.id]) }; // comme monde.js
    return { relief, obstacles: lus.flatMap((t) => t.obstacles) };
}

/** Plans des grandes scènes où se prend la photo souvenir (`photo` du plan) : une ville nouvelle est parcourue sans rien ajouter. */
export const plansAvecPhoto = readdirSync(new URL('../src/scenes/', import.meta.url))
    .map((id) => new URL(`../src/scenes/${id}/plan.json`, import.meta.url)).filter((f) => existsSync(f))
    .map((f) => JSON.parse(readFileSync(f, 'utf8'))).filter((plan) => plan.quartiers && plan.photo)
    .map((plan, _, tous) => ({ ...plan, ambiances: { ...tous.find((p) => p.id === 'bordeaux').ambiances, ...plan.ambiances } })); // ambiances communes : src/scenes/index.js

/** Ce que monde.js donne à choisirPlace() : obstacles (groupes à leur poste compris), sol (rampes comprises), limites ; null sans terrains. `ambiance` : celle du jeu, ou une autre du plan. */
export function lieuDePhoto(plan, ambiance = plan.ambiance) {
    const terrains = terrainsDe(plan);
    if (!terrains) return null;
    const tous = [...plan.obstacles, ...terrains.obstacles, ...obstaclesDesPostes(lireVie(plan)), { nom: 'mer', mer: terrains.relief }];
    const [x, , z] = plan.ambiances[ambiance].soleil.direction; // la lumière choisit la place
    return {
        obstacles: indexer(obstaclesAuSol(tous)), vue: indexer(tous), sol: (a, b) => hauteurAffichee(terrains.relief, a, b), limites: plan.limites,
        soleil: { x, z },
    };
}
