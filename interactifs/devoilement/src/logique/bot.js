/*
 * Cerveau du bot (#334) : logique pure, sans DOM, branchée sur le moteur comme un joueur de plus. À chaque image,
 * `decider()` rend la direction que le bot « tient », comme un joueur tient une flèche : même vitesse, mêmes règles.
 *
 * Pas de triche : le bot ne lit que ce qu'un joueur voit à l'écran (grille, ennemis, objets, autres mineurs). Il ne
 * touche jamais au hasard du moteur (il a le sien, à graine : une graine donne toujours la même partie).
 *
 * Une boucle à quatre états : à l'abri sur un bord → choisir une cible → tracer → rentrer.
 * - Cible : des rectangles candidats (sortir du bord, longer, revenir), depuis sa position et quelques cases de bord
 *   voisines. Chacun est noté par son gain (la capture simulée sur une copie de la grille, avec le vrai
 *   `fermerTrace`) rapporté au temps qu'il prend, à condition d'être sûr : le temps qu'il faudrait au rôdeur le plus
 *   proche pour atteindre le tracé, rapporté à la durée du tracé, doit dépasser la marge du niveau.
 * - Tracé : il suit le chemin case par case.
 * - Abandon : à chaque contrôle (temps de réaction du niveau), si un danger approche, il rentre par le plus court
 *   chemin vers une case dévoilée.
 *
 * Les trois niveaux sont le même cerveau avec des réglages (`NIVEAUX_BOT`).
 */
import { CAPTURE, TRACE, VOILE, dans, estBord, fermerTrace, indice, valeur } from './grille.js';
import { DIRECTIONS, PIEGES, PORTEE_OBJET, VITESSES, enTrace, hasard } from './moteur.js';

/**
 * Réglages des trois niveaux (secondes, cases).
 * - `reaction` : intervalle entre deux contrôles du danger ; `pause` : attente sur le bord avant de repartir ;
 * - `profondeurs`, `longueurs` : tailles des rectangles essayés ; `marche` : distance de bord qu'il accepte de longer
 *   pour trouver un meilleur départ ;
 * - `marge` : sécurité exigée (1 = le rôdeur, fonçant droit sur le tracé, arriverait juste à la fermeture) ;
 * - erreurs : `arrets` (probabilité par seconde de s'arrêter dans le voile, `dureeArret`), `distraction`
 *   (probabilité de ne pas voir un danger à un contrôle) ;
 * - `bonus` : va chercher les bonus ; `pieges` : évite les pièges ;
 * - `attaque` : tracés des autres mineurs (y entrer y allume une mèche) : `jamais` ; `passage` (s'il en touche un en
 *   passant) ; `toujours` (il va aussi en chercher un le long du bord).
 */
export const NIVEAUX_BOT = {
    facile: {
        reaction: 0.5, pause: [0.8, 1.6], profondeurs: [4, 7, 10], longueurs: [8, 14, 20], marche: 16, marge: 1.6,
        arrets: 0.12, dureeArret: [0.3, 0.9], distraction: 0.25, bonus: false, pieges: false, attaque: 'jamais',
    },
    moyen: {
        reaction: 0.28, pause: [0.35, 0.8], profondeurs: [6, 10, 16], longueurs: [12, 20, 32], marche: 32, marge: 1.2,
        arrets: 0.03, dureeArret: [0.2, 0.5], distraction: 0.08, bonus: false, pieges: true, attaque: 'passage',
    },
    difficile: {
        reaction: 0.12, pause: [0.05, 0.25], profondeurs: [8, 14, 22, 34], longueurs: [14, 26, 42, 64], marche: 56, marge: 0.9,
        arrets: 0, dureeArret: [0, 0], distraction: 0, bonus: true, pieges: true, attaque: 'toujours',
    },
};

export const NOMS_NIVEAUX_BOT = Object.keys(NIVEAUX_BOT);

