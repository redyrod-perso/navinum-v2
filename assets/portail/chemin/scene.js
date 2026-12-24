/*
 * Scènes du chemin animé (#599) : place des objets, animations, ouverture, anneau de progression, zone à toucher.
 * Calcul seulement. Format d'une scène : `docs/projet/portail.md`, « Scènes du portail animé » (service `App\Portail\Scenes`).
 *
 * Dans une scène, les longueurs sont des parts de son rayon : `x` vers la droite, `z` vers le fond, `y` en hauteur.
 */
import { SINUS, projeter } from './camera.js';
import { borner } from './outils.js';

/**
 * Place des objets `[x, z]` selon leur nombre, du plus en vue (devant) au plus lointain : le premier objet d'une scène
 * prend la première place.
 */
export const EMPLACEMENTS = [
    [[0, -0.05]],
    [[-0.36, -0.2], [0.4, 0.22]],
    [[0, -0.38], [-0.5, 0.16], [0.5, 0.24]],
    [[-0.3, -0.42], [0.44, -0.24], [-0.44, 0.3], [0.32, 0.42]],
    [[0, -0.5], [-0.58, -0.08], [0.58, -0.04], [-0.32, 0.42], [0.32, 0.46]],
];

/**
 * Nom d'une place, dit à qui compose une scène (« devant à gauche ») : déduit de `EMPLACEMENTS`.
 * @param {number} rang - de l'objet, à partir de 0
 * @param {number} nombre - d'objets dans la scène
 */
export function nomDePlace(rang, nombre) {
    const [x, z] = EMPLACEMENTS[nombre - 1]?.[rang] ?? [0, 0];
    const profondeur = z < -0.15 ? 'devant' : z > 0.15 ? 'derrière' : '';
    const cote = x < -0.15 ? 'à gauche' : x > 0.15 ? 'à droite' : '';
    return [profondeur, cote].filter(Boolean).join(' ') || 'au centre';
}

/** Côté d'un objet de taille 1, selon le nombre d'objets. */
const COTES = [1.1, 0.84, 0.72, 0.64, 0.58];
/** Hauteur d'un objet : au plus cette part de son côté, et jamais plus de deux rayons. */
const ALLONGE = 1.25;
const HAUTEUR_MAX = 2;

/** Durée de l'ouverture d'une scène, en secondes. */
const OUVERTURE = 1.15;
/** Vitesses de l'anneau de chargement (tours par seconde) : pendant l'attente, puis quand tout est arrivé. */
const TRACE = 1.2;
const TRACE_FIN = 5;
/** En dessous de cette part, l'anneau de chargement ne s'est pas vraiment montré : la scène s'ouvre sans le finir. */
const TRACE_VUE = 0.15;
/** Côté minimal d'une zone à toucher, en px. */
export const ZONE_MIN = 44;

/** Demi-largeur du rond à la profondeur `z`. */
export const corde = (z, rayon = 1) => Math.sqrt(Math.max(0, rayon * rayon - z * z));

/**
 * Place et taille des objets d'une scène, du fond vers l'avant (l'ordre du dessin). Aucun ne dépasse le bord de l'anneau.
 * @param {Array<{rapport: number, taille?: number, animation?: string}>} objets - 5 au plus ; `rapport` : largeur / hauteur
 * @returns {Array<{rang: number, x: number, z: number, largeur: number, hauteur: number, animation: string}>}
 */
export function placerObjets(objets) {
    const retenus = objets.slice(0, EMPLACEMENTS.length);
    const places = EMPLACEMENTS[retenus.length - 1] ?? [];
    return retenus
        .map(({ rapport, taille = 1, animation = 'aucune' }, rang) => {
            const [x, z] = places[rang];
            const cote = COTES[retenus.length - 1] * taille;
            const hauteurMax = Math.min(cote * ALLONGE, HAUTEUR_MAX);
            const largeur = Math.min(cote, hauteurMax * rapport, 2 * (corde(z) - Math.abs(x)));
            return { rang, x, z, largeur, hauteur: largeur / rapport, animation };
        })
        .sort((a, b) => b.z - a.z);
}

