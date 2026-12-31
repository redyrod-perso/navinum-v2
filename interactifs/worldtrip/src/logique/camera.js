/*
 * Caméra à la 3e personne, sans DOM ni moteur 3D (testé par `npm test`). Repère et angles : voir deplacement.js.
 *
 * La caméra tourne autour d'un point au-dessus des épaules du personnage : `lacet` est la direction horizontale dans
 * laquelle elle regarde, `tangage` sa hauteur (0 = à l'horizontale, vers π/2 = au-dessus), `distance` son recul. Elle
 * ne reste jamais derrière un mur : son recul est raccourci, en ~0,2 s, jusqu'au premier obstacle (boîte, cercle ou polygone exact)
 * sur un faisceau de cinq rayons, revient avec un délai (hystérésis), et la caméra monte si le recul devient trop court.
 */
import { touche } from './deplacement.js';
import { obstaclesPres } from './grille.js';
import { dansPolygone } from './terrain.js';

export const HAUTEUR_VISEE = 1.5;
export const TANGAGE_MIN = 0.05;
export const TANGAGE_MAX = 1.25;
export const DISTANCE_MIN = 2;
/**
 * Plus bas que TANGAGE_MIN, le joueur lève les yeux (#810) : la caméra reste où elle est et le regard monte, jusqu'à ce réglage (assez pour
 * le sommet d'une tour dont on est au pied).
 */
export const TANGAGE_YEUX = -0.95;
/**
 * Recul maximal (#517, #525) : jusqu'à une vue de dessus pour se repérer dans une grande scène. L'angle choisi par le joueur est gardé
 * jusqu'à PART_DESSUS du recul maximal (#810), puis la caméra monte vers TANGAGE_DESSUS (TANGAGE_ENSEMBLE si ce maximum ne dépasse pas
 * DISTANCE_ENSEMBLE). Les crans et les petites scènes le bornent plus court (qualite.js reculMaximal()).
 */
export const DISTANCE_MAX = 90;
export const PART_DESSUS = 0.55;
/** Recul (m) jusqu'auquel le regard reste relevé derrière le joueur. */
export const DISTANCE_MONTEE = 8;
/** Vue d'ensemble plongeante (le recul maximal de #521) : au-delà, la vue de dessus (#525). */
export const DISTANCE_ENSEMBLE = 30;
export const TANGAGE_ENSEMBLE = 0.9;
/** Vue de dessus (#525) : la caméra regarde presque à la verticale (72°), jamais tout à fait (visée indéfinie). */
export const TANGAGE_DESSUS = TANGAGE_MAX;
/** Facteur de recul d'un appui sur + ou − (bouton ou touche). */
export const PAS_TOUCHE = 1.3;
/** Vitesse du lissage du zoom (par seconde) : le recul affiché rejoint le recul voulu en ~0,3 s. */
export const VITESSE_ZOOM = 10;
/** Écart gardé entre la caméra et le mur qui l'arrête (m), et recul minimal quand un mur est tout près. */
export const MARGE = 0.3;
export const RECUL_MIN = 0.6;

/**
 * Vue par défaut derrière le joueur (#713) : assez basse, et le regard relevé, pour montrer le haut des toits et un bout de ciel
 * au-dessus de lui, ses pieds compris.
 */
export const RECUL_JOUEUR = 6;
export const TANGAGE_JOUEUR = 0.24;
export const REGARD_JOUEUR = 0.15;
/** Recul (m) à partir duquel le regard n'est plus relevé : la vue d'ensemble et la vue de dessus montrent le sol. */
export const DISTANCE_SANS_REGARD = 20;

export function cameraDepart(angle) {
    return { lacet: angle, tangage: TANGAGE_JOUEUR, distance: RECUL_JOUEUR };
}

/** De combien le regard se relève (radians) derrière le joueur à ce recul : entier jusqu'à DISTANCE_MONTEE, puis de moins en moins. */
export function regardJoueur(distance) {
    const t = borner((distance - DISTANCE_MONTEE) / (DISTANCE_SANS_REGARD - DISTANCE_MONTEE), 0, 1);
    return REGARD_JOUEUR * (1 - t * t * (3 - 2 * t));
}

/**
 * Part de la sensibilité du menu appliquée au doigt (#521) : sur un petit écran, un glissement du doigt couvre une
 * grande part de l'écran et la sensibilité réglée pour la souris fait tourner trop vite. La souris garde la sensibilité
 * du menu telle quelle.
 */
export const FACTEUR_TOUCHER = 0.5;