/**
 * Captures simulées par seconde de jeu au plus (environ 0,3 ms chacune sur un ordinateur) : 8 par image à 60 images/s,
 * quelques millisecondes par image. Le choix d'une cible s'étale ainsi sur plusieurs images, sans à-coup.
 */
export const CALCULS_PAR_SECONDE = 480;

/**
 * Un autre mineur est compté comme une menace pour le tracé du bot, à cette part de sa vitesse (il ne fonce pas
 * toujours dessus) : le bot ouvre ses tracés loin des autres et rentre si l'un d'eux s'approche.
 */
export const MENACE_MINEURS = 0.5;
/** Un tracé adverse plus court que cela n'est pas attaqué de loin : il serait refermé avant. */
const TRACE_A_ATTAQUER = 6;

const OPPOSE = { haut: 'bas', bas: 'haut', gauche: 'droite', droite: 'gauche' };
const COTES = { haut: ['gauche', 'droite'], bas: ['gauche', 'droite'], gauche: ['haut', 'bas'], droite: ['haut', 'bas'] };

/**
 * @param {'facile'|'moyen'|'difficile'} [niveau='facile'] - un niveau inconnu vaut facile
 * @param {number} [graine=1] - hasard propre au bot (erreurs, pauses)
 */
export function creerBot(niveau = 'facile', graine = 1) {
    const nom = NIVEAUX_BOT[niveau] ? niveau : 'facile';
    const aleatoire = hasard(graine);
    const bot = { niveau: nom, reglages: NIVEAUX_BOT[nom], aleatoire, plan: null, k: 0, attente: 0, controle: 0, arret: 0, etat: 'abri', dansLeVoile: false,
        recherche: null, credit: 0, dureeCalcul: 0, calculs: 0 };
    bot.attente = entre(bot, bot.reglages.pause);
    return bot;
}

function entre(bot, [min, max]) {
    return min + bot.aleatoire() * (max - min);
}

/** Vitesse du mineur en cases par seconde (pinceau, ralenti), comme dans le moteur. */
function vitesseDe(j) {
    return VITESSES.curseur * (j.effets.pinceau ? 1.6 : 1) * (j.effets.ralenti ? 0.5 : 1);
}

/**
 * Direction tenue par le bot pour cette image (null : il ne bouge pas).
 * @param {ReturnType<typeof creerBot>} bot - modifié (plan, attentes)
 * @param {Object} etat - état du moteur (lu seulement)
 * @param {number} rang - rang du mineur du bot
 * @param {number} dt - secondes écoulées depuis l'image précédente
 * @returns {'haut'|'bas'|'gauche'|'droite'|null}
 */
export function decider(bot, etat, rang, dt) {
    const j = etat.joueurs[rang];
    if (!j || j.elimine || etat.fini) return null;
    const trace = enTrace(j);
    // Le tracé a fini (capture) ou a été effacé (vie perdue) : retour à l'abri, petite pause avant de repartir
    if (bot.dansLeVoile && !trace) {
        bot.plan = null;
        bot.etat = 'abri';
        bot.attente = entre(bot, bot.reglages.pause);
    }
    bot.dansLeVoile = trace;
    bot.controle -= dt;
    // Attaque au passage (moyen, difficile) : un tracé adverse juste à côté, y entrer y allume la mèche. Le moteur
    // arrête le bot net (une image), puis il reprend son chemin
    if (bot.reglages.attaque !== 'jamais') {
        const coup = traceAdverseVoisin(etat, j);
        if (coup) return coup;
    }
    return trace ? deciderEnTrace(bot, etat, j, dt) : deciderAbri(bot, etat, j, dt);
}

