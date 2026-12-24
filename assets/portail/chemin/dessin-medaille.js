/*
 * Médailles gagnées (#602) : elles tombent dans l'anneau du jeu dont on revient, puis y flottent. Aucune fonction ne garde
 * d'état ; sans image, une étoile.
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

/**
 * @param {{x: number, z: number, rayon: number}} scene
 * @param {{age: number, images: Array<?HTMLImageElement>}} recompense - une image par médaille, null : une étoile
 * @param {{couleurs: Object, temps: number}} style
 */
export function dessinerMedailles(ctx, vue, scene, { age, images }, { couleurs, temps }) {
    const { recompense, eclat, fond } = couleurs;
    const R = scene.rayon;
    placerMedailles(images.length, age, temps).forEach((place, rang) => {
        if (!place.opacite) return;
        const x = scene.x + place.x * R;
        const z = scene.z + AVANT * R;
        const p = projeter(vue, x, 0, z);
        const r = place.rayon * R * p.k;
        const largeur = Math.max(0.06, Math.abs(Math.cos(place.angle)));
        ctx.save();
        ctx.globalAlpha *= place.opacite;
        halo(ctx, vue, x, z, place.rayon * R * 2.1, recompense, 0.45, (place.y + place.rayon) * R);
        ctx.fillStyle = teinte(OMBRE, 0.35);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, r * 0.7 * largeur, r * 0.2, 0, 0, TOUR);
        ctx.fill();

        ctx.translate(p.x, p.y - (place.y + place.rayon) * R * p.k);
        // Tranche, du côté où elle tourne
        ctx.fillStyle = teinte(melangerCouleurs(recompense, OMBRE, 0.45));
        ctx.beginPath();
        ctx.ellipse(r * 0.1 * Math.sin(place.angle), 0, r * largeur, r, 0, 0, TOUR);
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
        const image = images[rang];
        if (image) {
            // Entière et centrée, comme `object-fit: cover` dans un rond
            const cote = Math.min(image.naturalWidth, image.naturalHeight);
            const dedans = r * 0.86;
            ctx.beginPath();
            ctx.arc(0, 0, dedans, 0, TOUR);
            ctx.clip();
            ctx.drawImage(image, (image.naturalWidth - cote) / 2, (image.naturalHeight - cote) / 2, cote, cote, -dedans, -dedans, 2 * dedans, 2 * dedans);
        } else {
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
        ctx.restore();
    });
}
