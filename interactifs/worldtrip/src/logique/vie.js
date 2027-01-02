/*
 * Vie de la ville (#494), sans DOM ni moteur 3D (testé par `npm test`) : passants sur leurs trajets, bateaux qui
 * tanguent, pavillons, mouettes, fumée des vapeurs. Tout est une fonction du temps (secondes) : rien à mémoriser
 * d'une image à l'autre, et `src/scene/monde.js` n'a qu'à poser les copies.
 *
 * Le plan de la scène déclare `vie` :
 *   { trajets: [{ id, points: [[x, z], …] }], vapeurs: [{ x, z, angle, hauteur, echoue }], mouettes: [{ x, z, rayon, hauteur }] },
 * un vapeur (#723) flotte à `hauteur` m (0 : la mer) ; `echoue` : posé sur la vase à marée basse, il ne tangue ni ne fume ;
 * et, pour une grande ville (#558), trois sections facultatives :
 * - `ecart` (m) : un passant tous les `ecart` m de chaque trajet ; seuls les plus proches de la caméra se voient. Sans
 *   lui, les passants du cran sont répartis sur tous les trajets, où qu'ils soient ;
 * - `portee` (m, #723) : au-delà, passants et groupes sont éteints même s'ils sont les plus proches ; sans elle, toute la portée de la vue ;
 * - `porteeVehicules` (m, #757) : la même limite pour les véhicules des circuits ; sans elle, ceux du cran se voient d'aussi loin que les personnes ;
 * - `circuits` : [{ id, forme, points, largeur (m), vitesse (m/s), nombre }], fiacres, charrettes, omnibus et bateaux (FORMES_CIRCUIT)
 *   qui tournent sur une boucle : l'aller à droite de la ligne `points`, un demi-tour, le retour de l'autre côté ;
 * - `silhouettes` (#865) : [{ apparence, teintes, accessoires }], autres habits que SILHOUETTES, au même rang : une apparence connue, ses couleurs
 *   ({ vetement: [r, v, b], … }) et ses accessoires remplacés (un châle en hiver) ;
 * - `brumes` (#865) : [{ points: [[x, z], …], largeur, hauteur (m), opacite }], nappes de brume couchées sur l'eau ;
 * - `lumignons` (#865) : voir src/logique/lueurs.js ;
 * - `amarres` : [{ nom, ampleur, mat (m) }], bateaux du décor posés par le lanceur de la ville, qui tanguent aussi ;
 * - `postes` (#666) : [{ id, gens: [{ x, z, angle, apparence, pose }], objets: [{ x, z, angle, forme, contenu }] }],
 *   petits groupes immobiles (un marché, un
 *   chantier), leurs étals, paniers ou sacs (OBJETS_POSTE) ; on ne montre que les plus proches, et chacun arrête le joueur.
 * Le nombre de passants et de mouettes suit le cran de qualité (src/logique/qualite.js). Mouvements réduits : foule
 * immobile (au repos, chacun à sa place de départ), bateaux et pavillons arrêtés, mouettes absentes, fumée figée.
 */
import { lireTrace, pointDuTrace } from './ligne.js';
import { APPARENCES } from './voyage.js';

/** Passants et mouettes par cran de qualité (copies d'un même modèle : coût faible, mais pas nul sur téléphone). */
export const FOULE = {
    haute: { passants: 32, mouettes: 10, circuits: 10, postes: 4 },
    moyenne: { passants: 20, mouettes: 6, circuits: 7, postes: 3 },
    basse: { passants: 12, mouettes: 4, circuits: 4, postes: 2 },
    minimale: { passants: 6, mouettes: 0, circuits: 2, postes: 1 },
};

/**
 * Formes des circuits (#558) : `demi` = demi-empattement (m, le cap est celui de la corde), `emprise` au sol ou à la
 * flottaison dans son repère (avant vers +z), `surEau`, `vitesse` par défaut, `foulee` du cheval (m par cycle) et
 * `homme` de conduite, `voyageurs` éventuels (apparences de src/logique/voyage.js).
 */
