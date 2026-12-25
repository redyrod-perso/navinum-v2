/*
 * Moteur d'une manche (logique pure, sans DOM, déterministe avec sa graine : testé par `npm test`).
 *
 * `creerNiveau()` prépare le plateau et ses mineurs (2 à 6 joueurs, #333), `pas(etat, dt, directions)` avance le jeu
 * de `dt` secondes et rend la liste des événements survenus (capture, contact, vie perdue, objet pris, fin de
 * manche…), que l'affichage traduit en animations et en sons. Chaque mineur avance d'une case à la fois tant qu'une
 * direction est tenue.
 *
 * Règles à plusieurs (#333) :
 * - les joueurs partent de points régulièrement espacés sur le pourtour (`departs`) ;
 * - une zone fermée revient à celui qui la ferme (`grille.proprietaires`) et compte pour sa surface ;
 * - **contact** : un mineur qui entre dans le tracé en cours d'un autre, ou une capture qui le traverse, allume une
 *   mèche au début de ce tracé ; elle le remonte à la vitesse de la mèche d'arrêt. Refermé à temps : sauvé ; sinon,
 *   une vie en moins. Le joueur qui touche ne perd rien ;
 * - à zéro vie, un joueur est éliminé de la manche (il garde sa surface) ;
 * - la manche finit à l'objectif, au temps limite, ou quand il ne reste qu'un joueur en jeu : classement à la
 *   surface (`classement`).
 *
 * En réseau (#335) : chaque appareil fait avancer son propre mineur et ceux des autres d'après leurs signaux
 * (`distant` : ni contact d'ennemi, ni mèche, ni vie perdue calculés ici, c'est leur appareil qui en décide ;
 * `rattrapage` : vitesse multipliée pour rattraper leur retard). Les ennemis sont simulés par l'hôte ; ailleurs
 * (`etat.suivi`), ils avancent sans hasard ni nouvel objet entre deux états reçus de l'hôte (`appliquerEnnemis`).
 * Partie 2 : un contact sur un mineur distant n'est pas allumé ici, il devient une demande (`toucher-distant`) que
 * l'appareil touché vérifie (`toucherParSignal`) avant d'annoncer sa mèche (`annoncerContact`) ; une capture d'un
 * mineur distant se calcule avec les rôdeurs vus par son appareil (`annoncerCapture`) ; un joueur parti
 * (`retirerJoueur`) disparaît en gardant sa surface, et la manche continue même s'il ne reste qu'un joueur.
 */
import { CAPTURE, TRACE, VOILE, bordLePlusLoin, bordLePlusProche, creerGrille, dans, effacerTrace, estBord, fermerTrace, indice, pourcentage, valeur } from './grille.js';
import { POINTS_ELIMINATION, bonusFin, pointsCapture } from './score.js';

export const LARGEUR = 160;
export const HAUTEUR = 100;

/** Vitesses en cases par seconde. */
export const VITESSES = { curseur: 22, meche: 14, traqueur: 9, rodeur: 11, gardien: 9 };
/** Durées en secondes. */
export const DUREES = { attenteMeche: 0.6, invulnerable: 2, gel: 5, pinceau: 10, ralenti: 5, brouillard: 5, objetVisible: 12 };
export const VIES_MAX = 5;
/** Joueurs d'une manche : au moins 2 (un joueur seul a un bot, #332), au plus 6. */
export const JOUEURS_MIN = 2;
export const JOUEURS_MAX = 6;
/** Distance (en cases) à laquelle un mineur touche un objet : il le prend au passage. */
export const PORTEE_OBJET = 2.5;
/** Un gardien replacé après une capture se pose, si possible, à plus de ce nombre de cases des autres mineurs. */
export const DISTANCE_GARDIEN_REPLACE = 12;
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
 * Points de départ de `n` joueurs, régulièrement espacés sur le pourtour du cadre : le joueur 1 au milieu du bord
 * haut, puis dans le sens des aiguilles d'une montre, tous les `pourtour / n` (à 2 : milieu haut et milieu bas ; à 4 :
 * milieu de chaque bord).
 * @returns {{x: number, y: number}[]}
 */
