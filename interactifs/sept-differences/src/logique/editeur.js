/*
 * Éditeur des zones (#412) : opérations sur les scènes et leurs différences, en fonctions pures, sans React ni DOM
 * (testées dans tests/editeur.test.js). Rien n'est modifié sur place : chaque opération rend une nouvelle liste.
 *
 * Coordonnées en pixels de l'image de référence (`largeur` × `hauteur` de la scène), comme dans le jeu et sur le
 * serveur (vérification `zone` : un point est juste à moins de `r + tolerance` du centre, la zone la plus proche
 * l'emporte).
 */

/** Rayon minimal d'une zone (celui du schéma). */
export const RAYON_MIN = 5;

/** Nombre de différences conseillé par scène (le schéma en accepte de 1 à 20). */
export const ATTENDUES = 7;

/** Pas d'un déplacement au clavier, en fraction de la dimension de l'image (Maj : pas fin), et pas du rayon. */
export const PAS = 0.02;
export const PAS_FIN = 0.005;
export const PAS_RAYON = 2;

const arrondir = (v) => Math.round(v);
const borner = (v, min, max) => Math.min(max, Math.max(min, v));

/** Rayon le plus grand possible : la moitié du petit côté de l'image. */
export const rayonMax = (scene) => Math.max(RAYON_MIN, Math.floor(Math.min(scene.largeur, scene.hauteur) / 2));

/** Rayon d'une nouvelle zone : 6 % du petit côté de l'image. */
export const rayonParDefaut = (scene) => borner(arrondir(Math.min(scene.largeur, scene.hauteur) * 0.06), RAYON_MIN, rayonMax(scene));

/** Centre ramené pour que le cercle reste dans l'image (si l'image est assez grande pour lui). */
function dansLImage(zone, scene) {
    const r = zone.r;
    return {
        ...zone,
        x: arrondir(borner(zone.x, Math.min(r, scene.largeur / 2), Math.max(scene.largeur - r, scene.largeur / 2))),
        y: arrondir(borner(zone.y, Math.min(r, scene.hauteur / 2), Math.max(scene.hauteur - r, scene.hauteur / 2))),
    };
}

/** Pose une zone centrée sur `point` (rayon par défaut), entièrement dans l'image. */
export function poser(zones, point, scene) {
    return [...zones, dansLImage({ x: point.x, y: point.y, r: rayonParDefaut(scene), libelle: '', anecdote: '' }, scene)];
}

/** Indice de la zone sous `point` (la plus proche du centre parmi celles qui le contiennent), -1 sinon. */
export function zoneSous(zones, point) {
    let trouvee = -1;
    let meilleure = Infinity;
    zones.forEach((z, i) => {
        const d = Math.hypot(point.x - z.x, point.y - z.y);
        if (d <= z.r && d < meilleure) {
            trouvee = i;
            meilleure = d;
        }
    });
    return trouvee;
}

/** Place le centre de la zone `i` en `point`, sans sortir de l'image. */
export function placer(zones, i, point, scene) {
    return zones.map((z, j) => (j === i ? dansLImage({ ...z, x: point.x, y: point.y }, scene) : z));
}

/** Décale la zone `i` de (`dx`, `dy`) pas (clavier), sans sortir de l'image. */
export function decaler(zones, i, dx, dy, scene, { fin = false } = {}) {
    const pas = fin ? PAS_FIN : PAS;
    const z = zones[i];
    if (!z) return zones;
    return placer(zones, i, { x: z.x + dx * Math.max(1, pas * scene.largeur), y: z.y + dy * Math.max(1, pas * scene.hauteur) }, scene);
}

/** Change le rayon de la zone `i` (borné), puis la ramène dans l'image. */
export function redimensionner(zones, i, r, scene) {
    return zones.map((z, j) => (j === i ? dansLImage({ ...z, r: borner(arrondir(Number(r) || RAYON_MIN), RAYON_MIN, rayonMax(scene)) }, scene) : z));
}

