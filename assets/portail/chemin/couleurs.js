/*
 * Couleurs du chemin animé (#599), lues dans les variables `--nv-*` du thème : un musée qui change son thème change
 * aussi le dessin. En mémoire, une couleur est `[rouge, vert, bleu]`, de 0 à 255.
 */
import { melanger } from './outils.js';

export const LIGNES = 5;

/** Rôle dans le dessin → variable du thème. */
const VARIABLES = {
    fond: '--nv-fond',
    texte: '--nv-texte',
    doux: '--nv-texte-doux',
    accent: '--nv-accent',
    progression: '--nv-progression-texte',
    recompense: '--nv-recompense',
};

/** `#rgb`, `#rrggbb` ou `rgb(…)` / `rgba(…)` (opacité ignorée) → `[r, v, b]`, ou null si l'écriture est autre. */
export function versRvb(couleur) {
    const texte = String(couleur ?? '').trim();
    const hexa = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(texte)?.[1];
    if (hexa) {
        const six = hexa.length === 3 ? [...hexa].map((c) => c + c).join('') : hexa;
        return [0, 2, 4].map((i) => parseInt(six.slice(i, i + 2), 16));
    }
    const nombres = /^rgba?\(\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)/i.exec(texte);
    return nombres ? nombres.slice(1, 4).map((n) => Math.round(Number(n))) : null;
}

export const teinte = ([r, v, b], opacite = 1) => `rgba(${Math.round(r)}, ${Math.round(v)}, ${Math.round(b)}, ${opacite})`;

export const melangerCouleurs = (a, b, part) => a.map((canal, i) => melanger(canal, b[i], part));

/** Vrai si le texte clair se lit mal dessus (variante « sable » du thème). */
export const estClaire = ([r, v, b]) => 0.299 * r + 0.587 * v + 0.114 * b > 140;

/**
 * Couleurs du thème pour un élément de la page.
 * @param {Element} element - la toile : une variante de thème posée sur un parent est suivie
 * @param {CanvasRenderingContext2D} ctx - traduit les autres écritures CSS (nom, hsl…)
 * @returns {Object} `fond`, `texte`, `doux`, `accent`, `progression`, `recompense`,
 *   `lignes` (une par parcours), et `eclat`, le cœur d'un trait de lumière : blanc, ou le texte sur un fond clair
 */
export function lireCouleurs(element, ctx) {
    const style = getComputedStyle(element);
    const lire = (variable) => {
        const valeur = style.getPropertyValue(variable).trim();
        const directe = versRvb(valeur);
        if (directe) return directe;
        ctx.save();
        ctx.fillStyle = style.color; // valeur gardée si l'écriture suivante n'est pas comprise
        if (valeur) ctx.fillStyle = valeur;
        const traduite = versRvb(ctx.fillStyle);
        ctx.restore();
        return traduite ?? [128, 128, 128];
    };
    const couleurs = Object.fromEntries(Object.entries(VARIABLES).map(([role, variable]) => [role, lire(variable)]));
    couleurs.lignes = Array.from({ length: LIGNES }, (_, i) => lire(`--nv-ligne-${i + 1}`));
    couleurs.eclat = estClaire(couleurs.fond) ? couleurs.texte : [255, 255, 255];
    return couleurs;
}
