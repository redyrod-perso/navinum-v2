/*
 * Moteur d'un niveau (logique pure, sans DOM, déterministe avec sa graine : testé par `npm test`).
 *
 * `creerNiveau()` prépare le plateau, `pas(etat, dt, direction)` avance le jeu de `dt` secondes et rend la liste des
 * événements survenus (capture, vie perdue, objet pris, niveau gagné, partie perdue…), que l'affichage traduit en
 * animations et en sons. Le curseur avance d'une case à la fois tant qu'une direction est tenue.
 */
import { CAPTURE, TRACE, VOILE, bordLePlusProche, creerGrille, dans, effacerTrace, estBord, fermerTrace, indice, pourcentage, valeur } from './grille.js';
import { POINTS_ELIMINATION, bonusFin, pointsCapture } from './score.js';

export const LARGEUR = 160;
export const HAUTEUR = 100;

/** Vitesses en cases par seconde. */
export const VITESSES = { curseur: 22, meche: 14, traqueur: 9, rodeur: 11, gardien: 9 };
/** Durées en secondes. */
export const DUREES = { attenteMeche: 0.6, invulnerable: 2, gel: 5, pinceau: 10, ralenti: 5, brouillard: 5, objetVisible: 12 };
export const VIES_MAX = 5;
/** Distance (en cases) à laquelle le curseur touche un objet : il le prend au passage. */
export const PORTEE_OBJET = 2.5;
export const BONUS = ['gel', 'vie', 'bouclier', 'pinceau'];
export const PIEGES = ['brouillard', 'ralenti'];

export const DIRECTIONS = { haut: [0, -1], bas: [0, 1], gauche: [-1, 0], droite: [1, 0] };

