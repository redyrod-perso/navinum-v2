/*
 * Qualité d'affichage, sans DOM ni moteur 3D (testé par `npm test`).
 *
 * Réglage du joueur : 'auto' (défaut), 'basse' ou 'haute'. En automatique, on part de « haute » sur ordinateur et de
 * « basse » sur téléphone, puis on baisse d'un cran quand l'image tombe sous 30 i/s pendant 3 s ; on ne remonte jamais
 * (pas de va-et-vient). Chaque cran règle la résolution de rendu, la distance d'affichage et les effets.
 */
import { DALLE_PROCHE } from './dalles.js';

/**
 * Du plus beau au plus léger. `densite` : pixels de rendu par pixel CSS, au plus (un écran de densité 3 rendu à 1 en
 * « basse » ; un écran de densité 1 reste net jusqu'à « basse ») ; `distance` : distance d'affichage (m), au-delà la
 * brume (une grande ville écrit la sienne, brumeDe()) ; `effets` : eau qui scintille ; `recul` : recul maximal de la caméra (m, #521 ; vue de dessus #525), plus court
 * dans les crans légers (moins de décor à dessiner autour du personnage) ; `ciel` : ciel peint et lumière
 * d'environnement (#520, src/scene/ciel.js), actifs dans tous les crans (ils ne coûtent presque rien : un appel de
 * dessin, 0,5 Mo de textures). L'occlusion ambiante, cuite dans les modèles (outils/blender/ville.py), vaut aussi
 * pour tous les crans.
 *
 * Partie 2 de #520 (src/scene/rendu.js) : `ombres` = ombres portées en temps réel du joueur, des PNJ et des objets
 * proches, sur une seule carte d'ombre qui suit le joueur (« cascade courte » : `taille` px, `etendue` m de côté,
 * `filtre` : douceur du bord) ; `post` = post-traitement (`aces` : correction tonale ACES, `msaa` : échantillons
 * d'anticrénelage, `fxaa` : anticrénelage par l'image, `ssao` : occlusion ambiante à l'écran légère, `halo` : halo
 * discret des reflets du soleil sur l'eau). Réservés aux crans « haute » et « moyenne » ; null dans les crans légers.
 *
 * Partie 3 de #520 : `eau` = eau riche (reflets du ciel et des façades, vagues, écume au pied des quais,
 * src/scene/eau.js), en « haute » seulement ; les matières texturées des modèles (pierre, tuiles, enduits) valent pour
 * tous les crans, l'allégé (au loin) n'en a pas.
 *
 * `lointain` (#683) : quartiers éloignés montrés en détail eux aussi, une fois arrivés en arrière-plan ; `?lointain=1|0`
 * (essais) l'emporte. C'est la première chose retirée quand l'image ralentit. En « basse » (#715) : `porteeLointain`, distance (m) au-delà
 * de laquelle un quartier reste allégé, sans que son détail soit chargé (sinon : le début de la brume) ; `quartiersMax`, quartiers en
 * détail à la fois (mémoire) ; `dalles`, ce que la ville peut coûter dans une vue (budget du cran moins personnes, véhicules et objets),
 * réparti carreau par carreau (src/logique/dalles.js).
 */
export const CRANS = [
    {
        nom: 'haute', densite: 2, distance: 160, effets: true, recul: 90, ciel: true, eau: true, lointain: true,
        ombres: { taille: 2048, etendue: 44, filtre: 'moyen' },
        post: { aces: true, msaa: 4, fxaa: false, ssao: true, halo: true },
    },
    {
        nom: 'moyenne', densite: 1.5, distance: 125, effets: true, recul: 75, ciel: true, eau: false, lointain: true,
        ombres: { taille: 1024, etendue: 32, filtre: 'bas' },
        post: { aces: true, msaa: 1, fxaa: true, ssao: false, halo: false },
    },
    {
        nom: 'basse', densite: 1, distance: 100, effets: false, recul: 55, ciel: true, eau: false, lointain: true, ombres: null, post: null,
        porteeLointain: 600, quartiersMax: 3, dalles: { appels: 170, triangles: 190000 },
    },
    { nom: 'minimale', densite: 0.75, distance: 55, effets: false, recul: 40, ciel: true, eau: false, lointain: false, ombres: null, post: null },
];

