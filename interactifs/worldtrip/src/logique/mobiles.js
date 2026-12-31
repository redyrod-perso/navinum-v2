/*
 * Obstacles mobiles (#784), sans DOM ni moteur 3D (testé par `npm test`) : passants et véhicules en circuit affichés. On glisse autour
 * d'eux ; quand ils arrivent sur quelqu'un, il est écarté de côté, en douceur. Eux gardent leur trajet et leur horaire.
 *
 * Un mobile : { x, z, angle, vitesse (m/s), demiLargeur, arriere, avant (m, dans son repère), rayon } ; un cercle a ses trois cotes à 0.
 * Ils ne sont ni dans la grille des obstacles, ni dans le calcul d'un chemin, ni dans le recul de la caméra : la liste (les plus proches)
 * est refaite à chaque image. Sans place à côté d'un mobile (entre une calèche et un mur), on le traverse : personne n'est jamais coincé.
 */
import { PAS_MAX, RAYON, allure, avancer, libre, pasPersonnage } from './deplacement.js';

/** Rayon au sol (m) d'un passant, comme un habitant à son poste (vie.js POSTE). */
export const RAYON_PASSANT = 0.3;
export const MOBILES = Object.freeze({
    portee: 9, // m : au-delà, un mobile ne compte pas (un attelage dépasse de 4,1 m devant son milieu)
    vitesse: 2.6, // m/s : vitesse à laquelle on est écarté
    avance: 0.6, // s : on s'écarte avant le choc
    jeu: 0.02, // m entre les deux, une fois écarté
    garde: 0.4, // s : le côté choisi autour d’un mobile arrêté est gardé, sinon on hésiterait entre deux
    patience: 4, // s : gêné si longtemps sans sortir d'un cercle de `sortie` m, on traverse (une impasse de passants)
    sortie: 3,
    emmene: 1, // s : gêné si longtemps par un passant en marche sans avancer là où l'on va (moins de `avancee` m/s), on passe derrière lui (#837)
    avancee: 0.5,
    contour: 0.05, // m : le tour d'un mobile est essayé d'un peu plus loin
});

export const mobilePassant = ({ x, z, angle }, vitesse) => ({ x, z, angle, vitesse, demiLargeur: 0, arriere: 0, avant: 0, rayon: RAYON_PASSANT });
export const mobileVehicule = ({ x, z, angle }, { demiLargeur, arriere, avant }, vitesse) => ({ x, z, angle, vitesse, demiLargeur, arriere, avant, rayon: 0 });
/** Le joueur, que son compagnon contourne aussi. */
export const mobileJoueur = ({ x, z, angle, vitesse = 0 }) => ({ x, z, angle, vitesse, demiLargeur: 0, arriere: 0, avant: 0, rayon: RAYON });

/** Mobiles à moins de MOBILES.portee m de `p`. */
export const mobilesPres = (mobiles, p) => mobiles.filter((m) => (m.x - p.x) ** 2 + (m.z - p.z) ** 2 < MOBILES.portee ** 2);

const borner = (v, min, max) => Math.max(min, Math.min(max, v));
/** Repère du mobile : `a` vers son avant, `s` de côté. */
function dansSonRepere(m, x, z) {
    const [sin, cos] = [Math.sin(m.angle), Math.cos(m.angle)];
    return { a: (x - m.x) * sin + (z - m.z) * cos, s: (x - m.x) * cos - (z - m.z) * sin };
}
function auSol(m, a, s) {
    const [sin, cos] = [Math.sin(m.angle), Math.cos(m.angle)];
    return { x: m.x + a * sin + s * cos, z: m.z + a * cos - s * sin };
}

/** Le cercle (x, z, rayon) touche-t-il le mobile ? */
export function toucheMobile(m, x, z, rayon) {
    const { a, s } = dansSonRepere(m, x, z);
    return Math.hypot(a - borner(a, m.arriere, m.avant), s - borner(s, -m.demiLargeur, m.demiLargeur)) < m.rayon + rayon;
}
const surUnMobile = (mobiles, x, z, rayon) => mobiles.some((m) => toucheMobile(m, x, z, rayon));

const dansLaPlace = (x, z, l, r) => x >= l.minX + r && x <= l.maxX - r && z >= l.minZ + r && z <= l.maxZ - r;
/** Aller tout droit de `p` à `q` sans mur, eau ni limite, et sans mobile à l'arrivée. */
function voieVers(p, q, { obstacles, limites, rayon }, autres) {
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 0.15));
    for (let i = 1; i <= n; i++) {
        const [x, z] = [p.x + ((q.x - p.x) * i) / n, p.z + ((q.z - p.z) * i) / n];
        if (!dansLaPlace(x, z, limites, rayon) || !libre(x, z, rayon, obstacles)) return false;
    }
    return !surUnMobile(autres, q.x, q.z, rayon);
}

