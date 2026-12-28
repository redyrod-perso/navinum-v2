/**
 * Personnages réalistes (#519) : modèles MakeHuman générés par outils/blender/humains.py (ressources hors du build),
 * décrits par src/personnages.json (animations, foulées, triangles par matière), que le jeu passe ici.
 *
 * Les animations `marche` et `course` sont des captures de mouvement en boucle qui n'avancent pas : le jeu déplace le
 * personnage. Pour que les pieds ne glissent pas, l'animation est jouée à la vitesse du personnage : une foulée (deux
 * pas) par cycle, donc une vitesse de lecture `vitesse / (foulée / durée)`.
 */
import { VITESSE_COURSE, VITESSE_MARCHE } from './deplacement.js';

/** Animations attendues de tout personnage humain (mêmes noms que le personnage low poly d'avant). */
export const ANIMATIONS = Object.freeze(['repos', 'marche', 'course', 'interaction']);

/** Vitesse de lecture bornée : un personnage à peine poussé ne piétine pas au ralenti extrême. */
export const CADENCE_MIN = 0.3;
export const CADENCE_MAX = 2.5;

const NOMINALE = { marche: VITESSE_MARCHE, course: VITESSE_COURSE };

/** Vitesse au sol (m/s) de l'animation `allure` jouée telle quelle : foulée / durée ; null sans foulée. */
export function vitesseAuSol(allure, animations) {
    const a = animations?.[allure];
    return a?.foulee > 0 && a?.duree > 0 ? a.foulee / a.duree : null;
}

/**
 * Vitesse de lecture (speedRatio de Babylon.js) de l'animation `allure` d'un personnage qui avance à `vitesse` m/s (à
 * défaut, ou à l'arrêt : la vitesse de cette allure dans le jeu). 1 pour une animation sans foulée (repos,
 * interaction) ; bornée par CADENCE_MIN et CADENCE_MAX.
 */
export function cadence(allure, vitesse, animations) {
    const auSol = vitesseAuSol(allure, animations);
    if (!auSol) return 1;
    const v = vitesse > 0 ? vitesse : (NOMINALE[allure] ?? auSol);
    return Math.min(CADENCE_MAX, Math.max(CADENCE_MIN, v / auSol));
}

/** Modèles humains générés (clés de src/personnages.json) ; `personnage` : le joueur et les autres joueurs. */
export const MODELES_HUMAINS = Object.freeze(['personnage', 'homme', 'femme', 'femme1880', 'ancien', 'compagnon']);

/**
 * Le modèle `cle` s'ajoute-t-il tel quel à la scène ? Oui pour le joueur et le compagnon (eux-mêmes) ; non pour les
 * modèles des PNJ et des passants, dont seules les copies se voient (sinon un humain de trop se tiendrait à l'origine).
 */
export function estEnScene(cle) {
    return cle === 'personnage' || cle === 'compagnon';
}

/** Modèle d'une apparence de PNJ ou de passant (`apparence.modele`, src/logique/voyage.js) ; `homme` à défaut. */
export function modeleDe(apparence) {
    return MODELES_HUMAINS.includes(apparence?.modele) && apparence.modele !== 'compagnon' ? apparence.modele : 'homme';
}

/**
 * Modèles à charger pour une scène : le joueur toujours, celui de chaque apparence de `apparences` (PNJ, passeurs,
 * passants), le compagnon s'il est là. Dans l'ordre de MODELES_HUMAINS, sans doublon.
 */
export function modelesNecessaires(apparences = [], { compagnon = false } = {}) {
    const voulus = new Set(['personnage', ...apparences.map(modeleDe)]);
    if (compagnon) voulus.add('compagnon');
    return MODELES_HUMAINS.filter((m) => voulus.has(m));
}

/**
 * Distance (m) au-delà de laquelle un humain (PNJ, passant, autre joueur) passe à sa version allégée (`loin`, environ
 * un quart des triangles, sans yeux ni sourcils), par cran de qualité : plus le cran est bas, plus tôt.
 */
export const DISTANCES_DETAIL = Object.freeze({ haute: 30, moyenne: 22, basse: 14, minimale: 10 });

/** `cran` : un cran de src/logique/qualite.js ou son nom ; la distance du cran moyen à défaut. */
export function distanceDetail(cran) {
    return DISTANCES_DETAIL[typeof cran === 'string' ? cran : cran?.nom] ?? DISTANCES_DETAIL.moyenne;
}

/** Marge autour du seuil (part de la distance) : un humain à la limite ne clignote pas d'une version à l'autre. */
export const HYSTERESIS = 0.1;

/**
 * Version d'un humain à `distance` m de la caméra : 'detail' ou 'loin'. `precedent` : la version montrée jusque-là ;
 * elle est gardée tant que la distance reste à moins de HYSTERESIS du seuil.
 */
export function niveauDetail(distance, seuil, precedent = 'detail') {
    if (precedent === 'loin') return distance < seuil * (1 - HYSTERESIS) ? 'detail' : 'loin';
    return distance > seuil * (1 + HYSTERESIS) ? 'loin' : 'detail';
}

/**
 * À plusieurs (#691), dans les crans légers : coéquipiers montrés en détail, les plus proches de la caméra. Sans cette limite, une équipe
 * réunie dépasse le budget du cran (src/logique/qualite.js), Lou de chacun comprise.
 */
export const COEQUIPIERS_EN_DETAIL = Object.freeze({ basse: 1, minimale: 0 });
/** Avec des coéquipiers, au cran « minimale » : pièces retirées à leur version allégée et au compagnon, trop petites pour s'y voir. */
export const PIECES_RETIREES = Object.freeze(['yeux', 'sourcils', 'sac']);

/**
 * Coéquipiers à montrer en détail : `distances` [{ distance (m, à la caméra), niveau (montré jusque-là) }] → tableau de booléens. Celui
 * qui l'est déjà garde sa place à distance presque égale (HYSTERESIS) : il ne clignote pas.
 */
export function equipeEnDetail(coequipiers, nomDuCran) {
    const max = COEQUIPIERS_EN_DETAIL[nomDuCran] ?? Infinity;
    const poids = coequipiers.map((c, i) => ({ i, d: c.distance * (c.niveau === 'detail' ? 1 - HYSTERESIS : 1) })).sort((a, b) => a.d - b.d);
    const gardes = new Set(poids.slice(0, max).map((p) => p.i));
    return coequipiers.map((_, i) => gardes.has(i));
}

/** Marge (m) au-delà de la distance d'affichage : plus que la demi-longueur d'une voiture et de son attelage. */
export const MARGE_VUE = 10;

/**
 * Un personnage ou un véhicule à `distance` m de la caméra est-il hors de vue (#555) : tout entier au-delà de la distance
 * d'affichage `portee` (fin de la brume) ? On l'éteint : un porteur d'ombre est redessiné à chaque image où qu'il soit.
 */
export const horsDeVue = (distance, portee) => distance > portee + MARGE_VUE;