export const FORMES_CIRCUIT = Object.freeze({
    fiacre: { demi: 1.2, emprise: { demiLargeur: 0.95, arriere: -1.7, avant: 4.1 }, surEau: false, vitesse: 2.8, foulee: 2.4, homme: 'officier' },
    charrette: { demi: 1.2, emprise: { demiLargeur: 1, arriere: -2.1, avant: 3.9 }, surEau: false, vitesse: 1.3, foulee: 1.5, homme: 'portefaix' },
    omnibus: { demi: 1.3, emprise: { demiLargeur: 1.2, arriere: -3.2, avant: 4.85 }, surEau: false, vitesse: 2.5, foulee: 2.4, homme: 'officier', voyageurs: ['dame1880', 'portefaix'] },
    gabare: { demi: 6, emprise: { demiLargeur: 2.6, arriere: -9.8, avant: 9.4 }, surEau: true, vitesse: 1.3, foulee: 0, homme: 'passeur' },
    voilier: { demi: 6, emprise: { demiLargeur: 2.4, arriere: -9.5, avant: 12 }, surEau: true, vitesse: 1.7, foulee: 0, homme: 'passeur' },
    vapeur: { demi: 7, emprise: { demiLargeur: 2.1, arriere: -11.2, avant: 11.4 }, surEau: true, vitesse: 2.6, foulee: 0, homme: 'passeur', voyageurs: ['dame1880', 'officier'], cheminee: { y: 5.2, z: 1.2 } },
    'bateau-plat': { demi: 3.5, emprise: { demiLargeur: 1.4, arriere: -6.2, avant: 6 }, surEau: true, vitesse: 0.8, foulee: 0, homme: 'portefaix' },
});
/** Bornes d'un circuit : vitesse (m/s), nombre de véhicules et écart (m) entre passants. */
export const CIRCUIT = Object.freeze({ vitesseMin: 0.3, vitesseMax: 5, nombreMax: 6 });
export const ECART_MIN = 5;
/** Objets d'un groupe (#666) : rayon (m) dont chacun arrête le joueur. Contenus des étals et des paniers : CONTENUS_POSTE. */
export const OBJETS_POSTE = Object.freeze({ etal: 1, paniers: 0.6, sacs: 0.6 });
export const CONTENUS_POSTE = ['legume', 'fruit', 'poisson', 'lumignon'];
/** Groupes à leur poste (#666) : poses permises, gens et objets par groupe, et rayon (m) dont chacun arrête le joueur. */
export const POSTE = Object.freeze({ poses: ['debout', 'ouvrage'], gensMax: 8, objetsMax: 4, rayon: 0.3 });

/** Apparences des passants (src/logique/voyage.js APPARENCES) : une silhouette animée par apparence, des copies. Une ville habille les siens (`vie.silhouettes`). */
export const SILHOUETTES = ['portefaix', 'poissonniere', 'officier', 'cordier', 'marchande1880', 'dame1880'];

/** Vitesse de marche des passants (m/s), entre ces deux bornes : plus lents que le joueur (VITESSE_MARCHE, deplacement.js). */
export const VITESSE_MIN = 1.0;
export const VITESSE_MAX = 1.4;

/** Nappe de brume : bornes de son opacité et de sa hauteur (m), et couches selon le cran. */
export const BRUME = Object.freeze({ opaciteMax: 0.4, hauteurMax: 4, couches: { haute: 2, moyenne: 2, basse: 1, minimale: 0 } });

const nombre = (v) => typeof v === 'number' && Number.isFinite(v);
const point = (p) => Array.isArray(p) && p.length === 2 && p.every(nombre);

/**
 * Section `vie` du plan → { trajets, vapeurs, mouettes, ecart, portee, porteeVehicules, circuits, amarres, postes, silhouettes, brumes } sûrs (éléments abîmés ignorés) ;
 * vide sans `vie`. Un circuit porte sa `boucle` (boucleDe()).
 */