/** Tracé en cours d'un autre mineur (à qui aucune mèche n'est déjà allumée) touchable depuis cette case, ou null. */
function adversaireEn(etat, j, x, y) {
    const { grille } = etat;
    if (!dans(grille, x, y)) return null;
    const i = indice(grille, x, y);
    if (grille.cases[i] !== TRACE || !grille.traces[i] || grille.traces[i] === j.rang + 1) return null;
    const cible = etat.joueurs[grille.traces[i] - 1];
    return cible && !cible.elimine && !cible.contact ? cible : null;
}

/** Direction d'un tracé adverse voisin à toucher, ou null. */
function traceAdverseVoisin(etat, j) {
    for (const [nom, [dx, dy]] of Object.entries(DIRECTIONS)) {
        if (adversaireEn(etat, j, j.curseur.x + dx, j.curseur.y + dy)) return nom;
    }
    return null;
}

/**
 * Attaque de loin (difficile) : chemin le long du bord, sans gardien, jusqu'à une case voisine d'un tracé adverse assez
 * long, à `portee` cases au plus ; null s'il n'y en a pas.
 */
function cheminAttaque(etat, j, portee) {
    if (!etat.joueurs.some((m) => m !== j && !m.elimine && !m.contact && m.trace.length >= TRACE_A_ATTAQUER)) return null;
    const { grille } = etat;
    const { largeur } = grille;
    const depart = indice(grille, j.curseur.x, j.curseur.y);
    const precedent = new Map([[depart, -1]]);
    const file = [[depart, 0]];
    for (let n = 0; n < file.length; n += 1) {
        const [i, d] = file[n];
        const x = i % largeur;
        const y = (i - x) / largeur;
        const cible = Object.values(DIRECTIONS).some(([dx, dy]) => adversaireEn(etat, j, x + dx, y + dy)?.trace.length >= TRACE_A_ATTAQUER);
        if (cible && i !== depart) {
            const chemin = [];
            for (let c = i; c !== -1; c = precedent.get(c)) chemin.push({ x: c % largeur, y: Math.floor(c / largeur) });
            return { chemin: chemin.reverse(), attaque: true };
        }
        if (d >= portee) continue;
        for (const [dx, dy] of Object.values(DIRECTIONS)) {
            const v = indice(grille, x + dx, y + dy);
            if (!estBord(grille, x + dx, y + dy) || precedent.has(v) || gardienProche(etat, { x: x + dx, y: y + dy }, 2)) continue;
            precedent.set(v, i);
            file.push([v, d + 1]);
        }
    }
    return null;
}

// --- À l'abri sur un bord --------------------------------------------------------------------------------------------
function deciderAbri(bot, etat, j, dt) {
    const { grille } = etat;
    const menace = gardienProche(etat, j.curseur, 3 + VITESSES.gardien * etat.niveau.vitesseGardiens * 0.3);
    if (bot.plan) {
        const direction = suivre(bot, j);
        if (!direction) {
            bot.plan = null; // fin du chemin (attaque faite ou cible partie), ou plus sur le chemin
            bot.etat = 'abri';
            return null;
        }
        const [dx, dy] = DIRECTIONS[direction];
        const suivante = valeur(grille, j.curseur.x + dx, j.curseur.y + dy);
        if (suivante !== VOILE && !estBord(grille, j.curseur.x + dx, j.curseur.y + dy)) {
            // Le bord a changé depuis le choix (une capture) : le moteur refuserait ce pas, choisir à nouveau
            bot.plan = null;
            return null;
        }
        // Dernier regard avant d'entrer dans le voile : le tracé est-il toujours sûr ?
        if (suivante === VOILE) {
            const reste = bot.plan.chemin.slice(bot.k + 1).map(({ x, y }) => indice(grille, x, y));
            if (!menace && !bot.plan.urgence && securite(etat, reste, reste.length / vitesseDe(j), j) < bot.reglages.marge) {
                bot.plan = null;
                bot.attente = bot.reglages.reaction;
                return null;
            }
            bot.plan.entre = true;
            bot.etat = 'trace';
        }
        if (bot.plan && !bot.plan.entre && gardienProche(etat, { x: j.curseur.x + dx, y: j.curseur.y + dy }, 2)) {
            bot.plan = null; // un gardien barre le chemin le long du bord
            return fuir(etat, j);
        }
        return direction;
    }
    bot.attente -= dt;
    if (menace) {
        // Un gardien arrive : partir tout de suite dans le voile depuis ici, quitte à prendre un peu de risque face aux
        // rôdeurs (rester sur le bord, c'est perdre une vie), sinon s'éloigner le long du bord. Calcul immédiat, depuis
        // cette seule case (peu de rectangles)
        bot.recherche = null;
        const plan = choisirPlan(bot, etat, j, true, 0);
        if (plan) return demarrer(bot, etat, j, plan);
        return fuir(etat, j);
    }
    if (bot.reglages.attaque === 'toujours') {
        const attaque = cheminAttaque(etat, j, bot.reglages.marche);
        if (attaque) {
            bot.plan = attaque;
            bot.k = 0;
            bot.etat = 'attaque';
            return suivre(bot, j);
        }
    }
    const plan = chercher(bot, etat, j, dt);
    if (bot.attente > 0 || plan === undefined) return null;
    bot.recherche = null; // plan pris (ou aucun) : le prochain sera cherché à la prochaine pause
    if (!plan) {
        bot.attente = bot.reglages.reaction * 2;
        return null;
    }
    return demarrer(bot, etat, j, plan);
}

