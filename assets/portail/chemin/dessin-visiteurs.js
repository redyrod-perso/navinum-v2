/*
 * Dessin des visiteurs du chemin animé (#600) : pion du joueur, visiteurs présents autour d'une scène ; et des haltes,
 * les petits ronds à toucher posés sur le chemin. Aucune fonction ne garde d'état.
 */
import { projeter } from './camera.js';
import { melangerCouleurs, teinte } from './couleurs.js';
import { cercle, halo, lueur } from './dessin.js';
import { TOUR, borner } from './outils.js';
import { HORLOGE, PION_PARTIE, anglesDesAiguilles, placerHorloge, placerPartie } from './partie.js';
import { rebond } from './scene.js';
import { placerPresents } from './visiteurs.js';

const OMBRE = [0, 0, 0];
/** Diamètres des pions, en unités du sol. */
const PION_JOUEUR = 0.5;
const PION_VISITEUR = 0.6;
/** Anneau d'XP : rayon et largeur, en rayons de la scène ; durée de son remplissage (s). */
const XP_RAYON = 0.8;
const XP_LARGEUR = 0.09;
const XP_DUREE = 1.2;
/** Taille d'un pseudo, en px, et sa largeur au plus, en unités du sol : au-delà il est coupé. */
const TAILLE_PSEUDO = 13;
const LARGEUR_PSEUDO = 1.05;

/** Pion debout : le jeton d'un visiteur (toile carrée), rond et bordé. Rend son centre et son rayon, en px. */
function dessinerPion(ctx, vue, x, y, z, diametre, jeton, couleurs) {
    const p = projeter(vue, x, 0, z);
    const r = (diametre * p.k) / 2;
    const cy = p.y - y * p.k - r;
    ctx.fillStyle = teinte(OMBRE, 0.35);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * 0.8, r * 0.3, 0, 0, TOUR);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, cy, r, 0, TOUR);
    ctx.clip();
    ctx.drawImage(jeton, p.x - r, cy - r, 2 * r, 2 * r);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(p.x, cy, r, 0, TOUR);
    ctx.lineWidth = Math.max(1.5, r * 0.09);
    ctx.strokeStyle = teinte(couleurs.texte);
    ctx.stroke();
    return { x: p.x, y: cy, r, bas: p.y, k: p.k };
}

/**
 * Le joueur dans sa propre scène (#603) : son avatar debout, et l'XP de son niveau, un anneau d'or qui se remplit au sol.
 * @param {{x: number, z: number, rayon: number}} scene
 * @param {{jeton: ?HTMLCanvasElement, part: number}} joueur - `part` : part de l'XP du niveau, 0 à 1
 * @param {{part: number, age: number, survol: number}} etat - `part` : taille pendant l'ouverture ; voir `etatFerme`
 */
export function dessinerJoueurDeScene(ctx, vue, { x, z, rayon }, { jeton, part }, etat, { couleurs, temps }) {
    const r = rayon * XP_RAYON * etat.part;
    if (r * vue.echelle < 1) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = XP_LARGEUR * rayon * vue.echelle;
    cercle(ctx, vue, x, z, r);
    ctx.strokeStyle = teinte(couleurs.recompense, 0.18);
    ctx.stroke();
    const atteint = borner(part) * borner(etat.age / XP_DUREE);
    if (atteint > 0) {
        cercle(ctx, vue, x, z, r, TOUR / 4 - TOUR * atteint, TOUR / 4);
        ctx.strokeStyle = teinte(couleurs.recompense);
        ctx.stroke();
    }
    if (jeton) dessinerPion(ctx, vue, x, (0.07 + 0.03 * Math.sin(temps * 2) + 0.1 * etat.survol) * rayon, z, rayon * etat.part, jeton, couleurs);
    ctx.restore();
}

/** Pion du joueur connecté, à sa place sur le chemin. */
export function dessinerJoueur(ctx, vue, { x, z, opacite }, jeton, couleurs) {
    if (opacite <= 0) return;
    ctx.save();
    ctx.globalAlpha *= opacite;
    dessinerPion(ctx, vue, x, 0.05, z, PION_JOUEUR, jeton, couleurs);
    ctx.restore();
}

