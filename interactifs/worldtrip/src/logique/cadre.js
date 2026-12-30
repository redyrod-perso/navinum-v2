/*
 * Cadre de la caméra, d'une image à l'autre, sans DOM ni moteur 3D (testé par `npm test`, #810) : à partir du réglage du joueur et du
 * plan de drone, où est la caméra et que regarde-t-elle. Les briques (recul, montée, regard) sont dans camera.js.
 *
 * - **Rue étroite** (de hauts murs des deux côtés) : la caméra reste basse et les murs la rapprochent, au lieu de monter au-dessus du joueur puis de
 *   redescendre à chaque porte ou rue de côté. Ailleurs, dos à une façade, elle monte comme avant (#518).
 * - **Lever les yeux** : en dessous de TANGAGE_MIN, la caméra reste où elle est et le regard monte (`leverDesYeux()`), jusqu'au sommet d'un
 *   monument proche ; aucun mur ne la fait alors monter.
 */
import {
    DELAI_RETOUR, RECUL_COURT, TANGAGE_JOUEUR, TANGAGE_MAX, TANGAGE_MIN, directionRecul, distanceObstacle, lisserMontee, monteePente, monteeVoulue, placerCamera, planProche,
    reculDepart, reculLibre, reculSuffisant, regardTotal, suivreRecul, visee, VITESSE_APPROCHE,
} from './camera.js';
import { obstaclesPres } from './grille.js';

/** Largeur (m) entre deux hauts murs : rue étroite en dessous de la première, place ou large rue au-dessus de la seconde ; entre les deux, un mélange. */
export const LARGEUR_ETROITE = 7;
export const LARGEUR_LARGE = 10;
/** Un haut mur (m au-dessus du sol) : la caméra ne passerait pas par-dessus (un muret, un étal ne font pas une rue). */
const HAUT_MUR = 4.5;
/** La caméra ne monte pas plus haut que ces tangages dans une rue étroite : d'ordinaire, puis collée à un mur (recul sous RECUL_COLLE). */
export const TANGAGE_RUE = 0.35;
export const TANGAGE_COLLE = 0.6;
const RECUL_COLLE = 1.6;
/** Retour du recul plus tardif (s), et approche plus douce (par seconde) : une porte, un pilastre, une rue de côté ne la font plus aller et venir. */
const DELAI_RUE = 1.2;
const APPROCHE_RUE = 5;
/** Directions sondées autour du joueur (la moitié : l'autre bout est mesuré avec), et distance parcourue avant de sonder de nouveau (m). */
const AXES = 8;
const PAS_SONDE = 0.25;
/** Vitesse (par seconde) à laquelle on entre dans le réglage d'une rue étroite et on en sort. */
const VITESSE_RUE = 2.5;
/** Yeux levés d'autant (radians) : plus aucune montée contre un mur. */
const LEVER_ENTIER = 0.2;

const borner = (v, min, max) => Math.max(min, Math.min(max, v));

/** Part de rue étroite (0 : place, quai, large rue ; 1 : rue étroite) autour du personnage en { x, y, z } ; ne dépend pas du regard. */
export function rueEtroite({ x, y = 0, z }, obstacles) {
    const depuis = { x, y: y + HAUT_MUR, z };
    const pres = obstaclesPres(obstacles, x, z, LARGEUR_LARGE).filter((o) => !o.petit);
    if (pres.length === 0) return 0;
    const jusquAuMur = (angle) => {
        const d = { x: Math.sin(angle), y: 0, z: Math.cos(angle) };
        return pres.reduce((l, o) => Math.min(l, distanceObstacle(depuis, d, o, l)), LARGEUR_LARGE);
    };
    let largeur = LARGEUR_LARGE;
    for (let k = 0; k < AXES; k += 1) {
        const angle = (k * Math.PI) / AXES;
        largeur = Math.min(largeur, jusquAuMur(angle) + jusquAuMur(angle + Math.PI));
    }
    return borner((LARGEUR_LARGE - largeur) / (LARGEUR_LARGE - LARGEUR_ETROITE), 0, 1);
}

/** Montée (radians) dans une rue étroite : petite, et continue (elle suit le recul que laisse le mur, sans palier). */
export function monteeEnRue(depuis, camera, distance, obstacles, mobiles = []) {
    const assez = reculSuffisant(distance);
    const recul = reculLibre(depuis, directionRecul(camera), distance, obstacles, mobiles);
    const gene = borner((assez - recul) / assez, 0, 1);
    const colle = borner((RECUL_COLLE - recul) / RECUL_COLLE, 0, 1);
    return Math.max(0, TANGAGE_RUE - camera.tangage) * gene + (TANGAGE_COLLE - TANGAGE_RUE) * colle * borner((TANGAGE_COLLE - camera.tangage) / (TANGAGE_COLLE - TANGAGE_RUE), 0, 1);
}

