/*
 * Partie en réseau (#335, partie 1/2) : logique pure, sans DOM ni librairie (testée par `npm test`).
 *
 * - **Positions** : chaque appareil fait avancer son mineur et envoie, par les signaux éphémères (#255), les points
 *   où il a changé de direction et sa position actuelle, au plus une fois par intervalle (4 par seconde), et rien
 *   quand il est immobile (`creerEmetteur`, `noter`, `aEnvoyer`). Les autres appareils font suivre ce chemin au
 *   mineur distant par le moteur, à la même vitesse, plus vite s'il a du retard (`creerSuiveur`, `recevoir`,
 *   `suivre`) : le mouvement reste fluide et le tracé suit les mêmes cases.
 * - **Ennemis** : l'hôte (premier joueur présent, `partie.arbitre()` de la librairie) les simule et diffuse leur état
 *   deux fois par seconde dans son signal (`etatDesEnnemis`) ; ailleurs, ils avancent sans hasard entre deux états
 *   (`etat.suivi` du moteur) et chaque état reçu les replace (`appliquerEnnemis`). Si l'hôte part, le suivant reprend
 *   à partir du dernier état reçu (`devenirHote`).
 * - **Échéances** en heure du serveur (`api.horloge`) : départ et fin de chaque manche (`tempsRestant`).
 */
import { BONUS, PIEGES, avancerEnnemis } from './moteur.js';

/** Intervalle entre deux états des ennemis envoyés par l'hôte (ms). */
export const INTERVALLE_ENNEMIS = 500;
/** Retard (en cases) qu'un mineur distant garde sans accélérer : environ un intervalle de signaux. */
export const RETARD_NORMAL = 6;
/** Vitesse multipliée au plus pour rattraper un mineur distant. */
export const RATTRAPAGE_MAX = 2;
/** Mineur distant bloqué (grilles un peu différentes d'un appareil à l'autre) : replacé sur son point après (s). */
export const BLOCAGE_MAX = 0.4;
/** Décompte avant le départ d'une manche (ms) ; pause entre deux manches (classement, cartel, quiz de 30 s). */
export const DECOMPTE = 3000;
export const PAUSE_ENTRE_MANCHES = 50000;
/** Type du signal de chaque mineur (positions ; ennemis en plus pour l'hôte). */
export const SIGNAL = 'mineur';

const OBJETS = [...BONUS, ...PIEGES];

// --- Émission ------------------------------------------------------------------------------------------------------

/** @param {number} intervalle - ms entre deux signaux (`x-navinum.signaux.intervalle`, 250 par défaut) */
export function creerEmetteur(intervalle = 250) {
    return { intervalle, dernierEnvoi: -Infinity, points: [], position: null, direction: null, vies: null, envoye: null, n: 0 };
}

/**
 * Après chaque image : position du mineur, direction tenue et vies. Un point est retenu quand la direction change (le
 * coin du chemin : pendant une image, la direction ne change pas, même si le mineur avance de plusieurs cases sur un
 * appareil lent). Une vie perdue (retour au départ du tracé) ou un `saut` signalé par le jeu devient un point « saut »
 * [x, y, 1, vies] que les autres franchissent d'un coup en effaçant son tracé ; une vie gagnée, un point
 * [x, y, 0, vies]. Les vies suivent ainsi l'ordre du chemin.
 */
export function noter(em, curseur, direction, vies = null, saut = false) {
    const p = [curseur.x, curseur.y];
    const avant = em.position;
    const connues = vies !== null && em.vies !== null;
    if (avant && (saut || (connues && vies < em.vies))) {
        em.points.push(vies === null ? [p[0], p[1], 1] : [p[0], p[1], 1, vies]);
    } else {
        if (avant && (direction ?? null) !== em.direction) ajouter(em.points, avant);
        if (connues && vies !== em.vies) em.points.push([p[0], p[1], 0, vies]);
    }
    em.position = p;
    em.direction = direction ?? null;
    em.vies = vies;
}