/** Écart à la pose de repos, par animation : `temps` 0 rend la pose de repos (mouvement réduit). */
const ANIMATIONS = {
    aucune: () => ({}),
    flotte: (t) => ({ y: 0.06 * (1 - Math.cos(t * 1.7)), rotation: 0.03 * Math.sin(t * 1.1) }),
    balance: (t) => ({ rotation: 0.07 * Math.sin(t * 1.3) }),
    tourne: (t) => ({ miroir: Math.cos(t * 0.9) }),
    brille: (t) => ({ eclat: 0.7 + 0.3 * Math.sin(t * 2.2) }),
    traverse: (t, { x, z, largeur }) => {
        const course = corde(z) - largeur / 2;
        if (course < 0.02) return {};
        const angle = Math.asin(borner(x / course, -0.9, 0.9)) + t * 0.35;
        // Il se retourne au bout de sa course, pour avancer vers là où il va
        return { x: course * Math.sin(angle) - course * borner(x / course, -0.9, 0.9), miroir: borner(Math.cos(angle) * 6, -1, 1) };
    },
};

/**
 * Pose d'un objet à l'instant `temps`.
 * @returns {{x: number, y: number, rotation: number, miroir: number, eclat: number}} `x`, `y` : écarts à sa place ;
 *   `miroir` : largeur apparente, négative quand il est retourné, jamais nulle ; `eclat` : lumière derrière lui, 0 à 1
 */
export function poserObjet(objet, temps) {
    // Chaque objet a son allure : deux objets de même animation ne bougent pas ensemble
    const pose = (ANIMATIONS[objet.animation] ?? ANIMATIONS.aucune)(temps * (1 + 0.13 * objet.rang), objet);
    const { x = 0, y = 0, rotation = 0, miroir = 1, eclat = 0 } = pose;
    return { x, y, rotation, eclat, miroir: Math.abs(miroir) < 0.08 ? (miroir < 0 ? -0.08 : 0.08) : miroir };
}

/** Durée d'un tour de médaille touchée (s). */
const TOUR_MEDAILLE = 1.6;

/** Rayon pendant l'ouverture (part du rayon final) : dépasse un peu, puis revient. */
export const RAYON_MAX = 1.06;
export const rebond = (part) => 1 + 2.25 * (part - 1) ** 3 + 1.25 * (part - 1) ** 2;

/**
 * État d'une scène avant l'arrivée du visiteur. `trace` : part de l'anneau de chargement déjà tracée ; `ouverture` : 0
 * fermée, 1 ouverte ; `age` : secondes depuis son ouverture ; `survol` : mise en valeur, 0 à 1 ; `tour` : élan de sa
 * médaille, 1 quand on vient de la toucher, puis jusqu'à 0 ; `partie` : apparition de la partie ou du rendez-vous greffé sur elle, 0 à 1.
 */
export const etatFerme = () => ({ vue: false, prete: false, trace: 0, ouverture: 0, age: 0, survol: 0, tour: 0, partie: 0 });

/**
 * Fait avancer l'état d'une scène d'une image : fermée, puis en chargement (l'anneau se trace), puis ouverte. Elle reste
 * ouverte ensuite. Tout est déjà chargé : elle s'ouvre sans attendre.
 * @param {ReturnType<typeof etatFerme>} etat - modifié sur place
 * @param {{proche: boolean, charge: number, survolee: boolean, duree: number, reduit: boolean}} contexte - `charge` :
 *   part des images arrivées, 0 à 1 ; `partie` : une partie ou un rendez-vous est greffé sur elle ; `duree` en secondes
 */
export function avancerScene(etat, { proche, charge, survolee = false, partie = false, duree, reduit }) {
    etat.survol = reduit ? Number(survolee) : borner(etat.survol + (survolee ? duree : -duree) * 6);
    etat.tour = reduit ? 0 : borner(etat.tour - duree / TOUR_MEDAILLE);
    etat.vue ||= proche;
    if (!etat.vue) return;
    if (!etat.prete) {
        if (charge < 1) {
            etat.trace = reduit ? charge : Math.max(etat.trace, Math.min(charge, etat.trace + duree * TRACE));
            return;
        }
        if (!reduit && etat.trace > TRACE_VUE && etat.trace < 1) {
            etat.trace = Math.min(1, etat.trace + duree * TRACE_FIN);
            return;
        }
        etat.prete = true;
    }
    etat.ouverture = reduit ? 1 : borner(etat.ouverture + duree / OUVERTURE);
    etat.age = reduit ? Infinity : etat.age + duree;
    if (!partie) etat.partie = 0;
    else if (etat.ouverture === 1) etat.partie = reduit ? 1 : borner(etat.partie + duree * 2);
}

/** État d'une halte avant l'arrivée du visiteur : `ouverture` du rond, `levee` de son signe une fois touchée, 0 à 1. */
export const halteFermee = () => ({ ouverture: 0, levee: 0, survol: 0 });

