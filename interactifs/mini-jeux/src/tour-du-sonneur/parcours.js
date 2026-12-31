/*
 * Le chemin de chaque étage, dessiné à la main. La tour est carrée et se déplie : `u` fait le tour des quatre murs (`TOUR` pixels), une
 * rangée tous les `RANGEE` pixels de haut. Un étage part d'un palier qui fait tout le tour et finit sous le palier suivant.
 */
/** Demi-mur, saillie des planches, rayon où l'on marche, longueur d'un côté et du tour complet. */
export const MUR = 48;
export const SAILLIE = 14;
export const MARCHE = MUR + SAILLIE / 2;
export const COTE = 2 * MARCHE;
export const TOUR = 4 * COTE;
export const RANGEE = 26;

/**
 * `planches` : [rangée, début, fin, options], `cede` : tombe peu après qu'on y a posé le pied ; `porte` : milieu d'une porte, qui mène à
 * l'autre porte de la même rangée. `pigeons` : [rangée, début, fin, départ, sens, vitesse]. `gouttes` : [endroit, premier départ, période].
 */
export const PARCOURS = {
    chantier: {
        rangees: 10,
        matiere: 'bois',
        planches: [
            [1, 80, 152], [2, 170, 216], [3, 234, 268, { cede: true }], [4, 284, 338], [5, 354, 392], [6, 408, 458],
            [7, 470, 540, { porte: 495 }], [7, 688, 760, { porte: 715 }], [8, 776, 822], [9, 838, 874, { cede: true }],
        ],
        pigeons: [[4, 304, 400, 330, 1, 38], [8, 690, 830, 760, -1, 34], [2, 160, 250, 240, -1, 34]],
        gouttes: [[190, 0.4, 3], [372, 1.7, 3.2], [20, 1, 2.8]],
    },
    fabrique: {
        rangees: 9,
        matiere: 'pierre',
        planches: [
            [1, 296, 344], [2, 238, 280], [3, 166, 222, { cede: true }], [4, 24, 146, { porte: 55 }], [4, 244, 322, { porte: 275 }],
            [5, 338, 384], [6, 396, 430, { cede: true }], [7, 446, 496], [8, 512, 556],
        ],
        pigeons: [[2, 230, 340, 250, 1, 34], [5, 330, 440, 420, -1, 38], [7, 440, 560, 540, -1, 34]],
        gouttes: [[222, 0.4, 2.8], [330, 1.7, 3.2], [62, 1, 3]],
    },
};
export const DECORS = Object.keys(PARCOURS);

export const modulo = (u) => ((u % TOUR) + TOUR) % TOUR;
/** De `v` à `u` par le plus court, en tournant autour de la tour (négatif : vers la gauche). */
export const ecart = (u, v) => { const e = modulo(u - v); return e > TOUR / 2 ? e - TOUR : e; };

/** Empile les étages des réglages. Un même décor repris plus haut tourne d'un côté : le chemin n'est pas le même. */
export function construireTour(etages) {
    const plateformes = [{ etage: 0, plein: true, matiere: 'sol', u0: 0, u1: TOUR, rangee: 0 }];
    const pigeons = [];
    const gouttes = [];
    const bases = [];
    const vus = {};
    let base = 0;
    let dernier = 0;
    etages.forEach(({ decor, pigeons: nombrePigeons, gouttes: nombreGouttes, planches }, etage) => {
        const modele = PARCOURS[decor];
        const tourne = COTE * (vus[decor] ?? 0);
        vus[decor] = (vus[decor] ?? 0) + 1;
        bases.push(base * RANGEE);
        for (const [r, u0, u1, { cede = false, porte = null } = {}] of modele.planches) {
            plateformes.push({ etage, plein: false, matiere: modele.matiere, rangee: base + r, u0: u0 + tourne, u1: u1 + tourne, cede: cede && planches, porte: porte === null ? null : modulo(porte + tourne) });
            dernier = (u0 + u1) / 2 + tourne;
        }
        const sommet = base + modele.rangees;
        for (const [r, a, b, u, sens, vitesse] of modele.pigeons.slice(0, nombrePigeons)) pigeons.push({ alt: (base + r) * RANGEE, a: a + tourne, b: b + tourne, u: u + tourne, sens, vitesse });
        for (const [u, attente, periode] of modele.gouttes.slice(0, nombreGouttes)) gouttes.push({ etage, u: u + tourne, attente, periode, alt: null, bas: base * RANGEE, haut: sommet * RANGEE - 4 });
        base = sommet;
        plateformes.push({ etage: etage + 1, plein: true, matiere: 'palier', u0: 0, u1: TOUR, rangee: base });
    });
    plateformes.at(-1).matiere = 'haut';
    for (const p of plateformes) Object.assign(p, { alt: p.rangee * RANGEE, cede: p.cede ?? false, porte: p.porte ?? null, tremble: 0, tombee: 0 });
    return {
        plateformes, pigeons, gouttes, bases,
        portes: plateformes.filter((p) => p.porte !== null),
        hauteur: base * RANGEE,
        /** La cloche : au milieu du mur qui suit la dernière planche. */
        cloche: modulo(Math.floor((dernier + 71) / COTE) * COTE + COTE / 2),
    };
}
