/*
 * Grille du plateau (logique pure, sans DOM : testée par `npm test`).
 *
 * Chaque case vaut VOILE (couverte), CAPTURE (dévoilée : le cadre au départ, puis les zones conquises) ou TRACE (le
 * tracé en cours d'un mineur). Le cadre (bord du plateau) est dévoilé dès le départ ; le pourcentage ne compte que
 * l'intérieur.
 *
 * À plusieurs (#333) : `proprietaires[i]` = rang + 1 du joueur qui a capturé la case (0 : personne, le cadre) ;
 * `traces[i]` = rang + 1 du joueur dont le tracé en cours passe par la case (0 hors tracé).
 */
export const VOILE = 0;
export const CAPTURE = 1;
export const TRACE = 2;

/** Une zone avec un rôdeur plus petite que cette part de l'intérieur est quand même capturée (rôdeur éliminé). */
export const PART_PETITE_ZONE = 0.01;

const VOISINS_8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

/**
 * @param {number} largeur
 * @param {number} hauteur
 * @returns {{largeur: number, hauteur: number, cases: Uint8Array, proprietaires: Uint8Array, traces: Uint8Array,
 *          interieur: number, captures: number}}
 */
export function creerGrille(largeur, hauteur) {
    if (largeur < 3 || hauteur < 3) throw new Error('Grille trop petite');
    const cases = new Uint8Array(largeur * hauteur);
    for (let x = 0; x < largeur; x += 1) {
        cases[x] = CAPTURE;
        cases[(hauteur - 1) * largeur + x] = CAPTURE;
    }
    for (let y = 0; y < hauteur; y += 1) {
        cases[y * largeur] = CAPTURE;
        cases[y * largeur + largeur - 1] = CAPTURE;
    }
    return {
        largeur, hauteur, cases, proprietaires: new Uint8Array(cases.length), traces: new Uint8Array(cases.length),
        interieur: (largeur - 2) * (hauteur - 2), captures: 0,
    };
}

export function dans(grille, x, y) {
    return x >= 0 && y >= 0 && x < grille.largeur && y < grille.hauteur;
}

export function indice(grille, x, y) {
    return y * grille.largeur + x;
}

/** Valeur d'une case ; hors du plateau : CAPTURE (un mur). */
export function valeur(grille, x, y) {
    return dans(grille, x, y) ? grille.cases[y * grille.largeur + x] : CAPTURE;
}

/** Une case dévoilée qui touche le voile (ou le tracé) : c'est là que le curseur et les gardiens circulent. */
export function estBord(grille, x, y) {
    if (valeur(grille, x, y) !== CAPTURE || !dans(grille, x, y)) return false;
    for (const [dx, dy] of VOISINS_8) {
        if (dans(grille, x + dx, y + dy) && valeur(grille, x + dx, y + dy) !== CAPTURE) return true;
    }
    return false;
}

/** Part de l'intérieur dévoilée, en pourcentage (0 à 100). */
export function pourcentage(grille) {
    return (100 * grille.captures) / grille.interieur;
}

/** Case de départ de la diffusion pour un rôdeur : sa case si elle est voilée, sinon une voisine voilée. */
function caseDuRodeur(grille, rodeur) {
    const x = Math.floor(rodeur.x);
    const y = Math.floor(rodeur.y);
    if (valeur(grille, x, y) === VOILE) return indice(grille, x, y);
    for (const [dx, dy] of VOISINS_8) {
        if (valeur(grille, x + dx, y + dy) === VOILE) return indice(grille, x + dx, y + dy);
    }
    return -1;
}

/**
 * Ferme le tracé : ses cases sont dévoilées, puis chaque morceau du voile qui ne contient aucun rôdeur est capturé
 * (diffusion depuis chaque rôdeur). Un morceau minuscule (moins de 1 % de l'intérieur) est capturé même avec un
 * rôdeur, qui est alors éliminé.
 *
 * Le tracé en cours d'un autre joueur ne coupe pas le voile : la diffusion le traverse. S'il passe dans une zone
 * capturée, ses cases restent un tracé (elles sont rendues dans `traverses`, avec le propriétaire de la zone : si ce
 * tracé est effacé, elles lui reviennent).
 *
 * @param {ReturnType<typeof creerGrille>} grille - modifiée
 * @param {number[]} trace - indices des cases du tracé
 * @param {{x: number, y: number}[]} rodeurs - rôdeurs actifs
 * @param {number} [proprietaire=0] - rang + 1 du joueur qui ferme (propriétaire des cases capturées)
 * @returns {{nouvelles: number[], taille: number, elimines: number[], fuites: Array<{rang: number, depuis: {x: number,
 *          y: number}, vers: {x: number, y: number}}>, traverses: number[]}} cases dévoilées (tracé compris), leur
 *          nombre, rangs des rôdeurs éliminés, rôdeurs en fuite (chaque zone en abritait un : la plus petite est
 *          dévoilée quand même), cases d'autres tracés prises dans une zone capturée
 */
