/*
 * Vie de la ville (#494), sans DOM ni moteur 3D (testé par `npm test`) : passants sur leurs trajets, bateaux qui
 * tanguent, pavillons, mouettes, fumée des vapeurs. Tout est une fonction du temps (secondes) : rien à mémoriser
 * d'une image à l'autre, et `src/scene/monde.js` n'a qu'à poser les copies.
 *
 * Le plan de la scène déclare `vie` :
 *   { trajets: [{ id, points: [[x, z], …] }], vapeurs: [{ x, z, angle }], mouettes: [{ x, z, rayon, hauteur }] }.
 * Le nombre de passants et de mouettes suit le cran de qualité (src/logique/qualite.js). Mouvements réduits : foule
 * immobile (au repos, chacun à sa place de départ), bateaux et pavillons arrêtés, mouettes absentes, fumée figée.
 */
import { VITESSE_MARCHE } from './deplacement.js';

/** Passants et mouettes par cran de qualité (copies d'un même modèle : coût faible, mais pas nul sur téléphone). */
export const FOULE = {
    haute: { passants: 32, mouettes: 10 },
    moyenne: { passants: 20, mouettes: 6 },
    basse: { passants: 12, mouettes: 4 },
    minimale: { passants: 6, mouettes: 0 },
};

/** Apparences des passants (src/logique/voyage.js APPARENCES) : une silhouette animée par apparence, des copies. */
export const SILHOUETTES = ['portefaix', 'poissonniere', 'officier', 'cordier', 'marchande1880'];

/** Vitesse de marche des passants (m/s), entre ces deux bornes : plus lents que le joueur (VITESSE_MARCHE). */
export const VITESSE_MIN = 1.0;
export const VITESSE_MAX = 1.4;

const nombre = (v) => typeof v === 'number' && Number.isFinite(v);
const point = (p) => Array.isArray(p) && p.length === 2 && p.every(nombre);

/** Section `vie` du plan → { trajets, vapeurs, mouettes } sûrs (éléments abîmés ignorés) ; vide sans `vie`. */
export function lireVie(plan) {
    const vie = plan?.vie ?? {};
    const liste = (v) => (Array.isArray(v) ? v : []);
    const trajets = liste(vie.trajets)
        .filter((t) => Array.isArray(t?.points) && t.points.length >= 2 && t.points.every(point))
        .map((t) => ({ id: String(t.id ?? ''), points: t.points.map(([x, z]) => ({ x, z })) }))
        .map((t) => ({ ...t, longueur: longueurDe(t.points) }))
        .filter((t) => t.longueur > 0);
    const vapeurs = liste(vie.vapeurs).filter((v) => nombre(v?.x) && nombre(v?.z))
        .map((v) => ({ x: v.x, z: v.z, angle: nombre(v.angle) ? v.angle : 0 }));
    const mouettes = liste(vie.mouettes).filter((m) => nombre(m?.x) && nombre(m?.z))
        .map((m) => ({ x: m.x, z: m.z, rayon: nombre(m.rayon) ? m.rayon : 20, hauteur: nombre(m.hauteur) ? m.hauteur : 15 }));
    return { trajets, vapeurs, mouettes };
}

function longueurDe(points) {
    let l = 0;
    for (let i = 1; i < points.length; i++) l += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
    return l;
}

/** Nombres de passants et de mouettes pour un cran ({ nom } de qualite.js) ; aucune mouette en mouvements réduits. */
export function foule(cran, { reduit = false, trajets = 1, cercles = 1 } = {}) {
    const f = FOULE[cran?.nom] ?? FOULE.minimale;
    return { passants: trajets > 0 ? f.passants : 0, mouettes: reduit || cercles === 0 ? 0 : f.mouettes };
}

/** Tirage reproductible dans [0, 1) (même foule à chaque partie, et dans les tests). */
function tirage(n) {
    const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
    return s - Math.floor(s);
}

/** Vitesse (m/s) des passants d'une silhouette : tous ceux d'une silhouette partagent son animation de marche. */
export function vitesseSilhouette(silhouette) {
    return VITESSE_MIN + tirage(silhouette + 101) * (VITESSE_MAX - VITESSE_MIN);
}

/**
 * Passants 0 à n-1, répartis tour à tour sur les trajets : { trajet (indice), silhouette (indice dans SILHOUETTES),
 * depart (m le long de l'aller-retour), vitesse (m/s, celle de sa silhouette) }. Les premiers restent les mêmes quand
 * n change : passer d'un cran à l'autre ajoute ou retire des passants sans déplacer les autres.
 */
export function passants(n, trajets) {
    if (!trajets.length) return [];
    return Array.from({ length: n }, (_, i) => {
        const t = trajets[i % trajets.length];
        return {
            trajet: i % trajets.length,
            silhouette: i % SILHOUETTES.length,
            depart: tirage(i + 1) * 2 * t.longueur,
            vitesse: vitesseSilhouette(i % SILHOUETTES.length),
        };
    });
}