export function departs(n, largeur = LARGEUR, hauteur = HAUTEUR) {
    const pourtour = 2 * (largeur - 1 + hauteur - 1);
    const debut = Math.floor(largeur / 2);
    return Array.from({ length: n }, (_, k) => pointDuPourtour(debut + Math.round((k * pourtour) / n), largeur, hauteur));
}

/** Case du cadre à la distance `d` du coin haut gauche, en parcourant le pourtour dans le sens des aiguilles d'une montre. */
function pointDuPourtour(d, largeur, hauteur) {
    const L = largeur - 1;
    const H = hauteur - 1;
    const pourtour = 2 * (L + H);
    const t = ((d % pourtour) + pourtour) % pourtour;
    if (t <= L) return { x: t, y: 0 };
    if (t <= L + H) return { x: L, y: t - L };
    if (t <= 2 * L + H) return { x: L - (t - L - H), y: H };
    return { x: 0, y: H - (t - 2 * L - H) };
}

/**
 * Cases de départ des gardiens sur le cadre, toujours **entre** les départs des joueurs (jamais sur l'un d'eux : un
 * gardien posé sur un départ coûtait une vie dès la première image) : le pourtour est partagé en `m` arcs égaux, `m`
 * étant un multiple du nombre de joueurs, et chaque gardien part du milieu d'un arc.
 * @returns {{x: number, y: number}[]}
 */
export function departsGardiens(nbGardiens, joueurs, largeur = LARGEUR, hauteur = HAUTEUR) {
    const n = Math.max(1, joueurs);
    const m = n * Math.max(1, Math.ceil(nbGardiens / n));
    const pourtour = 2 * (largeur - 1 + hauteur - 1);
    const debut = Math.floor(largeur / 2);
    // Arcs pris dans l'ordre 0, 2, 4… puis 1, 3, 5… : les gardiens restent éloignés les uns des autres
    const arcs = [...Array(m).keys()].sort((a, b) => (a % 2) - (b % 2) || a - b);
    return arcs.slice(0, nbGardiens).map((arc) => pointDuPourtour(debut + Math.round(((arc + 0.5) * pourtour) / m), largeur, hauteur));
}

/** Mineur d'un joueur au départ de la manche. */
function nouveauJoueur(rang, depart, vies, score) {
    return {
        rang,
        curseur: { ...depart },
        trace: [],
        depart: null,
        meche: null,
        arret: 0,
        contact: null,
        traqueur: null,
        effets: { pinceau: 0, ralenti: 0, brouillard: 0, bouclier: false },
        vies,
        viesPerdues: 0,
        invulnerable: 0,
        avance: 0,
        surface: 0,
        score,
        scoreDepart: score,
        elimine: false,
        /** Mineur d'un joueur sur un autre appareil (#335). */
        distant: false,
        /** Vitesse multipliée (≥ 1) pour rattraper un mineur distant en retard. */
        rattrapage: 1,
        /** Joueur parti (#335) : son mineur disparaît, sa surface reste. */
        parti: false,
        /** Mineur distant : rôdeurs vus par son appareil à chaque capture annoncée, par case de fermeture « x,y ». */
        captures: new Map(),
    };
}

/**
 * @param {ReturnType<import('./niveaux.js').normaliserNiveau>} niveau
 * @param {{joueurs?: number, humains?: number, vies?: number, scores?: number[], graine?: number, largeur?: number, hauteur?: number}} [options]
 *        `joueurs` : nombre de joueurs (2 par défaut, 6 au plus) ; `scores` : score de chacun au départ (cumulé) ;
 *        `humains` : joueurs qui ne sont pas des robots (tous par défaut)
 */