/** Fait avancer l'état d'une halte d'une image. */
export function avancerHalte(etat, { proche, ouverte, survolee, duree, reduit }) {
    const vers = (valeur, but, vitesse) => (reduit ? but : borner(valeur + (but ? duree : -duree) * vitesse));
    if (proche || etat.ouverture) etat.ouverture = vers(etat.ouverture, 1, 2);
    etat.levee = vers(etat.levee, Number(ouverte), 2);
    etat.survol = vers(etat.survol, Number(survolee), 6);
}

/**
 * Segments de l'anneau, sur sa moitié avant, de gauche à droite : un par jeu d'une exposition, un seul pour un jeu.
 * @param {string[]} progression - état de chaque jeu, comme l'API : `termine`, `en_cours`, autre valeur : à faire
 * @returns {Array<{debut: number, fin: number, etat: string}>} angles au sol ; vide : anneau sans progression
 */
export function segments(progression = []) {
    const nombre = progression.length;
    if (!nombre || (nombre === 1 && !['termine', 'en_cours'].includes(progression[0]))) return [];
    const marge = borner(0.05 + 0.01 * nombre, 0, 0.25);
    const angle = (rang) => Math.PI * (1 + rang / nombre);
    return progression.map((etat, i) => ({ debut: angle(i + marge), fin: angle(i + 1 - marge), etat }));
}

/**
 * Vue propre à une scène, comme si la caméra était juste au-dessus : son sol et ses objets gardent le même dessin partout
 * à l'écran, et peuvent donc être préparés une fois pour toutes.
 */
export function vueDeScene(vue, { x, z }) {
    const p = projeter(vue, x, 0, z);
    return { ...vue, centreX: p.x, centreY: p.y, echelle: p.k, x, z };
}

/**
 * Rayon d'un anneau posé au sol en (x, y) de l'écran, une fois qu'il en couvre les quatre coins (#602), en px. Vu par la
 * caméra, l'anneau est aplati : son demi-axe vertical vaut `SINUS` fois ce rayon.
 */
export const rayonCouvrant = (x, y, largeur, hauteur) => Math.ceil(Math.hypot(Math.max(x, largeur - x), Math.max(y, hauteur - y) / SINUS));

/**
 * Vrai si le point de la toile touche la scène : son rond, ou les objets qui se dressent au-dessus.
 * @param {number} haut - hauteur des objets au-dessus du centre, en part du rayon
 */
export function toucheScene(vue, scene, haut, px, py) {
    const p = projeter(vue, scene.x, 0, scene.z);
    const rayon = scene.rayon * p.k;
    const [dx, dy] = [px - p.x, py - p.y];
    const [rx, ry] = [rayon, rayon * SINUS].map((r) => Math.max(ZONE_MIN / 2, r));
    if ((dx / rx) ** 2 + (dy / ry) ** 2 <= 1) return true;
    return dy < 0 && -dy <= haut * rayon && Math.abs(dx) <= rx * 0.85;
}

/**
 * Rang de la scène touchée, la plus en avant d'abord ; -1 : aucune.
 * @param {Array<{x: number, z: number, rayon: number}>} scenes
 * @param {number[]} hauts - voir `toucheScene`, dans l'ordre des scènes
 */
export function sceneTouchee(vue, scenes, hauts, px, py) {
    let trouvee = -1;
    scenes.forEach((scene, i) => {
        if (toucheScene(vue, scene, hauts[i], px, py) && (trouvee < 0 || scene.z < scenes[trouvee].z)) trouvee = i;
    });
    return trouvee;
}

/**
 * Partie d'une image posée au sol, en px de l'image. Avec un cadrage (en %), exactement celui-ci ; sans, le centre de
 * l'image, entre le carré (couchée) et la proportion du sol vu par la caméra : une photo 4:3 est montrée entière.
 * @returns {{x: number, y: number, largeur: number, hauteur: number}}
 */
export function cadrerSol(largeur, hauteur, cadrage = null) {
    if (cadrage) {
        const part = (valeur, cote) => (valeur * cote) / 100;
        return { x: part(cadrage.x, largeur), y: part(cadrage.y, hauteur), largeur: part(cadrage.largeur, largeur), hauteur: part(cadrage.hauteur, hauteur) };
    }
    const rapport = borner(largeur / hauteur, 1, 1 / SINUS);
    const l = Math.min(largeur, hauteur * rapport);
    const h = Math.min(hauteur, largeur / rapport);
    return { x: (largeur - l) / 2, y: (hauteur - h) / 2, largeur: l, hauteur: h };
}
