/*
 * Place de chaque chose, en pixels du jeu, sans écran (testé) : téléphone debout, de haut en bas ; écran large, l'étoffe à gauche et le
 * carton à droite, sous le pouce. Une colonne se touche de la ligne à faire jusqu'au bas du carton.
 */
import { CASES } from './reglages.js';

const ECART = 4;
const MARGE = 6;
/** Hauteur de la ligne à faire, au-dessus des cases. */
export const CONSIGNE = 14;

/** Modèle et étoffe dans une place de l × h : le plus gros fil possible sans rendre le modèle illisible, le modèle au-dessus ou à côté. */
function ranger(l, h, lignes) {
    const fils = 2 * CASES;
    const essayer = (dessus) => {
        let choix = null;
        for (let m = 2; m <= 5; m++) {
            const s = Math.floor(Math.min(20, ...(dessus
                ? [(l - 20) / fils, (h - lignes * m - 26) / lignes]
                : [(l - 32 - fils * m) / fils, (h - 12) / lignes])));
            if (!choix || (m * 2 <= s && s + m >= choix.s + choix.m)) choix = { s, m, dessus };
        }
        return choix;
    };
    const [dessus, cote] = [essayer(true), essayer(false)];
    return dessus.s >= cote.s ? dessus : cote;
}

/**
 * @param {{ largeur: number, hauteur: number, haut?: number, doigt?: number }} taille `haut` : place prise par la ligne d'état ;
 *   `doigt` : plus petite zone à toucher (44 px de l'écran)
 */
export function mesurerAtelier({ largeur: L, hauteur: H, haut = 30, doigt = 22 }, lignes) {
    const couche = L >= 240 && L >= H * 1.2;
    const fils = 2 * CASES;
    const c = Math.max(Math.ceil(doigt) - ECART, Math.min(38, couche ? 38 : Math.floor(H * 0.13), Math.floor(((couche ? L * 0.48 : L) - 2 * MARGE - 12 - 4 * ECART) / CASES)));
    const largeur = CASES * c + (CASES - 1) * ECART + 2 * MARGE;
    const bouton = Math.max(24, Math.ceil(doigt));
    const temps = 12;
    const bloc = { largeur, hauteur: MARGE + CONSIGNE + 3 + c + MARGE };
    const pied = bloc.hauteur + 4 + temps + 4 + bouton;
    const place = couche ? { x: 0, y: haut, l: L - largeur - 12, h: H - haut - 4 } : { x: 0, y: haut, l: L, h: H - haut - pied - 12 };
    const r = ranger(place.l, place.h, lignes);
    const s = Math.max(3, r.s);
    const etoffe = { s, l: fils * s, h: lignes * s };
    const modele = { s: r.m, l: fils * r.m, h: lignes * r.m };
    if (r.dessus) {
        const y = place.y + Math.max(0, Math.floor((place.h - modele.h - etoffe.h - 26) / 2)) + 5;
        Object.assign(modele, { x: Math.floor(place.x + (place.l - modele.l) / 2), y });
        Object.assign(etoffe, { x: Math.floor(place.x + (place.l - etoffe.l) / 2), y: y + modele.h + 14 });
    } else {
        const x = Math.floor(place.x + (place.l - modele.l - etoffe.l - 14) / 2);
        Object.assign(modele, { x, y: place.y + Math.floor((place.h - modele.h) / 2) });
        Object.assign(etoffe, { x: x + modele.l + 14, y: place.y + Math.floor((place.h - etoffe.h) / 2) });
    }
    const x = couche ? L - largeur - 8 : Math.floor((L - largeur) / 2);
    const y = couche ? haut + Math.max(0, Math.floor((H - haut - pied - 4) / 2)) : H - pied - 6;
    const cases = Array.from({ length: CASES }, (_, i) => ({ x: x + MARGE + i * (c + ECART), y: y + MARGE + CONSIGNE + 3, cote: c }));
    return {
        largeur: L, hauteur: H, haut, couche, modele, etoffe,
        carton: { x, y, l: largeur, h: bloc.hauteur }, consigne: { y: y + MARGE, h: CONSIGNE }, cases,
        temps: { x, y: y + bloc.hauteur + 4, l: largeur, h: temps },
        navette: { x, y: y + bloc.hauteur + 8 + temps, l: largeur, h: bouton },
    };
}

/** Ce qui est sous le doigt : rang d'une case (0 à 4), 'navette', ou null. */
export function sousLeDoigt(plan, x, y) {
    const { carton, cases, navette } = plan;
    if (x >= navette.x && x < navette.x + navette.l && y >= navette.y - 2 && y <= navette.y + navette.h + 6) return 'navette';
    if (y < carton.y || y > carton.y + carton.h + 2) return null;
    const rang = cases.findIndex((c) => x >= c.x - ECART / 2 && x < c.x + c.cote + ECART / 2);
    return rang < 0 ? null : rang;
}