/**
 * Choix de la cible étalé sur plusieurs images (`CALCULS_PAR_SECONDE` captures simulées au plus), commencé pendant la
 * pause sur le bord, assez tôt pour finir avec elle (durée du calcul précédent) ; le plan trouvé attend la fin de la
 * pause. Recommencé si le mineur a bougé ou si la grille a changé (une capture) entre-temps.
 * @returns {Object|null|undefined} le plan, null s'il n'y en a pas, undefined si le calcul n'est pas fini
 */
function chercher(bot, etat, j, dt) {
    const { curseur } = j;
    let r = bot.recherche;
    if (r && (r.x !== curseur.x || r.y !== curseur.y || r.captures !== etat.grille.captures)) r = null;
    if (!r) {
        if (bot.attente > bot.dureeCalcul) return undefined; // trop tôt : le plan serait vieux au départ
        r = { x: curseur.x, y: curseur.y, captures: etat.grille.captures, iterateur: chercherPlan(bot, etat, j), calculs: 0, plan: undefined };
        bot.recherche = r;
        bot.credit = 0;
    }
    if (r.plan !== undefined) return r.plan;
    bot.credit += dt * CALCULS_PAR_SECONDE;
    while (bot.credit >= 1) {
        bot.credit -= 1;
        r.calculs += 1;
        bot.calculs += 1;
        const etape = r.iterateur.next();
        if (etape.done) {
            r.plan = etape.value;
            bot.dureeCalcul = r.calculs / CALCULS_PAR_SECONDE;
            return r.plan;
        }
    }
    return undefined;
}

function demarrer(bot, etat, j, plan) {
    bot.plan = plan;
    bot.k = 0;
    bot.etat = 'cible';
    return deciderAbri(bot, etat, j, 0);
}

/** Un pas le long du bord qui éloigne du gardien le plus proche. */
function fuir(etat, j) {
    const { grille } = etat;
    let meilleure = null;
    for (const [nom, [dx, dy]] of Object.entries(DIRECTIONS)) {
        const x = j.curseur.x + dx;
        const y = j.curseur.y + dy;
        if (!estBord(grille, x, y)) continue;
        const d = Math.min(...etat.gardiens.map((g) => Math.abs(g.x - x) + Math.abs(g.y - y)));
        if (!meilleure || d > meilleure.d) meilleure = { nom, d };
    }
    return meilleure?.nom ?? null;
}

function gardienProche(etat, { x, y }, distance) {
    return etat.gardiens.some((g) => Math.abs(g.x - x) + Math.abs(g.y - y) <= distance);
}

