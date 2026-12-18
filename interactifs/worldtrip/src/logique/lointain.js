/*
 * Monuments lointains d'une grande scène (#490), sans DOM ni moteur 3D (testé par `npm test`).
 *
 * Un monument lointain (Notre-Dame-de-la-Garde, à 1,2 km du Vieux-Port) est dessiné à l'échelle réelle dans son propre
 * modèle (« lointain » du plan, outils/blender/marseille.py), mais il est au-delà de la distance d'affichage : la
 * caméra ne le verrait pas. On le rapproche donc d'elle par une homothétie de centre la caméra : chaque point P
 * devient C + k (P − C). Vu de la caméra, rien ne change (même direction, même taille apparente), mais le modèle tient
 * sous la distance d'affichage, devant la brume. Un décor plus proche le cache normalement.
 */

/** Fraction de la distance d'affichage où l'on pose le centre du modèle (son côté proche reste devant, le loin
 *  derrière ne se voit pas). */
export const PORTEE = 0.9;

/**
 * Homothétie qui ramène le modèle lointain sous la distance d'affichage. `camera`, `centre` : { x, y, z } (centre du
 * modèle à l'échelle réelle) ; `distance` : distance d'affichage (m). Rend { k, position } : le nœud parent du modèle
 * prend l'échelle k et la position C (1 − k) ; k = 1 (rien ne bouge) quand le centre est déjà assez près.
 */
export function homothetie(camera, centre, distance) {
    const d = Math.hypot(centre.x - camera.x, centre.y - camera.y, centre.z - camera.z);
    const k = d > 0 ? Math.min(1, (PORTEE * distance) / d) : 1;
    return { k, position: { x: camera.x * (1 - k), y: camera.y * (1 - k), z: camera.z * (1 - k) } };
}

/**
 * Éclat de la statue dorée au temps `ms` : intensité émissive, 1 au repos, un reflet bref (jusqu'à 1,8) toutes les
 * 4 s environ, comme le soleil sur l'or. `effets` faux (cran de qualité bas ou mouvements réduits) : 1, sans reflet.
 */
export function eclat(ms, effets = true) {
    if (!effets) return 1;
    const phase = Math.sin(ms / 640);
    return 1 + 0.8 * Math.max(0, phase) ** 12;
}