/** Vitesse de l'animation de marche d'une silhouette (1 = celle du joueur à VITESSE_MARCHE) : pas de pied qui glisse. */
export function vitesseAnimation(silhouette) {
    return vitesseSilhouette(silhouette) / VITESSE_MARCHE;
}

/**
 * Position du passant au temps `secondes` : il fait l'aller-retour sur son trajet. Rend { x, z, angle, allure } ;
 * en mouvements réduits, il reste à sa place de départ, au repos.
 */
export function positionPassant(passant, trajet, secondes, { reduit = false } = {}) {
    const tour = 2 * trajet.longueur;
    const s = ((passant.depart + (reduit ? 0 : secondes * passant.vitesse)) % tour + tour) % tour;
    const aller = s <= trajet.longueur;
    let reste = aller ? s : tour - s;
    const pts = trajet.points;
    for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const l = Math.hypot(b.x - a.x, b.z - a.z);
        if (reste <= l || i === pts.length - 1) {
            const t = l ? Math.min(1, reste / l) : 0;
            const dx = aller ? b.x - a.x : a.x - b.x;
            const dz = aller ? b.z - a.z : a.z - b.z;
            return {
                x: a.x + (b.x - a.x) * t,
                z: a.z + (b.z - a.z) * t,
                angle: Math.atan2(dx, dz), // même convention que le personnage (avant vers +z à l'angle 0)
                allure: reduit ? 'repos' : 'marche',
            };
        }
        reste -= l;
    }
    return null; // inatteignable : trajet d'au moins deux points
}

/**
 * Tangage d'un bateau : { roulis, tangage (radians), pilonnement (m) }, houle lente, déphasée par bateau (`phase`) ;
 * `ampleur` 1 pour une barque, moins pour un grand voilier. Mouvements réduits : bateau immobile (tout à 0).
 */
export function balancement(secondes, phase, { ampleur = 1, reduit = false } = {}) {
    if (reduit) return { roulis: 0, tangage: 0, pilonnement: 0 };
    return {
        roulis: ampleur * 0.05 * Math.sin(secondes * 1.3 + phase),
        tangage: ampleur * 0.025 * Math.sin(secondes * 0.9 + phase * 1.7),
        pilonnement: ampleur * 0.08 * Math.sin(secondes * 1.1 + phase * 0.6),
    };
}

/** Phase d'un bateau d'après sa place : deux voisins ne tanguent pas ensemble. */
export function phaseDe(x, z) {
    return (x * 0.37 + z * 0.61) % (2 * Math.PI);
}

/** Pavillon qui claque au vent : écart (radians) autour de sa direction ; 0 en mouvements réduits. */
export function claquement(secondes, phase, { reduit = false } = {}) {
    return reduit ? 0 : 0.35 * Math.sin(secondes * 3.1 + phase) + 0.1 * Math.sin(secondes * 7.3 + phase * 2);
}

/**
 * Mouette `i` sur son cercle `cercle` { x, z, rayon, hauteur } : { x, y, z, angle (cap), inclinaison (radians) }.
 * Vol plané en rond, un peu de haut en bas ; deux mouettes d'un même cercle n'y sont pas au même endroit.
 */
export function vol(cercle, i, secondes) {
    const sens = i % 2 ? -1 : 1;
    const vitesse = (5 + tirage(i + 201) * 3) / cercle.rayon; // 5 à 8 m/s
    const a = sens * secondes * vitesse + tirage(i + 301) * 2 * Math.PI;
    const x = cercle.x + cercle.rayon * Math.cos(a);
    const z = cercle.z + cercle.rayon * Math.sin(a);
    // Direction du vol : la tangente au cercle dans le sens de rotation
    const dx = -Math.sin(a) * sens;
    const dz = Math.cos(a) * sens;
    return {
        x, z,
        y: cercle.hauteur + 1.5 * Math.sin(secondes * 0.7 + i),
        angle: Math.atan2(dx, dz),
        inclinaison: -sens * 0.35,
    };
}

/** Durée (s) d'une bouffée de fumée, de la cheminée à sa dissipation. */
export const DUREE_BOUFFEE = 6;

/**
 * Bouffée `k` sur `n` d'une cheminée au temps `secondes` : { montee (m), derive (m, sous le vent), taille (m) }. Elle
 * grossit en montant puis se dissout (rétrécit) à la fin. Mouvements réduits : panache figé (bouffées à leur place
 * du temps 0).
 */
export function bouffee(k, n, secondes, { reduit = false } = {}) {
    const t = reduit ? 0 : secondes;
    const u = (((t / DUREE_BOUFFEE + k / n) % 1) + 1) % 1;
    const fin = u > 0.75 ? (1 - u) / 0.25 : 1;
    return { montee: 0.5 + u * 8, derive: u * u * 9, taille: (1.2 + u * 3) * fin };
}