/**
 * Suivi de la caméra : `pas()` à chaque image, `recommencer(distance)` à l'entrée d'une scène.
 * `vise` : le personnage { x, y, z } ; `vue` : { lacet, tangage } voulus ; `plane` : { distance, regard } (drone.js) ; `lever` : yeux levés
 * (radians) ; `sol(x, z)` ou null (à bord : pas de pente) ; `mobiles` : obstacles qui bougent.
 * Rend { position, cible, proche (plan proche), recul, tangage }.
 */
export function creerCadre(distance = RECUL_COURT) {
    let recul = reculDepart(distance);
    let montee = 0;
    let rue = null;
    let sonde = null;
    const partDeRue = (p, obstacles, dt, reduit) => {
        if (!sonde || sonde.obstacles !== obstacles || Math.hypot(p.x - sonde.x, p.z - sonde.z) > PAS_SONDE) {
            sonde = { x: p.x, z: p.z, obstacles, part: rueEtroite(p, obstacles) };
        }
        rue = rue === null || reduit ? sonde.part : rue + (sonde.part - rue) * Math.min(1, Math.max(dt, 0) * VITESSE_RUE);
        return rue;
    };
    return {
        recommencer(d) {
            recul = reculDepart(d);
            montee = 0;
            rue = null;
            sonde = null;
        },
        pas({ vise, vue, plane, lever = 0, sol = null, obstacles, mobiles = [], dt = 0, reduit = false }) {
            const depuis = visee(vise);
            const part = partDeRue(vise, obstacles, dt, reduit);
            const melange = (place, etroite) => place + (etroite - place) * part;
            const { distance } = plane;
            const pente = sol ? monteePente(depuis, vue, distance, sol) : 0;
            const enRue = monteeEnRue(depuis, vue, distance, obstacles, mobiles);
            // Ailleurs, au moins autant : collée à un mur que monter ne dégage pas, elle ne retombe pas à l'horizontale
            const ailleurs = part < 1 ? Math.max(enRue, monteeVoulue(depuis, vue, distance, obstacles, mobiles)) : 0;
            const leve = borner(lever / LEVER_ENTIER, 0, 1);
            const mur = melange(ailleurs, enRue) * (1 - leve);
            montee = lisserMontee(montee, Math.max(pente, mur), dt, { reduit });
            const cam = { ...vue, tangage: Math.min(TANGAGE_MAX, vue.tangage + montee) };
            const libre = reculLibre(depuis, directionRecul(cam), distance, obstacles, mobiles);
            recul = suivreRecul(recul, libre, distance, dt, { reduit, delai: melange(DELAI_RETOUR, DELAI_RUE), approche: melange(VITESSE_APPROCHE, APPROCHE_RUE) });
            // Yeux levés : le regard ne suit plus la montée d'une pente
            const debout = regardTotal(plane.regard, montee, { tangage: cam.tangage, recul: recul.recul });
            const regard = debout + (plane.regard + cam.tangage - vue.tangage - debout) * leve + lever;
            return { ...placerCamera(vise, cam, recul.recul, regard), proche: planProche(recul.recul, libre, libre < distance), recul: recul.recul, tangage: cam.tangage };
        },
    };
}

/** Marche (s) avant que les yeux levés redescendent, et vitesse de ce retour (par seconde). */
export const DELAI_YEUX = 0.6;
const VITESSE_YEUX = 2;

/**
 * Retour des yeux levés à la vue normale quand le joueur repart (#810). `pas()` rend le tangage de l'image suivante : inchangé, sauf après
 * DELAI_YEUX de marche sans toucher à la caméra (`tenu`), où il revient en douceur à TANGAGE_JOUEUR (aussitôt en mouvements réduits). Un
 * réglage bas choisi sans lever les yeux n'est jamais touché.
 */
export function creerYeux() {
    let marche = 0;
    let retour = false;
    return {
        pas({ tangage, enMarche, tenu = false, dt = 0, reduit = false }) {
            marche = enMarche && !tenu ? marche + Math.max(dt, 0) : 0;
            if (tenu || tangage >= TANGAGE_JOUEUR) retour = false;
            else if (tangage < TANGAGE_MIN && marche >= DELAI_YEUX) retour = true;
            if (!retour) return tangage;
            const suite = tangage + (TANGAGE_JOUEUR - tangage) * Math.min(1, Math.max(dt, 0) * VITESSE_YEUX);
            return reduit || TANGAGE_JOUEUR - suite < 0.005 ? TANGAGE_JOUEUR : suite;
        },
    };
}