/** Retire la zone `i`. */
export const retirer = (zones, i) => zones.filter((_, j) => j !== i);

/** Modifie un champ texte de la zone `i` (libellé, anecdote). */
export const modifier = (zones, i, champ, valeur) => zones.map((z, j) => (j === i ? { ...z, [champ]: valeur } : z));

/**
 * Zones prêtes pour la configuration : coordonnées entières, anecdote vide retirée (elle est facultative).
 */
export function zonesPourLaConfiguration(zones) {
    return zones.map(({ anecdote, ...z }) => ({ ...z, x: arrondir(z.x), y: arrondir(z.y), r: arrondir(z.r), ...(anecdote && anecdote.trim() ? { anecdote } : {}) }));
}

/** Deux zones se chevauchent fortement si leurs centres sont plus proches que la moitié de la somme des rayons. */
export const chevauchementFort = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < (a.r + b.r) / 2;

/**
 * Contrôle d'une scène avant de la reporter dans l'admin : messages à afficher (une liste vide : rien à redire).
 * Le serveur valide encore le tout avec le schéma à l'enregistrement.
 */
export function controler(scene, { attendues = ATTENDUES } = {}) {
    const messages = [];
    const zones = Array.isArray(scene.differences) ? scene.differences : [];
    if (!scene.image || !scene.imageModifiee) messages.push('Choisissez l’image d’origine et l’image modifiée.');
    if (zones.length !== attendues) messages.push(`${zones.length} différence(s) posée(s) sur ${attendues} attendues.`);
    zones.forEach((z, i) => {
        if (z.x - z.r < 0 || z.y - z.r < 0 || z.x + z.r > scene.largeur || z.y + z.r > scene.hauteur) {
            messages.push(`Différence ${i + 1} : elle dépasse de l’image.`);
        }
        if (!String(z.libelle ?? '').trim()) messages.push(`Différence ${i + 1} : libellé manquant.`);
        for (let j = i + 1; j < zones.length; j++) {
            if (chevauchementFort(z, zones[j])) messages.push(`Différences ${i + 1} et ${j + 1} : elles se chevauchent trop.`);
        }
    });
    return messages;
}

/**
 * Aperçu (« Jouer cette scène ») : indice de la différence trouvée par un clic en `point`, -1 sinon. Même règle que le
 * serveur : à moins de `r + tolerance` du centre, la plus proche l'emporte.
 */
export function toucher(zones, point, tolerance = 0) {
    let trouvee = -1;
    let meilleure = Infinity;
    zones.forEach((z, i) => {
        const d = Math.hypot(point.x - z.x, point.y - z.y);
        if (d <= z.r + Math.max(0, tolerance) && d < meilleure) {
            trouvee = i;
            meilleure = d;
        }
    });
    return trouvee;
}

/** Identifiant libre pour une nouvelle scène (`scene-1`, `scene-2`…). */
export function identifiantLibre(scenes) {
    const pris = new Set(scenes.map((s) => s.id));
    let n = scenes.length + 1;
    while (pris.has(`scene-${n}`)) n++;
    return `scene-${n}`;
}

/** Ajoute une scène vide (images à choisir, dimensions lues sur l'image d'origine). */
export const ajouterScene = (scenes) => [...scenes, {
    id: identifiantLibre(scenes), titre: 'Nouvelle scène', niveau: 'facile', image: '', imageModifiee: '', largeur: 1200, hauteur: 800, differences: [],
}];

/** Modifie les champs d'une scène. */
export const modifierScene = (scenes, i, champs) => scenes.map((s, j) => (j === i ? { ...s, ...champs } : s));

/** Retire une scène. */
export const retirerScene = (scenes, i) => scenes.filter((_, j) => j !== i);

/** Tolérance de la vérification des zones, lue dans le schéma (`x-navinum.verification.tolerance` des différences). */
export function tolerance(schema) {
    const t = schema?.properties?.scenes?.items?.properties?.differences?.['x-navinum']?.verification?.tolerance;
    return Number.isFinite(t) ? t : 0;
}
