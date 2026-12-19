/*
 * Ferry-boat d'une grande scène (#492, partie 2), sans DOM ni moteur 3D (testé par `npm test`). Le plan décrit
 * `ferry` : { nom, passeur, histoire, duree (s), embarcaderes: [A, B] } ; chaque embarcadère a un `id`, un `nom`
 * (« Place aux Huiles »), le passeur { x, z, angle } (sur le quai, point d'action « Monter à bord »), le bateau
 * { x, z } (à quai, dans l'eau) et l'arrivée { x, z, angle } (où l'on pose le pied en descendant). La traversée va
 * en ligne droite du bateau d'un embarcadère à celui de l'autre ; on monte à bord près d'un passeur, on descend en
 * face. Repère du jeu : voir deplacement.js.
 */
import { distance } from './proximite.js';
import { quartierDe } from './quartiers.js';

/** Durée de la traversée (s) si le plan ne la donne pas. */
export const DUREE_TRAVERSEE = 30;
/** Bornes de la durée lue dans le plan (s). */
export const DUREE_MIN = 5;
export const DUREE_MAX = 120;
/** Hauteur du repère d'un passeur : celle d'un PNJ (PNJ.repere de voyage.js). */
export const HAUTEUR_REPERE = 2.4;
/** Part de la traversée (au début et à la fin) pendant laquelle le bateau accélère ou ralentit. */
export const PART_MANOEUVRE = 0.15;

const point = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.z);
const texte = (t) => typeof t === 'string' && t.trim() !== '';

/** Ferry-boat du plan, relu (deux embarcadères complets, ids distincts), ou null (pas de ferry, ou plan abîmé). */
export function lireFerry(plan) {
    const f = plan?.ferry;
    if (!f || !Array.isArray(f.embarcaderes) || f.embarcaderes.length !== 2) return null;
    const embarcaderes = f.embarcaderes.map((e) => (texte(e?.id) && texte(e.nom) && point(e.passeur) && point(e.bateau)
        && point(e.arrivee) ? {
            id: e.id,
            nom: e.nom,
            passeur: { x: e.passeur.x, z: e.passeur.z, angle: Number.isFinite(e.passeur.angle) ? e.passeur.angle : 0 },
            bateau: { x: e.bateau.x, z: e.bateau.z },
            arrivee: { x: e.arrivee.x, z: e.arrivee.z, angle: Number.isFinite(e.arrivee.angle) ? e.arrivee.angle : 0 },
        } : null));
    if (embarcaderes.includes(null) || embarcaderes[0].id === embarcaderes[1].id) return null;
    const duree = Number.isFinite(f.duree) ? Math.min(DUREE_MAX, Math.max(DUREE_MIN, f.duree)) : DUREE_TRAVERSEE;
    return {
        nom: texte(f.nom) ? f.nom : 'Le ferry-boat',
        passeur: texte(f.passeur) ? f.passeur : 'Le passeur',
        histoire: texte(f.histoire) ? f.histoire : '',
        duree,
        embarcaderes,
    };
}

/** L'autre embarcadère que celui d'identifiant `id`. */
export const enFace = (ferry, id) => ferry.embarcaderes.find((e) => e.id !== id);

/**
 * Points d'intérêt du ferry : un par embarcadère, de type « ferry », au passeur (`id` : « ferry-<embarcadère> »,
 * `vers` : l'embarcadère d'en face), un obstacle comme un PNJ (obstaclesDesPoints() de voyage.js).
 */
export function pointsDuFerry(ferry) {
    if (!ferry) return [];
    return ferry.embarcaderes.map((e) => ({
        id: `ferry-${e.id}`,
        type: 'ferry',
        libelle: `${ferry.passeur} du ${ferry.nom.replace(/^le /i, '')}`,
        embarcadere: e.id,
        vers: enFace(ferry, e.id).id,
        x: e.passeur.x,
        z: e.passeur.z,
        angle: e.passeur.angle,
        hauteur: HAUTEUR_REPERE,
    }));
}

/**
 * Peut-on traverser depuis l'embarcadère `depuis` ? Non si l'un des deux quais est dans un quartier fermé (#488) :
 * { permis, ferme } (ferme : le quartier fermé, comme quartiersFermes() le rend, ou null).
 */
export function traverseePermise(ferry, depuis, { quartiers = [], fermes = [] } = {}) {
    if (!quartiers.length) return { permis: true, ferme: null };
    const a = ferry.embarcaderes.find((e) => e.id === depuis);
    if (!a) return { permis: false, ferme: null };
    const b = enFace(ferry, depuis);
    for (const e of [b, a]) {
        const ferme = fermes.find((f) => f.id === quartierDe(quartiers, e.arrivee));
        if (ferme) return { permis: false, ferme };
    }
    return { permis: true, ferme: null };
}

/**
 * Traversée depuis l'embarcadère `depuis` : { depart, arrivee (embarcadères), de, a (positions du bateau), longueur (m),
 * duree (s), angle (cap du bateau) }.
 */