export function creerNiveau(niveau, options = {}) {
    const largeur = options.largeur ?? LARGEUR;
    const hauteur = options.hauteur ?? HAUTEUR;
    const n = Math.max(1, Math.min(JOUEURS_MAX, Math.round(options.joueurs ?? JOUEURS_MIN)));
    const aleatoire = hasard(options.graine ?? 1);
    const grille = creerGrille(largeur, hauteur);
    const vies = options.vies ?? 3;
    const etat = {
        niveau,
        grille,
        aleatoire,
        joueurs: departs(n, largeur, hauteur).map((d, rang) => nouveauJoueur(rang, d, vies, options.scores?.[rang] ?? 0)),
        rodeurs: [],
        gardiens: [],
        objets: [],
        prochainObjet: 6 + aleatoire() * 4,
        effets: { gel: 0 },
        temps: 0,
        tempsRestant: niveau.duree > 0 ? niveau.duree : null,
        fini: null,
        /** Ennemis et objets suivis (#335) : simulés par l'hôte, avancés ici sans hasard entre deux de ses états. */
        suivi: false,
    };
    // Ennemis moins nombreux à plusieurs (réglages `rodeursAPlusieurs`, `gardiensAPlusieurs` du niveau) ; seul face à des
    // robots, le joueur a tous ceux du niveau
    const aPlusieurs = Math.min(n, options.humains ?? n) > 1;
    const nbRodeurs = aPlusieurs ? niveau.rodeursAPlusieurs ?? niveau.rodeurs : niveau.rodeurs;
    const nbGardiens = aPlusieurs ? niveau.gardiensAPlusieurs ?? niveau.gardiens : niveau.gardiens;
    for (let k = 0; k < nbRodeurs; k += 1) {
        const angle = (Math.PI / 4) * (1 + 2 * Math.floor(aleatoire() * 4)) + (aleatoire() - 0.5) * 0.4;
        etat.rodeurs.push({
            x: largeur * (0.25 + 0.5 * aleatoire()),
            y: hauteur * (0.3 + 0.4 * aleatoire()),
            angle,
        });
    }
    departsGardiens(nbGardiens, n, largeur, hauteur).forEach(({ x, y }, k) => {
        // Chacun part le long de son côté du cadre, un sur deux dans l'autre sens
        const sens = k % 2 ? -1 : 1;
        const horizontal = y === 0 || y === hauteur - 1;
        etat.gardiens.push({ x, y, dx: horizontal ? sens : 0, dy: horizontal ? 0 : sens, avance: 0 });
    });
    return etat;
}

export function enTrace(joueur) {
    return joueur.trace.length > 0;
}

export function pourcentageDevoile(etat) {
    return pourcentage(etat.grille);
}

/** Part de l'intérieur dévoilée par ce joueur, en pourcentage. */
export function pourcentageDe(etat, joueur) {
    return (100 * joueur.surface) / etat.grille.interieur;
}

/** Joueurs encore en jeu dans la manche. */
export function enJeu(etat) {
    return etat.joueurs.filter((j) => !j.elimine && !j.parti);
}

/**
 * Classement de la manche à la surface dévoilée (les éliminés gardent la leur) ; ex aequo au même rang.
 * @returns {{rang: number, joueur: number, surface: number, pourcentage: number, viesPerdues: number, points: number, elimine: boolean}[]}
 */
export function classement(etat) {
    const tries = [...etat.joueurs].sort((a, b) => b.surface - a.surface || a.rang - b.rang);
    return tries.map((j) => ({
        rang: tries.findIndex((k) => k.surface === j.surface) + 1,
        joueur: j.rang,
        surface: j.surface,
        pourcentage: pourcentageDe(etat, j),
        viesPerdues: j.viesPerdues,
        points: j.score - j.scoreDepart,
        elimine: j.elimine,
    }));
}

/**
 * Avance la manche de `dt` secondes.
 * @param {ReturnType<typeof creerNiveau>} etat - modifié
 * @param {number} dt - secondes (bornées à 0,1 pour éviter les sauts après une pause)
 * @param {Array<'haut'|'bas'|'gauche'|'droite'|null>|'haut'|'bas'|'gauche'|'droite'|null} directions - direction
 *        tenue par chaque joueur (par rang), ou celle du joueur 1 seul (les autres immobiles)
 * @returns {Object[]} événements (ceux d'un joueur portent son rang : `joueur`)
 */