/**
 * Tourne la caméra d'un glissement (dx, dy) en pixels (souris bouton enfoncé, ou doigt à droite de l'écran).
 * `sensibilite` : radians par pixel ; `inverser` : axe vertical inversé (réglage du menu) ; `toucher` : glissement
 * d'un doigt (sensibilité multipliée par FACTEUR_TOUCHER).
 */
export function orbiter(camera, dx, dy, { sensibilite = 0.005, inverser = false, toucher = false } = {}) {
    const sens = inverser ? -1 : 1;
    const k = toucher ? sensibilite * FACTEUR_TOUCHER : sensibilite;
    return {
        ...camera,
        lacet: camera.lacet - dx * k,
        tangage: borner(camera.tangage + sens * dy * k, TANGAGE_YEUX, TANGAGE_MAX),
    };
}

/** De combien le joueur lève les yeux (radians, ≥ 0) avec ce réglage ; la caméra, elle, ne descend pas sous TANGAGE_MIN. */
export const leverDesYeux = (tangage) => Math.max(0, TANGAGE_MIN - tangage);

/**
 * Zoom : `facteur` > 1 recule (molette vers soi, doigts qui se rapprochent), < 1 avance ; borné à `max` (recul maximal
 * du cran de qualité, qualite.js reculMaximal(), #521). Un recul déjà au-delà de `max` (le cran vient de baisser) y est
 * ramené d'abord : avancer d'un pas se voit aussitôt.
 */
export function zoomer(camera, facteur, max = DISTANCE_MAX) {
    const haut = Math.max(DISTANCE_MIN, Math.min(max, DISTANCE_MAX));
    return { ...camera, distance: borner(Math.min(camera.distance, haut) * facteur, DISTANCE_MIN, haut) };
}

/** Recul → part de 0 (tout près) à 1 (le plus loin), en proportions égales comme le pincement : curseur du menu (#765). */
export function partDuRecul(distance, max = DISTANCE_MAX) {
    const haut = Math.max(DISTANCE_MIN, Math.min(max, DISTANCE_MAX));
    return haut > DISTANCE_MIN ? Math.log(borner(distance, DISTANCE_MIN, haut) / DISTANCE_MIN) / Math.log(haut / DISTANCE_MIN) : 0;
}

/** L'inverse : le recul de cette part. */
export function reculDeLaPart(part, max = DISTANCE_MAX) {
    const haut = Math.max(DISTANCE_MIN, Math.min(max, DISTANCE_MAX));
    return DISTANCE_MIN * (haut / DISTANCE_MIN) ** borner(part, 0, 1);
}

/** Point visé (au-dessus des épaules du personnage en { x, z }). */
export function visee(personnage) {
    return { x: personnage.x, y: (personnage.y ?? 0) + HAUTEUR_VISEE, z: personnage.z };
}

/** Direction unitaire du point visé vers la caméra. */
export function directionRecul(camera) {
    const h = Math.cos(camera.tangage);
    return { x: -Math.sin(camera.lacet) * h, y: Math.sin(camera.tangage), z: -Math.cos(camera.lacet) * h };
}

/**
 * Distance parcourue depuis `origine` dans `direction` (unitaire) avant d'entrer dans une boîte (min, max), ou
 * Infinity. Méthode des tranches ; une origine déjà dans la boîte ne compte pas (0 serait un faux blocage).
 */
export function distanceBoite(origine, direction, boite) {
    let entree = -Infinity;
    let sortie = Infinity;
    const axes = ['x', 'y', 'z'];
    for (let i = 0; i < 3; i++) {
        const o = origine[axes[i]];
        const d = direction[axes[i]];
        if (Math.abs(d) < 1e-9) {
            if (o < boite.min[i] || o > boite.max[i]) return Infinity;
            continue;
        }
        let t1 = (boite.min[i] - o) / d;
        let t2 = (boite.max[i] - o) / d;
        if (t1 > t2) [t1, t2] = [t2, t1];
        entree = Math.max(entree, t1);
        sortie = Math.min(sortie, t2);
        if (entree > sortie) return Infinity;
    }
    return entree > 0 ? entree : Infinity;
}

/**
 * Distance parcourue depuis `origine` dans `direction` (unitaire) avant d'entrer dans le prisme vertical d'un polygone
 * au sol (`polygone` [[x, z], …], du bas `min[1]` au haut `max[1]`, #518), ou Infinity. Le polygone exact, pas sa boîte
 * englobante : dans une rue de biais, le point visé est souvent dans la boîte d'un immeuble sans être dans l'immeuble.
 * Une origine déjà dans le prisme ne compte pas (comme distanceBoite).
 */
