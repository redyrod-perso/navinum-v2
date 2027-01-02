/*
 * Ferry-boat d'une grande scène (#492, partie 2), sans DOM ni moteur 3D (testé par `npm test`). Le plan décrit
 * `ferry` : { nom, passeur, histoire, duree (s), embarcaderes: [A, B] } ; chaque embarcadère a un `id`, un `nom`
 * (« Place aux Huiles »), le passeur { x, z, angle } (sur le quai, point d'action « Monter à bord »), le bateau
 * { x, z } (à quai, dans l'eau) et l'arrivée { x, z, angle } (où l'on pose le pied en descendant). La traversée va
 * en ligne droite du bateau d'un embarcadère à celui de l'autre ; on monte à bord près d'un passeur, on descend en
 * face. Repère du jeu : voir deplacement.js.
 *
 * Le même code sert au véhicule d'une ligne à plusieurs arrêts (#555, lireVehicule()) : embarquement, état
 * partagé, bulles et panneaux n'y changent que de mots (`mots`), la voiture suit son tracé (`course`) et l'on choisit
 * son arrêt (`vers`). Un ferry n'a qu'un quai en face : `vers` y est facultatif.
 */
import { lireAllerRetour, voyageAllerRetour } from './aller-retour.js';
import { distance } from './proximite.js';
import { quartierDe } from './quartiers.js';
import { RienAEcrire } from './equipe.js';
import { jusqua, lireLigne, trajetSurLigne, voitureSurTrace } from './ligne.js';

/** Durée de la traversée (s) si le plan ne la donne pas. */
export const DUREE_TRAVERSEE = 30;
/** Bornes de la durée lue dans le plan (s). */
export const DUREE_MIN = 5;
export const DUREE_MAX = 120;
/** Hauteur du repère d'un passeur : celle d'un PNJ (PNJ.repere de voyage.js). */
export const HAUTEUR_REPERE = 2.4;
/** Part de la traversée (au début et à la fin) pendant laquelle le bateau accélère ou ralentit. */
export const PART_MANOEUVRE = 0.15;
/** « Passer » (#676) : durée (s) du reste du trajet, parcouru en accéléré sur le vrai tracé. */
export const DUREE_PASSAGE = 2.5;

/** Article défini d'un nom de véhicule (« Le ferry-boat », « La diligence », « L'omnibus »), en trois formes. */
const ARTICLES = [[/^le /i, 'le ', 'du '], [/^la /i, 'la ', 'de la '], [/^l['’]/i, 'l’', 'de l’']];
const articleDe = (nom) => ARTICLES.find(([motif]) => motif.test(nom)) ?? [/^/, '', 'de '];
/** « Le ferry-boat » → « le ferry-boat », « du ferry-boat », « ferry-boat ». */
export const leVehicule = ({ nom }) => nom.replace(articleDe(nom)[0], articleDe(nom)[1]);
export const duVehicule = ({ nom }) => nom.replace(articleDe(nom)[0], articleDe(nom)[2]);
export const sansArticle = ({ nom }) => nom.replace(articleDe(nom)[0], '');

/** Mots de l'interface pour un bateau d'un quai à l'autre ; ceux d'une ligne : MOTS_LIGNE (ligne.js). */
export const MOTS_FERRY = Object.freeze({
    monter: 'Monter à bord', passer: 'Passer la traversée', trajet: 'la traversée',
    vehicule: 'Le bateau', complet: 'est complet', retour: 'attends son retour à quai', attend: 'attend à quai',
});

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
            jusqua: texte(e.jusqua) ? e.jusqua : jusqua(e.nom),
            passeur: { x: e.passeur.x, z: e.passeur.z, angle: Number.isFinite(e.passeur.angle) ? e.passeur.angle : 0 },
            bateau: { x: e.bateau.x, z: e.bateau.z },
            arrivee: { x: e.arrivee.x, z: e.arrivee.z, angle: Number.isFinite(e.arrivee.angle) ? e.arrivee.angle : 0 },
        } : null));
    if (embarcaderes.includes(null) || embarcaderes[0].id === embarcaderes[1].id) return null;
    const duree = Number.isFinite(f.duree) ? Math.min(DUREE_MAX, Math.max(DUREE_MIN, f.duree)) : DUREE_TRAVERSEE;
    return {
        forme: 'bateau',
        mots: MOTS_FERRY,
        nom: texte(f.nom) ? f.nom : 'Le ferry-boat',
        passeur: texte(f.passeur) ? f.passeur : 'Le passeur',
        histoire: texte(f.histoire) ? f.histoire : '',
        duree,
        embarcaderes,
    };
}