export function lireVie(plan) {
    const vie = plan?.vie ?? {};
    const liste = (v) => (Array.isArray(v) ? v : []);
    const trajets = liste(vie.trajets)
        .filter((t) => Array.isArray(t?.points) && t.points.length >= 2 && t.points.every(point))
        .map((t) => ({ id: String(t.id ?? ''), points: t.points.map(([x, z]) => ({ x, z })) }))
        .map((t) => ({ ...t, longueur: longueurDe(t.points) }))
        .filter((t) => t.longueur > 0);
    const vapeurs = liste(vie.vapeurs).filter((v) => nombre(v?.x) && nombre(v?.z))
        .map((v) => ({ x: v.x, z: v.z, angle: nombre(v.angle) ? v.angle : 0, hauteur: nombre(v.hauteur) ? v.hauteur : 0, echoue: v.echoue === true }));
    const mouettes = liste(vie.mouettes).filter((m) => nombre(m?.x) && nombre(m?.z))
        .map((m) => ({ x: m.x, z: m.z, rayon: nombre(m.rayon) ? m.rayon : 20, hauteur: nombre(m.hauteur) ? m.hauteur : 15 }));
    const circuits = liste(vie.circuits).filter((c) => c && Object.hasOwn(FORMES_CIRCUIT, c.forme)).map((c) => ({
        id: String(c.id ?? ''),
        forme: c.forme,
        vitesse: borner(nombre(c.vitesse) ? c.vitesse : FORMES_CIRCUIT[c.forme].vitesse, CIRCUIT.vitesseMin, CIRCUIT.vitesseMax),
        nombre: borner(nombre(c.nombre) ? Math.floor(c.nombre) : 1, 1, CIRCUIT.nombreMax),
        boucle: nombre(c.largeur) && c.largeur > 0 ? boucleDe(c.points, c.largeur) : null,
    })).filter((c) => c.boucle);
    const amarres = liste(vie.amarres).filter((a) => typeof a?.nom === 'string' && a.nom !== '')
        .map((a) => ({ nom: a.nom, ampleur: nombre(a.ampleur) ? borner(a.ampleur, 0, 1) : 0.5, mat: nombre(a.mat) && a.mat > 0 ? a.mat : null }));
    const postes = liste(vie.postes).map((p) => {
        const gens = liste(p?.gens).filter((g) => nombre(g?.x) && nombre(g?.z) && Object.hasOwn(APPARENCES, g.apparence)).slice(0, POSTE.gensMax)
            .map((g) => ({ x: g.x, z: g.z, angle: nombre(g.angle) ? g.angle : 0, apparence: g.apparence, pose: POSTE.poses.includes(g.pose) ? g.pose : POSTE.poses[0] }));
        const objets = liste(p?.objets).filter((o) => nombre(o?.x) && nombre(o?.z) && Object.hasOwn(OBJETS_POSTE, o.forme)).slice(0, POSTE.objetsMax)
            .map((o) => ({ x: o.x, z: o.z, angle: nombre(o.angle) ? o.angle : 0, forme: o.forme, rayon: OBJETS_POSTE[o.forme], contenu: CONTENUS_POSTE.includes(o.contenu) ? o.contenu : CONTENUS_POSTE[0] }));
        const milieu = (axe) => gens.reduce((s, g) => s + g[axe], 0) / gens.length;
        return { id: String(p?.id ?? ''), gens, objets, x: milieu('x'), z: milieu('z') };
    }).filter((p) => p.gens.length);
    // Autant de silhouettes que SILHOUETTES, dans le même ordre : une ville n'écrit que ce qu'elle change
    const silhouettes = SILHOUETTES.map((defaut, i) => {
        const s = liste(vie.silhouettes)[i];
        const base = APPARENCES[Object.hasOwn(APPARENCES, s?.apparence ?? '') ? s.apparence : defaut];
        const teintes = Object.entries(s?.teintes ?? {}).filter(([, c]) => Array.isArray(c) && c.length === 3 && c.every(nombre));
        return { ...base, ...Object.fromEntries(teintes), ...(Array.isArray(s?.accessoires) ? { accessoires: s.accessoires } : {}) };
    });
    const brumes = liste(vie.brumes).filter((b) => Array.isArray(b?.points) && b.points.length >= 2 && b.points.every(point) && nombre(b.largeur) && b.largeur > 0)
        .map((b) => ({
            points: b.points, largeur: b.largeur,
            hauteur: borner(nombre(b.hauteur) ? b.hauteur : 1, 0, BRUME.hauteurMax), opacite: borner(nombre(b.opacite) ? b.opacite : 0.15, 0, BRUME.opaciteMax),
        }));
    const roues = liste(vie.roues).filter((r) => ['x', 'y', 'z', 'rayon', 'largeur'].every((k) => nombre(r?.[k])) && r.rayon > 0 && r.largeur > 0)
        .map((r) => ({ x: r.x, y: r.y, z: r.z, angle: nombre(r.angle) ? r.angle : 0, rayon: r.rayon, largeur: r.largeur, tour: nombre(r.tour) && r.tour !== 0 ? r.tour : ROUE.tour }));
    const portee = (v) => (nombre(v) && v > 0 ? v : Infinity);
    return { trajets, vapeurs, mouettes, ecart: nombre(vie.ecart) ? Math.max(ECART_MIN, vie.ecart) : null, portee: portee(vie.portee), porteeVehicules: portee(vie.porteeVehicules), circuits, amarres, postes, silhouettes, brumes, roues };
}

/** Roue à eau (`roues`, #887) : secondes par tour si la ville n'en dit rien (négatif : dans l'autre sens), et distance (m) où on ne la voit plus. */
export const ROUE = { tour: 9, portee: 130 };