export function distancePrisme(origine, direction, { min, max, polygone }) {
    // Tranche verticale [bas, haut] → intervalle [t0, t1] du rayon
    let t0 = 0;
    let t1 = Infinity;
    if (Math.abs(direction.y) < 1e-9) {
        if (origine.y < min[1] || origine.y > max[1]) return Infinity;
    } else {
        let a = (min[1] - origine.y) / direction.y;
        let b = (max[1] - origine.y) / direction.y;
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a);
        t1 = Math.min(t1, b);
        if (t0 > t1) return Infinity;
    }
    // Traversées des côtés du polygone par le rayon au sol (paramètre t du rayon 3D)
    const traversees = [];
    for (let i = 0, j = polygone.length - 1; i < polygone.length; j = i++) {
        const [ax, az] = polygone[j];
        const [bx, bz] = polygone[i];
        const ex = bx - ax;
        const ez = bz - az;
        const det = direction.x * ez - direction.z * ex;
        if (Math.abs(det) < 1e-12) continue; // côté parallèle au rayon
        const wx = ax - origine.x;
        const wz = az - origine.z;
        const t = (wx * ez - wz * ex) / det;
        const u = (wx * direction.z - wz * direction.x) / det;
        if (t > 0 && u >= 0 && u < 1) traversees.push(t);
    }
    traversees.sort((p, q) => p - q);
    let dedans = dansPolygone(origine.x, origine.z, polygone);
    if (dedans && t0 === 0) return Infinity; // origine dans le prisme
    let debut = 0;
    for (const t of [...traversees, Infinity]) {
        // Segment [debut, t] dans le polygone au sol : entrée dans le prisme s'il croise la tranche verticale
        if (dedans && Math.max(debut, t0) <= Math.min(t, t1)) return Math.max(debut, t0) > 0 ? Math.max(debut, t0) : Infinity;
        dedans = !dedans;
        debut = t;
    }
    return Infinity;
}

/** Distance avant d'entrer dans le cylindre vertical d'un obstacle `cercle` (#518), ou Infinity (même règle). */
export function distanceCylindre(origine, direction, { min, max, cercle }) {
    const ox = origine.x - cercle.x;
    const oz = origine.z - cercle.z;
    const a = direction.x * direction.x + direction.z * direction.z;
    const c = ox * ox + oz * oz - cercle.r * cercle.r;
    let t0;
    let t1;
    if (a < 1e-12) {
        if (c > 0) return Infinity;
        t0 = -Infinity;
        t1 = Infinity;
    } else {
        const b = ox * direction.x + oz * direction.z;
        const disc = b * b - a * c;
        if (disc < 0) return Infinity;
        t0 = (-b - Math.sqrt(disc)) / a;
        t1 = (-b + Math.sqrt(disc)) / a;
    }
    if (Math.abs(direction.y) < 1e-9) {
        if (origine.y < min[1] || origine.y > max[1]) return Infinity;
    } else {
        let ya = (min[1] - origine.y) / direction.y;
        let yb = (max[1] - origine.y) / direction.y;
        if (ya > yb) [ya, yb] = [yb, ya];
        t0 = Math.max(t0, ya);
        t1 = Math.min(t1, yb);
    }
    if (t0 > t1) return Infinity;
    return t0 > 0 ? t0 : Infinity;
}

/** Distance avant d'entrer dans un obstacle selon sa forme (polygone, cercle, boîte) ; la mer n'arrête pas la caméra. */
export function distanceObstacle(origine, direction, o, longueur = Infinity) {
    if (!o.min || o.mer) return Infinity;
    if (o.faces) return distanceFaces(origine, direction, o.faces);
    if (o.polygone || o.cercle) {
        // Rejet rapide : le rayon (jusqu'à `longueur`) ne croise pas la boîte englobante
        if (!croiseBoite(origine, direction, o, longueur)) return Infinity;
        return o.polygone ? distancePrisme(origine, direction, o) : distanceCylindre(origine, direction, o);
    }
    return distanceBoite(origine, direction, o);
}

/**
 * Faces { x, y, z, d } (dedans : x·X + y·Y + z·Z ≤ d) d'une tente ou d'une baraque : murs du rectangle `polygone`, toit à deux
 * pans de `bas` (au bord) à `haut` (au faîte, dans la longueur), hauteurs depuis le sol `y`.
 */