/** Taille d'un texel de la carte d'ombre (m) : elle avance par ce pas (pas de scintillement des bords d'ombre). */
export function pasOmbre(ombres) {
    return ombres.etendue / ombres.taille;
}

/**
 * Matière d'un disque d'ombre peint sous un personnage ou un objet (outils/blender/personnage.py, compagnon.py,
 * objets.py : 'ombre-personnage', 'ombre-compagnon', 'ombre', préfixées pour les copies : 'pnj-3-ombre-personnage') :
 * toujours caché, couleur sable, plus clair que des pavés foncés ; une ombre douce le remplace (#714, src/scene/ombres.js).
 */
export function estDisqueOmbre(nom) {
    return /(^|-)ombre(-personnage|-compagnon)?$/.test(nom ?? '');
}

/** Le cran sans son post-traitement (première baisse automatique, #520) ; même nom, `allege` vrai. */
export function sansPostTraitement(c) {
    return { ...c, post: null, allege: true };
}

/**
 * Réglages du rendu d'un cran (#520, partie 2), mouvements réduits compris : pas de halo (il suit le scintillement de
 * l'eau). Rend { ombres, post } (null = rien).
 */
export function reglagesRendu(c, mouvementsReduits = false) {
    const post = c.post ? { ...c.post, halo: c.post.halo && !mouvementsReduits } : null;
    return { ombres: c.ombres ?? null, post };
}

/**
 * Budgets des crans légers (téléphone, #520) : au plus `appels` appels de dessin, `triangles` triangles dessinés et
 * `textures` octets de textures, à tout endroit du parcours de mesure (outils/mesure/parcours.mjs). Fixés d'après
 * les mesures du 19/12 (« basse » : 163 appels, 147 k triangles, 1,9 Mo au pire, ferry et quai des Belges), avec de
 * la marge pour les parties suivantes ; un téléphone ferme l'onglet si ses textures débordent. L'outil `?perf=1`
 * signale un dépassement. Vérifiés par tests/qualite.test.js sur les mesures enregistrées (outils/mesure/reference.json).
 * Textures relevées au Sprint 17 (24 / 16 Mo avant) : les humains réalistes de #519 (joueur et ses coupes, homme,
 * femme, ancien, Lou : environ 37 Mo, les mêmes dans tous les crans) portent la mesure à 46,8 Mo au pire, ferry
 * compris, en basse comme en minimale. Pour revenir plus bas : textures des humains à 256 px dans les crans légers.
 */
export const BUDGETS = {
    basse: { appels: 250, triangles: 250000, textures: 56 * 1048576 },
    minimale: { appels: 200, triangles: 200000, textures: 52 * 1048576 },
};

/** Ce qui dépasse le budget du cran (noms des mesures : 'appels', 'triangles', 'textures'), [] sans budget. */
export function depassements(nomCran, releve) {
    const budget = BUDGETS[nomCran];
    if (!budget) return [];
    return Object.keys(budget).filter((k) => releve[k] > budget[k]);
}

/** La brume commence à cette part de la distance d'affichage (monde.js : fogStart) : rien n'est voilé avant (#593). */
export const DEBUT_BRUME = 0.5;
/**
 * Brume d'une scène pour un cran (m) : { debut, distance }. Une grande ville écrit la sienne, cran par cran (`plan.brume` :
 * { <cran>: [début, fin] }, #683) ; sinon, la distance du cran multipliée par `plan.vue`. `facteur` : part du début gardée par
 * l'ambiance (« matin brumeux »). `proche` : distance (m) jusqu'où se montrent personnes, véhicules et repères des lieux ; la brume
 * repoussée ne la change pas (au-delà, une personne fait un pixel, et les repères de toute la ville encombreraient l'écran).
 */
