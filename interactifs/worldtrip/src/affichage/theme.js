/*
 * Couleurs du thème Navinum (variables --nv-*, marque blanche) lues pour la scène 3D, qui ne connaît pas le CSS.
 */
import { el } from './dom.js';

/** Valeur calculée de la variable `--nv-…` en [r, g, b] (0 à 255), quel que soit son format dans le thème ; null sinon. */
export function couleurTheme(variable) {
    const sonde = el('span', { hidden: true });
    sonde.style.color = `var(${variable})`;
    document.body.append(sonde);
    const valeur = getComputedStyle(sonde).color.match(/[\d.]+/g)?.slice(0, 3).map(Number);
    sonde.remove();
    return valeur?.length === 3 ? valeur : null;
}

/** Mélange une couleur [r, g, b] avec du blanc (t = 0 : la couleur ; 1 : blanc). */
export function eclaircir(rgb, t) {
    return rgb ? rgb.map((c) => Math.round(c + (255 - c) * t)) : null;
}