function facesDuToit(polygone, y, { bas, haut }) {
    const [a, b, c] = polygone;
    const cotes = [[a, b], [b, c]].map(([p, q]) => ({ x: q[0] - p[0], z: q[1] - p[1], l: Math.hypot(q[0] - p[0], q[1] - p[1]) }));
    const centre = { x: (a[0] + c[0]) / 2, z: (a[1] + c[1]) / 2 };
    const court = cotes[0].l < cotes[1].l ? cotes[0] : cotes[1];
    const faces = [];
    for (const cote of cotes) {
        for (const s of [1, -1]) {
            const n = { x: (s * cote.x) / cote.l, z: (s * cote.z) / cote.l };
            const milieu = n.x * centre.x + n.z * centre.z;
            faces.push({ x: n.x, y: 0, z: n.z, d: milieu + cote.l / 2 });
            if (cote !== court) continue;
            const pente = (haut - bas) / (cote.l / 2);
            faces.push({ x: n.x * pente, y: 1, z: n.z * pente, d: milieu * pente + y + haut });
        }
    }
    return faces;
}

/** Distance avant d'entrer dans un volume convexe `faces` (facesDuToit()), ou Infinity ; origine dedans : Infinity. */
export function distanceFaces(origine, direction, faces) {
    let entree = 0;
    let sortie = Infinity;
    for (const f of faces) {
        const ecart = f.d - (f.x * origine.x + f.y * origine.y + f.z * origine.z);
        const v = f.x * direction.x + f.y * direction.y + f.z * direction.z;
        if (Math.abs(v) < 1e-9) {
            if (ecart < 0) return Infinity;
        } else if (v < 0) entree = Math.max(entree, ecart / v);
        else sortie = Math.min(sortie, ecart / v);
        if (entree > sortie) return Infinity;
    }
    return entree > 0 ? entree : Infinity;
}

/** Un petit objet : poteau plus mince que RAYON_POTEAU, ou objet plus bas que HAUTEUR_PETIT et plus étroit que COTE_PETIT (m). */
const RAYON_POTEAU = 0.5;
const HAUTEUR_PETIT = 2.5;
const COTE_PETIT = 8;

/**
 * Petit objet (réverbère, pile de barriques, étal, charrette), posé sur un sol à l'altitude `y` ? Il ne raccourcit pas le
 * recul : à peine plus haut que le point visé, une pile frôlée ramenait la caméra de 5 m à 0,6 m. Le bord d'un quai (rien
 * au-dessus du sol) n'en est pas un.
 */
function estPetit(o, y) {
    if (o.cercle && o.cercle.r < RAYON_POTEAU) return true;
    const haut = o.min[1] < 0 ? o.max[1] - y : o.max[1] - o.min[1];
    return haut > 0.3 && haut <= HAUTEUR_PETIT && Math.max(o.max[0] - o.min[0], o.max[2] - o.min[2]) <= COTE_PETIT;
}

/** La caméra en `p` est-elle dans un petit objet (à MARGE près) ? Les poteaux ne comptent pas : ils ne cachent rien. */
function dansPetitObjet(p, obstacles) {
    return obstaclesPres(obstacles, p.x, p.z, MARGE).some((o) => o.petit && !(o.cercle && o.cercle.r < RAYON_POTEAU)
        && p.y > o.min[1] - MARGE && p.y < o.max[1] + MARGE && touche(p.x, p.z, MARGE, o));
}

/**
 * Obstacles mis à l'altitude du monde pour la caméra (#523), les petits marqués (`petit`, estPetit()).
 * `toits` (plan, `toits` : { x, z, bas, haut }) : tentes et baraques, dont le toit en pente remplace le bloc droit du terrain (la
 * caméra butait au bord d'une tente contre un mur invisible). Les hauteurs d'un obstacle dont le bas est à 0 ou plus
 * (boîte, cercle, polygone posé : étal, pile, charrette, réverbère, pilier, objet d'un emplacement) se comptent depuis
 * le sol, comme pour le personnage (deplacement.js obstaclesAuSol()) : elles sont relevées de l'altitude `sol(x, z)`
 * au centre de l'obstacle. Sans cela, sur le relief d'une grande scène, un étal haut de 2,3 m posé à 18 m d'altitude
 * restait « sous terre » pour la caméra, qui le traversait. Un obstacle dont le bas est négatif (polygone d'un terrain :
 * bâtiment, bord de quai, de -1000 m à son haut absolu), le dessous d'un pont (`suspendu`, #756) et la mer restent à leur hauteur ;
 * un parapet de pont ouvert dessous (`bas`, altitude absolue) ne commence que là : un bateau passe avec sa caméra. Copie : la liste d'origine sert
 * au personnage. À faire une fois par liste (pas à chaque image).
 */
