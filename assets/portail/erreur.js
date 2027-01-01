/*
 * Page d'erreur du portail (#747) : un chemin qui arrive par la gauche, dessine « 4 0 4 » d'un seul trait, puis descend au
 * bouton. Calcul seulement ; dessiné par le moteur du chemin (chemin/chemin.js), comme celui de l'accueil.
 */
import { placerCamera, versLeSol } from './chemin/camera.js';
import { TOUR } from './chemin/outils.js';
import { pointiller } from './chemin/trace.js';

/** Largeur d'un 4, place de son trait debout et hauteur de sa barre ; rayon du 0 ; écart entre eux. En hauteurs de chiffre. */
const QUATRE = 0.7;
const DEBOUT = 0.5;
const BARRE = 0.68;
const ANNEAU = 0.5;
const ECART = 0.2;
const LARGEUR = 2 * (QUATRE + ANNEAU + ECART);
const COTES = 40;
/** Entre les bords de l'écran et les chiffres, entre le chemin et le message (px). */
const MARGE = 26;
const AUTOUR = 20;
/** Nœud où finit le premier 4 : de là au pied du 0, le crayon est levé, ses points doubleraient ceux de l'anneau. */
const LEVE = 4;

/** Un 4 d'un seul trait, du pied à la droite de sa barre. */
const quatre = (x, y, h) => [[x + DEBOUT * h, y + h], [x + DEBOUT * h, y], [x, y + BARRE * h], [x + QUATRE * h, y + BARRE * h]];

/**
 * Le chemin sur l'écran, en px.
 * @param {Object} page
 * @param {number} page.largeur - de l'écran
 * @param {{haut: number, bas: number}} page.zone - place des chiffres
 * @param {number} page.texte - bord droit du message, que le chemin contourne
 * @param {{droite: number, milieu: number}} page.bouton - où le chemin s'arrête, à droite du bouton, à la moitié de sa hauteur
 * @returns {Array<[number, number]>}
 */
export function cheminDErreur({ largeur, zone, texte, bouton }) {
    const h = Math.min(zone.bas - zone.haut, (largeur - 2 * MARGE) / LARGEUR);
    const gauche = (largeur - LARGEUR * h) / 2;
    const y = zone.bas - h;
    const r = ANNEAU * h;
    const centre = largeur / 2;
    const second = gauche + LARGEUR * h - QUATRE * h;
    const anneau = Array.from({ length: COTES + 1 }, (_, i) => {
        const angle = TOUR / 4 - (TOUR * i) / COTES; // du pied de l'anneau, par la droite
        return [centre + Math.cos(angle) * r, y + r + Math.sin(angle) * r];
    });
    const fin = second + QUATRE * h;
    const cote = Math.max(fin, texte + AUTOUR);
    const descendre = (part) => zone.bas + part * (bouton.milieu - zone.bas);
    return [
        [-MARGE, zone.bas + 0.12 * h],
        ...quatre(gauche, y, h),
        ...anneau,
        ...quatre(second, y, h),
        [cote, descendre(0.1)],
        [cote + 0.06 * h, descendre(0.6)],
        [Math.max(bouton.droite, cote - 0.1 * h), bouton.milieu],
        [bouton.droite, bouton.milieu],
    ];
}

/** Plan du moteur (voir `tracerChemin`) : ce chemin posé au sol, sans scène, la caméra immobile. */
export function tracerErreur(cadre, page) {
    const vue = placerCamera(cadre, 0, 0);
    // L'anneau de lumière qui suit le chemin s'arrête à côté du bouton, pas dessus
    const bouton = { ...page.bouton, droite: page.bouton.droite + 0.3 * cadre.echelle + 8 };
    let v = 0;
    let avant = null;
    const noeuds = cheminDErreur({ ...page, bouton, largeur: cadre.largeur }).map(([px, py]) => {
        const { x, z } = versLeSol(vue, px, py);
        if (avant) v += Math.hypot(x - avant.x, z - avant.z);
        avant = { x, z };
        return [v, x, z];
    });
    const points = pointiller(noeuds, 0).filter((point) => point.v <= noeuds[LEVE][0] || point.v >= noeuds[LEVE + 1][0]);
    return { scenes: [], haltes: [], lignes: [{ noeuds, points, debut: 0, fin: v, cachee: true }], ecart: 0, fin: v, pas: 1, hauteurPage: cadre.hauteur };
}