export function brumeDe(plan, cranChoisi, facteur = 1) {
    const distance = cranChoisi.distance * (plan.vue ?? 1);
    const [debut, fin] = plan.brume?.[cranChoisi.nom] ?? [distance * DEBUT_BRUME, distance];
    return { debut: debut * facteur, distance: fin, proche: Math.min(distance, fin) };
}

/** Plus petite distance (m) où une ville peut garder ses carreaux en détail : plus près, des façades lisses se verraient. */
export const PROCHE_MIN = 80;
/**
 * Ce que la ville peut coûter dans une vue, pour un cran (`dalles` ci-dessus) : { appels, triangles }, ou null si le cran ne borne rien.
 * Une ville à la foule dense ou aux monuments lourds écrit le sien, cran par cran (`plan.dalles` : { <cran>: { triangles, appels, proche } }, #757) :
 * moins de carreaux en détail au loin, et de la place pour les passants. Jamais plus que le cran. `proche` (m) : en deçà, un carreau est en
 * détail quoi qu'il coûte (dalles.js) ; entre PROCHE_MIN et DALLE_PROCHE.
 */
export function dallesDe(plan, cranChoisi) {
    const budget = cranChoisi.dalles;
    if (!budget) return null;
    const sien = plan.dalles?.[cranChoisi.nom] ?? {};
    const borne = (cle) => (sien[cle] > 0 ? Math.min(sien[cle], budget[cle]) : budget[cle]);
    const proche = sien.proche > 0 ? { proche: Math.min(DALLE_PROCHE, Math.max(PROCHE_MIN, sien.proche)) } : {};
    return { appels: borne('appels'), triangles: borne('triangles'), ...proche };
}

/** Le personnage reste à cette part au plus du début de la brume : bien net, même sur une petite scène (#521). */
export const PART_NETTE = 0.6;
/** Recul maximal minimal : la vue d'ensemble (#521) reste possible même dans une petite scène (#525). */
export const RECUL_ENSEMBLE = 30;

/**
 * Recul maximal de la caméra pour un cran (#521, #525) : celui du cran, borné par la taille de la scène (`etendue` :
 * plus grand côté de `plan.limites`, m) pour ne pas voir le vide autour d'une petite scène, et jamais sous
 * RECUL_ENSEMBLE. La brume ne le borne plus : elle recule avec la caméra (decalageBrume()).
 */
export function reculMaximal(cranChoisi, etendue = Infinity) {
    return Math.min(cranChoisi.recul, Math.max(RECUL_ENSEMBLE, etendue));
}

/**
 * Recul jusqu'auquel le personnage reste net sans toucher à la brume (#521) : PART_NETTE du début de la brume (`vue` :
 * multiplicateur de la distance d'affichage du plan, `plan.vue` ; `brume` : multiplicateur du début de la brume de
 * l'ambiance, src/logique/ambiance.js).
 */
export function reculNet(cranChoisi, vue = 1, brume = 1) {
    return cranChoisi.distance * vue * DEBUT_BRUME * brume * PART_NETTE;
}

/**
 * Décalage (m) de la brume et de la distance d'affichage quand la caméra recule au-delà de reculNet() (vue de dessus,
 * #525) : elles s'éloignent d'autant, le personnage reste net et le décor visible autour de lui garde à peu près la même
 * étendue (fluidité des crans légers gardée). 0 dans le jeu ordinaire.
 */
export function decalageBrume(recul, cranChoisi, vue = 1, brume = 1) {
    return Math.max(0, recul - reculNet(cranChoisi, vue, brume));
}

/** Niveau de mise à l'échelle du moteur (Engine.setHardwareScalingLevel) pour un cran et la densité de l'écran. */
export function niveauEchelle(cranChoisi, densiteEcran) {
    return 1 / Math.min(densiteEcran || 1, cranChoisi.densite);
}
export const REGLAGES = ['auto', 'basse', 'haute'];
/** Sous ce débit (i/s), l'image est trop lente. 28 et non 30 : un téléphone plafonné à 30 i/s oscille autour de 30. */
export const SEUIL_IPS = 28;
export const DUREE_LENTE = 3000;
/** Images par seconde au plus : 30 sur téléphone (batterie, chaleur), sans plafond sur ordinateur. */
export function plafondIps(mobile) {
    return mobile ? 30 : 0;
}

