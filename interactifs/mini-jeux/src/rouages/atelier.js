/*
 * Place de chaque chose, en pixels du jeu, sans écran (testé). Téléphone debout : le plateau, les roues à poser, puis « En marche » ; écran large :
 * le plateau à gauche, les roues et le bouton à droite, sous le pouce.
 */
/** Place du sujet (coq, cloche) au-dessus de la roue d'arrivée, à sa taille d'origine ; doublé s'il y a la place. */
const SUJET = { l: 24, h: 27 };
const MARGE = 5;
/** Dépassement des dents. */
const DENT = 3;

/** Le mécanisme dans une place de l × h, aussi grand que possible : { s (pixels par unité), x, y (origine) } ; `f` : agrandissement du sujet. */
function loger(mecanisme, place, f) {
    const { moteur, but, axes, roues } = mecanisme;
    const grande = Math.max(...roues);
    const cercles = [moteur, but, ...axes.map((a) => ({ ...a, rayon: grande }))];
    const bornes = (s) => ({
        x0: Math.min(...cercles.map((c) => (c.x - c.rayon) * s)) - DENT, x1: Math.max(...cercles.map((c) => (c.x + c.rayon) * s), but.x * s + (SUJET.l * f) / 2) + DENT,
        y0: Math.min(...cercles.map((c) => (c.y - c.rayon) * s), (but.y - but.rayon) * s - SUJET.h * f) - DENT, y1: Math.max(...cercles.map((c) => (c.y + c.rayon) * s)) + DENT,
    });
    let s = 9;
    while (s > 2 && (bornes(s).x1 - bornes(s).x0 > place.l || bornes(s).y1 - bornes(s).y0 > place.h)) s -= 0.1;
    const b = bornes(s);
    return { s, x: Math.round(place.x + (place.l - b.x1 - b.x0) / 2), y: Math.round(place.y + (place.h - b.y1 - b.y0) / 2) };
}

/** Sujet doublé, sauf si les roues y perdent trop. */
function ajuster(mecanisme, place) {
    const [grand, petit] = [loger(mecanisme, place, 2), loger(mecanisme, place, 1)];
    return grand.s >= petit.s * 0.92 ? { ...grand, sujet: 2 } : { ...petit, sujet: 1 };
}

/** Les roues à poser, en une à trois rangées : la disposition qui les montre le plus grandes. */
function ranger(roues, place, doigt) {
    const grande = Math.max(...roues);
    let choix = null;
    for (let rangees = 1; rangees <= 3; rangees++) {
        const par = Math.ceil(roues.length / rangees);
        const [l, h] = [place.l / par, place.h / rangees];
        const taille = Math.min(l, h);
        if (!choix || (taille >= doigt && taille > choix.taille + 0.5)) choix = { par, l, h, taille };
    }
    const cases = roues.map((_, i) => {
        const rangee = Math.trunc(i / choix.par);
        const dedans = Math.min(choix.par, roues.length - rangee * choix.par); // dernière rangée centrée
        return { x: place.x + (place.l - dedans * choix.l) / 2 + ((i % choix.par) + 0.5) * choix.l, y: place.y + (rangee + 0.5) * choix.h, l: choix.l, h: choix.h };
    });
    return { cases, s: (choix.taille / 2 - DENT - 1) / grande };
}

/** @param {{ largeur: number, hauteur: number, haut?: number, doigt?: number }} taille voir cadre.js */
export function mesurerAtelier({ largeur: L, hauteur: H, haut = 30, doigt = 22 }, mecanisme) {
    const couche = L >= 240 && L >= H * 1.2;
    const cote = Math.ceil(doigt);
    const bouton = Math.max(24, cote);
    let plateau;
    let bac;
    let marche;
    if (couche) {
        const l = Math.max(2 * cote, Math.min(Math.round(L * 0.34), 150));
        const h = H - haut - MARGE;
        plateau = { x: MARGE, y: haut, l: L - l - 3 * MARGE, h };
        bac = { x: L - l - MARGE, y: haut, l, h: h - bouton - MARGE };
        marche = { x: bac.x, y: H - MARGE - bouton, l, h: bouton };
    } else {
        const combien = mecanisme.roues.length;
        const rangees = L / combien >= Math.max(cote, 40) ? 1 : 2;
        const l = Math.min(L - 2 * MARGE, 300);
        const x = Math.round((L - l) / 2);
        marche = { x, y: H - MARGE - bouton, l, h: bouton };
        // Le plateau d'abord : les roues à poser ne prennent que la hauteur qui ne le rétrécit pas
        let mieux = 0;
        const mini = rangees * Math.max(cote, H >= 300 ? 34 : Math.min(34, Math.round(H * 0.14)));
        for (let h = Math.max(mini, Math.min(Math.round(H * 0.34), combien > 3 ? 164 : 82)); h >= mini; h--) {
            const libre = { x: 1, y: haut, l: L - 2, h: marche.y - h - haut - 2 * MARGE };
            const { s } = ajuster(mecanisme, libre);
            if (s <= mieux + 0.05) continue;
            mieux = s;
            bac = { x, y: marche.y - MARGE - h, l, h };
            plateau = libre;
        }
    }
    const { s, x, y, sujet } = ajuster(mecanisme, plateau);
    const placer = (p) => ({ x: Math.round(x + p.x * s), y: Math.round(y + p.y * s) });
    const rangement = ranger(mecanisme.roues, bac, doigt);
    return {
        largeur: L, hauteur: H, haut, doigt, couche, plateau, bac, marche, s, sujet,
        moteur: placer(mecanisme.moteur), but: placer(mecanisme.but), axes: mecanisme.axes.map(placer),
        cases: rangement.cases, sBac: Math.min(s, rangement.s),
    };
}

const dans = (b, x, y, bord = 0) => x >= b.x - bord && x < b.x + b.l + bord && y >= b.y - bord && y < b.y + b.h + bord;

/** L'axe le plus proche de (x, y), à portée de doigt, ou null. */
export function axeProche(plan, x, y) {
    let choix = null;
    plan.axes.forEach((a, axe) => {
        const d = Math.hypot(a.x - x, a.y - y);
        if (d <= Math.max(plan.doigt * 0.75, plan.s * 4) && (!choix || d < choix.d)) choix = { axe, d };
    });
    return choix?.axe ?? null;
}

/** Ce qui est sous le doigt : { roue } (en bas), { axe }, { marche: true }, ou null. */
export function sousLeDoigt(plan, x, y) {
    if (dans(plan.marche, x, y, 2)) return { marche: true };
    const roue = plan.cases.findIndex((c) => Math.abs(x - c.x) <= c.l / 2 && Math.abs(y - c.y) <= c.h / 2);
    if (roue >= 0) return { roue };
    const axe = axeProche(plan, x, y);
    return axe === null ? null : { axe };
}
