/*
 * Ferry-boat d'une grande scène (#492, partie 2), sans DOM ni moteur 3D (testé par `npm test`). Le plan décrit
 * `ferry` : { nom, passeur, histoire, duree (s), embarcaderes: [A, B] } ; chaque embarcadère a un `id`, un `nom`
 * (« Place aux Huiles »), le passeur { x, z, angle } (sur le quai, point d'action « Monter à bord »), le bateau
 * { x, z } (à quai, dans l'eau) et l'arrivée { x, z, angle } (où l'on pose le pied en descendant). La traversée va
 * en ligne droite du bateau d'un embarcadère à celui de l'autre ; on monte à bord près d'un passeur, on descend en
 * face. Repère du jeu : voir deplacement.js.
 */
import { distance } from './proximite.js';
import { quartierDe } from './quartiers.js';
import { RienAEcrire } from './equipe.js';

/** Durée de la traversée (s) si le plan ne la donne pas. */
export const DUREE_TRAVERSEE = 30;
/** Bornes de la durée lue dans le plan (s). */
export const DUREE_MIN = 5;
export const DUREE_MAX = 120;
/** Hauteur du repère d'un passeur : celle d'un PNJ (PNJ.repere de voyage.js). */
export const HAUTEUR_REPERE = 2.4;
/** Part de la traversée (au début et à la fin) pendant laquelle le bateau accélère ou ralentit. */
export const PART_MANOEUVRE = 0.15;

const point = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.z);
const texte = (t) => typeof t === 'string' && t.trim() !== '';

/** Ferry-boat du plan, relu (deux embarcadères complets, ids distincts), ou null (pas de ferry, ou plan abîmé). */
export function lireFerry(plan) {
    const f = plan?.ferry;
    if (!f || !Array.isArray(f.embarcaderes) || f.embarcaderes.length !== 2) return null;
    const embarcaderes = f.embarcaderes.map((e) => (texte(e?.id) && texte(e.nom) && point(e.passeur) && point(e.bateau)
        && point(e.arrivee) ? {
            id: e.id,
            nom: e.nom,
            passeur: { x: e.passeur.x, z: e.passeur.z, angle: Number.isFinite(e.passeur.angle) ? e.passeur.angle : 0 },
            bateau: { x: e.bateau.x, z: e.bateau.z },
            arrivee: { x: e.arrivee.x, z: e.arrivee.z, angle: Number.isFinite(e.arrivee.angle) ? e.arrivee.angle : 0 },
        } : null));
    if (embarcaderes.includes(null) || embarcaderes[0].id === embarcaderes[1].id) return null;
    const duree = Number.isFinite(f.duree) ? Math.min(DUREE_MAX, Math.max(DUREE_MIN, f.duree)) : DUREE_TRAVERSEE;
    return {
        nom: texte(f.nom) ? f.nom : 'Le ferry-boat',
        passeur: texte(f.passeur) ? f.passeur : 'Le passeur',
        histoire: texte(f.histoire) ? f.histoire : '',
        duree,
        embarcaderes,
    };
}

/** L'autre embarcadère que celui d'identifiant `id`. */
export const enFace = (ferry, id) => ferry.embarcaderes.find((e) => e.id !== id);

/**
 * Points d'intérêt du ferry : un par embarcadère, de type « ferry », au passeur (`id` : « ferry-<embarcadère> »,
 * `vers` : l'embarcadère d'en face), un obstacle comme un PNJ (obstaclesDesPoints() de voyage.js).
 */
export function pointsDuFerry(ferry) {
    if (!ferry) return [];
    return ferry.embarcaderes.map((e) => ({
        id: `ferry-${e.id}`,
        type: 'ferry',
        libelle: `${ferry.passeur} du ${ferry.nom.replace(/^le /i, '')}`,
        embarcadere: e.id,
        vers: enFace(ferry, e.id).id,
        x: e.passeur.x,
        z: e.passeur.z,
        angle: e.passeur.angle,
        hauteur: HAUTEUR_REPERE,
    }));
}

/**
 * Peut-on traverser depuis l'embarcadère `depuis` ? Non si l'un des deux quais est dans un quartier fermé (#488) :
 * { permis, ferme } (ferme : le quartier fermé, comme quartiersFermes() le rend, ou null).
 */
export function traverseePermise(ferry, depuis, { quartiers = [], fermes = [] } = {}) {
    if (!quartiers.length) return { permis: true, ferme: null };
    const a = ferry.embarcaderes.find((e) => e.id === depuis);
    if (!a) return { permis: false, ferme: null };
    const b = enFace(ferry, depuis);
    for (const e of [b, a]) {
        const ferme = fermes.find((f) => f.id === quartierDe(quartiers, e.arrivee));
        if (ferme) return { permis: false, ferme };
    }
    return { permis: true, ferme: null };
}