export function cran(nom) {
    return CRANS.find((c) => c.nom === nom) ?? CRANS[0];
}

/** Cran de départ : celui du réglage (`?qualite=` : n'importe quel cran), ou en automatique « haute » sur ordinateur et « basse » sur téléphone. */
export function cranDepart(reglage, mobile) {
    // Les quatre crans se forcent par `?qualite=` (mesures, #520) ; le menu n'en propose que deux
    if (CRANS.some((c) => c.nom === reglage)) return cran(reglage);
    return cran(mobile ? 'basse' : 'haute');
}

/** Mémoire annoncée (Go) sous laquelle un téléphone garde les quartiers éloignés en allégé (#715). */
export const MEMOIRE_LOINTAIN = 4;
/**
 * Le détail au loin est-il permis sur cet appareil (#715) ? `navigateur` : navigator. Non sur un téléphone à petite mémoire, en
 * économie de données ou sur une connexion lente. Un navigateur qui n'annonce rien (iPhone, Firefox) y a droit : l'image qui ralentit le
 * retire.
 */
export function lointainPermis(mobile, navigateur = {}) {
    const { deviceMemory, connection } = navigateur;
    if (!mobile) return true;
    return !(deviceMemory < MEMOIRE_LOINTAIN || connection?.saveData || /2g|3g/.test(connection?.effectiveType ?? ''));
}

/**
 * Surveillance du débit d'images. `image(maintenant)` est appelée à chaque image rendue (ms) ; elle rend le nouveau cran
 * quand il faut baisser, sinon null. La mesure se fait par fenêtres d'une seconde ; après une baisse, on attend de
 * nouveau 3 s de lenteur avant la suivante. En réglage manuel, rien ne change. La première baisse coupe le
 * post-traitement (#520 : même cran, `post` null) ; il ne revient plus dans les crans suivants. Avant elle, et même en réglage
 * manuel, les quartiers éloignés quittent leur détail (#683) ; il ne revient plus. `lointain` : true ou false (essais, ou
 * scène sans quartiers) l'emporte sur le cran de départ.
 */
export function surveillerDebit({ reglage = 'auto', mobile = false, lointain = null } = {}) {
    let actuel = cranDepart(reglage, mobile);
    if (lointain !== null) actuel = { ...actuel, lointain };
    let debutFenetre = null;
    let images = 0;
    let lentDepuis = null;
    return {
        get cran() { return actuel; },
        /** Débit de la dernière fenêtre d'une seconde (i/s), pour l'affichage `?ips`. */
        ips: null,
        image(maintenant) {
            if (debutFenetre === null) {
                debutFenetre = maintenant;
                return null;
            }
            images++;
            const ecoule = maintenant - debutFenetre;
            if (ecoule < 1000) return null;
            this.ips = (images * 1000) / ecoule;
            debutFenetre = maintenant;
            images = 0;
            if (reglage !== 'auto' && !actuel.lointain) return null;
            if (this.ips >= SEUIL_IPS) {
                lentDepuis = null;
                return null;
            }
            lentDepuis ??= maintenant - ecoule;
            if (maintenant - lentDepuis < DUREE_LENTE) return null;
            lentDepuis = null;
            if (actuel.lointain) {
                actuel = { ...actuel, lointain: false };
                return actuel;
            }
            if (actuel.post) {
                actuel = sansPostTraitement(actuel);
                return actuel;
            }
            const suivant = CRANS[CRANS.findIndex((c) => c.nom === actuel.nom) + 1];
            if (!suivant) return null;
            actuel = { ...(suivant.post ? sansPostTraitement(suivant) : suivant), lointain: false };
            return actuel;
        },
        /** Après un arrêt du rendu (onglet caché), la mesure repart de zéro : la pause n'est pas de la lenteur. */
        reprendre() {
            debutFenetre = null;
            images = 0;
            lentDepuis = null;
        },
    };
}
