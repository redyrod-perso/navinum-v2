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
 * - **Annonces** (partie 2) : chaque appareil est seul juge de son mineur. Il annonce sa mèche de contact (`c`), ses
 *   captures avec les rôdeurs qu'il a vus (`k` : la zone gagnée est la même partout), ses totaux (`s` : surface,
 *   score, points de la manche, qui font foi en fin de manche, `fusionnerTotaux`) ; un contact vu ici sur un autre
 *   mineur devient une demande (`t`) que son appareil vérifie. Un joueur revenu en cours de manche reçoit de l'hôte
 *   un instantané de la grille et des totaux (`instantane`, `appliquerInstantane`).
 */
import {
    BONUS, JOUEURS_MAX, PIEGES, annoncerCapture, annoncerContact, avancerEnnemis, recalerCurseur, toucherParSignal,
} from './moteur.js';
import { CAPTURE, VOILE } from './grille.js';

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
/** Points du chemin par signal, au plus (512 octets avec les annonces) : au-delà, la suite part dans le suivant (#609). */
export const POINTS_MAX = 16;

const OBJETS = [...BONUS, ...PIEGES];

// --- Émission ------------------------------------------------------------------------------------------------------

/**
 * @param {number} intervalle - ms entre deux signaux (`x-navinum.signaux.intervalle`, 250 par défaut)
 * @param {number} premier - numéro avant le premier signal : en réseau, le temps écoulé depuis le départ de la manche
 *        (en dixièmes de seconde, `numeroDeDepart`), pour qu'un appareil rechargé reparte au-dessus de ses anciens signaux
 */
export function creerEmetteur(intervalle = 250, premier = 0) {
    return { intervalle, dernierEnvoi: -Infinity, points: [], position: null, direction: null, vies: null, envoye: null, n: premier };
}

