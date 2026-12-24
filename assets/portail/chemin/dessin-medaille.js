/*
 * Médailles : gagnées (#602), elles tombent dans l'anneau du jeu dont on revient, puis y flottent ; sur le profil (#603),
 * chacune a sa scène, en pointillés tant qu'elle reste à gagner. Aucune fonction ne garde d'état ; sans image, une étoile.
 */
import { projeter } from './camera.js';
import { melangerCouleurs, teinte } from './couleurs.js';
import { halo } from './dessin.js';
import { TOUR, borner, melanger } from './outils.js';

const OMBRE = [0, 0, 0];
/** Médailles dessinées au plus ; la page les nomme toutes. */
export const MEDAILLES_MAX = 3;
/** Durée d'une chute, et retard de chacune sur la précédente (s). */
export const CHUTE = 1;
const RETARD = 0.35;
/** Tours pendant la chute : durée (s) et angle de départ. */
const TOURNE = 1.6;
const ELAN = 14;
/** En rayons de la scène : hauteur de départ, puis hauteur où elle flotte ; place vers l'avant. */
const HAUT = 3.4;
const REPOS = 0.42;
const AVANT = -0.35;
/** Médaille d'une scène : rayon, et hauteur où elle flotte, en rayons de la scène. */
const RAYON_SCENE = 0.52;
const REPOS_SCENE = 0.12;
/** Rayon et écart des médailles selon leur nombre, en rayons de la scène. */
const TAILLES = [{ rayon: 0.44, ecart: 0 }, { rayon: 0.36, ecart: 0.8 }, { rayon: 0.29, ecart: 0.64 }];

/**
 * Place des médailles à un instant. Calcul seulement.
 * @param {number} nombre
 * @param {number} age - secondes depuis le début de la première chute ; `Infinity` : posées (mouvement réduit)
 * @param {number} temps - horloge du dessin, pour le flottement ; 0 : immobiles
 * @returns {Array<{x: number, y: number, rayon: number, angle: number, opacite: number}>} en rayons de la scène ; `y` : bas de
 *   la médaille ; celles qui ne tombent pas encore ont une opacité de 0
 */
export function placerMedailles(nombre, age, temps) {
    const total = Math.min(nombre, MEDAILLES_MAX);
    if (total < 1) return [];
    const { rayon, ecart } = TAILLES[total - 1];
    return Array.from({ length: total }, (_, rang) => {
        const depuis = age - rang * RETARD;
        const part = borner(depuis / CHUTE);
        const reste = 1 - borner(depuis / TOURNE);
        return {
            x: (rang - (total - 1) / 2) * ecart,
            y: melanger(HAUT, REPOS, 1 - (1 - part) ** 3) + 0.04 * Math.sin(temps * (2 + 0.2 * rang)) * part,
            rayon,
            angle: reste ** 2 * ELAN + 0.35 * Math.sin(temps * (0.9 + 0.1 * rang)) * (1 - reste),
            opacite: borner(part * 6),
        };
    });
}

function etoile(ctx, rayon) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
        const r = i % 2 ? rayon * 0.45 : rayon;
        const angle = -TOUR / 4 + (i * TOUR) / 10;
        ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
    }
    ctx.closePath();
}

/** Image dans un rond, entière et centrée, comme `object-fit: cover`. */
function rondDImage(ctx, image, rayon) {
    const cote = Math.min(image.naturalWidth, image.naturalHeight);
    ctx.beginPath();
    ctx.arc(0, 0, rayon, 0, TOUR);
    ctx.clip();
    ctx.drawImage(image, (image.naturalWidth - cote) / 2, (image.naturalHeight - cote) / 2, cote, cote, -rayon, -rayon, 2 * rayon, 2 * rayon);
}

/** Largeur apparente d'une médaille tournée ; jamais nulle. */
const largeurVue = (angle) => Math.max(0.06, Math.abs(Math.cos(angle)));

function ombre(ctx, x, y, r, largeur) {
    ctx.fillStyle = teinte(OMBRE, 0.35);
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.7 * largeur, r * 0.2, 0, 0, TOUR);
    ctx.fill();
}