/** Générateur pseudo-aléatoire à graine (mulberry32) : une partie rejouée à l'identique dans les tests. */
export function hasard(graine = 1) {
    let a = graine >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * @param {ReturnType<import('./niveaux.js').normaliserNiveau>} niveau
 * @param {{vies?: number, score?: number, graine?: number, largeur?: number, hauteur?: number}} [options]
 */
export function creerNiveau(niveau, options = {}) {
    const largeur = options.largeur ?? LARGEUR;
    const hauteur = options.hauteur ?? HAUTEUR;
    const aleatoire = hasard(options.graine ?? 1);
    const grille = creerGrille(largeur, hauteur);
    const etat = {
        niveau,
        grille,
        aleatoire,
        curseur: { x: Math.floor(largeur / 2), y: hauteur - 1 },
        trace: [],
        depart: null,
        meche: null,
        arret: 0,
        traqueur: null,
        rodeurs: [],
        gardiens: [],
        objets: [],
        prochainObjet: 6 + aleatoire() * 4,
        effets: { gel: 0, pinceau: 0, ralenti: 0, brouillard: 0, bouclier: false },
        vies: options.vies ?? 3,
        score: options.score ?? 0,
        scoreDepart: options.score ?? 0,
        viesPerdues: 0,
        temps: 0,
        tempsRestant: niveau.duree > 0 ? niveau.duree : null,
        invulnerable: 0,
        avance: 0,
        fini: null,
    };
    for (let k = 0; k < niveau.rodeurs; k += 1) {
        const angle = (Math.PI / 4) * (1 + 2 * Math.floor(aleatoire() * 4)) + (aleatoire() - 0.5) * 0.4;
        etat.rodeurs.push({
            x: largeur * (0.25 + 0.5 * aleatoire()),
            y: hauteur * (0.2 + 0.45 * aleatoire()),
            angle,
        });
    }
    for (let k = 0; k < niveau.gardiens; k += 1) {
        // Répartis sur le haut du cadre, loin du curseur (en bas)
        const x = Math.max(1, Math.min(largeur - 2, Math.round(((k + 1) * largeur) / (niveau.gardiens + 1))));
        etat.gardiens.push({ x, y: 0, dx: k % 2 ? -1 : 1, dy: 0, avance: 0 });
    }
    return etat;
}

export function enTrace(etat) {
    return etat.trace.length > 0;
}

export function pourcentageDevoile(etat) {
    return pourcentage(etat.grille);
}

/**
 * Avance le niveau de `dt` secondes.
 * @param {ReturnType<typeof creerNiveau>} etat - modifié
 * @param {number} dt - secondes (bornées à 0,1 pour éviter les sauts après une pause)
 * @param {'haut'|'bas'|'gauche'|'droite'|null} direction - direction tenue par le joueur, ou null
 * @returns {Object[]} événements
 */
export function pas(etat, dt, direction) {
    const evenements = [];
    if (etat.fini) return evenements;
    dt = Math.min(Math.max(dt, 0), 0.1);
    etat.temps += dt;
    for (const nom of ['gel', 'pinceau', 'ralenti', 'brouillard']) etat.effets[nom] = Math.max(0, etat.effets[nom] - dt);
    etat.invulnerable = Math.max(0, etat.invulnerable - dt);

    if (etat.tempsRestant !== null) {
        etat.tempsRestant = Math.max(0, etat.tempsRestant - dt);
        if (etat.tempsRestant === 0) {
            etat.fini = 'perdu';
            evenements.push({ type: 'perdu', cause: 'temps' });
            return evenements;
        }
    }

    deplacerCurseur(etat, dt, direction, evenements);
    if (etat.fini) return evenements;
    avancerMecheEtTraqueur(etat, dt, direction, evenements);
    if (!etat.effets.gel) {
        deplacerRodeurs(etat, dt);
        deplacerGardiens(etat, dt);
    }
    verifierContacts(etat, evenements);
    gererObjets(etat, dt, evenements);
    return evenements;
}

function deplacerCurseur(etat, dt, direction, evenements) {
    if (!direction || !DIRECTIONS[direction]) {
        etat.avance = 0;
        return;
    }
    recalerCurseur(etat);
    const vitesse = VITESSES.curseur * (etat.effets.pinceau ? 1.6 : 1) * (etat.effets.ralenti ? 0.5 : 1);
    etat.avance += dt * vitesse;
    while (etat.avance >= 1 && !etat.fini) {
        etat.avance -= 1;
        if (!unPas(etat, DIRECTIONS[direction], evenements)) {
            etat.avance = 0;
            break;
        }
        if (!etat.fini) prendreObjetsTouches(etat, evenements);
    }
}

/** Objets touchés par le curseur : pris au passage (comme ceux qu'on entoure). */
function prendreObjetsTouches(etat, evenements) {
    const { curseur } = etat;
    for (const objet of [...etat.objets]) {
        if (Math.hypot(objet.x - curseur.x, objet.y - curseur.y) <= PORTEE_OBJET) prendreObjet(etat, objet, evenements);
    }
}

function prendreObjet(etat, objet, evenements) {
    etat.objets.splice(etat.objets.indexOf(objet), 1);
    appliquerObjet(etat, objet.type);
    evenements.push({ type: 'objet', objet: objet.type, x: objet.x, y: objet.y, piege: PIEGES.includes(objet.type) });
}

/** Un pas du curseur ; false s'il est bloqué (bord du plateau, propre tracé, ou vie perdue). */
function unPas(etat, [dx, dy], evenements) {
    const { grille, curseur } = etat;
    const nx = curseur.x + dx;
    const ny = curseur.y + dy;
    if (!dans(grille, nx, ny)) return false;
    const v = valeur(grille, nx, ny);
    const i = indice(grille, nx, ny);

    if (!enTrace(etat)) {
        if (v === CAPTURE) {
            // Toujours sur les bords dévoilés : jamais à travers l'image déjà conquise
            if (!estBord(grille, nx, ny)) return false;
            curseur.x = nx;
            curseur.y = ny;
            return true;
        }
        // Entrée dans le voile : le tracé commence
        etat.depart = { x: curseur.x, y: curseur.y };
        etat.meche = null;
        etat.arret = 0;
        etat.traqueur = etat.niveau.traqueur ? 0 : null;
        grille.cases[i] = TRACE;
        etat.trace.push(i);
        curseur.x = nx;
        curseur.y = ny;
        evenements.push({ type: 'trace' });
        return true;
    }

    if (v === TRACE) return false; // pas de recoupement de son propre tracé
    curseur.x = nx;
    curseur.y = ny;
    if (v === VOILE) {
        grille.cases[i] = TRACE;
        etat.trace.push(i);
        return true;
    }
    fermer(etat, evenements);
    return false;
}

function fermer(etat, evenements) {
    const { grille } = etat;
    const actifs = etat.rodeurs;
    const longueurTrace = etat.trace.length;
    const resultat = fermerTrace(grille, etat.trace, actifs);
    const points = pointsCapture(resultat.taille, grille.interieur) + resultat.elimines.length * POINTS_ELIMINATION;
    etat.score += points;
    // Rôdeurs en fuite : ils rejoignent la plus grande zone
    for (const fuite of resultat.fuites) Object.assign(actifs[fuite.rang], fuite.vers);
    etat.rodeurs = actifs.filter((_, rang) => !resultat.elimines.includes(rang));
    etat.trace = [];
    etat.depart = null;
    etat.meche = null;
    etat.traqueur = null;
    evenements.push({
        type: 'capture',
        cases: resultat.nouvelles,
        taille: resultat.taille,
        // Cases dévoilées en plus du tracé : 0 quand chaque côté abrite un rôdeur
        zone: Math.max(0, resultat.taille - longueurTrace),
        points,
        elimines: resultat.elimines.map((rang) => ({ x: actifs[rang].x, y: actifs[rang].y })),
        fuites: resultat.fuites.map(({ depuis, vers }) => ({ depuis, vers })),
        pourcentage: pourcentage(grille),
    });

    // Objets entourés : pris
    for (const objet of [...etat.objets]) {
        if (grille.cases[indice(grille, objet.x, objet.y)] === CAPTURE) prendreObjet(etat, objet, evenements);
    }
    // Le curseur et les gardiens restent sur les bords : une capture peut avoir entouré leur case de zones dévoilées
    recalerCurseur(etat);
    for (const gardien of etat.gardiens) {
        const bord = bordLePlusProche(grille, gardien.x, gardien.y);
        if (bord) Object.assign(gardien, bord);
    }

    if (pourcentage(grille) >= etat.niveau.objectif) {
        const bonus = bonusFin({ pourcentage: pourcentage(grille), objectif: etat.niveau.objectif, tempsRestant: etat.tempsRestant });
        etat.score += bonus;
        etat.fini = 'gagne';
        evenements.push({ type: 'gagne', bonus, pourcentage: pourcentage(grille) });
    }
}

/**
 * Hors tracé, le curseur est toujours sur un bord (case dévoilée qui touche le voile). Après une capture, sa case
 * peut se retrouver au milieu de l'image dévoilée : il rejoint alors le bord le plus proche (sinon il errait dans
 * l'image sans plus suivre les tracés).
 */
export function recalerCurseur(etat) {
    const { grille, curseur } = etat;
    if (enTrace(etat) || estBord(grille, curseur.x, curseur.y)) return;
    const bord = bordLePlusProche(grille, curseur.x, curseur.y);
    if (bord) Object.assign(curseur, bord);
}

function appliquerObjet(etat, type) {
    if (type === 'vie') etat.vies = Math.min(VIES_MAX, etat.vies + 1);
    else if (type === 'bouclier') etat.effets.bouclier = true;
    else etat.effets[type] = DUREES[type];
}

function avancerMecheEtTraqueur(etat, dt, direction, evenements) {
    if (!enTrace(etat)) return;
    // Mèche : brûle tant que le curseur est arrêté dans le voile ; elle s'immobilise (sans reculer) quand il repart
    if (direction) {
        etat.arret = 0;
    } else {
        etat.arret += dt;
        if (etat.arret >= DUREES.attenteMeche) {
            etat.meche = (etat.meche ?? 0) + dt * VITESSES.meche;
            if (etat.meche >= etat.trace.length) {
                perdreVie(etat, 'meche', evenements);
                return;
            }
        }
    }
    // Traqueur : remonte le tracé dès son début, plus lentement que la mèche
    if (etat.traqueur !== null && !etat.effets.gel) {
        etat.traqueur += dt * VITESSES.traqueur * etat.niveau.vitesse;
        if (etat.traqueur >= etat.trace.length) perdreVie(etat, 'traqueur', evenements);
    }
}

function deplacerRodeurs(etat, dt) {
    const { grille, aleatoire } = etat;
    const vitesse = VITESSES.rodeur * etat.niveau.vitesse;
    for (const rodeur of etat.rodeurs) {
        // Trajectoire imprévisible : de temps en temps, un virage
        if (aleatoire() < dt * 0.5) rodeur.angle += (aleatoire() < 0.5 ? -1 : 1) * (0.3 + aleatoire() * 0.8);
        let reste = dt * vitesse;
        while (reste > 0) {
            const d = Math.min(reste, 0.4);
            reste -= d;
            const vx = Math.cos(rodeur.angle) * d;
            const vy = Math.sin(rodeur.angle) * d;
            // Rebond sur ce qui est dévoilé ; le tracé, lui, se traverse (et coûte une vie au joueur)
            if (valeur(grille, Math.floor(rodeur.x + vx), Math.floor(rodeur.y)) === CAPTURE) rodeur.angle = Math.PI - rodeur.angle;
            else rodeur.x += vx;
            if (valeur(grille, Math.floor(rodeur.x), Math.floor(rodeur.y + vy)) === CAPTURE) rodeur.angle = -rodeur.angle;
            else rodeur.y += vy;
        }
    }
}

function deplacerGardiens(etat, dt) {
    const { grille, aleatoire } = etat;
    for (const gardien of etat.gardiens) {
        gardien.avance += dt * VITESSES.gardien * etat.niveau.vitesseGardiens;
        while (gardien.avance >= 1) {
            gardien.avance -= 1;
            const options = Object.values(DIRECTIONS).filter(([dx, dy]) => !(dx === -gardien.dx && dy === -gardien.dy)
                && estBord(grille, gardien.x + dx, gardien.y + dy));
            let choix = options.find(([dx, dy]) => dx === gardien.dx && dy === gardien.dy);
            if (!choix || aleatoire() < 0.15) choix = options[Math.floor(aleatoire() * options.length)] ?? choix;
            if (!choix) choix = [-gardien.dx, -gardien.dy]; // cul-de-sac : demi-tour
            if (!estBord(grille, gardien.x + choix[0], gardien.y + choix[1])) continue;
            [gardien.dx, gardien.dy] = choix;
            gardien.x += choix[0];
            gardien.y += choix[1];
        }
    }
    separerGardiens(etat.gardiens);
}

/**
 * Deux gardiens sur la même case et dans le même sens avanceraient ensuite collés, l'un caché sous l'autre (« un
 * gardien disparaît ») : le second fait demi-tour.
 */
export function separerGardiens(gardiens) {
    for (let a = 0; a < gardiens.length; a += 1) {
        for (let b = a + 1; b < gardiens.length; b += 1) {
            const g = gardiens[a];
            const h = gardiens[b];
            if (g.x === h.x && g.y === h.y && g.dx === h.dx && g.dy === h.dy) {
                h.dx = -h.dx || 0;
                h.dy = -h.dy || 0;
            }
        }
    }
}

function verifierContacts(etat, evenements) {
    if (etat.fini) return;
    const { grille, curseur } = etat;
    if (enTrace(etat)) {
        for (const rodeur of etat.rodeurs) {
            const surTrace = valeur(grille, Math.floor(rodeur.x), Math.floor(rodeur.y)) === TRACE;
            const surCurseur = Math.hypot(rodeur.x - (curseur.x + 0.5), rodeur.y - (curseur.y + 0.5)) < 1.2;
            if (surTrace || surCurseur) return perdreVie(etat, 'rodeur', evenements);
        }
    } else {
        for (const gardien of etat.gardiens) {
            if (Math.abs(gardien.x - curseur.x) + Math.abs(gardien.y - curseur.y) <= 1) return perdreVie(etat, 'gardien', evenements);
        }
    }
    return undefined;
}

/** Contact : le bouclier l'absorbe, sinon une vie est perdue, le tracé s'efface et le curseur revient à son départ. */
export function perdreVie(etat, cause, evenements) {
    if (etat.invulnerable > 0 || etat.fini) return;
    if (etat.effets.bouclier) {
        etat.effets.bouclier = false;
        etat.invulnerable = DUREES.invulnerable;
        if (etat.meche !== null) etat.meche = 0;
        if (etat.traqueur !== null) etat.traqueur = 0;
        evenements.push({ type: 'bouclier', cause });
        return;
    }
    etat.vies -= 1;
    etat.viesPerdues += 1;
    effacerTrace(etat.grille, etat.trace);
    if (etat.depart) Object.assign(etat.curseur, etat.depart);
    etat.trace = [];
    etat.depart = null;
    recalerCurseur(etat);
    etat.meche = null;
    etat.traqueur = null;
    etat.avance = 0;
    etat.invulnerable = DUREES.invulnerable;
    evenements.push({ type: 'vie-perdue', cause, vies: etat.vies });
    if (etat.vies <= 0) {
        etat.fini = 'perdu';
        evenements.push({ type: 'perdu', cause: 'vies' });
    }
}

function gererObjets(etat, dt, evenements) {
    const { niveau, grille, aleatoire } = etat;
    for (const objet of [...etat.objets]) {
        objet.restant -= dt;
        if (objet.restant <= 0) etat.objets.splice(etat.objets.indexOf(objet), 1);
    }
    if (!niveau.bonus && !niveau.pieges) return;
    etat.prochainObjet -= dt;
    if (etat.prochainObjet > 0 || etat.objets.length >= 2) return;
    etat.prochainObjet = 9 + aleatoire() * 6;
    const piege = niveau.pieges && (!niveau.bonus || aleatoire() * 100 < niveau.partPieges);
    const liste = piege ? PIEGES : BONUS;
    const type = liste[Math.floor(aleatoire() * liste.length)];
    // Une case voilée au hasard, pas trop près du bord
    for (let essai = 0; essai < 30; essai += 1) {
        const x = 3 + Math.floor(aleatoire() * (grille.largeur - 6));
        const y = 3 + Math.floor(aleatoire() * (grille.hauteur - 6));
        if (valeur(grille, x, y) === VOILE) {
            etat.objets.push({ type, x, y, restant: DUREES.objetVisible });
            evenements.push({ type: 'apparition', objet: type, piege });
            return;
        }
    }
}