function ajouter(points, [x, y]) {
    const dernier = points[points.length - 1];
    if (!dernier || dernier[0] !== x || dernier[1] !== y || dernier.length > 2) points.push([x, y]);
}

/**
 * Données du prochain signal, ou null : pas encore l'heure (au plus un par intervalle), ou rien de nouveau (mineur
 * immobile). `n` numérote les signaux (les anciens, rejoués après une coupure, sont ignorés).
 */
export function aEnvoyer(em, maintenant, extra = {}, { forcer = false } = {}) {
    if ((!forcer && maintenant - em.dernierEnvoi < em.intervalle) || !em.position) return null;
    const points = em.points;
    const envoye = em.envoye;
    if (!envoye || envoye[0] !== em.position[0] || envoye[1] !== em.position[1]) ajouter(points, em.position);
    if (!points.length && !Object.keys(extra).length) return null;
    em.points = [];
    em.envoye = [...em.position];
    em.dernierEnvoi = maintenant;
    em.n += 1;
    return { n: em.n, p: points, ...extra };
}

// --- Réception : un mineur distant suit le chemin reçu -------------------------------------------------------------

export function creerSuiveur() {
    return { chemin: [], n: 0, immobile: 0, position: null, vies: null };
}

const entier = (v) => Number.isInteger(v) && v >= 0 && v < 1000;

/**
 * Signal d'un autre joueur ; false s'il est ancien ou invalide. Des signaux manqués (arrivée en cours de manche,
 * coupure) : le premier point devient un saut, le mineur n'invente pas de tracé jusqu'à lui.
 */
export function recevoir(s, donnees) {
    if (!donnees || !Number.isInteger(donnees.n) || donnees.n <= s.n || !Array.isArray(donnees.p)) return false;
    const manque = donnees.n > s.n + 1;
    s.n = donnees.n;
    const debut = s.chemin.length;
    for (const p of donnees.p) {
        if (!Array.isArray(p) || !entier(p[0]) || !entier(p[1])) continue;
        const vies = Number.isInteger(p[3]) && p[3] >= 0 && p[3] <= 9 ? p[3] : null;
        s.chemin.push(vies !== null ? [p[0], p[1], p[2] ? 1 : 0, vies] : (p[2] ? [p[0], p[1], 1] : [p[0], p[1]]));
    }
    if (manque && s.chemin.length > debut) s.chemin[debut][2] = 1;
    return true;
}

/**
 * Ce que le moteur doit faire du mineur distant à cette image : `{ saut }` (le replacer d'un coup), ou
 * `{ direction, rattrapage }` (direction à tenir vers le prochain point, vitesse multipliée s'il est en retard).
 * Bloqué plus de BLOCAGE_MAX secondes (grilles un peu différentes), il est replacé sur son prochain point.
 * `s.vies` : vies annoncées par son appareil, à jour des points franchis.
 */
export function suivre(s, curseur, dt = 0) {
    while (s.chemin.length && !s.chemin[0][2] && s.chemin[0][0] === curseur.x && s.chemin[0][1] === curseur.y) {
        const [, , , vies] = s.chemin.shift();
        if (vies !== undefined) s.vies = vies;
    }
    if (!s.chemin.length) {
        s.immobile = 0;
        s.position = null;
        return { direction: null, rattrapage: 1 };
    }
    const [x, y, saut, vies] = s.chemin[0];
    const bouge = !s.position || s.position[0] !== curseur.x || s.position[1] !== curseur.y;
    s.position = [curseur.x, curseur.y];
    s.immobile = bouge ? 0 : s.immobile + dt;
    if (saut || s.immobile > BLOCAGE_MAX) {
        s.chemin.shift();
        s.immobile = 0;
        s.position = null;
        if (vies !== undefined) s.vies = vies;
        return { saut: { x, y }, bloque: !saut };
    }
    const dx = x - curseur.x;
    const dy = y - curseur.y;
    const direction = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'droite' : 'gauche') : (dy > 0 ? 'bas' : 'haut');
    return { direction, rattrapage: rattrapage(retard(s, curseur)) };
}

