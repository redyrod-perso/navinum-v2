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
export const TRACTIONS = Object.freeze({ chevaux: 'voiture', automotrice: 'automotrice' });
/** Un arrêt plus loin que ceci (m) du tracé n'est pas sur la ligne : il est ignoré. */
export const ECART_ARRET = 12;
/** Demi-empattement (m) : la voiture prend le cap de la corde entre ses deux essieux, sans à-coup aux sommets. */
export const DEMI_EMPATTEMENT = 3;

/** Mots de l'interface pour une voiture d'arrêt en arrêt (MOTS_FERRY de ferry.js : un bateau d'un quai à l'autre). */
export const MOTS_LIGNE = Object.freeze({
    monter: 'Monter', passer: 'Passer le trajet', trajet: 'le trajet',
    vehicule: 'La voiture', complet: 'est complète', retour: 'attends son arrivée', attend: 'attend à l’arrêt',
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
    return {
        forme: Object.hasOwn(TRACTIONS, v.traction) ? TRACTIONS[v.traction] : TRACTIONS.chevaux,
        mots: MOTS_LIGNE,
        nom: texte(v.nom) ? v.nom : 'Le tramway',
        court: texte(v.court) ? v.court : null,
        passeur: texte(v.passeur) ? v.passeur : 'Le cocher',
        apparence: texte(v.apparence) ? v.apparence : null,
        histoire: texte(v.histoire) ? v.histoire : '',
        vitesse: Number.isFinite(v.vitesse) ? Math.min(VITESSE_MAX, Math.max(VITESSE_MIN, v.vitesse)) : VITESSE_LIGNE,
        pause: Number.isFinite(v.pause) ? Math.min(PAUSE_MAX, Math.max(PAUSE_MIN, v.pause)) : PAUSE,
        voyageurs: (Array.isArray(v.voyageurs) ? v.voyageurs : []).filter(texte),
        trace,
        embarcaderes: arrets.sort((a, b) => a.s - b.s),
    };
}

/**
 * Trajet sur la ligne entre deux de ses arrêts, sous la forme de traversee() (ferry.js) avec `course` : { trace, de, a (m),
 * sens } et `manoeuvre` : part du trajet où la voiture démarre ou s'arrête. Entre les deux, elle roule à `vitesse` :
 * deux trajets du même départ se confondent donc jusqu'au freinage du plus court (raccourcirAu()).
 */
export function trajetSurLigne(ligne, depart, arrivee) {
    const longueur = Math.abs(arrivee.s - depart.s);
    const sens = arrivee.s >= depart.s ? 1 : -1;
    const roule = longueur / ligne.vitesse;
    const rampe = Math.min(RAMPE, roule);
    return {
        depart,
        arrivee,
        de: depart.bateau,
        a: arrivee.bateau,
        longueur,
        duree: roule + rampe,
        manoeuvre: rampe / (roule + rampe),
        angle: voitureSurTrace(ligne.trace, depart.s, sens).angle,
        course: { trace: ligne.trace, de: depart.s, a: arrivee.s, sens },
    };
}

/**
 * Prochain arrêt où l'on peut encore descendre avant la fin du trajet `tr`, `secondes` après son départ : le trajet
 * raccourci jusqu'à lui (même départ, même heure de départ : la voiture ne fait aucun saut), ou null (le prochain
 * arrêt est celui où l'on va, il est trop tard pour freiner, ou le trajet est accéléré, #676).
 */
export function raccourci(ligne, tr, secondes) {
    if (!tr?.course || tr.passage) return null;
    const { de, a, sens } = tr.course;
    const entre = ligne.embarcaderes.filter((e) => (e.s - de) * sens > 0 && (a - e.s) * sens > 0)
        .sort((e, f) => (e.s - f.s) * sens);
    for (const e of entre) {
        const court = trajetSurLigne(ligne, tr.depart, e);
        if (secondes < court.duree * (1 - court.manoeuvre)) return court;
    }
    return null;
}
