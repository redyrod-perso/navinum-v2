/*
 * Ligne d'une grande scène (#555), sans DOM ni moteur 3D (testé par `npm test`) : un véhicule sur rails qui dessert
 * plusieurs arrêts, le pendant à terre du ferry-boat (ferry.js : deux quais, en ligne droite). Le plan décrit
 * `vehicule` : { nom, passeur (« Le cocher »), histoire, vitesse (m/s), trace: [[x, z], …], arrets, desserte } ;
 * chaque arrêt a un `id`, un `nom`, le passeur { x, z, angle } (point d'action « Monter »), et l'arrivée { x, z, angle }
 * (où l'on pose le pied en descendant). La voiture s'arrête sur le tracé, à la hauteur du passeur.
 *
 * Véhicule conseillé (#811, vehicule-conseille.js), facultatif : `court`, son nom dans une phrase courte (« Le tramway »), et `jusqua` d'un arrêt
 * (« jusqu’aux Quinconces »).
 *
 * `traction` (#662), facultatif : TRACTIONS, « chevaux » par défaut (deux chevaux attelés devant) ou « automotrice » (la voiture
 * avance seule). Seule la voiture change : tracé, arrêts, embarquement et trajets sont les mêmes.
 *
 * `traction: "vapeur"` (#756) : un bateau à vapeur. Même ligne, sur l'eau : le tracé passe sous les ponts, `passeur` et `arrivee`
 * sont sur le quai. `dureeMax` (s), facultatif : un trajet qui durerait plus à `vitesse` est parcouru plus vite, en autant de temps
 * (la ronde sans les joueurs garde sa `vitesse`). `lou`, facultatif : ce que dit le compagnon à bord (repliqueABord()).
 *
 * `desserte` : { <niveau>: [ids d'arrêts] }, les arrêts desservis à un niveau de difficulté ; un niveau absent les
 * dessert tous. Le nombre d'arrêts est ainsi une donnée de la scène, jamais du code.
 *
 * Vie de la ville (#558), facultatif : `voyageurs`, les apparences (src/logique/voyage.js APPARENCES) des habitants assis à
 * bord, un par place (GABARITS de ferry.js : jamais celles des joueurs) ; `pause` (s) à chaque arrêt quand la voiture
 * circule sans les joueurs (ronde.js).
 *
 * lireLigne() rend la ligne sous la même forme que lireFerry() : tout le reste (embarquement, état partagé de l'équipe,
 * bulles, trajet animé) est commun, dans ferry.js.
 */
import { distance } from './proximite.js';

/** Vitesse (m/s) si le plan ne la donne pas, et bornes de celle du plan. */
export const VITESSE_LIGNE = 9;
export const VITESSE_MIN = 2;
export const VITESSE_MAX = 15;
/** Durée (s) du démarrage et de l'arrêt en douceur (moins sur un trajet très court). */
export const RAMPE = 5;
/** « jusqu’aux Quinconces » (#811) : `jusqua` d'un arrêt, sinon cette tournure, qui convient à tout nom. */
export const jusqua = (nom) => `jusqu’à l’arrêt ${nom}`;
/** Arrêt (s) de la voiture qui circule sans les joueurs (#558), si le plan ne le donne pas, et bornes. */
export const PAUSE = 14;
export const PAUSE_MIN = 5;
export const PAUSE_MAX = 60;
/** Forme de la voiture (GABARITS de ferry.js) selon la `traction` du plan (#662) ; inconnue ou absente : des chevaux. */
export const TRACTIONS = Object.freeze({ chevaux: 'voiture', automotrice: 'automotrice', vapeur: 'vapeur' });
/** Bornes de `dureeMax` (s), et accélération au plus (m/s²) d'un trajet parcouru plus vite que `vitesse`. */
export const DUREE_MAX_MIN = 30;
export const DUREE_MAX_MAX = 180;
export const ACCELERATION = 3;
/** Un arrêt plus loin que ceci (m) du tracé n'est pas sur la ligne : il est ignoré. */
export const ECART_ARRET = 12;
/** Demi-empattement (m) : la voiture prend le cap de la corde entre ses deux essieux, sans à-coup aux sommets. */
export const DEMI_EMPATTEMENT = 3;

/** Mots de l'interface pour une voiture d'arrêt en arrêt (MOTS_FERRY de ferry.js : un bateau d'un quai à l'autre). */
export const MOTS_LIGNE = Object.freeze({
    monter: 'Monter', passer: 'Passer le trajet', trajet: 'le trajet',
    vehicule: 'La voiture', complet: 'est complète', retour: 'attends son arrivée', attend: 'attend à l’arrêt',
});

/** Les mêmes pour un bateau d'arrêt en arrêt (#756). */
export const MOTS_VAPEUR = Object.freeze({
    ...MOTS_LIGNE, monter: 'Monter à bord', vehicule: 'Le bateau', complet: 'est complet', retour: 'attends son retour à quai', attend: 'attend à quai',
});