/**
 * Traversée depuis l'embarcadère `depuis` : { depart, arrivee (embarcadères), de, a (positions du bateau), longueur (m),
 * duree (s), angle (cap du bateau) }.
 */
export function traversee(ferry, depuis) {
    const depart = ferry.embarcaderes.find((e) => e.id === depuis);
    const arrivee = enFace(ferry, depuis);
    return {
        depart,
        arrivee,
        de: depart.bateau,
        a: arrivee.bateau,
        longueur: distance(depart.bateau, arrivee.bateau),
        duree: ferry.duree,
        angle: Math.atan2(arrivee.bateau.x - depart.bateau.x, arrivee.bateau.z - depart.bateau.z),
    };
}

/**
 * Avancement du bateau (0 à 1) à la fraction de temps `t` (0 à 1) : il démarre et accoste en douceur (vitesse nulle
 * aux deux bouts), à vitesse constante entre les deux manœuvres.
 */
export function avancement(t, manoeuvre = PART_MANOEUVRE) {
    const u = Math.min(1, Math.max(0, t));
    const m = manoeuvre;
    // Vitesse : rampe sur [0, m], plateau, rampe sur [1 - m, 1] ; aire totale normalisée à 1
    const aire = 1 - m;
    if (u < m) return (u * u) / (2 * m) / aire;
    if (u > 1 - m) return 1 - ((1 - u) * (1 - u)) / (2 * m) / aire;
    return (u - m / 2) / aire;
}

/** Position { x, z, angle } du bateau `secondes` après le départ de la traversée `tr`, et `fini`. */
export function positionBateau(tr, secondes) {
    const t = tr.duree > 0 ? secondes / tr.duree : 1;
    const k = avancement(t);
    return {
        x: tr.de.x + (tr.a.x - tr.de.x) * k,
        z: tr.de.z + (tr.a.z - tr.de.z) * k,
        angle: tr.angle,
        fini: t >= 1,
    };
}

/** Secondes restantes de la traversée (entier, au moins 0). */
export const resteTraversee = (tr, secondes) => Math.max(0, Math.ceil(tr.duree - secondes));

/**
 * Place à bord (décalage { x, z } du centre du bateau, dans le repère du bateau tourné de `angle`) → position dans le
 * monde : le joueur au milieu, le compagnon à côté.
 */
export function aBord(bateau, { cote = 0, avant = 0 } = {}) {
    const s = Math.sin(bateau.angle);
    const c = Math.cos(bateau.angle);
    return { x: bateau.x + s * avant + c * cote, z: bateau.z + c * avant - s * cote };
}

/**
 * Tendelet (toit en toile) du ferry-boat dans le repère du bateau (#521) : demi-largeur, avant et arrière (m, vers
 * +z), bas et haut (m). construireBateau() (src/scene/monde.js) en tire la toile (4,2 × 4,6 m centrée 3 m vers
 * l'avant, à 2,5 m) ; le bas de l'obstacle est un peu sous la toile pour garder la caméra au-dessous.
 */
export const TENDELET = { demiLargeur: 2.1, arriere: 0.7, avant: 5.3, bas: 2.35, haut: 2.6 };

/**
 * Obstacle de la caméra pour le tendelet du bateau en { x, z, angle } (#521) : prisme du rectangle tourné (forme
 * `polygone` de camera.js distancePrisme), avec sa boîte englobante. La caméra s'arrête dessous au lieu de passer à
 * travers la toile pendant la traversée.
 */
export function toitDuBateau(bateau, toit = TENDELET) {
    const coins = [[-1, toit.arriere], [1, toit.arriere], [1, toit.avant], [-1, toit.avant]].map(([cote, avant]) => {
        const p = aBord(bateau, { cote: cote * toit.demiLargeur, avant });
        return [p.x, p.z];
    });
    const xs = coins.map((c) => c[0]);
    const zs = coins.map((c) => c[1]);
    return {
        id: 'ferry-tendelet',
        min: [Math.min(...xs), toit.bas, Math.min(...zs)],
        max: [Math.max(...xs), toit.haut, Math.max(...zs)],
        polygone: coins,
    };
}