/** Angle (rad) d'une roue à eau, arrêtée en mouvements réduits. */
export const angleRoue = (roue, secondes, { reduit = false } = {}) => (reduit ? 0 : ((secondes / roue.tour) % 1) * 2 * Math.PI);

/** Pièces de bois d'une roue, en boîtes { taille, angle, distance, x } autour de son axe : aubes, bras et jantes des deux joues, arbre. */
export function piecesRoue({ rayon, largeur }, aubes = 12) {
    const pieces = [{ taille: [largeur + 0.8, 0.34, 0.34], angle: 0, distance: 0, x: 0 }];
    const jante = 2 * rayon * 0.8 * Math.tan(Math.PI / aubes);
    for (let k = 0; k < aubes; k++) {
        const angle = (2 * Math.PI * k) / aubes;
        pieces.push({ taille: [largeur, 0.07, rayon * 0.3], angle, distance: rayon * 0.85, x: 0 });
        for (const x of [-largeur / 2, largeur / 2]) {
            pieces.push({ taille: [0.1, jante, 0.2], angle, distance: rayon * 0.8, x });
            if (k % 2 === 0) pieces.push({ taille: [0.1, 0.14, rayon * 0.8], angle, distance: rayon * 0.4, x });
        }
    }
    return pieces;
}

/**
 * Nappe de brume d'un cran, en bandes : { positions, opacites, indices }, à plat à `hauteur` m (une couche plus haute, plus légère, tous les 0,6 m),
 * pleine au milieu et transparente aux bords et aux deux bouts : elle ne coupe pas net contre un quai.
 */
export function nappeDeBrume({ points, largeur, hauteur, opacite }, couches) {
    const TRAVERS = [[-0.5, 0], [-0.3, 0.75], [0, 1], [0.3, 0.75], [0.5, 0]];
    const [positions, opacites, indices] = [[], [], []];
    for (let c = 0; c < couches; c++) {
        const depart = positions.length / 3;
        points.forEach(([x, z], i) => {
            const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
            const lg = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            const bout = i === 0 || i === points.length - 1 ? 0 : 1;
            for (const [t, o] of TRAVERS) {
                positions.push(x - ((b[1] - a[1]) / lg) * t * largeur, hauteur + 0.6 * c, z + ((b[0] - a[0]) / lg) * t * largeur);
                opacites.push((o * bout * opacite) / (c + 1));
            }
        });
        for (let i = 0; i < points.length - 1; i++) for (let k = 0; k < TRAVERS.length - 1; k++) {
            const p = depart + i * TRAVERS.length + k;
            indices.push(p, p + 1, p + TRAVERS.length + 1, p, p + TRAVERS.length + 1, p + TRAVERS.length);
        }
    }
    return { positions, opacites, indices };
}

/** Obstacles des gens à leur poste et de leurs objets, au format des obstacles d'une scène : ils ne bougent pas, on les contourne. */
export function obstaclesDesPostes({ postes }) {
    const rond = (nom, { x, z }, r, haut) => ({ nom, min: [x - r, 0, z - r], max: [x + r, haut, z + r], cercle: { x, z, r } });
    return postes.flatMap((p) => [
        ...p.gens.map((g, i) => rond(`poste-${p.id}-${i}`, g, POSTE.rayon, 1.8)),
        ...p.objets.map((o, i) => rond(`poste-${p.id}-${o.forme}-${i}`, o, o.rayon, 1)),
    ]);
}

const borner = (v, min, max) => Math.min(max, Math.max(min, v));

function longueurDe(points) {
    let l = 0;
    for (let i = 1; i < points.length; i++) l += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
    return l;
}

/**
 * Nombres de passants, de mouettes et de véhicules en circuit pour un cran ({ nom } de qualite.js) ; aucune mouette en
 * mouvements réduits. `circuits`, `postes` : véhicules et groupes prévus par la scène.
 */