export function obstaclesPourCamera(obstacles, sol, toits = []) {
    return obstacles.map((o) => {
        if (!o.min || !o.max || o.mer || o.suspendu) return o;
        const toit = o.polygone?.length === 4 && toits.find((t) => t.x > o.min[0] && t.x < o.max[0] && t.z > o.min[2] && t.z < o.max[2]
            && Math.hypot(t.x - (o.min[0] + o.max[0]) / 2, t.z - (o.min[2] + o.max[2]) / 2) < 1);
        if (toit) return { ...o, faces: facesDuToit(o.polygone, sol(toit.x, toit.z), toit) };
        const y = sol((o.min[0] + o.max[0]) / 2, (o.min[2] + o.max[2]) / 2);
        const petit = estPetit(o, y);
        if (o.bas !== undefined) return { ...o, ...(petit ? { petit } : {}), min: [o.min[0], o.bas, o.min[2]] };
        if (o.min[1] < 0) return petit ? { ...o, petit } : o;
        if (!y && !petit) return o;
        return { ...o, ...(petit ? { petit } : {}), min: [o.min[0], o.min[1] + y, o.min[2]], max: [o.max[0], o.max[1] + y, o.max[2]] };
    });
}

/** Le rayon, de 0 à `longueur`, croise-t-il la boîte (min, max) ? (origine dans la boîte comprise) */
function croiseBoite(origine, direction, { min, max }, longueur) {
    let entree = 0;
    let sortie = longueur;
    const axes = ['x', 'y', 'z'];
    for (let i = 0; i < 3; i++) {
        const o = origine[axes[i]];
        const d = direction[axes[i]];
        if (Math.abs(d) < 1e-9) {
            if (o < min[i] || o > max[i]) return false;
            continue;
        }
        let t1 = (min[i] - o) / d;
        let t2 = (max[i] - o) / d;
        if (t1 > t2) [t1, t2] = [t2, t1];
        entree = Math.max(entree, t1);
        sortie = Math.min(sortie, t2);
        if (entree > sortie) return false;
    }
    return true;
}

/**
 * Demi-largeur (m) du faisceau de rayons au bout du recul (#518) : couvre le plan proche de la caméra (minZ 0,1 m,
 * monde.js) avec de la marge, pour que le bord de l'écran ne traverse pas un mur que le rayon central évite.
 */
export const RAYON_FAISCEAU = 0.3;

/**
 * Recul possible sans traverser d'obstacle : `distance` voulue, raccourcie au premier obstacle moins la marge. Cinq
 * rayons (#518) : le central et quatre qui visent les bords d'un carré de RAYON_FAISCEAU autour de la caméra, chacun
 * ramené sur l'axe du recul. Avec une liste indexée (grille.js), seuls les obstacles à moins de `distance` du point
 * visé sont testés. `mobiles` : obstacles qui bougent, hors de la grille (toit du ferry-boat pendant la traversée, #521).
 */
export function reculLibre(depuis, direction, distance, obstacles, mobiles = []) {
    const pres = obstaclesPres(obstacles, depuis.x, depuis.z, distance + MARGE + RAYON_FAISCEAU);
    const proches = [...pres, ...mobiles].filter((o) => !o.petit); // un petit objet n'arrête pas la caméra
    let libre = distance;
    for (const rayon of faisceau(direction, distance)) {
        for (const o of proches) {
            const t = distanceObstacle(depuis, rayon.direction, o, (libre + MARGE) / rayon.cos) * rayon.cos;
            if (t < libre + MARGE) libre = Math.min(libre, t - MARGE);
        }
    }
    return Math.max(RECUL_MIN, Math.min(distance, libre));
}