// --- Dans le voile ---------------------------------------------------------------------------------------------------
function deciderEnTrace(bot, etat, j, dt) {
    const { reglages } = bot;
    // Erreur voulue (facile, moyen) : un arrêt dans le voile, la mèche peut s'allumer
    if (bot.arret > 0) {
        bot.arret -= dt;
        return null;
    }
    if (!bot.plan?.entre) {
        // Tracé commencé sans plan (ne devrait pas arriver) : rentrer
        bot.plan = retour(etat, j);
        bot.k = 0;
        if (!bot.plan) return null;
    }
    // Un autre mineur a touché le tracé : une mèche le remonte, refermer par le plus court
    if (j.contact && !bot.plan.retour) {
        const court = retour(etat, j);
        if (court && court.chemin.length - 1 < bot.plan.chemin.length - 1 - bot.k) {
            bot.plan = court;
            bot.k = 0;
            bot.etat = 'rentrer';
        }
    }
    if (bot.controle <= 0) {
        bot.controle = reglages.reaction;
        const traqueurLoin = j.traqueur === null || j.trace.length - j.traqueur > 25;
        if (reglages.arrets && !j.contact && j.trace.length >= 6 && traqueurLoin && bot.aleatoire() < reglages.arrets * reglages.reaction) {
            bot.arret = entre(bot, reglages.dureeArret);
            return null;
        }
        if (!bot.plan?.retour && bot.aleatoire() >= reglages.distraction) {
            // Abandon : un danger approche, on rentre si c'est plus court que finir
            const reste = bot.plan.chemin.slice(bot.k + 1).map(({ x, y }) => indice(etat.grille, x, y));
            const v = vitesseDe(j);
            const sortie = bot.plan.chemin[bot.plan.chemin.length - 1];
            if (securite(etat, [...j.trace, ...reste], reste.length / v, j) < reglages.marge * 0.75
                || gardienAvant(etat, sortie, reste.length / v) || traqueurRattrape(etat, j, reste.length / v)) {
                const court = retour(etat, j);
                const sortieGardee = gardienAvant(etat, sortie, reste.length / v);
                if (court && (sortieGardee || court.chemin.length < reste.length)) {
                    bot.plan = court;
                    bot.k = 0;
                    bot.etat = 'rentrer';
                }
            }
        }
    }
    let direction = suivre(bot, j);
    if (!direction || !libre(etat, j, direction)) {
        // Hors du chemin (ou chemin bouché) : rentrer par le plus court
        bot.plan = retour(etat, j);
        bot.k = 0;
        bot.etat = 'rentrer';
        direction = bot.plan ? suivre(bot, j) : null;
    }
    return direction;
}

/** Le pas dans cette direction est permis (pas de recoupement de son propre tracé, ni de sortie du plateau). */
function libre(etat, j, direction) {
    const [dx, dy] = DIRECTIONS[direction];
    const x = j.curseur.x + dx;
    const y = j.curseur.y + dy;
    return dans(etat.grille, x, y) && valeur(etat.grille, x, y) !== TRACE;
}

/** Direction vers la case suivante du plan ; null si le mineur n'est plus sur le chemin. */
function suivre(bot, j) {
    const { chemin } = bot.plan;
    const { x, y } = j.curseur;
    let k = -1;
    for (let n = Math.max(0, bot.k - 1); n < Math.min(chemin.length, bot.k + 4); n += 1) {
        if (chemin[n].x === x && chemin[n].y === y) {
            k = n;
            break;
        }
    }
    if (k < 0) return null;
    const suivante = chemin[k + 1];
    if (!suivante) return null;
    const dx = suivante.x - x;
    const dy = suivante.y - y;
    if (Math.abs(dx) + Math.abs(dy) !== 1) return null;
    bot.k = k;
    return Object.keys(DIRECTIONS).find((nom) => DIRECTIONS[nom][0] === dx && DIRECTIONS[nom][1] === dy);
}