/** Tour d'un mobile, à `r` m de lui : douze points { x, z, na, ns (vers l'extérieur, dans son repère) }, dans l'ordre. */
function contourDe(m, r) {
    const coins = [[m.avant, m.demiLargeur], [m.avant, -m.demiLargeur], [m.arriere, -m.demiLargeur], [m.arriere, m.demiLargeur]];
    return Array.from({ length: 12 }, (_, k) => {
        const [a, s] = coins[Math.floor(k / 3)];
        const t = ((75 - 30 * k) * Math.PI) / 180;
        return { ...auSol(m, a + r * Math.cos(t), s + r * Math.sin(t)), na: Math.cos(t), ns: Math.sin(t) };
    });
}

const milieuProche = (p, a, b) => {
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const t = borner(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
    return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
};

/** Sens du tour (1 ou -1) où l'on contourne `m` par le chemin le plus court, parmi `essais`, pour aller vers (ux, uz) vu de lui ; 0 : aucun n'est libre. */
function sensDuTour(p, ux, uz, m, contexte, autres, essais = [1, -1]) {
    const tour = contourDe(m, m.rayon + contexte.rayon + MOBILES.contour);
    const [sin, cos] = [Math.sin(m.angle), Math.cos(m.angle)];
    const [ua, us] = [ux * sin + uz * cos, ux * cos - uz * sin];
    let bord = 0; // le côté du tour où il est : du point `bord` au suivant
    let proche = Infinity;
    for (let k = 0; k < 12; k++) {
        const d = milieuProche(p, tour[k], tour[(k + 1) % 12]);
        if (d < proche) [bord, proche] = [k, d];
    }
    let choix = 0;
    let court = Infinity;
    for (const sens of essais) {
        let ici = p;
        let longueur = 0;
        for (let n = 0; n < 12; n++) {
            const la = tour[(bord + (sens > 0 ? 1 + n : 12 - n)) % 12];
            longueur += Math.hypot(la.x - ici.x, la.z - ici.z);
            if (longueur >= court || !voieVers(ici, la, contexte, autres)) break;
            ici = la;
            if (la.na * ua + la.ns * us < -1e-6) continue; // encore devant lui
            [choix, court] = [sens, longueur];
            break;
        }
    }
    return choix;
}

/** Un pas de `longueur` m le long de `m`, dans le sens `sens` du tour, à fleur de lui. */
function longer(p, m, sens, longueur, rayon) {
    const { a, s } = dansSonRepere(m, p.x, p.z);
    const bord = (x, y) => [borner(x, m.arriere, m.avant), borner(y, -m.demiLargeur, m.demiLargeur)];
    let [ca, cs] = bord(a, s);
    const d = Math.hypot(a - ca, s - cs) || 1;
    let [na, ns] = [(a - ca) / d, (s - cs) / d];
    const [a2, s2] = [a + ns * sens * longueur, s - na * sens * longueur];
    [ca, cs] = bord(a2, s2);
    const d2 = Math.hypot(a2 - ca, s2 - cs) || 1;
    [na, ns] = [(a2 - ca) / d2, (s2 - cs) / d2];
    const r = Math.max(d2, m.rayon + rayon + MOBILES.jeu);
    return auSol(m, ca + na * r, cs + ns * r);
}

/**
 * Écarte `p` des mobiles qui sont sur lui, ou qui arrivent sur lui. `contexte` : { mobiles, obstacles, limites, rayon, dt (s), allant :
 * sa vitesse voulue { x, z } (m/s) }. On s'écarte de côté, jamais devant (un cheval le pousserait tout le long de la rue), vers une place
 * libre. Rend { x, z, cotes : Map mobile → côté où l'on s'écarte } ; sans place d'aucun côté, il est traversé (absent de `cotes`).
 */
export function ecarter(p, contexte) {
    const { mobiles, obstacles, limites, rayon, dt, allant = { x: 0, z: 0 } } = contexte;
    let { x, z } = p;
    const cotes = new Map();
    for (const m of mobiles) {
        const { a, s } = dansSonRepere(m, x, z);
        const large = m.demiLargeur + m.rayon + rayon;
        if (Math.abs(s) >= large) continue;
        if (!toucheMobile(m, x, z, rayon)) {
            // Il arrive : on s'écarte un peu avant, sauf si l'on est en train de passer devant lui
            const [sin, cos] = [Math.sin(m.angle), Math.cos(m.angle)];
            const approche = m.vitesse - (allant.x * sin + allant.z * cos);
            if (m.vitesse <= 0 || approche <= 0 || Math.abs(allant.x * cos - allant.z * sin) > 0.5) continue;
            const devant = a - m.avant - m.rayon - rayon;
            if (a <= m.avant || devant > Math.min(3, approche * MOBILES.avance)) continue;
        }
        const autres = mobiles.filter((o) => o !== m);
        for (const cote of s >= 0 ? [1, -1] : [-1, 1]) {
            const but = auSol(m, a, cote * (large + MOBILES.jeu));
            if (!voieVers({ x, z }, but, { obstacles, limites, rayon }, autres)) continue;
            const d = Math.hypot(but.x - x, but.z - z);
            const part = Math.min(1, (MOBILES.vitesse * Math.min(dt, PAS_MAX)) / d);
            ({ x, z } = avancer({ x, z }, { x: (but.x - x) * part, z: (but.z - z) * part }, obstacles, limites, rayon));
            cotes.set(m, cote);
            break;
        }
    }
    return { x, z, cotes };
}

/**
 * avancer() (deplacement.js) parmi les mobiles : il glisse autour d'eux, par le côté libre le plus court ; sans passage, il traverse.
 * `contexte` : celui d'ecarter() ; `cotes` : les siennes, on ne revient pas vers un mobile qui nous écarte ; `tour` : celui rendu à l'image
 * d'avant (le côté choisi). Rend { x, z, gene : un mobile était sur son passage, tour }.
 */
export function avancerParmi(p, deplacement, contexte, cotes = new Map(), tour = null) {
    const { mobiles, obstacles, limites, rayon, dt } = contexte;
    let { x: dx, z: dz } = deplacement;
    for (const [m, cote] of cotes) {
        const [sin, cos] = [Math.sin(m.angle), Math.cos(m.angle)];
        const s = dx * cos - dz * sin;
        if (s * cote < 0) [dx, dz] = [dx - s * cos, dz + s * sin];
    }
    let { x, z } = p;
    const longueur = Math.hypot(dx, dz);
    if (longueur === 0) return { x, z, gene: cotes.size > 0, tour: null };
    const passes = new Set(tour?.traverse ? mobiles : mobiles.filter((m) => toucheMobile(m, x, z, rayon))); // déjà sur lui : ecarter() s'en occupe
    const n = Math.ceil(longueur / (rayon / 2));
    const [ux, uz, l] = [dx / longueur, dz / longueur, longueur / n];
    let sens = tour?.sens ?? 0;
    let gene = false;
    const sur = (q) => mobiles.find((m) => !passes.has(m) && toucheMobile(m, q.x, q.z, rayon));
    /** Sens où contourner `m` : celui déjà pris autour d’un mobile arrêté, sinon le plus court, d'abord à l'écart des autres mobiles. */
    const choisir = (m) => {
        // Vu du mobile : on passe derrière un passant qui traverse, au lieu de l'accompagner
        const v = longueur / Math.max(dt, 1e-3);
        const essayer = (autres, essais) => sensDuTour({ x, z }, ux * v - m.vitesse * Math.sin(m.angle), uz * v - m.vitesse * Math.cos(m.angle), m, contexte, autres, essais);
        const autres = mobiles.filter((o) => o !== m && !passes.has(o));
        // Il nous emmène avec lui : on longe son flanc vers l'arrière, du côté où l'on est
        const derriere = m.vitesse && tour && estEmmene(tour) ? [dansSonRepere(m, x, z).s >= 0 ? -1 : 1] : null;
        return (sens && !m.vitesse && essayer([], [sens])) || (derriere && essayer(autres, derriere)) || essayer(autres) || essayer([]);
    };
    for (let i = 0; i < n; i++) {
        let q = avancer({ x, z }, { x: ux * l, z: uz * l }, obstacles, limites, rayon);
        // Un passant, puis celui d'à côté… : on longe chacun à son tour, dans le même sens
        for (let essai = 0, m = sur(q); m; m = sur(q), essai++) {
            gene = true;
            if (essai > 4) {
                q = { x, z };
                break;
            }
            const choix = choisir(m);
            if (!choix) {
                passes.add(m);
                continue;
            }
            sens = choix;
            const la = longer({ x, z }, m, sens, l, rayon);
            q = avancer({ x, z }, { x: la.x - x, z: la.z - z }, obstacles, limites, rayon);
        }
        ({ x, z } = q);
    }
    return { x, z, gene: gene || cotes.size > 0, tour: suiteDuTour(tour, { x, z, sens, gene, dt, avance: avanceVers(deplacement, tour?.ici ?? p, { x, z }), touche: mobiles.some((m) => toucheMobile(m, x, z, rayon)) }) };
}

/** Mètres faits de `a` à `b` là où il veut aller (`voulu`), l'écart que lui a imposé un passant compris : d'une image à l'autre. */
const avanceVers = (voulu, a, b) => ((b.x - a.x) * voulu.x + (b.z - a.z) * voulu.z) / Math.hypot(voulu.x, voulu.z);
const estEmmene = ({ gene, avance }) => gene > MOBILES.emmene && avance < gene * MOBILES.avancee;

/**
 * Le côté choisi, et depuis quand il est gêné au même endroit : { sens, x, z, ici { x, z }, gene (s), avance (m, là où il veut aller), repos (s), traverse } ;
 * null : plus rien ne le gêne. Emmené par un passant loin de là où il va, il est toujours gêné (#837).
 */
function suiteDuTour(tour, { x, z, sens, gene, dt, avance, touche }) {
    if (!gene && !tour) return null;
    const t = tour ?? { x, z, gene: 0, avance: 0, repos: 0, traverse: false };
    const repos = gene || (t.traverse && touche) ? 0 : t.repos + dt;
    if (repos > MOBILES.garde) return null;
    const parti = Math.hypot(x - t.x, z - t.z) > MOBILES.sortie && !estEmmene(t);
    const duree = (parti ? 0 : t.gene) + dt;
    return { ...(parti ? { x, z } : { x: t.x, z: t.z }), ici: { x, z }, sens, gene: duree, avance: (parti ? 0 : t.avance) + avance, repos, traverse: t.traverse || duree > MOBILES.patience };
}

/** pasPersonnage() (deplacement.js) parmi les `mobiles` ; rend en plus `gene` et `tour`, à redonner dans `etat`. Arrêté et écarté, il marche sans se retourner. */
export function pasParmi(etat, commande, { mobiles = [], ...options }) {
    if (!mobiles.length) return { ...pasPersonnage(etat, commande, options), gene: false, tour: null };
    const { dt, obstacles, limites } = options;
    const temps = borner(dt, 0, PAS_MAX);
    const contexte = { mobiles, obstacles, limites, rayon: RAYON, dt: temps };
    let suite = null;
    const deplacer = (p, d) => {
        const place = etat.tour?.traverse ? { x: p.x, z: p.z, cotes: new Map() } : ecarter(p, { ...contexte, allant: temps ? { x: d.x / temps, z: d.z / temps } : d });
        suite = avancerParmi(place, d, contexte, place.cotes, etat.tour);
        return { x: suite.x, z: suite.z };
    };
    const pas = pasPersonnage(etat, commande, { ...options, deplacer });
    if (suite) return { ...pas, gene: suite.gene, tour: suite.tour };
    const { x, z } = deplacer(etat, { x: 0, z: 0 });
    const vitesse = temps ? Math.hypot(x - etat.x, z - etat.z) / temps : 0;
    return { ...pas, x, z, vitesse, allure: allure(vitesse), gene: suite.gene, tour: null };
}

/**
 * Étape d'un trajet recouverte par un mobile : un point juste à côté de lui, d'où continuer vers `suivante` (null : dernière étape) ;
 * l'étape elle-même si rien ne la recouvre, ou s'il n'y a pas de place autour.
 */
export function etapeDegagee(etape, suivante, position, contexte) {
    const { mobiles, rayon } = contexte;
    const m = mobiles.find((o) => toucheMobile(o, etape.x, etape.z, rayon));
    if (!m) return etape;
    const autres = mobiles.filter((o) => o !== m);
    const loin = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const cout = (p) => loin(p, etape) + (suivante ? loin(p, suivante) + loin(p, position) : 0);
    const places = contourDe(m, m.rayon + rayon + MOBILES.contour).sort((a, b) => cout(a) - cout(b));
    const bon = places.find((p) => voieVers(etape, p, contexte, autres) && (!suivante || voieVers(p, suivante, contexte, [])));
    return bon ? { x: bon.x, z: bon.z } : etape;
}