/** Rayons du faisceau : { direction unitaire, cos de son écart à l'axe }. */
function faisceau(direction, distance) {
    // Droite et haut de la caméra (perpendiculaires à l'axe du recul)
    let dx = -direction.z;
    let dz = direction.x;
    const l = Math.hypot(dx, dz);
    if (l < 1e-6) {
        dx = 1;
        dz = 0;
    } else {
        dx /= l;
        dz /= l;
    }
    const droite = { x: dx, y: 0, z: dz };
    // Haut = droite × axe (droite est horizontale)
    const haut = { x: -dz * direction.y, y: dz * direction.x - dx * direction.z, z: dx * direction.y };
    const rayons = [{ direction, cos: 1 }];
    const bout = Math.max(distance, 1e-3);
    for (const [cote, signe] of [[droite, 1], [droite, -1], [haut, 1], [haut, -1]]) {
        const v = {
            x: direction.x * bout + cote.x * signe * RAYON_FAISCEAU,
            y: direction.y * bout + cote.y * signe * RAYON_FAISCEAU,
            z: direction.z * bout + cote.z * signe * RAYON_FAISCEAU,
        };
        const n = Math.hypot(v.x, v.y, v.z);
        const u = { x: v.x / n, y: v.y / n, z: v.z / n };
        rayons.push({ direction: u, cos: u.x * direction.x + u.y * direction.y + u.z * direction.z });
    }
    return rayons;
}

/** Délai (s) avant que le recul raccourci par un mur revienne, et vitesse de ce retour (par seconde) (#518). */
export const DELAI_RETOUR = 0.5;
export const VITESSE_RETOUR = 3;
/**
 * Vitesse (par seconde) à laquelle un mur raccourcit le recul : en ~0,2 s, jamais d'un coup (la caméra fonçait dans le dos
 * du personnage et l'on perdait les lieux de vue). Le temps du mouvement, elle peut être dans le mur :
 * planProche() ne dessine rien avant la sortie du mur, le personnage reste visible.
 */
export const VITESSE_APPROCHE = 10;

/**
 * Recul affiché, d'une image à l'autre (#518). `etat` = { recul, attente, retour } (départ : reculDepart()) ; `voulu` :
 * reculLibre() ; `distance` : le recul choisi par le joueur (zoom lissé). Un mur raccourcit le recul en douceur
 * (VITESSE_APPROCHE ; aussitôt en mouvements réduits) ; il ne revient qu'après DELAI_RETOUR sans nouveau raccourcissement, puis en
 * douceur (aussitôt en mouvements réduits) : le long d'une façade ou d'un coin, plus d'aller-retour du zoom. Sans mur,
 * le recul suit le zoom du joueur sans délai. `delai`, `approche` : plus calmes dans une rue étroite (cadre.js).
 */
export function suivreRecul(etat, voulu, distance, dt, { reduit = false, delai = DELAI_RETOUR, approche = VITESSE_APPROCHE } = {}) {
    const gene = voulu < distance - 1e-6;
    if (voulu <= etat.recul) {
        if (!gene) return { recul: voulu, attente: 0, retour: false };
        const suite = reduit ? voulu : etat.recul + (voulu - etat.recul) * Math.min(1, Math.max(dt, 0) * approche);
        return { recul: suite - voulu < 1e-3 ? voulu : suite, attente: delai, retour: true };
    }
    if (!etat.retour) return { recul: voulu, attente: 0, retour: false };
    if (etat.attente > 0) return { ...etat, attente: Math.max(0, etat.attente - Math.max(dt, 0)) };
    const recul = reduit ? voulu : etat.recul + (voulu - etat.recul) * Math.min(1, Math.max(dt, 0) * VITESSE_RETOUR);
    return Math.abs(voulu - recul) < 1e-3 ? { recul: voulu, attente: 0, retour: false } : { recul, attente: 0, retour: true };
}

/** Plan proche de la caméra (m) : rien n'est dessiné plus près d'elle. */
export const PLAN_PROCHE = 0.1;
/** Place gardée devant le personnage (m) : le plan proche ne le coupe jamais. */
const DEVANT_PERSONNAGE = 0.5;
/** Plan proche contre un mur (m) : la pierre dessinée peut dépasser l'obstacle (voûte de la Grosse Cloche, #810), la caméra serait dedans. */
const PLAN_AU_MUR = MARGE + 0.1;

/**
 * Plan proche pendant que la caméra sort d'un mur (suivreRecul()) : `recul` affiché, `libre` : reculLibre(). Repoussé
 * jusqu'à la face du mur, il fait disparaître ce mur au lieu de le montrer de l'intérieur ; PLAN_PROCHE sinon. `contre` : un mur raccourcit
 * le recul.
 */
export function planProche(recul, libre, contre = false) {
    const dedans = recul - libre;
    if (dedans < 1e-3 && !contre) return PLAN_PROCHE;
    return Math.max(PLAN_PROCHE, Math.min(Math.max(dedans + MARGE, contre ? PLAN_AU_MUR : 0), recul - DEVANT_PERSONNAGE));
}

