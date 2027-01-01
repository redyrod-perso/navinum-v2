/*
 * Dessin du chemin animé (#599) sur un canvas 2D : sol, pointillés, repère du visiteur, emplacement des scènes.
 * Chaque fonction reçoit le contexte du canvas et la vue (voir camera.js) ; aucune ne garde d'état.
 */
import { SINUS, projeter, versLeSol } from './camera.js';
import { estClaire, melangerCouleurs, teinte } from './couleurs.js';
import { TOUR, borner } from './outils.js';
import { pointDeLigne } from './trace.js';

/** Écart entre deux croix du sol. */
const MAILLE = 1.05;
/** Distance au pointeur où une croix réagit. */
const PORTEE_POINTEUR = 1.9;
/** Onde qui part d'une scène qui s'ouvre : durée (s), vitesse et largeur (unités du sol). */
export const DUREE_ONDE = 1.5;
const VITESSE_ONDE = 8;
const LARGEUR_ONDE = 1.1;

/** Trace (sans le peindre) un cercle ou un arc posé au sol. */
export function cercle(ctx, vue, x, z, rayon, debut = 0, fin = TOUR) {
    const cotes = Math.max(8, Math.ceil((56 * Math.abs(fin - debut)) / TOUR));
    ctx.beginPath();
    for (let i = 0; i <= cotes; i++) {
        const angle = debut + ((fin - debut) * i) / cotes;
        const p = projeter(vue, x + Math.cos(angle) * rayon, 0, z + Math.sin(angle) * rayon);
        if (i) ctx.lineTo(p.x, p.y);
        else ctx.moveTo(p.x, p.y);
    }
}

/** Peint le tracé en cours comme un trait de lumière ; `eclat` : couleur de son cœur (voir `lireCouleurs`). */
export function lueur(ctx, couleur, eclat, opacite = 1, epaisseur = 1) {
    ctx.lineCap = 'round';
    for (const [largeur, part] of [[16, 0.07], [9, 0.12], [5, 0.25]]) {
        ctx.lineWidth = largeur * epaisseur;
        ctx.strokeStyle = teinte(couleur, part * opacite);
        ctx.stroke();
    }
    ctx.lineWidth = 2.2 * epaisseur;
    // Cœur presque blanc sur un fond sombre ; sur un fond clair, la couleur seulement foncée, pour la reconnaître
    ctx.strokeStyle = teinte(melangerCouleurs(couleur, eclat, estClaire(eclat) ? 0.72 : 0.3), opacite);
    ctx.stroke();
}

/** Tache de lumière posée au sol ou, avec une hauteur `y`, ronde et dressée derrière un objet. */
export function halo(ctx, vue, x, z, rayon, couleur, opacite, y = 0) {
    const p = projeter(vue, x, 0, z);
    const r = rayon * p.k;
    ctx.save();
    ctx.translate(p.x, p.y - y * p.k);
    if (!y) ctx.scale(1, SINUS);
    const degrade = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    degrade.addColorStop(0, teinte(couleur, opacite));
    degrade.addColorStop(1, teinte(couleur, 0));
    ctx.fillStyle = degrade;
    ctx.fillRect(-r, -r, 2 * r, 2 * r);
    ctx.restore();
}

/**
 * Sol semé de croix ; celles qui sont près du pointeur, ou sur le passage d'une onde, se redressent et se colorent.
 * @param {{x: number, y: number}|null} pointeur - souris sur la toile, en px ; null : aucune
 * @param {Array<{x: number, z: number, age: number, couleur: number[]}>} [ondes]
 */
export function dessinerSol(ctx, vue, { couleurs, scenes, pointeur, ondes = [] }) {
    // Grandes diagonales qui se croisent sous chaque scène
    ctx.lineWidth = 1;
    ctx.strokeStyle = teinte(couleurs.accent, 0.13);
    ctx.beginPath();
    for (const scene of scenes) {
        for (const sens of [-1, 1]) {
            const a = projeter(vue, scene.x - sens * 9, 0, scene.z - 9);
            const b = projeter(vue, scene.x + sens * 9, 0, scene.z + 9);
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
        }
    }
    ctx.stroke();

    const fond = versLeSol(vue, 0, 0);
    const bas = versLeSol(vue, 0, vue.hauteur);
    const demi = vue.largeur / 2 / fond.k + 1;
    const souris = pointeur && versLeSol(vue, pointeur.x, pointeur.y);
    const vives = [];
    ctx.beginPath();
    for (let z = Math.ceil(bas.z / MAILLE) * MAILLE; z < fond.z; z += MAILLE) {
        for (let x = Math.ceil((vue.x - demi) / MAILLE) * MAILLE; x < vue.x + demi; x += MAILLE) {
            let vif = souris ? borner(1 - Math.hypot(x - souris.x, z - souris.z) / PORTEE_POINTEUR) : 0;
            let couleur = couleurs.progression;
            for (const onde of ondes) {
                const ecart = Math.abs(Math.hypot(x - onde.x, z - onde.z) - onde.age * VITESSE_ONDE);
                const force = borner(1 - ecart / LARGEUR_ONDE) * borner(1 - onde.age / DUREE_ONDE);
                if (force > vif) [vif, couleur] = [force, onde.couleur];
            }
            const p = projeter(vue, x, vif * 0.3, z);
            if (p.x < -9 || p.x > vue.largeur + 9 || p.y < -9 || p.y > vue.hauteur + 9) continue;
            if (vif > 0.03) {
                vives.push([p, vif, couleur]);
                continue;
            }
            const e = 0.075 * p.k;
            ctx.moveTo(p.x - e, p.y - e * SINUS);
            ctx.lineTo(p.x + e, p.y + e * SINUS);
            ctx.moveTo(p.x + e, p.y - e * SINUS);
            ctx.lineTo(p.x - e, p.y + e * SINUS);
        }
    }
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = teinte(couleurs.doux, 0.36);
    ctx.stroke();

    for (const [p, vif, couleur] of vives) {
        const angle = (vif + 0.5) * (Math.PI / 2);
        const r = 0.075 * p.k * (1 + vif * 1.1) * Math.SQRT2;
        const dx = Math.cos(angle) * r;
        const dy = Math.sin(angle) * r;
        ctx.beginPath();
        ctx.moveTo(p.x - dx, p.y - dy * SINUS);
        ctx.lineTo(p.x + dx, p.y + dy * SINUS);
        ctx.moveTo(p.x + dy, p.y - dx * SINUS);
        ctx.lineTo(p.x - dy, p.y + dx * SINUS);
        ctx.lineWidth = 1.3 + vif * 1.6;
        ctx.strokeStyle = teinte(melangerCouleurs(couleurs.doux, couleur, vif), 0.36 + 0.64 * vif);
        ctx.stroke();
    }
}