export function fermerTrace(grille, trace, rodeurs, proprietaire = 0) {
    const { cases, largeur, hauteur } = grille;
    const nouvelles = [];
    for (const i of trace) {
        if (cases[i] !== CAPTURE) {
            cases[i] = CAPTURE;
            nouvelles.push(i);
        }
        grille.proprietaires[i] = proprietaire;
        grille.traces[i] = 0;
    }

    // Diffusion depuis chaque rôdeur : une étiquette par morceau du voile
    const etiquettes = new Int32Array(cases.length);
    const tailles = [0];
    const rodeursParMorceau = [[]];
    const pile = [];
    rodeurs.forEach((rodeur, rang) => {
        const depart = caseDuRodeur(grille, rodeur);
        if (depart < 0) {
            rodeursParMorceau[0].push(rang); // sans voile autour : éliminé
            return;
        }
        if (etiquettes[depart] !== 0) {
            rodeursParMorceau[etiquettes[depart]].push(rang);
            return;
        }
        const etiquette = tailles.length;
        tailles.push(0);
        rodeursParMorceau.push([rang]);
        etiquettes[depart] = etiquette;
        pile.push(depart);
        while (pile.length) {
            const i = pile.pop();
            tailles[etiquette] += 1;
            const x = i % largeur;
            const y = (i - x) / largeur;
            if (x > 0) visiter(i - 1);
            if (x < largeur - 1) visiter(i + 1);
            if (y > 0) visiter(i - largeur);
            if (y < hauteur - 1) visiter(i + largeur);
        }
        function visiter(j) {
            if (cases[j] !== CAPTURE && etiquettes[j] === 0) {
                etiquettes[j] = etiquette;
                pile.push(j);
            }
        }
    });

    // Morceaux gardés : ceux qui ont un rôdeur, sauf les minuscules
    const garde = tailles.map((taille, e) => e !== 0 && taille >= PART_PETITE_ZONE * grille.interieur);
    const elimines = [...rodeursParMorceau[0]];
    for (let e = 1; e < tailles.length; e += 1) {
        if (!garde[e]) elimines.push(...rodeursParMorceau[e]);
    }

    // Chaque morceau abrite un rôdeur (rien à capturer) : la plus petite zone est quand même dévoilée et ses rôdeurs
    // s'enfuient dans la plus grande (décision du porteur : un tracé dévoile toujours quelque chose, sans retirer
    // d'ennemi). Seulement dans ce cas : s'il existe une zone sans rôdeur, elle est capturée normalement.
    const fuites = [];
    const gardes = [];
    for (let e = 1; e < tailles.length; e += 1) if (garde[e]) gardes.push(e);
    const libre = etiquettes.some((e, i) => cases[i] === VOILE && !garde[e]);
    if (!libre && gardes.length >= 2) {
        const refuge = gardes.reduce((a, b) => (tailles[b] > tailles[a] ? b : a));
        const plusPetite = gardes.filter((e) => e !== refuge).reduce((a, b) => (tailles[b] < tailles[a] ? b : a));
        garde[plusPetite] = false;
        for (const rang of rodeursParMorceau[plusPetite]) {
            const depart = rodeurs[rang];
            fuites.push({ rang, depuis: { x: depart.x, y: depart.y }, vers: caseRefuge(grille, etiquettes, refuge, depart) });
        }
    }

    const traverses = [];
    for (let i = 0; i < cases.length; i += 1) {
        if (garde[etiquettes[i]]) continue;
        if (cases[i] === VOILE) {
            cases[i] = CAPTURE;
            grille.proprietaires[i] = proprietaire;
            nouvelles.push(i);
        } else if (cases[i] === TRACE) {
            grille.proprietaires[i] = proprietaire; // tracé d'un autre joueur pris dans la zone : il reste un tracé
            traverses.push(i);
        }
    }
    grille.captures += nouvelles.length;
    return { nouvelles, taille: nouvelles.length, elimines: elimines.sort((a, b) => a - b), fuites, traverses };
}