/**
 * Plus court chemin dans le voile jusqu'à une case dévoilée (sans recouper son tracé), de préférence une case qu'aucun
 * gardien ne peut atteindre avant lui ; à défaut, la plus proche.
 */
export function retour(etat, j) {
    const v = vitesseDe(j);
    let secours = null;
    const { grille } = etat;
    const { largeur } = grille;
    const depart = indice(grille, j.curseur.x, j.curseur.y);
    const precedent = new Int32Array(grille.cases.length).fill(-1);
    precedent[depart] = depart;
    const file = [depart];
    for (let n = 0; n < file.length; n += 1) {
        const i = file[n];
        const x = i % largeur;
        const y = (i - x) / largeur;
        for (const [dx, dy] of Object.values(DIRECTIONS)) {
            const nx = x + dx;
            const ny = y + dy;
            if (!dans(grille, nx, ny)) continue;
            const c = indice(grille, nx, ny);
            if (precedent[c] >= 0 || grille.cases[c] === TRACE) continue;
            precedent[c] = i;
            if (grille.cases[c] === CAPTURE) {
                const chemin = [];
                for (let k = c; k !== depart; k = precedent[k]) chemin.push({ x: k % largeur, y: Math.floor(k / largeur) });
                chemin.push({ x: j.curseur.x, y: j.curseur.y });
                const plan = { chemin: chemin.reverse(), entre: true, retour: true };
                if (!gardienAvant(etat, chemin[chemin.length - 1], (chemin.length - 1) / v)) return plan;
                secours ??= plan;
                continue; // case gardée : chercher plus loin
            }
            file.push(c);
        }
    }
    return secours;
}

/**
 * Le traqueur (il remonte le tracé) rattrape-t-il le mineur avant la fermeture ? Seulement s'il va plus vite que lui
 * (piège qui ralentit), ou si le mineur s'arrête.
 */
function traqueurRattrape(etat, j, duree) {
    if (j.traqueur === null || etat.effets.gel) return false;
    const avance = j.trace.length - j.traqueur;
    const ecart = VITESSES.traqueur * etat.niveau.vitesse - vitesseDe(j);
    return ecart > 0 && avance / ecart < duree + 0.5;
}

/**
 * Un gardien peut-il être sur cette case de bord (ou à côté) dans `duree` secondes ? Distance à vol d'oiseau en
 * cases (un gardien longe les bords : il lui faut au moins autant), plus une marge de trois cases.
 */
function gardienAvant(etat, { x, y }, duree, marge = 1) {
    const portee = VITESSES.gardien * etat.niveau.vitesseGardiens * Math.max(0, duree - etat.effets.gel) * marge + 3;
    return etat.gardiens.some((g) => Math.abs(g.x - x) + Math.abs(g.y - y) <= portee);
}

// --- Choix de la cible -----------------------------------------------------------------------------------------------
/**
 * Sécurité d'un tracé : temps qu'il faudrait au rôdeur le plus proche, fonçant droit dessus, pour atteindre l'une de
 * ses cases, rapporté à la durée pendant laquelle le tracé reste ouvert (> 1 : il arriverait trop tard). Les autres
 * mineurs comptent aussi, à `MENACE_MINEURS` de leur vitesse.
 * @param {number[]} cases - indices des cases exposées
 * @param {number} duree - secondes avant la fermeture
 * @param {Object} [moi] - le mineur du bot (sans lui, seuls les rôdeurs comptent)
 */