/**
 * Véhicule de la scène : son ferry-boat (`plan.ferry`), sinon sa ligne (`plan.vehicule`, #555, lue pour le `niveau` de
 * difficulté) ou son aller-retour à un seul arrêt (#866, aller-retour.js), ou null. Une même forme pour tous : { forme, mots, nom, passeur, histoire, embarcaderes… }.
 */
export const lireVehicule = (plan, options) => lireFerry(plan) ?? lireAllerRetour(plan, options) ?? lireLigne(plan, options);

/** L'autre embarcadère que celui d'identifiant `id`. */
export const enFace = (ferry, id) => ferry.embarcaderes.find((e) => e.id !== id);

/** Où l'on va depuis `depuis` : l'embarcadère `vers`, ou celui d'en face s'il n'y en a que deux ; le même pour un aller-retour (#866) ; null sinon. */
export function destinationDe(ferry, depuis, vers = null) {
    if (ferry.allerRetour) return ferry.embarcaderes.find((e) => e.id === depuis && (vers ?? depuis) === depuis) ?? null;
    if (vers === null || vers === undefined) return ferry.embarcaderes.length === 2 ? enFace(ferry, depuis) : null;
    return vers === depuis ? null : ferry.embarcaderes.find((e) => e.id === vers) ?? null;
}

/**
 * Points d'intérêt du ferry : un par embarcadère, de type « ferry », au passeur (`id` : « ferry-<embarcadère> »,
 * `vers` : l'embarcadère d'en face, null s'il y a plusieurs arrêts à choisir), un obstacle comme un PNJ
 * (obstaclesDesPoints() de voyage.js) ; `verbe` : celui de son bouton d'action, `apparence` : son costume (facultatif).
 */
export function pointsDuFerry(ferry) {
    if (!ferry) return [];
    return ferry.embarcaderes.map((e) => ({
        id: `ferry-${e.id}`,
        type: 'ferry',
        libelle: `${ferry.passeur} ${duVehicule(ferry)}`,
        verbe: ferry.mots.monter,
        ...(ferry.apparence ? { apparence: ferry.apparence } : {}),
        embarcadere: e.id,
        vers: destinationDe(ferry, e.id)?.id ?? null,
        x: e.passeur.x,
        z: e.passeur.z,
        angle: e.passeur.angle,
        hauteur: HAUTEUR_REPERE,
    }));
}

/**
 * Peut-on traverser depuis l'embarcadère `depuis` (jusqu'à `vers`, #555) ? Non si l'un des deux quais est dans un quartier fermé (#488) :
 * { permis, ferme } (ferme : le quartier fermé, comme quartiersFermes() le rend, ou null).
 */
export function traverseePermise(ferry, depuis, { quartiers = [], fermes = [], vers = null } = {}) {
    if (!quartiers.length) return { permis: true, ferme: null };
    const a = ferry.embarcaderes.find((e) => e.id === depuis);
    if (!a) return { permis: false, ferme: null };
    const b = destinationDe(ferry, depuis, vers);
    if (!b) return { permis: false, ferme: null };
    for (const e of [b, a]) {
        const ferme = fermes.find((f) => f.id === quartierDe(quartiers, e.arrivee));
        if (ferme) return { permis: false, ferme };
    }
    return { permis: true, ferme: null };
}

/**
 * Arrêts où l'on peut aller depuis `depuis` (#555), dans l'ordre de la ligne : [{ arret, duree (s), ferme }], `ferme` :
 * le quartier fermé qui empêche d'y aller, ou null.
 */
export function destinationsDepuis(ferry, depuis, { quartiers = [], fermes = [] } = {}) {
    return ferry.embarcaderes.filter((e) => e.id !== depuis).map((arret) => ({
        arret,
        duree: traversee(ferry, depuis, arret.id).duree,
        ferme: traverseePermise(ferry, depuis, { quartiers, fermes, vers: arret.id }).ferme,
    }));
}