export function reculDepart(distance) {
    return { recul: distance, attente: 0, retour: false };
}

/**
 * Recul que la caméra garde en montant, plutôt que de se rapprocher du personnage (#518) : RECUL_COURT, ou PART_RECUL du
 * recul choisi par le joueur s'il a dézoomé. Près d'un mur, on voit ainsi toujours les lieux. Et pas de la montée.
 */
export const RECUL_COURT = 3;
export const PART_RECUL = 0.6;
/** Tangage que la montée ne dépasse pas : plus haut, on ne verrait plus que le sol. */
export const TANGAGE_MONTEE = 0.95;
/** Un peu plus haut quand même si la caméra passe alors par-dessus l'obstacle (muret, étal) et garde tout son recul. */
export const TANGAGE_PAR_DESSUS = 1.1;
/** Regard relevé pendant la montée (radians au plus, et part de la montée) : on voit les lieux devant, pas le sol. */
export const REGARD_MAX = 0.35;
const PART_REGARD = 0.7;
const PAS_MONTEE = 0.15;

/**
 * Recul (m) au-delà duquel un mur ne fait plus monter la caméra : RECUL_COURT, ou PART_RECUL du recul choisi, sans dépasser RECUL_JOUEUR (#810 :
 * dézoomer près d'un monument n'impose pas une vue plongeante).
 */
export const reculSuffisant = (distance) => Math.min(distance, Math.max(RECUL_COURT, Math.min(distance * PART_RECUL, RECUL_JOUEUR)));

/**
 * Supplément de tangage (radians, ≥ 0) qui dégage la vue quand un mur raccourcit trop le recul (#518) : la caméra monte
 * par pas jusqu'à TANGAGE_MONTEE, jusqu'au premier tangage qui laisse reculSuffisant() ; sinon celui qui laisse le plus de recul. 0 si le recul est déjà assez long.
 */
export function monteeVoulue(depuis, camera, distance, obstacles, mobiles = []) {
    const assez = reculSuffisant(distance);
    // Recul laissé par un tangage ; 0 si la caméra finirait dans un petit objet (étal, pile) : elle passe au-dessus
    const recul = (tangage) => {
        const d = directionRecul({ ...camera, tangage });
        const r = reculLibre(depuis, d, distance, obstacles, mobiles);
        return dansPetitObjet({ x: depuis.x + d.x * r, y: depuis.y + d.y * r, z: depuis.z + d.z * r }, obstacles) ? 0 : r;
    };
    let meilleur = { montee: 0, recul: recul(camera.tangage) };
    if (meilleur.recul >= assez) return 0;
    for (let tangage = camera.tangage + PAS_MONTEE; tangage <= TANGAGE_PAR_DESSUS + 1e-9; tangage += PAS_MONTEE) {
        const r = recul(tangage);
        if (tangage > TANGAGE_MONTEE + 1e-9 && r < distance) continue;
        if (r >= assez) return tangage - camera.tangage;
        if (r > meilleur.recul + 0.05) meilleur = { montee: tangage - camera.tangage, recul: r };
    }
    return meilleur.montee;
}

/** Hauteur (m) que la caméra garde au-dessus du sol qui est sous elle, au recul entier. */
export const GARDE_SOL = 1;
/** Parts du recul où l'on vérifie le sol : un mur peut raccourcir le recul, et la caméra s'y retrouver (#678). */
const PARTS_DU_RECUL = [1, 0.85, 0.7, 0.55, 0.4];

/**
 * Supplément de tangage (radians, ≥ 0) qui garde la caméra au-dessus du sol (#665) : en descendant un escalier ou une rue
 * raide, le sol remonte derrière le personnage et la caméra passait dessous, même rapprochée par un mur (#678).
 * `sol(x, z)` : altitude. Continue d'une image à l'autre (pas de palier de tangage) ; 0 sur un sol plat.
 */
export function monteePente(depuis, camera, distance, sol) {
    let tangage = camera.tangage;
    for (let i = 0; i < 6; i += 1) {
        const d = directionRecul({ ...camera, tangage });
        let voulu = tangage;
        for (const part of PARTS_DU_RECUL) {
            const l = distance * part;
            // Garde réduite près du personnage : le sol sous ses pieds ne doit pas faire monter la caméra
            const manque = sol(depuis.x + d.x * l, depuis.z + d.z * l) + GARDE_SOL * part - (depuis.y + d.y * l);
            if (manque > 1e-3) voulu = Math.max(voulu, Math.min(TANGAGE_MAX, Math.asin(Math.min(1, d.y + manque / l))));
        }
        if (voulu === tangage) break;
        tangage = voulu;
    }
    return Math.max(0, tangage - camera.tangage);
}