const point = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.z);
const texte = (t) => typeof t === 'string' && t.trim() !== '';
const angleDe = (p) => (Number.isFinite(p.angle) ? p.angle : 0);

/** Tracé [[x, z], …] → { points, cumuls (m depuis le début, un par point), longueur } ; null s'il est abîmé ou nul. */
export function lireTrace(trace) {
    if (!Array.isArray(trace) || !trace.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))) return null;
    const points = trace.map(([x, z]) => ({ x, z })).filter((p, i, t) => i === 0 || distance(p, t[i - 1]) > 0);
    if (points.length < 2) return null;
    const cumuls = [0];
    for (let i = 1; i < points.length; i++) cumuls.push(cumuls[i - 1] + distance(points[i - 1], points[i]));
    return { points, cumuls, longueur: cumuls.at(-1) };
}

/** Point { x, z } à `s` m du début du tracé ; avant le début ou après la fin, dans le prolongement. */
export function pointDuTrace({ points, cumuls }, s) {
    let i = 1;
    while (i < points.length - 1 && s > cumuls[i]) i += 1;
    const [a, b] = [points[i - 1], points[i]];
    const k = (s - cumuls[i - 1]) / (cumuls[i] - cumuls[i - 1]);
    return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
}

/** Voiture à `s` m du début, dans le `sens` 1 ou -1 : { x, z, angle }, au milieu de ses deux essieux. */
export function voitureSurTrace(trace, s, sens = 1) {
    const a = pointDuTrace(trace, s - DEMI_EMPATTEMENT * sens);
    const b = pointDuTrace(trace, s + DEMI_EMPATTEMENT * sens);
    return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, angle: Math.atan2(b.x - a.x, b.z - a.z) };
}

/** Projection de `p` sur le tracé : { s (m depuis le début), ecart (m) }. */
export function projeterSurTrace({ points, cumuls }, p) {
    let mieux = { s: 0, ecart: Infinity };
    for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]];
        const lg = cumuls[i] - cumuls[i - 1];
        const t = Math.min(lg, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / lg));
        const ecart = distance(p, { x: a.x + ((b.x - a.x) * t) / lg, z: a.z + ((b.z - a.z) * t) / lg });
        if (ecart < mieux.ecart) mieux = { s: cumuls[i - 1] + t, ecart };
    }
    return mieux;
}

/**
 * Ligne du plan, relue pour le `niveau` (facultatif) : la même forme que lireFerry(), avec en plus `trace`, `vitesse`
 * et, pour chaque arrêt, `s` (m depuis le début du tracé), rangés dans l'ordre du tracé. Un arrêt incomplet, en double
 * ou loin du tracé est ignoré ; null s'il en reste moins de deux.
 */
export function lireLigne(plan, { niveau = null } = {}) {
    const v = plan?.vehicule;
    const trace = lireTrace(v?.trace);
    if (!trace || !Array.isArray(v.arrets)) return null;
    const desservis = niveau !== null && v.desserte && Object.hasOwn(v.desserte, niveau) && Array.isArray(v.desserte[niveau])
        ? v.desserte[niveau] : null;
    const vus = new Set();
    const arrets = [];
    for (const a of v.arrets) {
        if (!texte(a?.id) || !texte(a.nom) || !point(a.passeur) || !point(a.arrivee) || vus.has(a.id)) continue;
        if (desservis && !desservis.includes(a.id)) continue;
        const { s, ecart } = projeterSurTrace(trace, a.passeur);
        if (ecart > ECART_ARRET) continue;
        vus.add(a.id);
        const { x, z } = voitureSurTrace(trace, s);
        arrets.push({
            id: a.id,
            nom: a.nom,
            jusqua: texte(a.jusqua) ? a.jusqua : jusqua(a.nom),
            passeur: { x: a.passeur.x, z: a.passeur.z, angle: angleDe(a.passeur) },
            bateau: { x, z },
            arrivee: { x: a.arrivee.x, z: a.arrivee.z, angle: angleDe(a.arrivee) },
            s,
        });
    }
    if (arrets.length < 2) return null;
    const forme = Object.hasOwn(TRACTIONS, v.traction) ? TRACTIONS[v.traction] : TRACTIONS.chevaux;
    return {
        forme,
        mots: forme === TRACTIONS.vapeur ? MOTS_VAPEUR : MOTS_LIGNE,
        nom: texte(v.nom) ? v.nom : 'Le tramway',
        court: texte(v.court) ? v.court : null,
        passeur: texte(v.passeur) ? v.passeur : 'Le cocher',
        apparence: texte(v.apparence) ? v.apparence : null,
        histoire: texte(v.histoire) ? v.histoire : '',
        vitesse: Number.isFinite(v.vitesse) ? Math.min(VITESSE_MAX, Math.max(VITESSE_MIN, v.vitesse)) : VITESSE_LIGNE,
        dureeMax: Number.isFinite(v.dureeMax) ? Math.min(DUREE_MAX_MAX, Math.max(DUREE_MAX_MIN, v.dureeMax)) : null,
        lou: (Array.isArray(v.lou) ? v.lou : []).map((l) => (texte(l) ? { texte: l, metres: 0 } : l))
            .filter((l) => texte(l?.texte)).map((l) => ({ texte: l.texte, metres: Number.isFinite(l.metres) ? l.metres : 0 })),
        pause: Number.isFinite(v.pause) ? Math.min(PAUSE_MAX, Math.max(PAUSE_MIN, v.pause)) : PAUSE,
        voyageurs: (Array.isArray(v.voyageurs) ? v.voyageurs : []).filter(texte),
        trace,
        embarcaderes: arrets.sort((a, b) => a.s - b.s),
    };
}

