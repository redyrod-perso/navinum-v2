/*
 * Monuments lointains d'une grande scène (#490), sans DOM ni moteur 3D (testé par `npm test`).
 *
 * Un monument lointain (Notre-Dame-de-la-Garde, à 1,2 km du Vieux-Port) est dessiné à l'échelle réelle dans son propre
 * modèle (« lointain » du plan, outils/blender/ville.py), mais il est au-delà de la distance d'affichage : la
 * caméra ne le verrait pas. On le rapproche donc d'elle par une homothétie de centre la caméra : chaque point P
 * devient C + k (P − C). Vu de la caméra, rien ne change (même direction, même taille apparente), mais le modèle tient
 * sous la distance d'affichage, devant la brume. Un décor plus proche le cache normalement.
 *
 * Un monument de la ville elle-même peut aussi avoir sa silhouette dans ce modèle (#554 : flèche Saint-Michel, 114 m) :
 * elle prend le relais quand le vrai monument se perd dans la brume, et s'efface dès qu'on le revoit.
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

/** Hauteur (m) sur laquelle le pied d'un monument hors de la ville s'efface dans la couleur de l'horizon. */
export const FONDU_PIED = 30;

/**
 * Opacité (0 à 1) d'un point à la hauteur `y` d'un monument hors de la ville dont le modèle commence à `pied` (#593) : son
 * modèle ne descend pas jusqu'au sol, et sans maisons devant lui (brume plus proche d'un cran léger) il semblait flotter.
 */
export function opacitePied(y, pied) {
    return Math.min(1, Math.max(0, (y - pied) / FONDU_PIED));
}

/** Part de la brume (0 : son début, 1 : sa fin) où la silhouette d'un monument de la ville remplace le vrai. Elle reste
 *  posée à cette distance, aussi voilée que le vrai l'était au moment de l'échange : il ne se remarque pas. */
export const RELAIS = 0.25;

/** La silhouette passe au moins cette part devant le vrai monument : leurs faces ne se mêlent jamais. */
const DEVANT = 0.97;

/** Monument dont l'objet `nom` du modèle lointain est la silhouette (« lointain-<monument>-<matière> »), ou null pour un
 *  monument hors de la ville (« lointain-<matière> »), toujours montré. */
export function monumentDeSilhouette(nom) {
    return /^lointain-(.+)-[^-]+$/.exec(nom ?? '')?.[1] ?? null;
}

/**
 * Silhouette d'un monument de la ville : { visible, k, position, recul }. `brume` : { debut, fin } (m, brume en cours) ;
 * `portee` : { proche, distance } (m, distances de vue de la caméra). Rapprochée, elle passerait devant les maisons qui la
 * cachent : `recul` (0 à 1, début de la tranche de profondeur où la dessiner, gl.depthRange(recul, 1)) la remet derrière, à
 * la place du vrai monument, ou à PORTEE de la distance d'affichage s'il est plus loin.
 */
export function silhouette(camera, centre, { debut, fin }, { proche, distance }) {
    const relais = debut + RELAIS * (fin - debut);
    const d = Math.hypot(centre.x - camera.x, centre.y - camera.y, centre.z - camera.z);
    const k = Math.min(DEVANT, relais / d);
    // Ce qui reste de profondeur derrière un point à `m` mètres (0 à la distance d'affichage)
    const reste = (m) => (proche * (distance / m - 1)) / (distance - proche);
    return {
        visible: Math.hypot(centre.x - camera.x, centre.z - camera.z) > relais,
        k,
        position: { x: camera.x * (1 - k), y: camera.y * (1 - k), z: camera.z * (1 - k) },
        recul: Math.max(0, 1 - reste(Math.min(DEVANT * d, PORTEE * distance)) / reste(k * d)),
    };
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