/**
 * Rappel des touches pendant une traversée (ordinateur) : `rappel` = { ouvert, replie, enCours } (rappel déplié ;
 * replié par la traversée ; traversée affichée à l'image précédente) ; `enCours` : une traversée est affichée (l'écran
 * est rafraîchi à chaque image). Rend le nouvel état. Au départ, un rappel déplié se replie, sinon il recouvre en
 * partie le panneau « Passer la traversée » ; à l'arrivée, il se rouvre s'il a été replié ainsi. Entre les deux, rien
 * ne change : le joueur peut le rouvrir (le panneau reste au-dessus, styles.css) ou le refermer (`replie` remis à faux).
 */
export function rappelPendantTraversee(rappel, enCours) {
    if (enCours && !rappel.enCours) return { ouvert: false, replie: rappel.ouvert, enCours: true };
    if (!enCours && rappel.enCours) return { ouvert: rappel.ouvert || rappel.replie, replie: false, enCours: false };
    return rappel;
}

/* ------------------------------------------------------------------------------------------------------------
 * Ferry-boat à plusieurs (#527) : un seul bateau pour l'équipe, décrit dans l'état partagé du voyage (`ferry`)
 * ---------------------------------------------------------------------------------------------------------- */

/** Attente à quai (s) entre le premier passager et le départ : les joueurs proches du passeur ont le temps de monter. */
export const ATTENTE_DEPART = 8;
/** Distance (m) au passeur sous laquelle un joueur resté à quai est invité à monter. */
export const PORTEE_INVITATION = 10;
/**
 * Places à bord, dans le repère du bateau (cote, avant en m) : derrière le tendelet, deux par rang. La première est
 * celle du joueur seul (au milieu, comme avant #527), le compagnon se tenant à côté (main droite).
 */
export const PLACES = Object.freeze([
    { cote: 0, avant: -3.6 }, { cote: -1.1, avant: -2.4 }, { cote: 1.1, avant: -2.4 }, { cote: -1.1, avant: -4.8 },
    { cote: 1.1, avant: -4.8 }, { cote: 0, avant: -1.2 }, { cote: -1.2, avant: -1.2 }, { cote: 1.2, avant: -1.2 },
]);
/** Passagers au plus (une place chacun). */
export const PASSAGERS_MAX = PLACES.length;

/** Place du passager de rang `index` à bord (0 : la première), bornée aux places du bateau. */
export const placeABord = (index) => PLACES[Math.min(PLACES.length - 1, Math.max(0, index | 0))];

const NOM_MAX = 60;
const estNom = (n) => typeof n === 'string' && n.length > 0 && n.length <= NOM_MAX;

/**
 * Ferry de l'équipe lu dans l'état partagé (`brut.ferry`, jamais de confiance) : { depuis (embarcadère), par (celui qui
 * l'a lancé), passagers (noms, le lanceur en tête), lance (ms : quand il a été lancé, identifie la traversée), depart et
 * fin (ms, horloge commune), destination } ; null s'il est
 * absent, abîmé, d'un autre embarcadère que ceux de `ferry`, ou d'une autre destination que `destination`.
 */
export function lireFerryCommun(brut, ferry, destination) {
    const f = brut?.ferry;
    if (!ferry || !f || typeof f !== 'object') return null;
    if (!ferry.embarcaderes.some((e) => e.id === f.depuis) || f.destination !== destination) return null;
    if (!estNom(f.par) || !Array.isArray(f.passagers) || !Number.isFinite(f.depart) || !Number.isFinite(f.fin) || f.fin < f.depart) return null;
    const passagers = [...new Set([f.par, ...f.passagers.filter(estNom)])].slice(0, PASSAGERS_MAX);
    return { depuis: f.depuis, par: f.par, passagers, lance: Number.isFinite(f.lance) ? f.lance : f.depart, depart: f.depart, fin: f.fin, destination };
}

/** Moment de la traversée commune `fc` à l'instant `maintenant` : 'quai' (on embarque), 'route', ou 'fini'. */
export function phaseFerry(fc, maintenant) {
    if (!fc || maintenant >= fc.fin) return 'fini';
    return maintenant < fc.depart ? 'quai' : 'route';
}

/**
 * Que peut faire `moi` au passeur de l'embarcadère `depuis` ? 'lancer' (pas de bateau en cours : il part dans
 * ATTENTE_DEPART s), 'rejoindre' (le bateau attend à ce quai), 'deja' (déjà à bord), 'complet', ou 'parti' (en route,
 * ou il attend en face : on patiente jusqu'à son arrivée).
 */
export function choixEmbarquement(fc, { depuis, moi, maintenant }) {
    const phase = phaseFerry(fc, maintenant);
    if (phase === 'fini') return 'lancer';
    if (fc.passagers.includes(moi)) return 'deja';
    if (phase === 'route' || fc.depuis !== depuis) return 'parti';
    return fc.passagers.length >= PASSAGERS_MAX ? 'complet' : 'rejoindre';
}

