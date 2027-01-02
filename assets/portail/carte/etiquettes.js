/* Place des noms à l'écran (#876) : jamais l'un sur l'autre, ni sur ce que la page réserve. Calcul seulement. */
export const seTouchent = (a, b, marge = 4) => a.x < b.x + b.l + marge && b.x < a.x + a.l + marge && a.y < b.y + b.h + marge && b.y < a.y + a.h + marge;

/** Places possibles d'un nom autour de son repère : dessus, dessous, à droite, à gauche, puis en biais. `r` : demi-largeur du repère, `haut` : sa hauteur. */
export function places({ x, y, l, h, r, haut }) {
    return [
        { x: x - l / 2, y: y - haut - h - 2 }, { x: x - l / 2, y: y + r * 0.7 + 3 },
        { x: x + r + 4, y: y - haut / 2 - h / 2 }, { x: x - r - 4 - l, y: y - haut / 2 - h / 2 },
        { x: x + r, y: y + r * 0.5 }, { x: x - r - l, y: y + r * 0.5 }, { x: x + r, y: y - haut - h }, { x: x - r - l, y: y - haut - h },
    ].map((p) => ({ ...p, l, h }));
}

/**
 * @param {Array} noms - du plus important au moins important : `{ i, x, y, l, h, r, haut, avant }` ; `avant` : place précédente, gardée si possible
 * @param {Array} reserves - rectangles à laisser libres
 * @param {{l: number, h: number}} ecran
 * @returns {Map<number, {x, y, place: number}>} les noms qui ont trouvé une place
 */
export function ranger(noms, reserves, ecran) {
    const pris = [...reserves], resultat = new Map();
    for (const nom of noms) {
        const essais = places(nom), ordre = [nom.avant, 0, 1, 2, 3, 4, 5, 6, 7].filter((p, k, t) => p !== undefined && t.indexOf(p) === k);
        const place = ordre.find((p) => { const q = essais[p]; return q.x >= 6 && q.y >= 6 && q.x + q.l <= ecran.l - 6 && q.y + q.h <= ecran.h - 6 && !pris.some((r) => r.i !== nom.i && seTouchent(q, r)); });
        if (place === undefined) continue;
        pris.push(essais[place]);
        resultat.set(nom.i, { x: essais[place].x, y: essais[place].y, place });
    }
    return resultat;
}
