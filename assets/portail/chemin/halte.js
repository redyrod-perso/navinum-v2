/*
 * Haltes du chemin animé (#600) : petits ronds posés sur le chemin entre deux scènes, à toucher (la question à découvrir
 * d'une exposition). Calcul seulement ; le dessin est dans dessin-visiteurs.js, le texte reste du HTML de la page.
 */
import { SINUS, projeter } from './camera.js';
import { BAS, BORD, HAUT } from './etiquette.js';
import { borner } from './outils.js';

/** Rayon d'une halte, en unités du sol. */
export const RAYON_HALTE = 0.44;
/** Avancée, de part et d'autre d'une halte, où son texte se voit : moins d'un demi, pour qu'il ait disparu devant une scène. */
const PORTEE = 0.45;
/** Espace entre une halte et son texte, en unités du sol. */
const ECART = 0.16;
/** Largeurs du texte, en px : fermé debout, fermé sur un écran large, ouvert. */
const LARGEURS = { debout: 160, large: 250, ouverte: 420 };

/**
 * Avancée des haltes : chacune au milieu du chemin qui mène à sa scène. Rien ne mène à la première scène : sa halte est
 * juste après elle, et partage ce tronçon avec celle de la deuxième.
 * @param {number[]} rangs - rangs, croissants, des scènes qui ont une halte
 * @returns {number[]}
 */
export function avanceesDesHaltes(rangs) {
    const partage = rangs.includes(0) && rangs.includes(1);
    return rangs.map((rang) => {
        if (rang > 1 || !partage) return rang === 0 ? 0.5 : rang - 0.5;
        return rang === 0 ? 0.37 : 0.63;
    });
}

/** Avancée où le texte de chaque halte se voit : deux haltes voisines ne montrent jamais leurs textes ensemble. */
export const porteesDesHaltes = (avancees) => avancees.map((v) => Math.min(PORTEE, ...avancees.filter((a) => a !== v).map((a) => Math.abs(a - v) / 2)));

/** Côté du texte fermé : à droite, ou du côté du centre quand la place manque. */
const coteDuTexte = (cadre, { x }) => (cadre.large || x <= 0.05 ? 1 : -1);

/** Largeur donnée au texte d'une halte, en px. */
export function largeurHalte(cadre, halte, ouverte) {
    const entiere = cadre.largeur - 2 * BORD;
    if (ouverte) return Math.round(Math.min(entiere, LARGEURS.ouverte));
    const bord = cadre.centreX + (halte.x + coteDuTexte(cadre, halte) * (halte.rayon + ECART)) * cadre.echelle;
    const place = coteDuTexte(cadre, halte) > 0 ? entiere + BORD - bord : bord - BORD;
    return Math.round(borner(place, 0, LARGEURS[cadre.large ? 'large' : 'debout']));
}

/**
 * Place du texte d'une halte : à côté d'elle ; ouvert sur un écran debout, dessous et au centre. Toujours entier entre
 * l'en-tête et les boutons du bas, tant qu'il y tient.
 * @param {Object} vue - voir `placerCamera`
 * @param {{x: number, z: number, v: number, rayon: number, portee: number}} halte - halte d'un plan (`tracerChemin`)
 * @param {{largeur: number, hauteur: number}} taille - taille du texte, en px
 * @param {{avancee: number, ouverte: boolean}} etat
 * @returns {{x: number, y: number, opacite: number}} coin en haut à gauche, en px
 */
export function placerTexteHalte(vue, halte, { largeur, hauteur }, { avancee, ouverte }) {
    const p = projeter(vue, halte.x, 0, halte.z);
    const bord = (halte.rayon + ECART) * p.k;
    const dessous = ouverte && !vue.large;
    let x = coteDuTexte(vue, halte) > 0 ? p.x + bord : p.x - bord - largeur;
    if (dessous) x = (vue.largeur - largeur) / 2;
    const y = dessous ? p.y + bord * SINUS : p.y - hauteur / 2;
    return {
        x: borner(x, BORD, Math.max(BORD, vue.largeur - largeur - BORD)),
        y: borner(y, HAUT, Math.max(HAUT, vue.hauteur - BAS - hauteur)),
        opacite: borner((1 - Math.abs(avancee - halte.v) / halte.portee) * 3.5),
    };
}

/** Vrai si deux textes placés se recouvrent à l'écran. */
export const seRecouvrent = (a, b) => a.x < b.x + b.largeur && b.x < a.x + a.largeur && a.y < b.y + b.hauteur && b.y < a.y + a.hauteur;