/** Médaille d'or, au centre du repère ; elle en change l'échelle. */
function dessinerPiece(ctx, r, angle, image, { recompense, eclat, fond }) {
    const largeur = largeurVue(angle);
    // Tranche, du côté où elle tourne
    ctx.fillStyle = teinte(melangerCouleurs(recompense, OMBRE, 0.45));
    ctx.beginPath();
    ctx.ellipse(r * 0.1 * Math.sin(angle), 0, r * largeur, r, 0, 0, TOUR);
    ctx.fill();
    ctx.scale(largeur, 1);
    const or = ctx.createLinearGradient(-r, -r, r, r);
    or.addColorStop(0, teinte(melangerCouleurs(recompense, eclat, 0.6)));
    or.addColorStop(0.45, teinte(recompense));
    or.addColorStop(1, teinte(melangerCouleurs(recompense, OMBRE, 0.25)));
    ctx.fillStyle = or;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TOUR);
    ctx.fill();
    if (image) return rondDImage(ctx, image, r * 0.86);
    const grave = teinte(melangerCouleurs(recompense, fond, 0.75));
    ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.strokeStyle = grave;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.82, 0, TOUR);
    ctx.stroke();
    ctx.fillStyle = grave;
    etoile(ctx, r * 0.52);
    ctx.fill();
}

/** Médaille encore à gagner : son contour en pointillés, son image à peine visible. */
function dessinerContour(ctx, r, angle, image, { doux, fond }) {
    ctx.scale(largeurVue(angle), 1);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TOUR);
    ctx.fillStyle = teinte(melangerCouleurs(fond, doux, 0.15), 0.9); // le pointillé du chemin ne se voit pas au travers
    ctx.fill();
    ctx.setLineDash([6, 8]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = teinte(doux, 0.85);
    ctx.stroke();
    ctx.setLineDash([]);
    if (image) {
        ctx.globalAlpha *= 0.3;
        return rondDImage(ctx, image, r * 0.86);
    }
    ctx.fillStyle = teinte(doux, 0.35);
    etoile(ctx, r * 0.52);
    ctx.fill();
}

/**
 * Médaille d'une scène, debout au milieu de son anneau (#603).
 * @param {{x: number, z: number, rayon: number}} scene
 * @param {{obtenue: boolean, image: ?HTMLImageElement}} medaille
 * @param {{part: number, survol: number, tour: number}} etat - `part` : taille pendant l'ouverture ; voir `etatFerme`
 * @param {{couleurs: Object, temps: number}} style
 */
export function dessinerMedailleDeScene(ctx, vue, scene, { obtenue, image }, { part, survol, tour }, { couleurs, temps }) {
    const R = scene.rayon;
    const p = projeter(vue, scene.x, 0, scene.z);
    const r = RAYON_SCENE * R * p.k * part;
    if (r < 1) return;
    const y = (REPOS_SCENE + 0.03 * Math.sin(temps * 1.6) + 0.1 * survol) * R * p.k;
    const angle = 0.35 * Math.sin(temps * 0.8) + 2 * TOUR * tour ** 2;
    ctx.save();
    if (obtenue) halo(ctx, vue, scene.x, scene.z, R * 1.1, couleurs.recompense, 0.45 * part, RAYON_SCENE * R);
    ombre(ctx, p.x, p.y, r, largeurVue(angle));
    ctx.translate(p.x, p.y - y - r);
    (obtenue ? dessinerPiece : dessinerContour)(ctx, r, angle, image, couleurs);
    ctx.restore();
}

/**
 * @param {{x: number, z: number, rayon: number}} scene
 * @param {{age: number, images: Array<?HTMLImageElement>}} recompense - une image par médaille, null : une étoile
 * @param {{couleurs: Object, temps: number}} style
 */
export function dessinerMedailles(ctx, vue, scene, { age, images }, { couleurs, temps }) {
    const R = scene.rayon;
    placerMedailles(images.length, age, temps).forEach((place, rang) => {
        if (!place.opacite) return;
        const x = scene.x + place.x * R;
        const z = scene.z + AVANT * R;
        const p = projeter(vue, x, 0, z);
        const r = place.rayon * R * p.k;
        ctx.save();
        ctx.globalAlpha *= place.opacite;
        halo(ctx, vue, x, z, place.rayon * R * 2.1, couleurs.recompense, 0.45, (place.y + place.rayon) * R);
        ombre(ctx, p.x, p.y, r, largeurVue(place.angle));
        ctx.translate(p.x, p.y - (place.y + place.rayon) * R * p.k);
        dessinerPiece(ctx, r, place.angle, images[rang], couleurs);
        ctx.restore();
    });
}