/** Cases qui séparent le mineur distant du dernier point reçu. */
export function retard(s, curseur) {
    let total = 0;
    let [px, py] = [curseur.x, curseur.y];
    for (const [x, y, saut] of s.chemin) {
        if (!saut) total += Math.abs(x - px) + Math.abs(y - py);
        [px, py] = [x, y];
    }
    return total;
}

/** Retard en cases → vitesse multipliée : 1 jusqu'à RETARD_NORMAL, puis jusqu'à RATTRAPAGE_MAX. */
export function rattrapage(cases) {
    return Math.min(RATTRAPAGE_MAX, Math.max(1, cases / RETARD_NORMAL));
}

// --- Ennemis simulés par l'hôte ------------------------------------------------------------------------------------

const dixieme = (v) => Math.round(v * 10);

/** État des ennemis, des objets et du gel, compact (< 512 octets avec les signaux, au total). */
export function etatDesEnnemis(etat) {
    return {
        r: etat.rodeurs.map((r) => [dixieme(r.x), dixieme(r.y), Math.round(r.angle * 100)]),
        g: etat.gardiens.map((g) => [g.x, g.y, g.dx, g.dy]),
        o: etat.objets.map((o) => [OBJETS.indexOf(o.type), o.x, o.y, dixieme(o.restant)]),
        z: dixieme(etat.effets.gel),
    };
}

/**
 * État reçu de l'hôte : rôdeurs, gardiens, objets et gel remplacés, puis avancés de son âge (`age` en secondes, temps
 * passé depuis l'envoi, borné à 0,5 s) pour rester à l'heure de l'hôte.
 */
export function appliquerEnnemis(etat, e, age = 0) {
    if (!e || !Array.isArray(e.r) || !Array.isArray(e.g)) return false;
    etat.rodeurs = e.r.filter(valide(3)).map(([x, y, a]) => ({ x: x / 10, y: y / 10, angle: a / 100 }));
    etat.gardiens = e.g.filter(valide(4)).map(([x, y, dx, dy]) => ({ x, y, dx, dy, avance: 0 }));
    if (Array.isArray(e.o)) {
        etat.objets = e.o.filter(valide(4)).filter(([t]) => OBJETS[t])
            .map(([t, x, y, restant]) => ({ type: OBJETS[t], x, y, restant: restant / 10 }));
    }
    if (Number.isFinite(e.z)) etat.effets.gel = Math.max(0, e.z / 10);
    const d = Math.min(0.5, Math.max(0, age));
    if (d > 0 && !etat.effets.gel) avancerEnnemis(etat, d);
    return true;
}

const valide = (n) => (v) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);

/**
 * Fin de manche annoncée par l'hôte : on la termine ici quand les chemins reçus sont joués (sa dernière capture
 * comprise, dont le signal peut arriver un peu après l'annonce : `attente` ms au moins), au plus tard après `delai` ms.
 */
export function finPrete(suiveurs, depuis, maintenant, { attente = 300, delai = 1500 } = {}) {
    const ecoule = maintenant - depuis;
    return ecoule >= delai || (ecoule >= attente && suiveurs.every((s) => !s || s.chemin.length === 0));
}

/** L'appareil devient (ou cesse d'être) l'hôte : il simule les ennemis à partir de ce qu'il a (dernier état reçu). */
export function devenirHote(etat, hote) {
    etat.suivi = !hote;
}

// --- Horloge commune -----------------------------------------------------------------------------------------------

/** Secondes restantes d'une manche de `duree` secondes partie à `debut` (ms, heure du serveur) ; null sans limite. */
export function tempsRestant(duree, debut, maintenant) {
    if (!(duree > 0)) return null;
    return Math.max(0, duree - Math.max(0, maintenant - debut) / 1000);
}

/** Graine commune d'une manche : la même sur tous les appareils (code du groupe, numéro de manche). */
export function graineCommune(groupe, numero) {
    let h = 2166136261;
    for (const c of `${groupe}:${numero}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
}
