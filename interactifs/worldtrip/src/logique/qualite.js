/*
 * Qualité d'affichage, sans DOM ni moteur 3D (testé par `npm test`).
 *
 * Réglage du joueur : 'auto' (défaut), 'basse' ou 'haute'. En automatique, on part de « haute » sur ordinateur et de
 * « basse » sur téléphone, puis on baisse d'un cran quand l'image tombe sous 30 i/s pendant 3 s ; on ne remonte jamais
 * (pas de va-et-vient). Chaque cran règle la résolution de rendu, la distance d'affichage et les effets.
 */

/**
 * Du plus beau au plus léger. `densite` : pixels de rendu par pixel CSS, au plus (un écran de densité 3 rendu à 1 en
 * « basse » ; un écran de densité 1 reste net jusqu'à « basse ») ; `distance` : distance d'affichage (m), au-delà la
 * brume ; `effets` : eau qui scintille ; `recul` : recul maximal de la caméra (m, #521), plus court dans les crans
 * légers pour que le personnage reste net devant leur brume plus proche ; `ciel` : ciel peint et lumière
 * d'environnement (#520, src/scene/ciel.js), actifs dans tous les crans (ils ne coûtent presque rien : un appel de
 * dessin, 0,5 Mo de textures). L'occlusion ambiante, cuite dans les modèles (outils/blender/marseille.py), vaut aussi
 * pour tous les crans.
 */
export const CRANS = [
    { nom: 'haute', densite: 2, distance: 160, effets: true, recul: 30, ciel: true },
    { nom: 'moyenne', densite: 1.5, distance: 110, effets: true, recul: 30, ciel: true },
    { nom: 'basse', densite: 1, distance: 80, effets: false, recul: 20, ciel: true },
    { nom: 'minimale', densite: 0.75, distance: 55, effets: false, recul: 14, ciel: true },
];

/**
 * Budgets des crans légers (téléphone, #520) : au plus `appels` appels de dessin, `triangles` triangles dessinés et
 * `textures` octets de textures, à tout endroit du parcours de mesure (outils/mesure/parcours.mjs). Fixés d'après
 * les mesures du 19/12 (« basse » : 163 appels, 147 k triangles, 1,9 Mo au pire, ferry et quai des Belges), avec de
 * la marge pour les parties suivantes ; un téléphone ferme l'onglet si ses textures débordent. L'outil `?perf=1`
 * signale un dépassement. Vérifiés par tests/qualite.test.js sur les mesures enregistrées (outils/mesure/reference.json).
 */
export const BUDGETS = {
    basse: { appels: 250, triangles: 250000, textures: 24 * 1048576 },
    minimale: { appels: 200, triangles: 200000, textures: 16 * 1048576 },
};

/** Ce qui dépasse le budget du cran (noms des mesures : 'appels', 'triangles', 'textures'), [] sans budget. */
export function depassements(nomCran, releve) {
    const budget = BUDGETS[nomCran];
    if (!budget) return [];
    return Object.keys(budget).filter((k) => releve[k] > budget[k]);
}

/** La brume commence à cette part de la distance d'affichage (monde.js : fogStart). */
export const DEBUT_BRUME = 0.45;
/** Le personnage reste à cette part au plus du début de la brume : bien net, même sur une petite scène (#521). */
export const PART_NETTE = 0.6;

/**
 * Recul maximal de la caméra pour un cran (#521) : celui du cran, et jamais au-delà de PART_NETTE du début de la brume
 * (`vue` : multiplicateur de la distance d'affichage du plan, `plan.vue`). Au moins 12 m (vue d'ensemble possible).
 */
export function reculMaximal(cranChoisi, vue = 1) {
    const net = cranChoisi.distance * vue * DEBUT_BRUME * PART_NETTE;
    return Math.max(12, Math.min(cranChoisi.recul, net));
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

/**
 * Surveillance du débit d'images. `image(maintenant)` est appelée à chaque image rendue (ms) ; elle rend le nouveau cran
 * quand il faut baisser, sinon null. La mesure se fait par fenêtres d'une seconde ; après une baisse, on attend de
 * nouveau 3 s de lenteur avant la suivante. En réglage manuel, rien ne change.
 */
export function surveillerDebit({ reglage = 'auto', mobile = false } = {}) {
    let actuel = cranDepart(reglage, mobile);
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
            if (reglage !== 'auto') return null;
            if (this.ips >= SEUIL_IPS) {
                lentDepuis = null;
                return null;
            }
            lentDepuis ??= maintenant - ecoule;
            if (maintenant - lentDepuis < DUREE_LENTE) return null;
            const suivant = CRANS[CRANS.indexOf(actuel) + 1];
            lentDepuis = null;
            if (!suivant) return null;
            actuel = suivant;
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