/** Vitesses (par seconde) de la montée, puis du retour, plus lent. */
const VITESSE_MONTEE = 8;
const VITESSE_DESCENTE = 2.5;

/** Montée affichée, lissée vers la montée voulue ; mouvements réduits : aussitôt. */
export function lisserMontee(actuelle, voulue, dt, { reduit = false } = {}) {
    if (reduit) return voulue;
    const suite = actuelle + (voulue - actuelle) * Math.min(1, Math.max(dt, 0) * (voulue > actuelle ? VITESSE_MONTEE : VITESSE_DESCENTE));
    return Math.abs(voulue - suite) < 1e-3 ? voulue : suite;
}

/** De combien le regard se relève (radians) pour une `montee` affichée : le personnage descend dans l'image. */
export const regardReleve = (montee) => Math.min(REGARD_MAX, Math.max(0, montee) * PART_REGARD);

/** Tangage au-delà duquel la montée relève le regard à elle seule, et angle (radians) entre le milieu de l'image et son bord, avec une marge. */
const TANGAGE_RELEVE = 0.35;
const DEMI_CHAMP = 0.42;

/**
 * Regard relevé de la vue (`regard` : joueur ou plan de drone) et celui de la montée, réunis, pour une caméra à `tangage` et `recul` du
 * personnage : jamais plus que REGARD_MAX ; près d'un mur, la montée ne fait pas sortir ses pieds de l'image pour montrer plus de ciel (#713).
 */
export function regardTotal(regard, montee, { tangage, recul }) {
    const limite = DEMI_CHAMP + tangage - Math.atan2(HAUTEUR_VISEE + recul * Math.sin(tangage), recul * Math.cos(tangage));
    const seule = regardReleve(Math.min(montee, tangage - TANGAGE_RELEVE));
    return Math.max(regard, seule, Math.min(REGARD_MAX, regard + regardReleve(montee), limite));
}

/**
 * Position de la caméra et point visé, pour un personnage en { x, z } et un recul donné. `releve` (regardReleve()) : la
 * caméra garde sa place mais regarde d'autant plus haut que le personnage.
 */
export function placerCamera(personnage, camera, recul, releve = 0) {
    const cible = visee(personnage);
    const d = directionRecul(camera);
    const position = { x: cible.x + d.x * recul, y: cible.y + d.y * recul, z: cible.z + d.z * recul };
    if (!releve) return { position, cible };
    const r = directionRecul({ ...camera, tangage: camera.tangage - releve });
    return { position, cible: { x: position.x - r.x * recul, y: position.y - r.y * recul, z: position.z - r.z * recul } };
}

/**
 * Recul affiché, lissé vers le recul voulu par le joueur (`cible`, la `distance` de la caméra) : une molette ou un
 * pincement par à-coups donne un zoom fluide. Converge sans dépasser ; mouvements réduits : aussitôt.
 */
export function lisserZoom(actuel, cible, dt, { reduit = false } = {}) {
    if (reduit || !(dt > 0)) return reduit ? cible : actuel;
    const suite = actuel + (cible - actuel) * Math.min(1, dt * VITESSE_ZOOM);
    return Math.abs(cible - suite) < 1e-3 ? cible : suite;
}

/**
 * Hauteur de la caméra pour un recul donné : le tangage du joueur jusqu'à PART_DESSUS du recul maximal `max` (#810 : dézoomer garde son
 * regard), puis la caméra monte jusqu'à la vue de dessus au recul maximal (#525). Jamais plus bas que le tangage choisi.
 */
export function tangageVue(tangage, distance, max = DISTANCE_MAX) {
    const haut = max > DISTANCE_ENSEMBLE ? TANGAGE_DESSUS : TANGAGE_ENSEMBLE;
    return Math.max(tangage, tangage + (haut - tangage) * partDessus(distance, max));
}

/** Part de la vue de dessus (0 à 1) à ce recul : les yeux levés s'effacent d'autant. */
export function partDessus(distance, max = DISTANCE_MAX) {
    const t = borner((distance - max * PART_DESSUS) / (max * (1 - PART_DESSUS)), 0, 1);
    return t * t * (3 - 2 * t);
}

function borner(v, min, max) {
    return Math.max(min, Math.min(max, v));
}