export function securite(etat, cases, duree, moi = null) {
    const exposition = Math.max(0.05, duree - etat.effets.gel); // gelés, les ennemis ne bougent pas
    let pire = Infinity;
    for (const r of etat.rodeurs) {
        pire = Math.min(pire, Math.max(0, distance(etat.grille, cases, r.x, r.y) - 1.2) / (VITESSES.rodeur * etat.niveau.vitesse) / exposition);
    }
    // Les autres mineurs (le gel ne les arrête pas) : l'un d'eux qui entre dans le tracé y allume une mèche
    for (const m of etat.joueurs) {
        if (!moi || m === moi || m.elimine) continue;
        const d = distance(etat.grille, cases, m.curseur.x + 0.5, m.curseur.y + 0.5);
        pire = Math.min(pire, Math.max(0, d - 1.2) / (VITESSES.curseur * MENACE_MINEURS) / Math.max(0.05, duree));
    }
    return pire;
}

/** Distance du point (x, y) à la plus proche des cases (centres). */
function distance(grille, cases, x, y) {
    let d2 = Infinity;
    for (let n = 0; n < cases.length; n += 1) {
        const i = cases[n];
        const dx = (i % grille.largeur) + 0.5 - x;
        const dy = Math.floor(i / grille.largeur) + 0.5 - y;
        d2 = Math.min(d2, dx * dx + dy * dy);
    }
    return Math.sqrt(d2);
}

/** Cases de bord atteignables en longeant le bord (parcours en largeur), avec le chemin pour y aller. */
function departs(etat, j, portee) {
    const { grille } = etat;
    const { largeur } = grille;
    const depart = indice(grille, j.curseur.x, j.curseur.y);
    const precedent = new Map([[depart, -1]]);
    const distance = new Map([[depart, 0]]);
    const file = [depart];
    const choisis = [depart];
    const paliers = [6, 12, 20, 30, 42, 56].filter((p) => p <= portee);
    for (let n = 0; n < file.length; n += 1) {
        const i = file[n];
        const d = distance.get(i);
        if (d >= portee) continue;
        const x = i % largeur;
        const y = (i - x) / largeur;
        for (const [dx, dy] of Object.values(DIRECTIONS)) {
            const nx = x + dx;
            const ny = y + dy;
            if (!estBord(grille, nx, ny)) continue;
            const v = indice(grille, nx, ny);
            if (precedent.has(v)) continue;
            precedent.set(v, i);
            distance.set(v, d + 1);
            file.push(v);
            if (paliers.includes(d + 1)) choisis.push(v);
        }
    }
    return choisis.map((i) => {
        const chemin = [];
        for (let c = i; c !== -1; c = precedent.get(c)) chemin.push({ x: c % largeur, y: Math.floor(c / largeur) });
        return chemin.reverse();
    });
}

/** Rectangle sortir → longer → revenir depuis `depart` ; cases du tracé et case de fermeture, ou null. */
function rectangle(grille, depart, direction, cote, profondeur, longueur) {
    const cases = [];
    const chemin = [];
    let { x, y } = depart;
    const etapes = [[direction, profondeur], [cote, longueur], [OPPOSE[direction], profondeur + 40]];
    for (const [nom, n] of etapes) {
        const [dx, dy] = DIRECTIONS[nom];
        for (let k = 0; k < n; k += 1) {
            x += dx;
            y += dy;
            if (!dans(grille, x, y)) return null;
            const v = valeur(grille, x, y);
            if (v === TRACE) return null;
            chemin.push({ x, y });
            if (v === CAPTURE) return cases.length ? { cases, chemin } : null;
            cases.push(indice(grille, x, y));
        }
    }
    return null;
}

const brouillon = { cases: null, proprietaires: null, traces: null };

/** Capture simulée sur une copie de la grille (le vrai `fermerTrace`) : cases que ce tracé dévoilerait. */
function simulerCapture(etat, cases, rang) {
    const { grille } = etat;
    const n = grille.cases.length;
    if (brouillon.cases?.length !== n) {
        brouillon.cases = new Uint8Array(n);
        brouillon.proprietaires = new Uint8Array(n);
        brouillon.traces = new Uint8Array(n);
    }
    brouillon.cases.set(grille.cases);
    const copie = { ...grille, cases: brouillon.cases, proprietaires: brouillon.proprietaires, traces: brouillon.traces };
    const resultat = fermerTrace(copie, cases, etat.rodeurs, rang + 1);
    return { taille: resultat.taille, elimines: resultat.elimines.length, apres: copie.cases, traverses: resultat.traverses.length };
}

