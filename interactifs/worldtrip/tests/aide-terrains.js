/*
 * Aide aux tests : terrains d'une grande scène (ressources hors Git, #485), lus s'ils sont générés
 * (blender -b -P outils/blender/marseille.py, voir outils/README.md).
 */
import { existsSync, readFileSync } from 'node:fs';
import { fusionnerReliefs, lireTerrain } from '../src/logique/terrain.js';

/** { relief, obstacles } des quartiers de `scene`, ou null (petite scène, ou terrains non générés). */
export function terrainsDe(scene) {
    if (!scene.quartiers) return null;
    const fichiers = scene.quartiers.map((q) => new URL(`../ressources/${q.terrain}`, import.meta.url));
    if (!fichiers.every((f) => existsSync(f))) return null;
    const lus = fichiers.map((f) => lireTerrain(readFileSync(f)));
    return { relief: fusionnerReliefs(lus.map((t) => t.relief)), obstacles: lus.flatMap((t) => t.obstacles) };
}