/**
 * Embarque `moi` à l'embarcadère `depuis` (état partagé `brut` → nouvel état) : lance le bateau (départ dans
 * ATTENTE_DEPART s, traversée de `ferry.duree` s) ou y prend place. Sinon (déjà à bord, complet, parti) : `RienAEcrire`.
 */
export function embarquerCommun(brut, { ferry, depuis, moi, maintenant, destination }) {
    const fc = lireFerryCommun(brut, ferry, destination);
    const choix = choixEmbarquement(fc, { depuis, moi, maintenant });
    if (choix === 'lancer') {
        const depart = maintenant + ATTENTE_DEPART * 1000;
        return { ...(brut ?? {}), ferry: { depuis, par: moi, passagers: [moi], lance: maintenant, depart, fin: depart + ferry.duree * 1000, destination } };
    }
    if (choix !== 'rejoindre') throw new RienAEcrire();
    return { ...brut, ferry: { ...fc, passagers: [...fc.passagers, moi] } };
}

/** « Partir » : le lanceur fait partir le bateau tout de suite (il attendait à quai). Sinon : `RienAEcrire`. */
export function partirCommun(brut, { ferry, moi, maintenant, destination }) {
    const fc = lireFerryCommun(brut, ferry, destination);
    if (phaseFerry(fc, maintenant) !== 'quai' || fc.par !== moi) throw new RienAEcrire();
    return { ...brut, ferry: { ...fc, depart: maintenant, fin: maintenant + (fc.fin - fc.depart) } };
}

/**
 * « Passer la traversée » à plusieurs : seul le lanceur la passe, pour tout le bateau (tous descendent en face). Sinon :
 * `RienAEcrire`.
 */
export function passerCommun(brut, { ferry, moi, maintenant, destination }) {
    const fc = lireFerryCommun(brut, ferry, destination);
    if (phaseFerry(fc, maintenant) === 'fini' || fc.par !== moi) throw new RienAEcrire();
    return { ...brut, ferry: { ...fc, depart: Math.min(fc.depart, maintenant), fin: maintenant } };
}

/**
 * Fin d'une traversée (accostage ou « Passer ») : où mettre le bateau (à quai en face) et où poser le passager (au point
 * d'arrivée de l'embarcadère d'en face, à côté selon son rang : departDuRang() d'equipe.js).
 */
export const finDeTraversee = (tr) => ({ bateau: { x: tr.a.x, z: tr.a.z }, lieu: { ...tr.arrivee.arrivee } });

/**
 * Panneau de la traversée commune pour `moi` à l'instant `maintenant` (#527), ou null (rien à montrer) :
 * { role, texte, bouton, action }. `role` : 'passager' (à bord : départ dans N s, puis en route) ou 'invite' (à quai,
 * à PORTEE_INVITATION m du passeur, le bateau attend : « Monter à bord ») ; `action` : 'partir' et 'passer' pour le
 * lanceur seul, 'monter' pour l'invité, null sinon (pas de bouton).
 */
export function vueFerry(fc, { ferry, moi, maintenant, position = null }) {
    const phase = phaseFerry(fc, maintenant);
    if (phase === 'fini') return null;
    const vers = enFace(ferry, fc.depuis);
    const reste = Math.max(0, Math.ceil(((phase === 'quai' ? fc.depart : fc.fin) - maintenant) / 1000));
    const lanceur = fc.par === moi;
    if (fc.passagers.includes(moi)) {
        if (phase === 'quai') {
            const autres = fc.passagers.length - 1;
            return {
                role: 'passager',
                texte: `Départ vers ${vers.nom} dans ${reste} s${autres ? ` · ${autres + 1} passagers` : ''}`,
                bouton: 'Partir',
                action: lanceur ? 'partir' : null,
            };
        }
        return {
            role: 'passager',
            texte: `En route vers ${vers.nom} · ${reste} s${lanceur ? '' : ` · ${fc.par} peut passer la traversée`}`,
            bouton: 'Passer la traversée',
            action: lanceur ? 'passer' : null,
        };
    }
    const quai = ferry.embarcaderes.find((e) => e.id === fc.depuis);
    if (phase === 'quai' && position && distance(position, quai.passeur) <= PORTEE_INVITATION && fc.passagers.length < PASSAGERS_MAX) {
        return { role: 'invite', texte: `${fc.par} part en ferry-boat vers ${vers.nom} dans ${reste} s`, bouton: 'Monter à bord', action: 'monter' };
    }
    return null;
}