export function pas(etat, dt, directions) {
    const evenements = [];
    if (etat.fini) return evenements;
    const dirs = Array.isArray(directions) ? directions : [directions];
    dt = Math.min(Math.max(dt, 0), 0.1);
    etat.temps += dt;
    etat.effets.gel = Math.max(0, etat.effets.gel - dt);
    for (const j of etat.joueurs) {
        for (const nom of ['pinceau', 'ralenti', 'brouillard']) j.effets[nom] = Math.max(0, j.effets[nom] - dt);
        j.invulnerable = Math.max(0, j.invulnerable - dt);
    }

    if (etat.tempsRestant !== null) {
        etat.tempsRestant = Math.max(0, etat.tempsRestant - dt);
        if (etat.tempsRestant === 0) return terminer(etat, 'temps', evenements);
    }

    for (const j of enJeu(etat)) {
        deplacerCurseur(etat, j, dt, dirs[j.rang] ?? null, evenements);
        if (etat.fini) return evenements;
    }
    for (const j of enJeu(etat)) avancerMeches(etat, j, dt, dirs[j.rang] ?? null, evenements);
    if (!etat.effets.gel) avancerEnnemis(etat, dt);
    for (const j of enJeu(etat)) verifierContacts(etat, j, evenements);
    gererObjets(etat, dt, evenements);
    verifierFin(etat, evenements);
    return evenements;
}

/** Fin de manche : il ne reste qu'un joueur en jeu (ou aucun). */
function verifierFin(etat, evenements) {
    if (etat.fini) return;
    const restants = enJeu(etat).length;
    // Les joueurs partis ne comptent pas : seul humain restant, la manche continue (#335)
    const presents = etat.joueurs.filter((j) => !j.parti).length;
    if (restants === 0 || (presents > 1 && restants <= 1)) terminer(etat, 'dernier', evenements);
}

/** Fin de manche annoncée par un autre appareil (#335 : l'hôte) : même événement `fin` que sur place. */
export function finir(etat, cause) {
    return etat.fini ? [] : terminer(etat, cause, []);
}

function terminer(etat, cause, evenements) {
    etat.fini = cause;
    evenements.push({ type: 'fin', cause, classement: classement(etat), pourcentage: pourcentage(etat.grille) });
    return evenements;
}

function deplacerCurseur(etat, j, dt, direction, evenements) {
    if (!direction || !DIRECTIONS[direction]) {
        j.avance = 0;
        return;
    }
    recalerCurseur(etat, j);
    const vitesse = VITESSES.curseur * (j.effets.pinceau ? 1.6 : 1) * (j.effets.ralenti ? 0.5 : 1) * Math.max(1, j.rattrapage);
    j.avance += dt * vitesse;
    while (j.avance >= 1 && !etat.fini && !j.elimine) {
        j.avance -= 1;
        if (!unPas(etat, j, DIRECTIONS[direction], evenements)) {
            j.avance = 0;
            break;
        }
        if (!etat.fini) prendreObjetsTouches(etat, j, evenements);
    }
}

/** Objets touchés par le mineur : pris au passage (comme ceux qu'on entoure). */
function prendreObjetsTouches(etat, j, evenements) {
    const { curseur } = j;
    for (const objet of [...etat.objets]) {
        if (Math.hypot(objet.x - curseur.x, objet.y - curseur.y) <= PORTEE_OBJET) prendreObjet(etat, j, objet, evenements);
    }
}

function prendreObjet(etat, j, objet, evenements) {
    etat.objets.splice(etat.objets.indexOf(objet), 1);
    appliquerObjet(etat, j, objet.type);
    evenements.push({ type: 'objet', joueur: j.rang, objet: objet.type, x: objet.x, y: objet.y, piege: PIEGES.includes(objet.type) });
}