/** Allure { vitesse (m/s), rampe (s) } sur `longueur` m : celle de la ligne, ou celle qui tient dans `dureeMax`. */
function allureSur(longueur, { vitesse, dureeMax }) {
    if (!dureeMax || longueur / vitesse + RAMPE <= dureeMax) return { vitesse, rampe: RAMPE };
    // longueur / v + v / ACCELERATION = dureeMax : plus on va vite, plus le démarrage est long
    const vite = longueur / (dureeMax - RAMPE);
    if (vite <= RAMPE * ACCELERATION) return { vitesse: vite, rampe: RAMPE };
    const reste = dureeMax ** 2 - (4 * longueur) / ACCELERATION;
    const v = (ACCELERATION / 2) * (dureeMax - Math.sqrt(Math.max(0, reste)));
    return { vitesse: v, rampe: v / ACCELERATION };
}

/**
 * Phrase du compagnon à bord (#756) pour un trajet de `longueur` m : la première de la ligne à la première montée (`deja` vide),
 * une autre au hasard ensuite, jamais celle qu'il vient de dire. `metres` d'une phrase : trajet le plus court où elle est vraie. null : rien à dire.
 */
export function repliqueABord(ligne, { longueur, deja = [], hasard = Math.random }) {
    const [premiere, ...autres] = ligne?.lou ?? [];
    if (!premiere) return null;
    if (!deja.length) return premiere.texte;
    const possibles = autres.filter((l) => l.metres <= longueur && l.texte !== deja.at(-1));
    return possibles.length ? possibles[Math.min(possibles.length - 1, Math.floor(hasard() * possibles.length))].texte : null;
}

/**
 * Trajet sur la ligne entre deux de ses arrêts, sous la forme de traversee() (ferry.js) avec `course` : { trace, de, a (m),
 * sens, allure } et `manoeuvre` : part du trajet où la voiture démarre ou s'arrête. Entre les deux, elle roule à `vitesse` :
 * deux trajets du même départ et de même `allure` ({ vitesse, rampe }) se confondent donc jusqu'au freinage du plus court (raccourci()).
 */
export function trajetSurLigne(ligne, depart, arrivee, allure = null) {
    const longueur = Math.abs(arrivee.s - depart.s);
    const sens = arrivee.s >= depart.s ? 1 : -1;
    const tenue = allure ?? allureSur(longueur, ligne);
    const roule = longueur / tenue.vitesse;
    const rampe = Math.min(tenue.rampe, roule);
    return {
        depart,
        arrivee,
        de: depart.bateau,
        a: arrivee.bateau,
        longueur,
        duree: roule + rampe,
        manoeuvre: rampe / (roule + rampe),
        angle: voitureSurTrace(ligne.trace, depart.s, sens).angle,
        course: { trace: ligne.trace, de: depart.s, a: arrivee.s, sens, allure: tenue },
    };
}

/**
 * Prochain arrêt où l'on peut encore descendre avant la fin du trajet `tr`, `secondes` après son départ : le trajet
 * raccourci jusqu'à lui (même départ, même heure de départ : la voiture ne fait aucun saut), ou null (le prochain
 * arrêt est celui où l'on va, il est trop tard pour freiner, ou le trajet est accéléré, #676).
 */
export function raccourci(ligne, tr, secondes) {
    if (!tr?.course || tr.passage) return null;
    const { de, a, sens, allure } = tr.course;
    const entre = ligne.embarcaderes.filter((e) => (e.s - de) * sens > 0 && (a - e.s) * sens > 0)
        .sort((e, f) => (e.s - f.s) * sens);
    for (const e of entre) {
        const court = trajetSurLigne(ligne, tr.depart, e, allure);
        // Trop près du départ pour cette allure : il démarrerait autrement que le trajet en cours, et sauterait (#756)
        if (allure && court.longueur < Math.min(allure.vitesse * allure.rampe, tr.longueur) - 1e-9) continue;
        if (secondes < court.duree * (1 - court.manoeuvre)) return court;
    }
    return null;
}
