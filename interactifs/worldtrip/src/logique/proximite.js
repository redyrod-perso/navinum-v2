/*
 * Points d'intérêt (PNJ, objets) autour du personnage, sans DOM ni moteur 3D (testé par `npm test`) : distances,
 * point à portée d'action, lieux proches (bulle de Lou, #709), taille des repères. Repère du jeu : voir deplacement.js.
 */

/** Distance (m) à laquelle le joueur peut parler ou examiner : depuis le devant d'un étal, la marchande est à 2,5 m. */
export const PORTEE = 3;
/** Taille des repères : la plus grande à portée, la plus petite au-delà de LOIN mètres. */
export const ECHELLE_PROCHE = 1.5;
export const ECHELLE_LOIN = 0.7;
export const LOIN = 20;

/** Points d'intérêt encore présents : un objet ramassé (id dans `ramasses`) n'en est plus un. */
export function pointsPresents(points, ramasses = []) {
    return points.filter((p) => p.type !== 'objet' || !ramasses.includes(p.id));
}

export function distance(a, b) {
    return Math.hypot(a.x - b.x, a.z - b.z);
}

/**
 * Rayon (m) des lieux proches (#488) : sur une grande scène, les points de toute la ville n'y figurent pas,
 * et la marche seule reste courte. Une petite scène (30 m de côté) tient entière dedans.
 */
export const RAYON_AUTOUR = 60;

/** Lieux proches : les points à moins de `rayon` m avec leur distance (m), du plus proche au plus loin. */
export function autourDeMoi(position, points, rayon = Infinity) {
    return points
        .map((p) => ({ ...p, distance: distance(position, p) }))
        .filter((p) => p.distance <= rayon)
        .sort((a, b) => a.distance - b.distance);
}

/** Lieux proches encore proposables pendant que la bulle reste ouverte (#709) : Map id → distance (m), sans ce qui a été ramassé. */
export function distancesDes(position, points) {
    return new Map(points.map((p) => [p.id, distance(position, p)]));
}

/** Le point le plus proche à portée d'action, ou null. */
export function aPortee(position, points, portee = PORTEE) {
    const [premier] = autourDeMoi(position, points);
    return premier && premier.distance <= portee ? premier : null;
}

/** Le repère grossit quand on approche : ECHELLE_PROCHE à portée, ECHELLE_LOIN à LOIN m et au-delà. */
export function echelleRepere(d) {
    const t = Math.max(0, Math.min(1, (d - PORTEE) / (LOIN - PORTEE)));
    return ECHELLE_PROCHE + (ECHELLE_LOIN - ECHELLE_PROCHE) * t;
}

/** Distance affichée : « 3 m » (mètres entiers, au moins 1). */
export function texteDistance(d) {
    return `${Math.max(1, Math.round(d))} m`;
}

/** Angle (voir deplacement.js) pour regarder `cible` depuis `depuis`. */
export function angleVers(depuis, cible) {
    return Math.atan2(cible.x - depuis.x, cible.z - depuis.z);
}