/** Un pas du mineur ; false s'il est bloqué (bord du plateau, un tracé, ou vie perdue). */
function unPas(etat, j, [dx, dy], evenements) {
    const { grille } = etat;
    const { curseur } = j;
    const nx = curseur.x + dx;
    const ny = curseur.y + dy;
    if (!dans(grille, nx, ny)) return false;
    const v = valeur(grille, nx, ny);
    const i = indice(grille, nx, ny);

    // Contact : le mineur bute sur le tracé en cours d'un autre joueur, qui voit s'allumer une mèche
    if (v === TRACE && grille.traces[i] !== j.rang + 1) {
        toucher(etat, etat.joueurs[grille.traces[i] - 1], j, evenements);
        return false;
    }

    if (!enTrace(j)) {
        if (v === CAPTURE) {
            // Toujours sur les bords dévoilés : jamais à travers l'image déjà conquise
            if (!estBord(grille, nx, ny)) return false;
            curseur.x = nx;
            curseur.y = ny;
            return true;
        }
        // Entrée dans le voile : le tracé commence
        j.depart = { x: curseur.x, y: curseur.y };
        j.meche = null;
        j.contact = null;
        j.arret = 0;
        j.traqueur = etat.niveau.traqueur ? 0 : null;
        marquerTrace(grille, j, i);
        curseur.x = nx;
        curseur.y = ny;
        evenements.push({ type: 'trace', joueur: j.rang });
        return true;
    }

    if (v === TRACE) return false; // pas de recoupement de son propre tracé
    curseur.x = nx;
    curseur.y = ny;
    if (v === VOILE) {
        marquerTrace(grille, j, i);
        return true;
    }
    fermer(etat, j, evenements);
    return false;
}

function marquerTrace(grille, j, i) {
    grille.cases[i] = TRACE;
    grille.traces[i] = j.rang + 1;
    j.trace.push(i);
}

/** Le tracé en cours de `cible` est touché par `auteur` : une mèche s'allume à son début (une seule à la fois). */
function toucher(etat, cible, auteur, evenements) {
    if (!cible || cible.elimine || !enTrace(cible) || cible.contact) return;
    // Mineur d'un autre appareil : c'est le sien qui connaît exactement son tracé et allume la mèche (#335) ; d'ici,
    // une demande, avec le début du tracé touché (une demande en retard ne vaut pas pour le tracé suivant)
    if (cible.distant) {
        if (!auteur.distant && cible.depart) evenements.push({ type: 'toucher-distant', joueur: cible.rang, par: auteur.rang, depart: { ...cible.depart } });
        return;
    }
    cible.contact = { par: auteur.rang, position: 0 };
    evenements.push({ type: 'contact', joueur: cible.rang, par: auteur.rang });
}