/**
 * Traversée depuis l'embarcadère `depuis` jusqu'à `vers` (celui d'en face s'il n'y en a que deux) : { depart, arrivee (embarcadères), de, a (positions du bateau), longueur (m),
 * duree (s), angle (cap du bateau) } ; sur une ligne, `course` et `manoeuvre` en plus (trajetSurLigne() de ligne.js).
 */
export function traversee(ferry, depuis, vers = null) {
    if (ferry.allerRetour) return voyageAllerRetour(ferry);
    const depart = ferry.embarcaderes.find((e) => e.id === depuis);
    const arrivee = destinationDe(ferry, depuis, vers);
    if (ferry.trace) return trajetSurLigne(ferry, depart, arrivee);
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

/** Durée (s) du trajet `tr`, écourtée par « Passer » (#676). */
export const dureeTrajet = (tr) => (tr.passage ? tr.passage.depuis + tr.passage.duree : tr.duree);

/**
 * « Passer » (#676), `secondes` après le départ : le même trajet, dont le reste est parcouru en DUREE_PASSAGE s (`passage` :
 * { depuis, duree } en s). null : arriver tout de suite (second appui, moins de DUREE_PASSAGE s à faire, mouvements réduits, trajet dans le noir : rien à voir défiler, #866).
 */
export function accelerer(tr, secondes, { reduit = false } = {}) {
    if (reduit || tr.noir || tr.passage || tr.duree - secondes <= DUREE_PASSAGE) return null;
    return { ...tr, passage: { depuis: Math.max(0, secondes), duree: DUREE_PASSAGE } };
}

/** Part du trajet `tr` parcourue après `secondes` : accélérée, elle part de la vitesse du moment et finit arrêtée. */
function partParcourue(tr, secondes) {
    const normale = (s) => avancement(tr.duree > 0 ? s / tr.duree : 1, tr.manoeuvre);
    if (!tr.passage || secondes <= tr.passage.depuis) return normale(secondes);
    const { depuis, duree } = tr.passage;
    const u = duree > 0 ? Math.min(1, (secondes - depuis) / duree) : 1;
    const reste = 1 - normale(depuis);
    // Courbe d'Hermite ; une pente de départ d'au plus 3 fois le reste : jamais de marche arrière
    const pente = Math.min(3 * reste, ((normale(depuis + 0.01) - normale(depuis)) / 0.01) * duree);
    return 1 - reste * (1 + 2 * u) * (1 - u) ** 2 + pente * u * (1 - u) ** 2;
}

/** Position { x, z, angle } du bateau `secondes` après le départ de la traversée `tr`, et `fini`. */
export function positionBateau(tr, secondes) {
    const fini = secondes >= dureeTrajet(tr);
    const k = partParcourue(tr, secondes);
    if (tr.course) {
        const { trace, de, a, sens } = tr.course;
        return { ...voitureSurTrace(trace, de + (a - de) * k, sens), fini };
    }
    return {
        x: tr.de.x + (tr.a.x - tr.de.x) * k,
        z: tr.de.z + (tr.a.z - tr.de.z) * k,
        angle: tr.angle,
        fini,
    };
}

/** Secondes restantes de la traversée (entier, au moins 0). */
export const resteTraversee = (tr, secondes) => Math.max(0, Math.ceil(dureeTrajet(tr) - secondes));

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
 * Altitude et pente (#555) d'un véhicule posé sur le sol en { x, z, angle } : `sol(x, z)` lu sous ses deux essieux (à
 * `demi` m du centre) → { y (au centre), pente (montée par mètre vers l'avant) }.
 */
export function assiette(vehicule, sol, demi) {
    const [avant, arriere] = [demi, -demi].map((d) => aBord(vehicule, { avant: d })).map((p) => sol(p.x, p.z));
    return { y: (avant + arriere) / 2, pente: (avant - arriere) / (2 * demi) };
}

/**
 * Tendelet (toit en toile) du ferry-boat dans le repère du bateau (#521) : demi-largeur, avant et arrière (m, vers
 * +z), bas et haut (m). src/scene/bateau.js en tire la toile (deux pans, de 2,4 m au
 * bord à 2,7 m au milieu) ; le bas de l'obstacle est un peu sous la toile pour garder la caméra au-dessous.
 */
export const TENDELET = { demiLargeur: 2.1, arriere: 0.7, avant: 5.3, bas: 2.35, haut: 2.6 };

/**
 * Obstacle de la caméra pour le tendelet du bateau en { x, z, angle } (#521) : prisme du rectangle tourné (forme
 * `polygone` de camera.js distancePrisme), avec sa boîte englobante. La caméra s'arrête dessous au lieu de passer à
 * travers la toile pendant la traversée. `bateau.y` : altitude d'un véhicule à terre (0 sur l'eau).
 */
export function toitDuBateau(bateau, toit = TENDELET) {
    const coins = [[-1, toit.arriere], [1, toit.arriere], [1, toit.avant], [-1, toit.avant]].map(([cote, avant]) => {
        const p = aBord(bateau, { cote: cote * toit.demiLargeur, avant });
        return [p.x, p.z];
    });
    const xs = coins.map((c) => c[0]);
    const zs = coins.map((c) => c[1]);
    const y = bateau.y ?? 0;
    return {
        id: 'ferry-tendelet',
        min: [Math.min(...xs), y + toit.bas, Math.min(...zs)],
        max: [Math.max(...xs), y + toit.haut, Math.max(...zs)],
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

/**
 * Barre du trajet (#676) : `etat` = ce que reçoit l'écran (ecranExploration().traversee() : { texte, passer, bouton, nom,
 * role }, ou null). Rend { visible, aBord } ; `aBord` : le joueur est à bord (seul, sans `role`, ou passager à plusieurs), la
 * barre occupe le bas de l'écran du départ à l'arrivée ; une invitation, un refus ou « Embarquement… » gardent leur bulle.
 */
export const barreTraversee = (etat) => ({ visible: Boolean(etat), aBord: Boolean(etat) && (!etat.role || etat.role === 'passager') });

/** Texte de la barre en route : « Vers Saint-Michel · 18 s ». */
export const texteEnRoute = (arrivee, reste) => `Vers ${arrivee.nom} · ${reste}\u00a0s`;

/** Où mène le trajet `vers` (arrêt), dans une phrase après « vers » : le bout d'un aller-retour (#866), sinon le nom de l'arrêt. */
export const nomDuBut = (ferry, vers) => (ferry.allerRetour ? ferry.bout : vers.nom);

/** La barre `secondes` après le départ, encore `reste` s : un aller-retour (#866) dit d'abord son bout, puis « Retour ». */
export const texteDuTrajet = (ferry, vers, { secondes, reste }) => (ferry.allerRetour && secondes >= ferry.duree / 2
    ? `Retour : ${vers.nom} · ${reste}\u00a0s` : texteEnRoute({ nom: nomDuBut(ferry, vers) }, reste));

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

/**
 * Places à bord d'une voiture (#555), en même nombre (décision du porteur, #550) : la plate-forme arrière découverte,
 * derrière la caisse (CAISSE), la première au milieu du bord arrière.
 */
export const PLACES_VOITURE = Object.freeze([
    { cote: 0, avant: -3.6 }, { cote: -0.7, avant: -3.3 }, { cote: 0.7, avant: -3.3 }, { cote: -0.35, avant: -2.75 },
    { cote: 0.35, avant: -2.75 }, { cote: -0.75, avant: -2.2 }, { cote: 0.75, avant: -2.2 }, { cote: 0, avant: -2.05 },
]);

/**
 * Banquettes de la caisse d'une voiture (#558) : places des voyageurs du décor { cote, avant, angle (vers l'allée) },
 * jamais celles des joueurs, qui restent sur la plate-forme. Dans l'ordre où elles se remplissent : d'un côté, puis de
 * l'autre, en quinconce. `ASSISE` : hauteur du siège au-dessus du plancher.
 */
export const ASSISE = 0.455;
export const BANQUETTES = Object.freeze([1.55, 0.3, -0.95, 0.92, -0.32].flatMap((z) => [
    { cote: 0.74, avant: z, angle: -Math.PI / 2 }, { cote: -0.74, avant: z + 0.16, angle: Math.PI / 2 },
]));

/**
 * Gabarits par `forme` de véhicule (m, dans son repère, l'avant vers +z) : `plancher` (hauteur du pont au-dessus de
 * l'eau ou du sol), `places`, `compagnon` (place de Lou ; `compagnonEquipe` à plusieurs, #691 : entre les places des joueurs, sans en prendre une), `toit` (obstacle de la caméra à bord), `aTerre` (posé sur le
 * relief : `demi` empattement et `emprise` au sol, obstacle à l'arrêt ; null sur l'eau), `coque` (`demi` : demi-longueur d'un bateau), `conducteur` (sa place, en route), `banquettes`
 * (places assises des voyageurs du décor, #558).
 * La caisse d'une voiture arrête la caméra du plancher au toit : un passager qui regarde derrière lui ne la traverse pas.
 */
export const CAISSE = { demiLargeur: 1.05, arriere: -1.45, avant: 2.2, bas: 0.7, haut: 3.15 };
const VOITURE = {
    plancher: 0.7, places: PLACES_VOITURE, compagnon: { cote: 0.75, avant: -2.9 }, compagnonEquipe: { cote: 0.82, avant: -2.75 }, toit: CAISSE,
    aTerre: { demi: 3, emprise: { demiLargeur: 1.15, arriere: -4.2, avant: 6.9, bas: 0, haut: 3.15 } },
    conducteur: { cote: 0, avant: 2.75 },
    banquettes: BANQUETTES,
};
/**
 * Automotrice (#662) : la même voiture sans attelage, plus courte devant. `proue` : bout de la plate-forme avant ;
 * `reservoir` : cylindre debout devant le conducteur (`avant` : son axe ; `haut` : au-dessus du plancher, sous le toit).
 */
const AUTOMOTRICE = {
    ...VOITURE,
    aTerre: { demi: 3, emprise: { ...VOITURE.aTerre.emprise, avant: 4.3 } },
    proue: 4.05,
    reservoir: { avant: 3.55, rayon: 0.32, haut: 1.55 },
};
const BATEAU = {
    plancher: 0.55, coque: { demi: 6.5 }, places: PLACES, compagnon: { cote: 1.1, avant: -2.6 }, compagnonEquipe: { cote: 0, avant: -2.4 },
    toit: TENDELET, aTerre: null, conducteur: null, banquettes: [],
};
/** Vapeur d'une ligne sur l'eau (#756) : le ferry-boat en plus long ; `emprise` : la coque, pour savoir si elle se voit. */
const VAPEUR = {
    ...BATEAU, coque: { demi: 10 }, toit: { ...TENDELET, avant: 8.8 },
    emprise: { demiLargeur: 1.95, arriere: -10, avant: 10, bas: 0, haut: 3.9 },
};
export const GABARITS = Object.freeze({
    bateau: BATEAU,
    vapeur: VAPEUR,
    voiture: VOITURE,
    automotrice: AUTOMOTRICE,
});

/** Place du passager de rang `index` à bord (0 : la première), bornée aux places du bateau (`places` : son gabarit). */
export const placeABord = (index, places = PLACES) => places[Math.min(places.length - 1, Math.max(0, index | 0))];

const NOM_MAX = 60;
const estNom = (n) => typeof n === 'string' && n.length > 0 && n.length <= NOM_MAX;

/**
 * Ferry de l'équipe lu dans l'état partagé (`brut.ferry`, jamais de confiance) : { depuis (embarcadère), par (celui qui
 * l'a lancé), passagers (noms, le lanceur en tête), lance (ms : quand il a été lancé, identifie la traversée), depart et
 * fin (ms, horloge commune), destination, vers (arrêt où l'on va, #555), passe (ms : début de l'accélération, #676, absent
 * sans « Passer ») } ; null s'il est
 * absent, abîmé, d'un autre embarcadère que ceux de `ferry`, sans arrêt valable, ou d'une autre destination que `destination`.
 */
export function lireFerryCommun(brut, ferry, destination) {
    const f = brut?.ferry;
    if (!ferry || !f || typeof f !== 'object') return null;
    if (!ferry.embarcaderes.some((e) => e.id === f.depuis) || f.destination !== destination) return null;
    if (!estNom(f.par) || !Array.isArray(f.passagers) || !Number.isFinite(f.depart) || !Number.isFinite(f.fin) || f.fin < f.depart) return null;
    const vers = destinationDe(ferry, f.depuis, f.vers);
    if (!vers) return null;
    const passagers = [...new Set([f.par, ...f.passagers.filter(estNom)])].slice(0, PASSAGERS_MAX);
    const passe = Number.isFinite(f.passe) && f.passe >= f.depart && f.passe <= f.fin ? { passe: f.passe } : {};
    return { depuis: f.depuis, par: f.par, passagers, lance: Number.isFinite(f.lance) ? f.lance : f.depart, depart: f.depart, fin: f.fin, destination, vers: vers.id, ...passe };
}

/** Trajet du bateau de l'équipe `fc` (lireFerryCommun()), accéléré si le lanceur l'a passé (#676) : le même chez tous. */
export function trajetCommun(ferry, fc) {
    const tr = traversee(ferry, fc.depuis, fc.vers);
    if (fc.passe === undefined) return tr;
    return { ...tr, passage: { depuis: (fc.passe - fc.depart) / 1000, duree: (fc.fin - fc.passe) / 1000 } };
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
 * ATTENTE_DEPART s, jusqu'à `vers`, #555, ou en face) ou y prend place (on va là où va le lanceur). Sinon (déjà à bord, complet, parti) : `RienAEcrire`.
 */
export function embarquerCommun(brut, { ferry, depuis, moi, maintenant, destination, vers = null }) {
    const fc = lireFerryCommun(brut, ferry, destination);
    const choix = choixEmbarquement(fc, { depuis, moi, maintenant });
    if (choix === 'lancer') {
        const arret = destinationDe(ferry, depuis, vers);
        if (!arret) throw new RienAEcrire();
        const depart = maintenant + ATTENTE_DEPART * 1000;
        const fin = depart + Math.round(traversee(ferry, depuis, arret.id).duree * 1000);
        return { ...(brut ?? {}), ferry: { depuis, vers: arret.id, par: moi, passagers: [moi], lance: maintenant, depart, fin, destination } };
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
 * « Passer » à plusieurs : seul le lanceur passe le trajet, pour tout le bateau, qui accélère (#676 : `passe`) et arrive à
 * l'horloge commune ; un second appui, ou presque arrivé : tout de suite. Une seule écriture : un passager qui perd le
 * réseau ensuite arrive avec les autres, et celui qui ne la reçoit pas finit le trajet au même arrêt. Sinon : `RienAEcrire`.
 */
export function passerCommun(brut, { ferry, moi, maintenant, destination }) {
    const fc = lireFerryCommun(brut, ferry, destination);
    if (phaseFerry(fc, maintenant) === 'fini' || fc.par !== moi) throw new RienAEcrire();
    const depart = Math.min(fc.depart, maintenant);
    if (ferry.allerRetour || fc.passe !== undefined || fc.fin - maintenant <= DUREE_PASSAGE * 1000) return { ...brut, ferry: { ...fc, depart, fin: maintenant } };
    return { ...brut, ferry: { ...fc, depart, passe: maintenant, fin: maintenant + DUREE_PASSAGE * 1000 } };
}

/**
 * Fin d'une traversée (accostage ou « Passer ») : où mettre le bateau (à quai en face) et où poser le passager (au point
 * d'arrivée de l'embarcadère d'en face, à côté selon son rang : departDuRang() d'equipe.js).
 */
export const finDeTraversee = (tr) => ({ bateau: { x: tr.a.x, z: tr.a.z }, lieu: { ...tr.arrivee.arrivee } });

/** Cap de la voiture arrivée au bout du trajet `tr` (#555 : le tracé a tourné) ; celui de la traversée pour un bateau. */
export const capALArrivee = (tr) => (tr.course ? voitureSurTrace(tr.course.trace, tr.course.a, tr.course.sens).angle : tr.angle);

/**
 * Panneau de la traversée commune pour `moi` à l'instant `maintenant` (#527), ou null (rien à montrer) :
 * { role, texte, bouton, nom, action, reste }. `role` : 'passager' (à bord : départ dans N s, puis en route) ou 'invite'
 * (à quai, à PORTEE_INVITATION m du passeur, le bateau attend : « Monter à bord ») ; `action` : 'partir' et 'passer'
 * pour le lanceur seul, 'monter' pour l'invité, null sinon (pas de bouton) ; `reste` (passager, #539) : secondes avant
 * le départ (à quai) ou l'arrivée ; `nom` : nom lu du bouton, s'il en dit plus que son texte.
 */
export function vueFerry(fc, { ferry, moi, maintenant, position = null }) {
    const phase = phaseFerry(fc, maintenant);
    if (phase === 'fini') return null;
    const vers = destinationDe(ferry, fc.depuis, fc.vers);
    const reste = Math.max(0, Math.ceil(((phase === 'quai' ? fc.depart : fc.fin) - maintenant) / 1000));
    const lanceur = fc.par === moi;
    if (fc.passagers.includes(moi)) {
        if (phase === 'quai') {
            const autres = fc.passagers.length - 1;
            return {
                role: 'passager',
                texte: `Départ dans ${reste}\u00a0s vers ${nomDuBut(ferry, vers)}${autres ? ` · ${autres + 1} à bord` : ''}`,
                bouton: 'Partir',
                action: lanceur ? 'partir' : null,
                reste,
            };
        }
        return {
            role: 'passager',
            texte: texteDuTrajet(ferry, vers, { secondes: (maintenant - fc.depart) / 1000, reste }),
            bouton: 'Passer',
            nom: ferry.mots.passer,
            action: lanceur ? 'passer' : null,
            reste,
        };
    }
    const quai = ferry.embarcaderes.find((e) => e.id === fc.depuis);
    if (phase === 'quai' && position && distance(position, quai.passeur) <= PORTEE_INVITATION && fc.passagers.length < PASSAGERS_MAX) {
        return { role: 'invite', texte: `${fc.par} part en ${sansArticle(ferry)} vers ${nomDuBut(ferry, vers)} dans ${reste} s`, bouton: ferry.mots.monter, action: 'monter' };
    }
    return null;
}

/* ------------------------------------------------------------------------------------------------------------
 * Retour de l'embarquement à plusieurs (#535) : ce que la bulle montre entre le toucher et la réponse de l'état
 * partagé, et ce que le panneau du passeur dit du bateau de l'équipe
 * ---------------------------------------------------------------------------------------------------------- */

/** Durée (ms, horloge commune) pendant laquelle un refus reste affiché dans la bulle. */
export const DUREE_REFUS = 6000;
/** Durée (ms) pendant laquelle un échec d'écriture reste affiché (« Réessayer ») ; l'invitation revient ensuite. */
export const DUREE_ECHEC = 15000;
/** Attente (ms) au plus de la réponse de l'état partagé : au-delà, la bulle revient (le bouton redevient actif). */
export const DUREE_EMBARQUEMENT = 15000;

/** Embarquement envoyé depuis l'embarcadère `depuis` à `maintenant` : bouton désactivé, « Embarquement… ». */
export const embarquementEnCours = (depuis, maintenant) => ({ etat: 'encours', depuis, jusqua: maintenant + DUREE_EMBARQUEMENT });

/** Refus avant toute écriture (`choix` de choixEmbarquement() : 'parti' ou 'complet'), affiché DUREE_REFUS ms. */
export const embarquementRefuse = (choix, depuis, maintenant) => ({ etat: 'refus', raison: choix, depuis, jusqua: maintenant + DUREE_REFUS });

/**
 * Issue de l'écriture « Monter à bord » : `issue` = 'ecrit' (l'état partagé l'a pris), 'rien' (RienAEcrire : l'état
 * avait changé entre-temps) ou 'echec' (pas de réponse, refus du serveur) ; `choix` = choixEmbarquement() relu après
 * l'écriture. Rend le nouvel état de l'embarquement : null (à bord, la bulle du passager prend le relais), un refus
 * ('parti', 'complet') ou un échec (« Réessayer »).
 */
export function issueEmbarquement(issue, { choix, depuis, maintenant }) {
    if (issue === 'ecrit' || (issue === 'rien' && choix === 'deja')) return null;
    if (issue === 'rien' && (choix === 'parti' || choix === 'complet')) return embarquementRefuse(choix, depuis, maintenant);
    return { etat: 'echec', depuis, jusqua: maintenant + DUREE_ECHEC };
}

/** « complet », « parti », accordés au nom du véhicule (« La ficelle », #866). */
const accord = ({ nom }, feminin, masculin) => (/^la /i.test(nom) ? feminin : masculin);

/** Raison d'un refus, à afficher et à annoncer. */
export const texteRefus = (ferry, raison) => (raison === 'complet'
    ? `Pas de place : ${leVehicule(ferry)} est ${accord(ferry, 'complète', 'complet')}.`
    : `Trop tard : ${leVehicule(ferry)} est déjà ${accord(ferry, 'partie', 'parti')}. ${ferry.mots.retour.replace(/^a/, 'A')}.`);

/**
 * Bulle du ferry-boat à plusieurs (#535) : `vue` (vueFerry(), ou null) corrigée par l'embarquement en cours et par le
 * panneau ouvert. Rend { role, texte, bouton, action, actif } ou null (rien à montrer).
 * - À bord : la vue du passager, telle quelle (« Départ dans N s vers… »).
 * - Panneau ouvert (dialogue modal : le reste de la page est inerte, le bouton ne recevrait pas le toucher) : pas
 *   d'invitation ni de retour, ils reviennent à la fermeture.
 * - Embarquement envoyé : « Embarquement… », bouton désactivé (`actif` faux), même sans invitation (bateau lancé
 *   depuis le panneau du passeur).
 * - Refus : la raison, sans bouton ; échec d'écriture : « Réessayer ».
 * Un état d'embarquement échu (`jusqua` passé) ne compte plus.
 */
export function bulleFerry(vue, { ferry, embarquement = null, panneauOuvert = false, maintenant }) {
    if (vue?.role === 'passager') return { ...vue, actif: true };
    if (panneauOuvert) return null;
    const e = embarquement && maintenant < embarquement.jusqua ? embarquement : null;
    if (e?.etat === 'encours') {
        return { role: 'embarquement', texte: vue?.texte ?? `Embarquement à bord ${duVehicule(ferry)}`, bouton: 'Embarquement…', action: 'monter', actif: false };
    }
    if (e?.etat === 'refus') return { role: 'refus', texte: texteRefus(ferry, e.raison), bouton: null, action: null, actif: true };
    if (e?.etat === 'echec') {
        return { role: 'echec', texte: 'Embarquement non enregistré : la connexion n’a pas répondu.', bouton: 'Réessayer', action: 'monter', actif: true };
    }
    return vue ? { ...vue, actif: true } : null;
}

/**
 * Ligne du panneau du passeur (embarcadère `depuis`) sur le bateau de l'équipe, mise à jour à chaque image (#535) :
 * il attend à ce quai (« Monter à bord » le rejoint, départ dans N s), il est complet, ou il est parti ; null s'il n'y
 * a pas de bateau en cours ou si `moi` est déjà à bord.
 */
export function attenteAuPasseur(fc, { ferry, depuis, moi, maintenant }) {
    const choix = choixEmbarquement(fc, { depuis, moi, maintenant });
    if (choix === 'lancer' || choix === 'deja') return null;
    if (choix === 'parti') return `${fc.par} est parti avec ${leVehicule(ferry)} : ${ferry.mots.retour}.`;
    const reste = Math.max(0, Math.ceil((fc.depart - maintenant) / 1000));
    if (choix === 'complet') return `${ferry.mots.vehicule} de ${fc.par} ${ferry.mots.complet} : départ dans ${reste} s.`;
    // Plusieurs arrêts (#555) : on va là où va le lanceur, l'arrêt choisi dans le panneau ne compte pas
    const ou = ferry.embarcaderes.length > 2 ? ` vers ${destinationDe(ferry, fc.depuis, fc.vers).nom}` : '';
    return `${ferry.mots.vehicule} de ${fc.par} ${ferry.mots.attend} : départ dans ${reste} s${ou}. « ${ferry.mots.monter} » t’y fait monter.`;
}