/** Premier numéro des signaux d'une manche partie à `debut` : croît avec le temps plus vite que les signaux (≤ 10/s). */
export function numeroDeDepart(debut, maintenant) {
    return Math.max(0, Math.floor((maintenant - debut) / 100));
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
 * immobile). `n` numérote les signaux (les anciens, rejoués après une coupure, sont ignorés). `enCours` : le serveur n'a
 * pas encore répondu au précédent (réseau lent, #609) ; rien ne part et les points s'accumulent, car la librairie
 * remplacerait un signal qui attend et son chemin serait perdu. La fin de manche (`f`) part avec le dernier point.
 */
export function aEnvoyer(em, maintenant, extra = {}, { forcer = false, enCours = false } = {}) {
    if (enCours) return null;
    if ((!forcer && maintenant - em.dernierEnvoi < em.intervalle) || !em.position) return null;
    const points = em.points;
    const envoye = em.envoye;
    if (!envoye || envoye[0] !== em.position[0] || envoye[1] !== em.position[1]) ajouter(points, em.position);
    if (!points.length && !Object.keys(extra).length) return null;
    em.points = points.splice(POINTS_MAX);
    em.envoye = [...em.position];
    em.dernierEnvoi = maintenant;
    em.n += 1;
    const donnees = { n: em.n, p: points, ...extra };
    if (em.points.length) delete donnees.f;
    return donnees;
}

// --- Réception : un mineur distant suit le chemin reçu -------------------------------------------------------------

/** @param {{rejoint?: boolean}} options - `rejoint` : cet appareil arrive en cours de manche (le premier point est un saut) */
export function creerSuiveur({ rejoint = false } = {}) {
    return { chemin: [], n: 0, immobile: 0, position: null, vies: null, recu: !rejoint };
}

const entier = (v) => Number.isInteger(v) && v >= 0 && v < 1000;

/**
 * Signal d'un autre joueur ; false s'il est ancien ou invalide. Des signaux manqués (arrivée en cours de manche,
 * coupure) : le premier point devient un saut, le mineur n'invente pas de tracé jusqu'à lui.
 */
export function recevoir(s, donnees) {
    if (!donnees || !Number.isInteger(donnees.n) || donnees.n <= s.n || !Array.isArray(donnees.p)) return false;
    // Premier signal de la manche : rien de manqué (son numéro part du temps écoulé, `numeroDeDepart`), sauf pour un
    // appareil arrivé en cours de manche ; ensuite, un numéro qui saute = des signaux manqués (coupure, rechargement)
    const manque = !s.recu || (s.n > 0 && donnees.n > s.n + 1);
    s.recu = true;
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

/**
 * Cet appareil est-il l'hôte des ennemis ? L'arbitre de la librairie (`partie.arbitre()`) : une page en veille le cède
 * au suivant et ne le reprend qu'après avoir relu l'état (#441). Pas pendant un moment cédé à un hôte de rang inférieur
 * (`cede`, heure `performance.now()`), ni avant d'avoir reçu l'instantané d'une manche rejointe en cours.
 */
export function estHote(partie, { cede = 0, instantane = null, maintenant = 0 } = {}) {
    return partie.arbitre() === partie.etat().moi && !(maintenant < cede) && !instantane;
}

/**
 * Que faire de l'état des ennemis reçu du joueur de rang `rang` (cet appareil : `moi`) ? Pas l'hôte : `appliquer`.
 * Hôte : `ceder` à un rang inférieur (deux hôtes un instant) ; ignorer un rang supérieur, sauf juste après être redevenu
 * l'hôte (`depuisReprise` < `fenetre` ms, retour de veille, #441) : l'état de celui qui l'a remplacé, rejoué par le hub
 * à la reconnexion, est plus récent que le sien.
 * @returns {'appliquer'|'ceder'|'ignorer'}
 */
export function ennemisRecus({ hote, rang, moi, depuisReprise = Infinity, fenetre = 0 }) {
    if (!hote) return 'appliquer';
    if (rang < moi) return 'ceder';
    return depuisReprise < fenetre ? 'appliquer' : 'ignorer';
}

/**
 * Annonce de la fin de la manche `numero` (cause) et du départ de la suivante (`debutSuivante`, null après la dernière),
 * à écrire par `etatPartage.modifier()` : une fin déjà annoncée (par un autre hôte, pendant la veille de celui-ci, #441)
 * laisse l'état inchangé, la manche suivante n'est jamais annoncée deux fois.
 */
export function ecrireFinDeManche(p, numero, cause, debutSuivante) {
    const etat = p && typeof p === 'object' ? p : {};
    if (etat.fins?.[numero]) return etat;
    return {
        ...etat,
        fins: { ...etat.fins, [numero]: cause },
        manches: debutSuivante === null ? etat.manches ?? {} : { ...etat.manches, [numero + 1]: debutSuivante },
    };
}

/**
 * « Commencer maintenant » sur l'attente de la manche suivante (#541) : proposé à l'hôte de la partie (le leader) ou
 * au joueur seul, quand le départ est connu et à plus d'une seconde de son chargement (`DECOMPTE` avant le départ).
 * @param {{ leader: boolean, seul: boolean, debut: number|undefined, maintenant: number }} p
 */
export function peutCommencerMaintenant({ leader, seul, debut, maintenant }) {
    return Boolean(leader || seul) && Number.isFinite(debut) && debut - DECOMPTE - maintenant > 1000;
}

/**
 * Départ avancé de la manche `numero` (#541), à écrire par `etatPartage.modifier()` : le départ ne fait qu'avancer
 * (jamais reculé, jamais posé s'il n'a pas encore été annoncé par l'hôte). À plusieurs, `debut` garde le décompte du
 * plateau (`maintenant + DECOMPTE`) pour que tous partent ensemble.
 */
export function avancerManche(p, numero, debut) {
    const etat = p && typeof p === 'object' ? p : {};
    const actuel = etat.manches?.[numero];
    if (!Number.isFinite(debut) || !Number.isFinite(actuel) || actuel <= debut) return etat;
    return { ...etat, manches: { ...etat.manches, [numero]: debut } };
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

// --- Attente garantie des annonces de l'hôte (#428) -------------------------------------------------------------

/**
 * Attend une annonce de l'hôte dans l'état partagé (départ d'une manche, fin) par `partie.attendre()` de la librairie :
 * tant qu'elle manque (publication perdue pendant la veille du téléphone, flux muet), l'état partagé est relu à
 * intervalle croissant. Une seule attente par `nom` dans `attentes` (Map nom → AbortController) ; `recue(valeur)` est
 * appelée avec la valeur rendue par `condition`, jamais si l'attente est abandonnée.
 * @returns {boolean} false si cette attente est déjà en cours (ou sans `partie.attendre`)
 */
export function attendreAnnonce(partie, attentes, nom, condition, recue) {
    if (attentes.has(nom) || typeof partie?.attendre !== 'function') return false;
    const controle = new AbortController();
    attentes.set(nom, controle);
    partie.attendre(condition, { nom, signal: controle.signal }).catch(() => null).then((valeur) => {
        if (attentes.get(nom) === controle) attentes.delete(nom);
        if (valeur !== null && valeur !== undefined && !controle.signal.aborted) recue(valeur);
    });
    return true;
}

/** Abandonne les attentes en cours (toutes, ou celles dont le nom n'est pas gardé par `garder(nom)`). */
export function abandonnerAttentes(attentes, garder = () => false) {
    for (const [nom, controle] of [...attentes]) {
        if (garder(nom)) continue;
        controle.abort();
        attentes.delete(nom);
    }
}

/** Condition d'attente : heure de départ de la manche `numero` annoncée dans l'état partagé (`manches`). */
export function annonceDeManche(numero) {
    return (_etat, partage) => (Number.isFinite(partage?.manches?.[numero]) ? partage.manches[numero] : null);
}

/** Condition d'attente : cause de la fin de la manche `numero` annoncée par l'hôte (`fins`). */
export function annonceDeFin(numero) {
    return (_etat, partage) => partage?.fins?.[numero] || null;
}

// --- Annonces : contacts, captures, totaux ------------------------------------------------------------------------

/** Annonces en attente du prochain signal de ce joueur. */
export function creerAnnonces() {
    return { touches: new Map(), captures: [] };
}

/**
 * Événements du moteur sur cet appareil : ce qu'il faut annoncer pour son mineur (`moi`) — ses captures avec les
 * rôdeurs vus, ses demandes de contact sur un mineur distant (avec le début du tracé touché).
 */
export function noterEvenements(annonces, evenements, moi) {
    for (const e of evenements) {
        if (e.type === 'capture' && e.joueur === moi && Array.isArray(e.rodeurs)) annonces.captures.push([e.x, e.y, e.rodeurs]);
        if (e.type === 'toucher-distant' && e.par === moi) annonces.touches.set(e.joueur, [e.joueur, e.depart.x, e.depart.y]);
    }
}

/**
 * Champs du prochain signal (`aEnvoyer(…, extra)`) : `c` mèche de contact de son mineur ([par, position × 10]), `t`
 * demandes de contact, `k` captures ([x, y, rôdeurs]). Une mèche allumée fait partir un signal à chaque intervalle.
 */
export function champsAnnonces(annonces, j) {
    const champs = {};
    if (j.contact) champs.c = [j.contact.par, Math.round(j.contact.position * 10)];
    if (annonces.touches.size) champs.t = [...annonces.touches.values()];
    if (annonces.captures.length) champs.k = annonces.captures.slice(0, 3);
    return champs;
}

/** Signal parti : ses annonces aussi (les captures au-delà de trois attendent le suivant). */
export function annoncesEnvoyees(annonces, donnees) {
    if (donnees.t) annonces.touches.clear();
    if (donnees.k) annonces.captures.splice(0, donnees.k.length);
}

/**
 * Signal du mineur `rang` reçu par l'appareil dont le mineur est `moi` : son chemin, ses captures et sa mèche, ses
 * totaux, et ses demandes de contact sur notre mineur (vérifiées ici). Rend les événements du moteur (`contact`).
 * @param {{suiveur: object, totaux: object}} reseau - suiveur de ce mineur et totaux reçus de tous
 */
export function appliquerSignal(etat, moi, rang, donnees, { suiveur, totaux }) {
    const evenements = [];
    const j = etat.joueurs[rang];
    if (!j || !donnees) return evenements;
    if (!etat.fini) {
        if (!recevoir(suiveur, donnees)) return evenements;
        for (const k of Array.isArray(donnees.k) ? donnees.k : []) {
            if (Array.isArray(k) && Number.isInteger(k[0]) && Number.isInteger(k[1])) annoncerCapture(j, k[0], k[1], k[2]);
        }
        annoncerContact(j, donnees.c);
        for (const t of Array.isArray(donnees.t) ? donnees.t : []) {
            if (Array.isArray(t) && t[0] === moi) evenements.push(...toucherParSignal(etat, etat.joueurs[moi], j, { x: t[1], y: t[2] }));
        }
    }
    fusionnerTotaux(totaux, rang, donnees.n, donnees.s, donnees.f === 1);
    if (etat.fini) appliquerTotaux(etat, totaux);
    return evenements;
}

/** Tous les joueurs encore là ont envoyé leur dernier signal de la manche (totaux définitifs) ? */
export function totauxComplets(etat, totaux) {
    return etat.joueurs.every((j) => !j.distant || j.parti || totaux[j.rang]?.fin);
}

// --- Totaux et instantané pour un joueur revenu ----------------------------------------------------------------------

/**
 * Totaux annoncés par chaque appareil pour son mineur (`s` : [surface, score, points de la manche], avec le numéro `n`
 * du signal) : le plus récent l'emporte, quel que soit l'ordre d'arrivée. `fin` : son dernier signal de la manche.
 */
export function fusionnerTotaux(totaux, rang, n, s, fin = false) {
    if (!Array.isArray(s) || s.length < 3 || !s.every(Number.isFinite) || !Number.isInteger(n)) return false;
    const avant = totaux[rang];
    if (avant && avant.n > n) return false;
    totaux[rang] = { n, surface: s[0], score: s[1], points: s[2], fin: Boolean(fin || (avant?.fin && avant.n === n)) };
    return true;
}

/** Totaux reçus appliqués aux mineurs distants (fin de manche) : même classement sur tous les appareils. */
export function appliquerTotaux(etat, totaux) {
    for (const j of etat.joueurs) {
        const t = totaux[j.rang];
        if (!t || !j.distant) continue;
        j.surface = t.surface;
        j.score = t.score;
        j.scoreDepart = t.score - t.points;
    }
}

/** Totaux à annoncer pour son mineur. */
export function totauxDe(j) {
    return [j.surface, j.score, j.score - j.scoreDepart];
}

/**
 * Taille maximale (caractères de JSON) d'un instantané écrit dans l'état partagé, que le serveur limite à 16 384
 * octets (#394) : au pire cas (grille en damier, 6 joueurs, ennemis et objets), l'instantané fait 8 500 caractères.
 */
export const TAILLE_INSTANTANE_MAX = 12000;

/** Bits par case dans la grille compacte : voile (0) ou propriétaire + 1 (1 à 6). */
const BITS = 3;

/** Valeurs de la grille → base64 de BITS bits par case (16 000 cases : 6 000 octets, 8 000 caractères). */
function enBase64(valeurs) {
    const octets = new Uint8Array(Math.ceil((valeurs.length * BITS) / 8));
    let bit = 0;
    for (const v of valeurs) {
        for (let k = 0; k < BITS; k += 1, bit += 1) if ((v >> k) & 1) octets[bit >> 3] |= 1 << (bit & 7);
    }
    let texte = '';
    for (const o of octets) texte += String.fromCharCode(o);
    return btoa(texte);
}

/** Base64 reçu → valeurs des `n` cases, ou null (taille ou valeur hors des bornes : autre grille, donnée abîmée). */
function depuisBase64(b, n) {
    let texte;
    try {
        texte = atob(b);
    } catch {
        return null;
    }
    if (texte.length !== Math.ceil((n * BITS) / 8)) return null;
    const valeurs = new Uint8Array(n);
    let bit = 0;
    for (let i = 0; i < n; i += 1) {
        let v = 0;
        for (let k = 0; k < BITS; k += 1, bit += 1) v |= ((texte.charCodeAt(bit >> 3) >> (bit & 7)) & 1) << k;
        if (v > JOUEURS_MAX) return null;
        valeurs[i] = v;
    }
    return valeurs;
}

/** Plages reçues ([valeur, longueur…]) → valeurs des `n` cases, ou null si elles ne couvrent pas la grille. */
function depuisPlages(g, n) {
    let total = 0;
    for (let k = 1; k < g.length; k += 2) total += g[k];
    if (total !== n) return null;
    const valeurs = new Uint8Array(n);
    let i = 0;
    for (let k = 0; k < g.length; k += 2) {
        const v = g[k];
        if (!Number.isInteger(v) || v < 0 || v > JOUEURS_MAX || !Number.isInteger(g[k + 1]) || g[k + 1] < 0) return null;
        valeurs.fill(v, i, i + g[k + 1]);
        i += g[k + 1];
    }
    return valeurs;
}

/**
 * Instantané de la grille (cases dévoilées et à qui) : valeur = 0 pour le voile (et les tracés en cours, effacés),
 * propriétaire + 1 pour une case dévoilée. Codée de la façon la plus courte (#394) : en plages `g` ([valeur, longueur,
 * valeur, longueur…], quelques Ko pour de grandes zones), ou `b`, 3 bits par case en base64 (taille fixe : 8 000
 * caractères pour la grille du jeu, même en damier). Il passe par l'état partagé (`TAILLE_INSTANTANE_MAX`).
 * `joueurs` : [surface, score, points, vies] de chacun.
 */
export function instantane(etat, totaux = {}) {
    const { cases, proprietaires } = etat.grille;
    const valeurs = Array.from(cases, (c, i) => (c === CAPTURE ? proprietaires[i] + 1 : 0));
    const g = [];
    let v = -1;
    for (const w of valeurs) {
        if (w === v) g[g.length - 1] += 1;
        else g.push(w, 1);
        v = w;
    }
    const b = enBase64(valeurs);
    const grille = JSON.stringify(g).length <= b.length + 2 ? { g } : { b };
    const joueurs = etat.joueurs.map((j) => {
        const t = j.distant ? totaux[j.rang] : null;
        return t ? [t.surface, t.score, t.points, j.vies] : [...totauxDe(j), j.vies];
    });
    return { ...grille, j: joueurs };
}

/**
 * Instantané à écrire dans l'état partagé (#394) : la photo, ou, si elle dépasse `TAILLE_INSTANTANE_MAX` malgré la
 * grille compacte, seulement `{ m, t, trop: 1 }` : le joueur revenu attendra la manche suivante.
 */
export function instantaneAEcrire(photo) {
    return JSON.stringify(photo).length > TAILLE_INSTANTANE_MAX ? { m: photo.m, t: photo.t, trop: 1 } : photo;
}

/**
 * Que faire d'un instantané lu dans l'état partagé, pour un appareil qui l'attend (`attente` : { apres, manche }, ou
 * null) pendant la manche `numero` : 'ignorer' (pas attendu, autre manche, plus ancien que la demande, déjà en attente
 * de la manche suivante), 'manche-suivante' (trop gros, #394) ou 'appliquer'.
 */
export function lireInstantane(photo, attente, numero) {
    if (!attente || attente.manche || !photo || typeof photo !== 'object' || photo.m !== numero || !(photo.t >= attente.apres)) return 'ignorer';
    return photo.trop ? 'manche-suivante' : 'appliquer';
}

/**
 * Instantané appliqué (joueur revenu en cours de manche) : grille, tracés effacés, totaux et vies ; chaque mineur
 * reprend au bord le plus proche. Rend false s'il ne correspond pas à la grille.
 */
export function appliquerInstantane(etat, { g, b, j: joueurs } = {}) {
    const { grille } = etat;
    const n = grille.cases.length;
    const valeurs = typeof b === 'string' ? depuisBase64(b, n) : Array.isArray(g) ? depuisPlages(g, n) : null;
    if (!valeurs) return false;
    for (let i = 0; i < n; i += 1) {
        grille.cases[i] = valeurs[i] > 0 ? CAPTURE : VOILE;
        grille.proprietaires[i] = Math.max(0, valeurs[i] - 1);
        grille.traces[i] = 0;
    }
    const bords = 2 * (grille.largeur + grille.hauteur) - 4;
    grille.captures = grille.cases.reduce((n, c) => n + (c === CAPTURE ? 1 : 0), 0) - bords;
    etat.joueurs.forEach((mineur, rang) => {
        Object.assign(mineur, { trace: [], depart: null, meche: null, contact: null, traqueur: null, avance: 0 });
        const t = joueurs?.[rang];
        if (Array.isArray(t) && t.length >= 4 && t.every(Number.isFinite)) {
            Object.assign(mineur, { surface: t[0], score: t[1], scoreDepart: t[1] - t[2], vies: t[3], elimine: t[3] <= 0 });
        }
        recalerCurseur(etat, mineur);
    });
    return true;
}

/** Graine commune d'une manche : la même sur tous les appareils (code du groupe, numéro de manche). */
export function graineCommune(groupe, numero) {
    let h = 2166136261;
    for (const c of `${groupe}:${numero}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
}