/** Pointillé d'une ligne : la partie déjà parcourue est plus grosse et plus vive ; avant `debut`, la ligne attend son tour.
 *  `cachee` : ce qui reste à parcourir ne se voit pas, la ligne se dessine. */
export function dessinerLigne(ctx, vue, ligne, couleur, avancee) {
    for (const parcouru of ligne.cachee ? [true] : [false, true]) {
        ctx.beginPath();
        for (const point of ligne.points) {
            if ((point.v >= ligne.debut && point.v <= avancee) !== parcouru) continue;
            const p = projeter(vue, point.x, 0, point.z);
            if (p.x < -20 || p.x > vue.largeur + 20 || p.y < -20 || p.y > vue.hauteur + 20) continue;
            const r = (parcouru ? 0.07 : 0.05) * p.k;
            ctx.moveTo(p.x + r, p.y);
            ctx.ellipse(p.x, p.y, r, r * SINUS * 1.1, 0, 0, TOUR);
        }
        ctx.fillStyle = teinte(couleur, parcouru ? 1 : 0.5);
        ctx.fill();
    }
}

/**
 * Visibilité du repère du visiteur : 1 sur le chemin, 0 sous une scène, en fondu au bord.
 * @returns {number} de 0 à 1
 */
export function visibiliteRepere(x, z, scenes) {
    const bord = Math.min(Infinity, ...scenes.map((s) => Math.hypot(s.x - x, s.z - z) - s.rayon));
    return borner((bord - 0.1) / 0.35);
}

/**
 * Repère du visiteur : un petit anneau de lumière à l'endroit du chemin où il se trouve.
 * @returns {{x: number, z: number, opacite: number}|null} sa place, pour y poser le joueur ; null : pas sur cette ligne
 */
export function dessinerRepere(ctx, vue, plan, ligne, { couleur, eclat, avancee, temps }) {
    if (avancee < ligne.debut || avancee > ligne.fin) return null;
    const { x, z } = pointDeLigne(ligne.noeuds, plan.ecart, avancee);
    const opacite = visibiliteRepere(x, z, [...plan.scenes, ...(plan.haltes ?? [])]);
    if (opacite <= 0) return null;
    halo(ctx, vue, x, z, 1.2, couleur, 0.35 * opacite);
    cercle(ctx, vue, x, z, 0.27 + 0.03 * Math.sin(temps * 4));
    lueur(ctx, couleur, eclat, opacite);
    return { x, z, opacite };
}

/** Vrai si un point du sol est à l'écran, à une petite marge près. */
const aLEcran = ({ y }, vue) => y > -30 && y < vue.hauteur + 30;

/** Point d'une ligne où son nom est écrit par la page : il bat doucement. */
export function dessinerNom(ctx, vue, { x, z }, couleur, temps) {
    if (!aLEcran(projeter(vue, x, 0, z), vue)) return;
    cercle(ctx, vue, x, z, 0.17 * (1 + 0.12 * Math.sin(temps * 2.4)));
    ctx.fillStyle = teinte(couleur);
    ctx.fill();
}

/** Arrivée d'une ligne : un petit anneau, plein et lumineux quand tout y est exploré. */
export function dessinerArrivee(ctx, vue, { x, z }, couleur, { fond, recompense }, allumee) {
    if (!aLEcran(projeter(vue, x, 0, z), vue)) return;
    if (allumee) halo(ctx, vue, x, z, 0.8, recompense, 0.6);
    cercle(ctx, vue, x, z, 0.2);
    ctx.fillStyle = teinte(allumee ? recompense : fond);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = teinte(allumee ? recompense : couleur, 0.9);
    ctx.stroke();
}

/** Emplacement d'une scène pas encore ouverte : un cercle en pointillés. */
export function dessinerEmplacement(ctx, vue, scene, couleur) {
    ctx.save();
    ctx.setLineDash([3, 8]);
    cercle(ctx, vue, scene.x, scene.z, scene.rayon);
    ctx.lineWidth = 2;
    ctx.strokeStyle = teinte(couleur, 0.6);
    ctx.stroke();
    ctx.restore();
}