export function foule(cran, { reduit = false, trajets = 1, cercles = 1, circuits = 0, postes = 0 } = {}) {
    const f = FOULE[cran?.nom] ?? FOULE.minimale;
    return {
        passants: trajets > 0 ? f.passants : 0,
        mouettes: reduit || cercles === 0 ? 0 : f.mouettes,
        circuits: Math.min(circuits, f.circuits),
        postes: Math.min(postes, f.postes),
    };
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

/**
 * Foule d'une grande ville (#558) : tous ses passants, un tous les `ecart` m de l'aller-retour de chaque trajet (au moins
 * un), sous la même forme que passants(). On n'en montre que les plus proches (lesPlusProches()) : la rue où l'on est
 * vit, sans payer les autres.
 */
export function habitants(trajets, ecart) {
    const liste = [];
    trajets.forEach((t, trajet) => {
        const n = Math.max(1, Math.round((2 * t.longueur) / ecart));
        for (let k = 0; k < n; k++) {
            const silhouette = liste.length % SILHOUETTES.length;
            liste.push({
                trajet, silhouette, vitesse: vitesseSilhouette(silhouette),
                depart: ((k + 0.8 * tirage(liste.length + 1)) * 2 * t.longueur) / n,
            });
        }
    });
    return liste;
}

/** Indices des `n` `positions` [{ x, z }, …] les plus proches de `centre`, à moins de `portee` m, de la plus proche à la plus lointaine. */
export function lesPlusProches(positions, centre, n, portee = Infinity) {
    return positions.map((p, i) => ({ i, d: (p.x - centre.x) ** 2 + (p.z - centre.z) ** 2 }))
        .filter(({ d }) => d < portee * portee).sort((a, b) => a.d - b.d || a.i - b.i).slice(0, n).map(({ i }) => i);
}

/** Côtés du demi-tour d'une boucle (un demi-cercle à facettes). */
const FACETTES = 8;

/**
 * Boucle d'un circuit (#558) : la ligne `points` ([[x, z], …]) suivie à droite, un demi-tour au bout, le retour de
 * l'autre côté, `largeur` m entre les deux sens. Rend le tracé fermé (lireTrace() de ligne.js), ou null (ligne abîmée).
 */
export function boucleDe(points, largeur) {
    const ligne = lireTrace(points);
    if (!ligne) return null;
    const r = largeur / 2;
    const p = ligne.points;
    const dir = (i) => {
        const l = ligne.cumuls[i + 1] - ligne.cumuls[i];
        return { x: (p[i + 1].x - p[i].x) / l, z: (p[i + 1].z - p[i].z) / l };
    };
    // Bord droit : décalé de `r`, en onglet aux sommets (la droite de (dx, dz) est (-dz, dx) : x vers l'est, z vers le sud)
    const bord = (cote) => p.map((a, i) => {
        const u = dir(Math.max(0, i - 1));
        const v = dir(Math.min(p.length - 2, i));
        const n = { x: -(u.z + v.z) / 2, z: (u.x + v.x) / 2 };
        const k = (cote * r) / Math.max(0.25, n.x * n.x + n.z * n.z);
        return [a.x + n.x * k, a.z + n.z * k];
    });
    const demiTour = (centre, d) => Array.from({ length: FACETTES - 1 }, (_, i) => {
        const a = (Math.PI * (i + 1)) / FACETTES; // de la droite de `d` à sa gauche, par l'avant
        return [centre.x + r * (-d.z * Math.cos(a) + d.x * Math.sin(a)), centre.z + r * (d.x * Math.cos(a) + d.z * Math.sin(a))];
    });
    const debut = dir(0);
    const fin = dir(p.length - 2);
    const aller = bord(1);
    return lireTrace([
        ...aller, ...demiTour(p.at(-1), fin), ...bord(-1).reverse(), ...demiTour(p[0], { x: -debut.x, z: -debut.z }), aller[0],
    ]);
}

/** Véhicules d'une scène : { circuit (indice), depart (m sur la boucle) }, régulièrement espacés sur chaque circuit. */
export function vehiculesDesCircuits(circuits) {
    return circuits.flatMap((c, circuit) => Array.from({ length: c.nombre }, (_, k) => ({
        circuit, depart: ((k + tirage(circuit + 401)) * c.boucle.longueur) / c.nombre,
    })));
}

/**
 * Véhicule d'un circuit au temps `secondes` : { x, z, angle, metres (parcourus : jambes et roues) }, au milieu de ses
 * deux essieux ; il ne s'arrête jamais. Mouvements réduits : à sa place de départ.
 */
export function positionCircuit(vehicule, circuit, secondes, { reduit = false } = {}) {
    const { boucle, vitesse, forme } = circuit;
    const { demi } = FORMES_CIRCUIT[forme];
    const metres = reduit ? 0 : secondes * vitesse;
    const s = vehicule.depart + metres;
    const en = (v) => pointDuTrace(boucle, ((v % boucle.longueur) + boucle.longueur) % boucle.longueur);
    const a = en(s - demi);
    const b = en(s + demi);
    return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, angle: Math.atan2(b.x - a.x, b.z - a.z), metres };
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