/**
 * Meilleur plan depuis la position du mineur (ou, s'il accepte de marcher, depuis une case de bord voisine).
 * @param {boolean} [ici=false] - seulement depuis la case actuelle (un gardien arrive)
 * @param {number} [marge] - sécurité exigée (celle du niveau par défaut) ; en dessous de celle du niveau, les plans
 *        sûrs restent préférés
 * @returns {{chemin: {x: number, y: number}[], gain: number, securite: number}|null}
 */
export function choisirPlan(bot, etat, j, ici = false, marge = bot.reglages.marge) {
    const recherche = chercherPlan(bot, etat, j, ici, marge);
    let etape = recherche.next();
    while (!etape.done) etape = recherche.next();
    return etape.value;
}

/**
 * Même recherche que `choisirPlan`, par étapes : le générateur rend la main après chaque capture simulée (le calcul
 * coûteux, environ 0,3 ms), pour étaler le choix sur plusieurs images sans à-coup ; sa valeur finale est le plan.
 */
export function* chercherPlan(bot, etat, j, ici = false, marge = bot.reglages.marge) {
    const { grille, objets } = etat;
    const { reglages } = bot;
    const v = vitesseDe(j);
    let meilleur = null;
    for (const marche of departs(etat, j, ici ? 0 : reglages.marche)) {
        const depart = marche[marche.length - 1];
        if (marche.length > 1 && marche.some((c) => gardienProche(etat, c, 2))) continue;
        for (const direction of Object.keys(DIRECTIONS)) {
            const [dx, dy] = DIRECTIONS[direction];
            if (valeur(grille, depart.x + dx, depart.y + dy) !== VOILE) continue;
            for (const cote of COTES[direction]) {
                for (const profondeur of reglages.profondeurs) {
                    for (const longueur of reglages.longueurs) {
                        const r = rectangle(grille, depart, direction, cote, profondeur, longueur);
                        if (!r) continue;
                        const tMarche = (marche.length - 1) / v;
                        const tTrace = r.chemin.length / v;
                        const sur = securite(etat, r.cases, tTrace, j);
                        if (sur < marge) continue;
                        if (gardienAvant(etat, r.chemin[r.chemin.length - 1], tMarche + tTrace, Math.max(marge, 0.5))) continue;
                        const capture = simulerCapture(etat, r.cases, j.rang);
                        // Une zone qui englobe le tracé d'un autre y allume une mèche : une attaque, que le facile s'interdit
                        let gain = reglages.attaque === 'jamais' && capture.traverses ? 0 : capture.taille + capture.elimines * 40;
                        for (const objet of objets) {
                            const pris = capture.apres[indice(grille, objet.x, objet.y)] === CAPTURE
                                || r.chemin.some((c) => Math.hypot(c.x - objet.x, c.y - objet.y) <= PORTEE_OBJET);
                            if (!pris) continue;
                            if (PIEGES.includes(objet.type)) gain = reglages.pieges ? -1 : gain;
                            else if (reglages.bonus) gain += 0.04 * grille.interieur;
                        }
                        const note = (gain / (tMarche + tTrace + reglages.reaction)) * Math.min(1, sur / reglages.marge);
                        if (gain > 0 && (!meilleur || note > meilleur.note)) {
                            meilleur = { chemin: [...marche, ...r.chemin], gain, securite: sur, note, urgence: marge < reglages.marge };
                        }
                        // Une capture simulée (le brouillon est commun à tous les bots : tout est lu avant de rendre la main)
                        yield;
                    }
                }
            }
        }
    }
    return meilleur;
}