/** Pseudo coupé à la largeur donnée ; la police est déjà réglée. */
function couper(ctx, texte, largeur) {
    if (ctx.measureText(texte).width <= largeur) return texte;
    const lettres = [...texte];
    while (lettres.length > 1 && ctx.measureText(`${lettres.join('')}…`).width > largeur) lettres.pop();
    return `${lettres.join('').trimEnd()}…`;
}

/**
 * Visiteurs présents autour d'une scène ouverte, derrière elle ou devant.
 * @param {{visibles: Array<{jeton: ?HTMLCanvasElement, nom: string}>, autres: number}} presents
 * @param {boolean} devant - ceux de devant, à dessiner après la scène
 * @param {{couleur: number[], couleurs: Object, temps: number, ouverture: number, loin: number, police: string}} style
 */
export function dessinerPresents(ctx, vue, scene, presents, devant, { couleur, couleurs, temps, ouverture, loin, police }) {
    if (!presents || ouverture <= 0) return;
    const { y, k } = projeter(vue, scene.x, 0, scene.z);
    const portee = (scene.rayon + 1) * k;
    if (y + portee < 0 || y - portee > vue.hauteur) return;
    ctx.save();
    ctx.globalAlpha *= ouverture;
    for (const place of placerPresents(scene, presents, temps)) {
        if (place.devant !== devant) continue;
        if (!place.visible) {
            const clair = melangerCouleurs(couleur, couleurs.eclat, 0.4);
            halo(ctx, vue, place.x, place.z, 0.38, couleur, 0.55, place.y);
            const p = projeter(vue, place.x, place.y, place.z);
            for (const [rayon, teint] of [[0.085, clair], [0.035, couleurs.eclat]]) {
                ctx.fillStyle = teinte(teint);
                ctx.beginPath();
                ctx.arc(p.x, p.y, rayon * p.k, 0, TOUR);
                ctx.fill();
            }
            continue;
        }
        const { jeton, nom } = place.visible;
        if (!jeton) continue; // avatar pas encore prêt
        const pion = dessinerPion(ctx, vue, place.x, place.y, place.z, PION_VISITEUR, jeton, couleurs);
        const opacite = borner(2.2 - loin * 2.2);
        if (!opacite) continue;
        ctx.save();
        ctx.globalAlpha *= opacite;
        ctx.font = `600 ${TAILLE_PSEUDO}px ${police}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 4;
        ctx.strokeStyle = teinte(couleurs.fond, 0.85);
        ctx.fillStyle = teinte(couleurs.texte);
        const texte = couper(ctx, nom, LARGEUR_PSEUDO * pion.k);
        ctx.strokeText(texte, pion.x, pion.bas + 4);
        ctx.fillText(texte, pion.x, pion.bas + 4);
        ctx.restore();
    }
    ctx.restore();
}

/** Horloge d'un rendez-vous (#501), à plat sur le sol, arrêtée sur son heure. */
function dessinerHorloge(ctx, vue, { x, z }, heure, apparition, { couleurs, temps }) {
    const r = (HORLOGE / 2) * rebond(apparition);
    const { k } = projeter(vue, x, 0, z);
    halo(ctx, vue, x, z, r * 2.2, couleurs.recompense, 0.3 + 0.08 * Math.sin(temps * 3));
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    cercle(ctx, vue, x, z, r);
    ctx.fillStyle = teinte(couleurs.fond, 0.94);
    ctx.fill();
    lueur(ctx, couleurs.recompense, couleurs.eclat, 1, borner((r * k) / 34, 0.5, 1));
    const trait = (angle, debut, fin, epaisseur) => {
        const [a, b] = [debut, fin].map((part) => projeter(vue, x + Math.cos(angle) * r * part, 0, z + Math.sin(angle) * r * part));
        ctx.lineWidth = Math.max(1, epaisseur * r * k);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
    };
    ctx.strokeStyle = teinte(couleurs.recompense, 0.8);
    for (let quart = 0; quart < 4; quart++) trait((TOUR * quart) / 4, 0.74, 0.84, 0.07);
    const angles = anglesDesAiguilles(heure);
    ctx.strokeStyle = teinte(couleurs.texte);
    trait(angles.heures, 0, 0.42, 0.14);
    trait(angles.minutes, 0, 0.66, 0.1);
    ctx.restore();
}

/** Rendez-vous annoncé sur le bord d'une scène (#501). */
export function dessinerRendezVous(ctx, vue, scene, heure, apparition, style) {
    if (apparition <= 0 || HORLOGE * vue.echelle < 4) return;
    dessinerHorloge(ctx, vue, placerHorloge(scene), heure, apparition, style);
}

/**
 * Partie ouverte greffée sur le bord d'une scène : l'avatar de son hôte, et une place vide, un « + » dans un rond en pointillés.
 * @param {{jeton: ?HTMLCanvasElement, heure?: {heures: number, minutes: number}}} partie - `jeton` null : avatar pas encore prêt ;
 *   `heure` : rendez-vous où personne n'est arrivé, son horloge à la place de l'hôte
 * @param {number} apparition - 0 à 1, voir `etatFerme`
 */
export function dessinerPartie(ctx, vue, scene, { jeton, heure }, apparition, { couleurs, temps }) {
    const diametre = PION_PARTIE * rebond(apparition);
    if (apparition <= 0 || diametre * vue.echelle < 4) return;
    const { libre, hote } = placerPartie(scene);
    if (heure) dessinerHorloge(ctx, vue, hote, heure, apparition, { couleurs, temps });
    else if (jeton) dessinerPion(ctx, vue, hote.x, 0.04 + 0.04 * Math.sin(temps * 2), hote.z, diametre, jeton, couleurs);
    const p = projeter(vue, libre.x, 0, libre.z);
    const r = (diametre * p.k) / 2;
    const y = p.y - 0.04 * p.k - r;
    const eclat = 0.8 + 0.2 * Math.sin(temps * 3);
    halo(ctx, vue, libre.x, libre.z, diametre * 1.1, couleurs.recompense, 0.4 * eclat, diametre / 2);
    ctx.save();
    ctx.fillStyle = teinte(couleurs.fond, 0.9);
    ctx.strokeStyle = teinte(couleurs.recompense, eclat);
    ctx.lineWidth = Math.max(2, r * 0.12);
    ctx.setLineDash([r * 0.3, r * 0.26]);
    ctx.beginPath();
    ctx.arc(p.x, y, r, 0, TOUR);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineCap = 'round';
    ctx.strokeStyle = teinte(couleurs.texte);
    ctx.beginPath();
    ctx.moveTo(p.x - r * 0.4, y);
    ctx.lineTo(p.x + r * 0.4, y);
    ctx.moveTo(p.x, y - r * 0.4);
    ctx.lineTo(p.x, y + r * 0.4);
    ctx.stroke();
    ctx.restore();
}

/**
 * Halte sur le chemin : un rond à l'accent du thème, avec un « ? » qui se soulève quand elle est ouverte.
 * @param {{x: number, z: number, rayon: number}} halte
 * @param {{ouverture: number, levee: number}} etat - voir `avancerHalte`
 */
export function dessinerHalte(ctx, vue, halte, { ouverture, levee, survol }, { couleurs, temps, police }) {
    if (ouverture <= 0) return;
    const p = projeter(vue, halte.x, 0, halte.z);
    if (p.y < -2 * p.k || p.y > vue.hauteur + 2 * p.k) return;
    halo(ctx, vue, halte.x, halte.z, halte.rayon * 2.5, couleurs.accent, (0.3 + 0.3 * levee) * ouverture);
    cercle(ctx, vue, halte.x, halte.z, halte.rayon * rebond(ouverture));
    ctx.fillStyle = teinte(melangerCouleurs(couleurs.fond, couleurs.accent, 0.18), 0.95);
    ctx.fill();
    lueur(ctx, couleurs.accent, couleurs.eclat, 0.75 + 0.25 * survol, 1 + 0.3 * survol);
    const taille = 0.62 * p.k * ouverture;
    ctx.save();
    ctx.font = `800 ${taille.toFixed(1)}px ${police}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = teinte(couleurs.texte);
    ctx.fillText('?', p.x, p.y + taille * 0.22 - (0.3 * levee + 0.03 * Math.sin(temps * 2)) * p.k);
    ctx.restore();
}