/**
 * Case du refuge où atterrit un rôdeur en fuite : la plus proche de lui, mais à au moins deux cases du bord du
 * refuge quand c'est possible (pour qu'il ne touche pas aussitôt le tracé suivant).
 * @returns {{x: number, y: number}} centre de la case
 */
function caseRefuge(grille, etiquettes, refuge, depart) {
    const { largeur, cases } = grille;
    let meilleure = null;
    let secours = null;
    for (let i = 0; i < etiquettes.length; i += 1) {
        if (etiquettes[i] !== refuge || cases[i] !== VOILE) continue;
        const x = i % largeur;
        const y = (i - x) / largeur;
        const d = (x + 0.5 - depart.x) ** 2 + (y + 0.5 - depart.y) ** 2;
        if (!secours || d < secours.d) secours = { x, y, d };
        let interieur = true;
        for (let dy = -2; dy <= 2 && interieur; dy += 1) {
            for (let dx = -2; dx <= 2; dx += 1) {
                if (valeur(grille, x + dx, y + dy) !== VOILE) { interieur = false; break; }
            }
        }
        if (interieur && (!meilleure || d < meilleure.d)) meilleure = { x, y, d };
    }
    const c = meilleure ?? secours;
    return { x: c.x + 0.5, y: c.y + 0.5 };
}

/**
 * Efface le tracé (vie perdue) : ses cases redeviennent voilées, sauf celles prises entre-temps dans la zone capturée
 * d'un autre joueur (#333), qui lui reviennent, dévoilées.
 * @returns {number[]} cases dévoilées ainsi (leur propriétaire est dans `grille.proprietaires`)
 */
export function effacerTrace(grille, trace) {
    const devoilees = [];
    for (const i of trace) {
        grille.traces[i] = 0;
        if (grille.cases[i] !== TRACE) continue;
        if (grille.proprietaires[i] > 0) {
            grille.cases[i] = CAPTURE;
            grille.captures += 1;
            devoilees.push(i);
        } else {
            grille.cases[i] = VOILE;
        }
    }
    return devoilees;
}

/** Case de bord la plus proche (parcours en largeur sur les cases dévoilées), ou null. */
export function bordLePlusProche(grille, x, y) {
    if (estBord(grille, x, y)) return { x, y };
    const vus = new Uint8Array(grille.cases.length);
    const file = [[x, y]];
    vus[indice(grille, x, y)] = 1;
    for (let k = 0; k < file.length; k += 1) {
        const [cx, cy] = file[k];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (!dans(grille, nx, ny) || vus[indice(grille, nx, ny)] || valeur(grille, nx, ny) !== CAPTURE) continue;
            if (estBord(grille, nx, ny)) return { x: nx, y: ny };
            vus[indice(grille, nx, ny)] = 1;
            file.push([nx, ny]);
        }
    }
    return null;
}

/**
 * Case de bord la plus éloignée de `loin` (à vol d'oiseau), en restant à plus de `rayon` cases de chaque point
 * d'`eviter` quand c'est possible (sinon la plus éloignée de `loin` sans cette condition), ou null s'il n'y a plus de
 * bord. Sert à replacer un gardien englobé par une capture loin du mineur qui vient de capturer (#334).
 */
export function bordLePlusLoin(grille, loin, eviter = [], rayon = 0) {
    let meilleur = null;
    let secours = null;
    for (let y = 0; y < grille.hauteur; y += 1) {
        for (let x = 0; x < grille.largeur; x += 1) {
            if (!estBord(grille, x, y)) continue;
            const d = (x - loin.x) ** 2 + (y - loin.y) ** 2;
            if (!secours || d > secours.d) secours = { x, y, d };
            if (eviter.some((p) => (x - p.x) ** 2 + (y - p.y) ** 2 <= rayon * rayon)) continue;
            if (!meilleur || d > meilleur.d) meilleur = { x, y, d };
        }
    }
    const choix = meilleur ?? secours;
    return choix && { x: choix.x, y: choix.y };
}