function fermer(etat, j, evenements) {
    const { grille } = etat;
    const actifs = etat.rodeurs;
    const longueurTrace = j.trace.length;
    // Rôdeurs vus au même moment, pour l'annonce aux autres appareils (#335) ; pour un mineur distant, ceux qu'a vus
    // son appareil, si sa capture est annoncée : la zone gagnée est la même partout
    const vus = actifs.map((r) => [Math.floor(r.x), Math.floor(r.y)]);
    const cle = `${j.curseur.x},${j.curseur.y}`;
    const annonces = j.distant ? j.captures.get(cle) : null;
    if (annonces) j.captures.delete(cle);
    const positions = annonces && annonces.length === actifs.length ? annonces.map(([x, y]) => ({ x: x + 0.5, y: y + 0.5 })) : actifs;
    const resultat = fermerTrace(grille, j.trace, positions, j.rang + 1);
    const points = pointsCapture(resultat.taille, grille.interieur) + resultat.elimines.length * POINTS_ELIMINATION;
    j.score += points;
    j.surface += resultat.taille;
    // Rôdeurs en fuite : ils rejoignent la plus grande zone
    for (const fuite of resultat.fuites) Object.assign(actifs[fuite.rang], fuite.vers);
    etat.rodeurs = actifs.filter((_, rang) => !resultat.elimines.includes(rang));
    j.trace = [];
    j.depart = null;
    j.meche = null;
    j.contact = null;
    j.traqueur = null;
    evenements.push({
        type: 'capture',
        joueur: j.rang,
        x: j.curseur.x,
        y: j.curseur.y,
        rodeurs: vus,
        cases: resultat.nouvelles,
        taille: resultat.taille,
        // Cases dévoilées en plus du tracé : 0 quand chaque côté abrite un rôdeur
        zone: Math.max(0, resultat.taille - longueurTrace),
        points,
        elimines: resultat.elimines.map((rang) => ({ x: actifs[rang].x, y: actifs[rang].y })),
        fuites: resultat.fuites.map(({ depuis, vers }) => ({ depuis, vers })),
        pourcentage: pourcentage(grille),
    });

    // Capture par-dessus le tracé d'un autre : contact
    const touches = new Set(resultat.traverses.map((i) => grille.traces[i] - 1));
    for (const rang of touches) if (rang !== j.rang) toucher(etat, etat.joueurs[rang], j, evenements);

    // Objets entourés : pris
    for (const objet of [...etat.objets]) {
        if (grille.cases[indice(grille, objet.x, objet.y)] === CAPTURE) prendreObjet(etat, j, objet, evenements);
    }
    // Les mineurs et les gardiens restent sur les bords : une capture peut avoir entouré leur case de zones dévoilées
    for (const autre of etat.joueurs) recalerCurseur(etat, autre);
    // Gardien englobé : replacé sur le bord le plus éloigné du mineur qui a capturé (jamais sur lui), à l'écart des
    // autres mineurs et des gardiens déjà replacés quand c'est possible (#334)
    const eviter = enJeu(etat).filter((autre) => autre !== j).map((autre) => autre.curseur);
    for (const gardien of etat.gardiens) {
        if (estBord(grille, gardien.x, gardien.y)) continue;
        const bord = bordLePlusLoin(grille, j.curseur, eviter, DISTANCE_GARDIEN_REPLACE);
        if (!bord) continue;
        Object.assign(gardien, bord);
        eviter.push(bord);
    }

    if (pourcentage(grille) >= etat.niveau.objectif) {
        const bonus = bonusFin({ pourcentage: pourcentage(grille), objectif: etat.niveau.objectif, tempsRestant: etat.tempsRestant });
        for (const autre of enJeu(etat)) autre.score += bonus;
        evenements.push({ type: 'objectif', joueur: j.rang, bonus, pourcentage: pourcentage(grille) });
        terminer(etat, 'objectif', evenements);
    }
}

/**
 * Hors tracé, un mineur est toujours sur un bord (case dévoilée qui touche le voile). Après une capture, sa case peut
 * se retrouver au milieu de l'image dévoilée : il rejoint alors le bord le plus proche.
 */
export function recalerCurseur(etat, j) {
    const { grille } = etat;
    const { curseur } = j;
    if (enTrace(j) || estBord(grille, curseur.x, curseur.y)) return;
    const bord = bordLePlusProche(grille, curseur.x, curseur.y);
    if (bord) Object.assign(curseur, bord);
}

function appliquerObjet(etat, j, type) {
    if (type === 'vie') j.vies = Math.min(VIES_MAX, j.vies + 1);
    else if (type === 'bouclier') j.effets.bouclier = true;
    else if (type === 'gel') etat.effets.gel = DUREES.gel; // le gel arrête les ennemis pour tous
    else j.effets[type] = DUREES[type]; // pinceau, ralenti, brouillard : pour celui qui le prend
}

function avancerMeches(etat, j, dt, direction, evenements) {
    if (!enTrace(j) || j.elimine) return undefined;
    // Mineur distant : son appareil décide de ses mèches et de ses vies (#335) ; sa mèche de contact annoncée avance ici
    // à la même vitesse, pour l'affichage
    if (j.distant) {
        if (j.contact) j.contact.position = Math.min(j.trace.length - 0.01, j.contact.position + dt * VITESSES.meche);
        return undefined;
    }
    // Mèche d'arrêt : brûle tant que le mineur est arrêté dans le voile ; elle s'immobilise (sans reculer) quand il repart
    if (direction) {
        j.arret = 0;
    } else {
        j.arret += dt;
        if (j.arret >= DUREES.attenteMeche) {
            j.meche = (j.meche ?? 0) + dt * VITESSES.meche;
            if (j.meche >= j.trace.length) return perdreVie(etat, j, 'meche', evenements);
        }
    }
    // Mèche de contact : allumée par un autre joueur, elle remonte le tracé même quand le mineur avance
    if (j.contact) {
        j.contact.position += dt * VITESSES.meche;
        if (j.contact.position >= j.trace.length) return perdreVie(etat, j, 'contact', evenements);
    }
    // Traqueur : remonte le tracé dès son début, plus lentement que la mèche
    if (j.traqueur !== null && !etat.effets.gel) {
        j.traqueur += dt * VITESSES.traqueur * etat.niveau.vitesse;
        if (j.traqueur >= j.trace.length) perdreVie(etat, j, 'traqueur', evenements);
    }
    return undefined;
}