export function traversee(ferry, depuis) {
    const depart = ferry.embarcaderes.find((e) => e.id === depuis);
    const arrivee = enFace(ferry, depuis);
    return {
        depart,
        arrivee,
        de: depart.bateau,
        a: arrivee.bateau,
        longueur: distance(depart.bateau, arrivee.bateau),
        duree: ferry.duree,
        angle: Math.atan2(arrivee.bateau.x - depart.bateau.x, arrivee.bateau.z - depart.bateau.z),
    };
}

/**
 * Avancement du bateau (0 à 1) à la fraction de temps `t` (0 à 1) : il démarre et accoste en douceur (vitesse nulle
 * aux deux bouts), à vitesse constante entre les deux manœuvres.
 */
export function avancement(t, manoeuvre = PART_MANOEUVRE) {
    const u = Math.min(1, Math.max(0, t));
    const m = manoeuvre;
    // Vitesse : rampe sur [0, m], plateau, rampe sur [1 - m, 1] ; aire totale normalisée à 1
    const aire = 1 - m;
    if (u < m) return (u * u) / (2 * m) / aire;
    if (u > 1 - m) return 1 - ((1 - u) * (1 - u)) / (2 * m) / aire;
    return (u - m / 2) / aire;
}

/** Position { x, z, angle } du bateau `secondes` après le départ de la traversée `tr`, et `fini`. */
export function positionBateau(tr, secondes) {
    const t = tr.duree > 0 ? secondes / tr.duree : 1;
    const k = avancement(t);
    return {
        x: tr.de.x + (tr.a.x - tr.de.x) * k,
        z: tr.de.z + (tr.a.z - tr.de.z) * k,
        angle: tr.angle,
        fini: t >= 1,
    };
}

/** Secondes restantes de la traversée (entier, au moins 0). */
export const resteTraversee = (tr, secondes) => Math.max(0, Math.ceil(tr.duree - secondes));

/**
 * Place à bord (décalage { x, z } du centre du bateau, dans le repère du bateau tourné de `angle`) → position dans le
 * monde : le joueur au milieu, le compagnon à côté.
 */
export function aBord(bateau, { cote = 0, avant = 0 } = {}) {
    const s = Math.sin(bateau.angle);
    const c = Math.cos(bateau.angle);
    return { x: bateau.x + s * avant + c * cote, z: bateau.z + c * avant - s * cote };
}

/**
 * Tendelet (toit en toile) du ferry-boat dans le repère du bateau (#521) : demi-largeur, avant et arrière (m, vers
 * +z), bas et haut (m). construireBateau() (src/scene/monde.js) en tire la toile (4,2 × 4,6 m centrée 3 m vers
 * l'avant, à 2,5 m) ; le bas de l'obstacle est un peu sous la toile pour garder la caméra au-dessous.
 */
export const TENDELET = { demiLargeur: 2.1, arriere: 0.7, avant: 5.3, bas: 2.35, haut: 2.6 };

/**
 * Obstacle de la caméra pour le tendelet du bateau en { x, z, angle } (#521) : prisme du rectangle tourné (forme
 * `polygone` de camera.js distancePrisme), avec sa boîte englobante. La caméra s'arrête dessous au lieu de passer à
 * travers la toile pendant la traversée.
 */
export function toitDuBateau(bateau, toit = TENDELET) {
    const coins = [[-1, toit.arriere], [1, toit.arriere], [1, toit.avant], [-1, toit.avant]].map(([cote, avant]) => {
        const p = aBord(bateau, { cote: cote * toit.demiLargeur, avant });
        return [p.x, p.z];
    });
    const xs = coins.map((c) => c[0]);
    const zs = coins.map((c) => c[1]);
    return {
        id: 'ferry-tendelet',
        min: [Math.min(...xs), toit.bas, Math.min(...zs)],
        max: [Math.max(...xs), toit.haut, Math.max(...zs)],
        polygone: coins,
    };
}

/**
 * Rappel des touches pendant une traversée (ordinateur) : `rappel` = { ouvert, replie, enCours } (rappel déplié ;
 * replié par la traversée ; traversée affichée à l'image précédente) ; `enCours` : une traversée est affichée (l'écran
 * est rafraîchi à chaque image). Rend le nouvel état. Au départ, un rappel déplié se replie, sinon il recouvre en
 * partie le panneau « Passer la traversée » ; à l'arrivée, il se rouvre s'il a été replié ainsi. Entre les deux, rien
 * ne change : le joueur peut le rouvrir (le panneau reste au-dessus, styles.css) ou le refermer (`replie` remis à faux).
 */
export function rappelPendantTraversee(rappel, enCours) {
    if (enCours && !rappel.enCours) return { ouvert: false, replie: rappel.ouvert, enCours: true };
    if (!enCours && rappel.enCours) return { ouvert: rappel.ouvert || rappel.replie, replie: false, enCours: false };
    return rappel;
}