/** Rôdeurs et gardiens avancent de `dt` secondes (hors gel). */
export function avancerEnnemis(etat, dt) {
    deplacerRodeurs(etat, dt);
    deplacerGardiens(etat, dt);
}

function deplacerRodeurs(etat, dt) {
    const { grille, aleatoire } = etat;
    const vitesse = VITESSES.rodeur * etat.niveau.vitesse;
    for (const rodeur of etat.rodeurs) {
        // Trajectoire imprévisible : de temps en temps, un virage
        if (!etat.suivi && aleatoire() < dt * 0.5) rodeur.angle += (aleatoire() < 0.5 ? -1 : 1) * (0.3 + aleatoire() * 0.8);
        let reste = dt * vitesse;
        while (reste > 0) {
            const d = Math.min(reste, 0.4);
            reste -= d;
            const vx = Math.cos(rodeur.angle) * d;
            const vy = Math.sin(rodeur.angle) * d;
            // Rebond sur ce qui est dévoilé ; les tracés, eux, se traversent (et coûtent une vie)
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
            if (!choix || (!etat.suivi && aleatoire() < 0.15)) choix = options[Math.floor(aleatoire() * options.length)] ?? choix;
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

function verifierContacts(etat, j, evenements) {
    if (etat.fini || j.elimine || j.distant) return undefined;
    const { grille } = etat;
    const { curseur } = j;
    if (enTrace(j)) {
        for (const rodeur of etat.rodeurs) {
            const i = indice(grille, Math.floor(rodeur.x), Math.floor(rodeur.y));
            const surTrace = dans(grille, Math.floor(rodeur.x), Math.floor(rodeur.y)) && grille.cases[i] === TRACE && grille.traces[i] === j.rang + 1;
            const surCurseur = Math.hypot(rodeur.x - (curseur.x + 0.5), rodeur.y - (curseur.y + 0.5)) < 1.2;
            if (surTrace || surCurseur) return perdreVie(etat, j, 'rodeur', evenements);
        }
    } else {
        for (const gardien of etat.gardiens) {
            if (Math.abs(gardien.x - curseur.x) + Math.abs(gardien.y - curseur.y) <= 1) return perdreVie(etat, j, 'gardien', evenements);
        }
    }
    return undefined;
}

/**
 * Le bouclier absorbe le contact ; sinon une vie est perdue, le tracé s'efface et le mineur revient à son départ. À
 * zéro vie, le joueur est éliminé de la manche (il garde sa surface).
 */
/**
 * Demande de contact reçue d'un autre appareil (#335) : son mineur a touché le tracé de `cible`, mineur de cette page.
 * Allumée seulement si ce tracé est toujours celui qui commençait en `depart` ; rend les événements (`contact`).
 */
export function toucherParSignal(etat, cible, auteur, depart) {
    const evenements = [];
    if (!cible || !auteur || cible.distant || etat.fini || !depart || cible.depart?.x !== depart.x || cible.depart?.y !== depart.y) return evenements;
    toucher(etat, cible, auteur, evenements);
    return evenements;
}

/**
 * Mèche de contact d'un mineur distant, annoncée par son appareil (#335) : `[par, position × 10]`, ou null (éteinte).
 * Elle avance ensuite ici à la même vitesse ; seul son appareil décide de la vie perdue.
 */
export function annoncerContact(j, c) {
    if (!j?.distant || !enTrace(j)) return;
    if (!Array.isArray(c)) return;
    const [par, position] = c;
    if (!Number.isInteger(par) || !Number.isFinite(position)) return;
    j.contact = { par, position: Math.max(0, position / 10) };
}

/** Capture d'un mineur distant annoncée par son appareil (#335) : case de fermeture et rôdeurs qu'il a vus. */
export function annoncerCapture(j, x, y, rodeurs) {
    if (!j?.distant || !Array.isArray(rodeurs)) return;
    j.captures.set(`${x},${y}`, rodeurs);
    while (j.captures.size > 8) j.captures.delete(j.captures.keys().next().value);
}

/** Joueur parti de la partie (#335) : son tracé s'efface, son mineur disparaît, sa surface et son score restent. */
export function retirerJoueur(etat, j) {
    if (!j || j.parti) return;
    if (enTrace(j)) abandonnerTrace(etat, j);
    j.parti = true;
}

/** Joueur revenu (rechargement, reconnexion) : son mineur reprend au bord, où il était. */
export function rendreJoueur(etat, j) {
    if (!j?.parti) return;
    j.parti = false;
    recalerCurseur(etat, j);
}

export function perdreVie(etat, j, cause, evenements) {
    if (j.invulnerable > 0 || etat.fini || j.elimine || j.distant) return;
    if (j.effets.bouclier) {
        j.effets.bouclier = false;
        j.invulnerable = DUREES.invulnerable;
        if (j.meche !== null) j.meche = 0;
        if (j.contact) j.contact.position = 0;
        if (j.traqueur !== null) j.traqueur = 0;
        evenements.push({ type: 'bouclier', joueur: j.rang, cause });
        return;
    }
    j.vies -= 1;
    j.viesPerdues += 1;
    const par = j.contact?.par ?? null;
    abandonnerTrace(etat, j);
    j.invulnerable = DUREES.invulnerable;
    evenements.push({ type: 'vie-perdue', joueur: j.rang, cause, par, vies: j.vies });
    if (j.vies <= 0) {
        j.elimine = true;
        evenements.push({ type: 'elimine', joueur: j.rang });
    }
}

/** Tracé effacé (vie perdue, ou mineur distant replacé) : le mineur revient au départ de son tracé, sur un bord. */
function abandonnerTrace(etat, j) {
    // Les cases du tracé prises dans la zone d'un autre lui reviennent
    for (const i of effacerTrace(etat.grille, j.trace)) {
        const proprietaire = etat.joueurs[etat.grille.proprietaires[i] - 1];
        if (proprietaire) proprietaire.surface += 1;
    }
    if (j.depart) Object.assign(j.curseur, j.depart);
    j.trace = [];
    j.depart = null;
    recalerCurseur(etat, j);
    j.meche = null;
    j.contact = null;
    j.traqueur = null;
    j.avance = 0;
}

/**
 * Mineur distant replacé d'un coup (#335) : son appareil l'a fait revenir au départ de son tracé (vie perdue).
 * Un tracé en cours est effacé ; `vies` : celles que son appareil annonce (0 : éliminé).
 */
export function replacerDistant(etat, j, { x, y }, vies = j.vies) {
    if (enTrace(j)) abandonnerTrace(etat, j);
    if (dans(etat.grille, x, y)) Object.assign(j.curseur, { x, y });
    j.avance = 0;
    changerVies(j, vies);
}

/** Vies d'un mineur distant, annoncées par son appareil (0 : éliminé de la manche). */
export function changerVies(j, vies) {
    if (!Number.isInteger(vies) || vies === j.vies) return;
    if (vies < j.vies) j.viesPerdues += j.vies - vies;
    j.vies = vies;
    if (vies <= 0) j.elimine = true;
}

function gererObjets(etat, dt, evenements) {
    const { niveau, grille, aleatoire } = etat;
    for (const objet of [...etat.objets]) {
        objet.restant -= dt;
        if (objet.restant <= 0) etat.objets.splice(etat.objets.indexOf(objet), 1);
    }
    if ((!niveau.bonus && !niveau.pieges) || etat.suivi) return; // suivi : les objets viennent de l'hôte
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
