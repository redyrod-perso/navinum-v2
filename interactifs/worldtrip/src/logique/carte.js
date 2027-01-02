/*
 * Carte d'une grande scène (#492), sans DOM ni moteur 3D (testé par `npm test`) : lieux découverts, destinations du
 * voyage rapide, cadre de la mini-carte et de la carte agrandie, plaques de rue proches.
 *
 * Le plan de la scène (src/scenes/<id>/plan.json) donne :
 * - `carte` : { image, minX, minZ, maxX, maxZ, source } : l'image du plan (ressource hors Git, outils/ign/carte.py),
 *   le rectangle du jeu qu'elle couvre, nord en haut (x vers l'est = vers la droite, z vers le sud = vers le bas), et
 *   la mention de sa source, affichée sous la carte agrandie ;
 * - `lieux` : [{ id, nom, x, z, angle }] : lieux nommés où le voyage rapide mène ; un lieu est découvert quand le
 *   joueur passe à moins de RAYON_DECOUVERTE m (gardé dans le carnet, src/logique/carnet.js) ;
 * - `plaques` (src/scenes/<id>/plaques.json) : [{ x, z, noms, vers }] : plaques de rue aux carrefours.
 */
import { pointDuTrace } from './ligne.js';
import { distance } from './proximite.js';
import { quartierDe } from './quartiers.js';
import { dansPolygone } from './terrain.js';

/** Distance (m) à laquelle un lieu est découvert. */
export const RAYON_DECOUVERTE = 30;
/** Distance (m) sous laquelle le joueur est « ici » (le lieu n'est pas une destination du voyage rapide). */
export const RAYON_ICI = 30;
/** Distance (m) sous laquelle les plaques d'un carrefour se lisent. */
export const PORTEE_PLAQUE = 14;
/** Largeur (m) du terrain montré par la mini-carte. */
export const VUE_MINI = 180;
/** Largeur (m) la plus petite de la carte agrandie (zoom le plus fort). */
export const VUE_MIN = 120;

/** Carte de la scène ({ image, minX, minZ, maxX, maxZ, largeur, hauteur }), ou null (petite scène, sans carte). */
export function lireCarte(plan) {
    const c = plan.carte;
    if (!c || typeof c.image !== 'string' || !(c.maxX > c.minX) || !(c.maxZ > c.minZ)) return null;
    return { ...c, largeur: c.maxX - c.minX, hauteur: c.maxZ - c.minZ };
}

/**
 * Angle (deplacement.js : 0 = vers +z, le sud) → rotation (degrés, sens horaire) de la flèche du joueur sur le plan,
 * qui pointe vers le haut (le nord) à 0°.
 */
export function rotationSurCarte(angle) {
    const deg = 180 - (angle * 180) / Math.PI;
    return ((deg % 360) + 360) % 360;
}

/** Lieux du plan, revérifiés : un lieu sans identifiant, sans nom ou sans position est ignoré. */
export function lireLieux(plan) {
    return (Array.isArray(plan.lieux) ? plan.lieux : []).filter((l) => typeof l?.id === 'string' && l.id
        && typeof l.nom === 'string' && Number.isFinite(l.x) && Number.isFinite(l.z))
        .map((l) => ({ id: l.id, nom: l.nom, x: l.x, z: l.z, angle: Number.isFinite(l.angle) ? l.angle : 0 }));
}

/** Identifiants des lieux à moins de RAYON_DECOUVERTE m de `position` qui ne sont pas déjà dans `deja`. */
export function lieuxDecouverts(lieux, position, deja = []) {
    return lieux.filter((l) => !deja.includes(l.id) && distance(position, l) <= RAYON_DECOUVERTE).map((l) => l.id);
}

/**
 * Lignes de la liste « Voyage rapide », depuis `position` : [{ id, nom, x, z, angle, distance, etat, mission }], où
 * `etat` vaut :
 * - 'ici' : le lieu le plus proche à moins de RAYON_ICI m (« tu es ici », pas de voyage) ;
 * - 'libre' : découvert, dans un quartier ouvert : on peut y aller ;
 * - 'a-decouvrir' : pas encore découvert (« À découvrir à pied d'abord ») ;
 * - 'ferme' : dans un quartier fermé, découvert ou non (jamais de voyage) ; `mission` = { id, titre } qui l'ouvre,
 *   `quartier` = son nom.
 * Dans l'ordre : ici, libres du plus proche au plus loin, à découvrir, puis fermés (même ordre de distance).
 * `quartiers` : lireQuartiers() ; `fermes` : quartiersFermes() ; `decouverts` : identifiants des lieux découverts.
 */
export function destinationsRapides({ lieux, quartiers = [], fermes = [], decouverts = [], position }) {
    const rang = { ici: 0, libre: 1, 'a-decouvrir': 2, ferme: 3 };
    const avecDistance = lieux.map((l) => ({ ...l, distance: distance(position, l) }));
    const proche = avecDistance.filter((l) => l.distance <= RAYON_ICI).sort((a, b) => a.distance - b.distance)[0];
    return avecDistance.map((l) => {
        const ferme = quartiers.length ? fermes.find((f) => f.id === quartierDe(quartiers, l)) : null;
        let etat = 'libre';
        if (ferme) etat = 'ferme';
        else if (l === proche) etat = 'ici';
        else if (!decouverts.includes(l.id)) etat = 'a-decouvrir';
        return { ...l, etat, mission: ferme ? ferme.mission : null, quartier: ferme ? ferme.nom : null };
    }).sort((a, b) => rang[a.etat] - rang[b.etat] || a.distance - b.distance);
}

/** Le voyage rapide vers `lieu` (ligne de destinationsRapides()) est-il permis ? */
export const voyageRapidePermis = (lieu) => lieu?.etat === 'libre';

/**
 * Cadre montré (coordonnées du jeu) : { x, z, largeur, hauteur } centré sur `centre`, de `largeur` m, au rapport
 * `rapport` (hauteur / largeur de la vue à l'écran). Sans `borner`, il peut dépasser du plan (mini-carte : le joueur
 * reste au milieu) ; avec, il est ramené dedans (carte agrandie) : au plus large, il montre le plan entier, centré.
 */
export function cadre(carte, centre, largeur, rapport, { borner = false } = {}) {
    let l = largeur;
    let h = largeur * rapport;
    if (borner) {
        // Pas plus grand qu'il ne faut pour voir le plan entier (rapport de la vue gardé), pas plus petit que VUE_MIN
        const echelle = Math.min(1, Math.max(carte.largeur / l, carte.hauteur / h));
        l *= echelle;
        h *= echelle;
        if (l < VUE_MIN) { h *= VUE_MIN / l; l = VUE_MIN; }
    }
    let x = centre.x - l / 2;
    let z = centre.z - h / 2;
    if (borner) {
        x = l >= carte.largeur ? carte.minX + (carte.largeur - l) / 2 : Math.min(Math.max(x, carte.minX), carte.maxX - l);
        z = h >= carte.hauteur ? carte.minZ + (carte.hauteur - h) / 2 : Math.min(Math.max(z, carte.minZ), carte.maxZ - h);
    }
    return { x, z, largeur: l, hauteur: h };
}

/** Centre d'un cadre. */
export const centreDe = (c) => ({ x: c.x + c.largeur / 2, z: c.z + c.hauteur / 2 });

/**
 * Zoom de la carte agrandie : le cadre `c` agrandi de `facteur` (> 1 : on s'éloigne) autour de `pivot` (point du jeu
 * qui reste sous le doigt ou la souris), ramené dans le plan.
 */
export function zoomer(carte, c, facteur, pivot = centreDe(c)) {
    const rapport = c.hauteur / c.largeur;
    // Au plus large, le plan entier tient dans la vue
    const plusLarge = Math.max(VUE_MIN, carte.largeur, carte.hauteur / rapport);
    const largeur = Math.min(Math.max(c.largeur * facteur, VUE_MIN), plusLarge);
    const f = largeur / c.largeur;
    const centre = { x: pivot.x + (centreDe(c).x - pivot.x) * f, z: pivot.z + (centreDe(c).z - pivot.z) * f };
    return cadre(carte, centre, largeur, rapport, { borner: true });
}

/** Déplacement de la carte agrandie : le cadre `c` glissé de { dx, dz } m, ramené dans le plan. */
export function glisser(carte, c, { dx, dz }) {
    const centre = centreDe(c);
    return cadre(carte, { x: centre.x + dx, z: centre.z + dz }, c.largeur, c.hauteur / c.largeur, { borner: true });
}

/**
 * Plaques de rue d'une scène : [{ x, z, noms, vers }] ; `vers` (#809) : pour chaque nom, 0 à 2 directions de sa rue (degrés, 0 au sud,
 * 90 à l'est). La forme courte du build (vite.config.js) range les noms à part et les directions avec le rang.
 */
export const lirePlaques = ({ noms, plaques }) => (noms ? plaques.map(([x, z, ...codes]) => ({
    x,
    z,
    noms: codes.map((c) => noms[Math.floor(c / 1369)]),
    vers: codes.map((c) => [Math.floor((c % 1369) / 37), c % 37].filter(Boolean).map((n) => (n - 1) * 10)),
})) : plaques);

/** Deux directions à peu près opposées : une rue qui traverse le carrefour. */
const TRAVERSE = 150;

/**
 * Flèches d'une plaque (#809), vues de la caméra (`lacet`, radians) : [{ signe, degres }], `degres` pour une flèche dessinée vers le haut de
 * l'écran (haut : tout droit). `vers` : directions de la rue. Une rue qui traverse : une seule flèche, double ; aucune direction : [].
 */
export function flechesDeRue(vers, lacet) {
    const tourner = (d) => {
        const vu = Math.round((lacet * 180) / Math.PI - d) % 360;
        return vu < 0 ? vu + 360 : vu;
    };
    const [a, b] = vers;
    if (vers.length === 2 && Math.abs(((b - a + 540) % 360) - 180) >= TRAVERSE) return [{ signe: 'double', degres: tourner(a) }];
    return vers.map((d) => ({ signe: 'simple', degres: tourner(d) }));
}

/** Carrefours dont les plaques se lisent depuis `position` (moins de `portee` m), du plus proche au plus loin. */
export function plaquesProches(plaques, position, portee = PORTEE_PLAQUE) {
    return plaques.map((p) => ({ ...p, distance: distance(position, p) }))
        .filter((p) => p.distance <= portee)
        .sort((a, b) => a.distance - b.distance);
}

/* ------------------------------------------------------------------------------------------------------------
 * Lieux nommés et coéquipiers sur la carte (#529)
 * ---------------------------------------------------------------------------------------------------------- */

/** Taille (px à l'écran) du nom d'un lieu sur la carte agrandie. */
export const TAILLE_NOM_LIEU = 12;

const estPoint = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.z);
const estTexte = (t) => typeof t === 'string' && t.trim() !== '';

/**
 * Lieux nommés de la carte, lus dans le plan de la scène (générique : chaque ville déclare les siens) :
 * [{ id, nom, x, z, type }], où `type` vaut
 * - 'lieu' : un lieu du voyage rapide (`lieux`, lireLieux()) ;
 * - 'ferry' : un embarcadère du ferry (`ferry.embarcaderes[].passeur`), nommé du nom du bateau (`ferry.nom`) ;
 * - 'arret' : un arrêt de la ligne (`ligne` : lireLigne() de ligne.js, déjà réduite aux arrêts du niveau, #556), ou le départ d'un aller-retour, nommé du
 *   nom du véhicule (#866) ;
 * - 'repere' : un repère seulement nommé sur la carte (`reperes` : [{ id, nom, x, z }], facultatif : marché, église…
 *   où le voyage rapide ne mène pas).
 * Un repère sans identifiant, sans nom ou sans position est ignoré, comme un identifiant déjà pris.
 */
export function lieuxDeLaCarte(plan, ligne = null) {
    const tous = lireLieux(plan).map((l) => ({ id: l.id, nom: l.nom, x: l.x, z: l.z, type: 'lieu' }));
    const ferry = plan.ferry;
    const nomFerry = estTexte(ferry?.nom) ? ferry.nom : 'Ferry-boat';
    for (const e of Array.isArray(ferry?.embarcaderes) ? ferry.embarcaderes : []) {
        if (estTexte(e?.id) && estPoint(e.passeur)) tous.push({ id: `ferry:${e.id}`, nom: nomFerry, x: e.passeur.x, z: e.passeur.z, type: 'ferry' });
    }
    for (const a of ligne?.trace || ligne?.allerRetour ? ligne.embarcaderes : []) {
        tous.push({ id: `arret:${a.id}`, nom: ligne.allerRetour ? ligne.nom : a.nom, x: a.bateau.x, z: a.bateau.z, type: 'arret' });
    }
    for (const r of Array.isArray(plan.reperes) ? plan.reperes : []) {
        if (estTexte(r?.id) && estTexte(r.nom) && estPoint(r)) tous.push({ id: r.id, nom: r.nom, x: r.x, z: r.z, type: 'repere' });
    }
    const vus = new Set();
    return tous.filter((l) => !vus.has(l.id) && vus.add(l.id));
}

/**
 * Trait de la ligne sur la carte (#556) : [{ x, z }, …] du premier au dernier arrêt desservi, le long du tracé (`ligne` :
 * lireLigne()) ; vide sans ligne (petite scène, ou ferry : il n'a pas de tracé).
 */
export function traitDeLigne(ligne) {
    if (!ligne?.trace) return [];
    const { trace, embarcaderes } = ligne;
    const [de, a] = [embarcaderes[0].s, embarcaderes.at(-1).s];
    return [pointDuTrace(trace, de), ...trace.points.filter((_, i) => trace.cumuls[i] > de && trace.cumuls[i] < a), pointDuTrace(trace, a)];
}

/**
 * Boîte (coordonnées du jeu) du nom du lieu `l` écrit sous son repère, à `k` m par pixel : { x0, z0, x1, z1 }.
 * Largeur estimée à 0,6 em par lettre (pas de mesure du texte : rien n'est lu dans la mise en page).
 */
export function boiteNom(l, k, taille = TAILLE_NOM_LIEU) {
    const largeur = l.nom.length * 0.6 * taille * k;
    const haut = l.z + 8 * k;
    return { x0: l.x - largeur / 2, x1: l.x + largeur / 2, z0: haut, z1: haut + taille * 1.25 * k };
}

const chevauche = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;

/**
 * Identifiants des lieux dont le nom s'écrit sur la carte à `k` m par pixel (lisible sur téléphone) : dans l'ordre de
 * `lieux` (priorité : les premiers d'abord), un nom qui en chevaucherait un autre déjà écrit est sauté ; son repère
 * reste, et le nom revient quand on rapproche (k plus petit).
 */
export function nomsLisibles(lieux, k, taille = TAILLE_NOM_LIEU) {
    const poses = [];
    const ids = [];
    for (const l of lieux) {
        const b = boiteNom(l, k, taille);
        if (poses.some((p) => chevauche(p, b))) continue;
        poses.push(b);
        ids.push(l.id);
    }
    return ids;
}

/** Lieux dont le nom peut s'écrire (#556) : pas ceux d'un quartier fermé, où s'écrit déjà le nom du quartier. */
export const lieuxANommer = (lieux, fermes) => lieux.filter((l) => !fermes.some((f) => dansPolygone(l.x, l.z, f.polygone)));

/** Morceaux [x0, x1] de la ligne horizontale `z` qui sont dans le polygone, bornés à [min, max]. */
function traverses(polygone, z, min, max) {
    const xs = [];
    polygone.forEach(([ax, az], i) => {
        const [bx, bz] = polygone[(i + 1) % polygone.length];
        if ((az > z) !== (bz > z)) xs.push(ax + ((z - az) / (bz - az)) * (bx - ax));
    });
    xs.sort((a, b) => a - b);
    const morceaux = [];
    for (let i = 0; i + 1 < xs.length; i += 2) {
        const [x0, x1] = [Math.max(xs[i], min), Math.min(xs[i + 1], max)];
        if (x1 > x0) morceaux.push([x0, x1]);
    }
    return morceaux;
}

/**
 * Où poser l'étiquette d'un quartier fermé (#663) : { x, z, largeur }, au milieu d'un morceau du quartier visible dans `boite`
 * ({ x0, x1, z0, z1 } : cadre ∩ plan) et long de `largeur` m, ou null si rien d'assez grand ne se voit. L'étiquette (`haut` m de
 * haut) reste dans le polygone, même en biais ou en L, et non sur le quartier voisin : on prend la hauteur où le nom
 * (`voulue` m) tient, la plus proche du milieu ; à défaut, la plus large. En dessous de `minimum` m : null.
 */
export function placeEtiquette(polygone, boite, { voulue, haut, minimum }) {
    const zs = polygone.map((p) => p[1]);
    const z0 = Math.max(boite.z0, Math.min(...zs)) + haut / 2;
    const z1 = Math.min(boite.z1, Math.max(...zs)) - haut / 2;
    if (z1 < z0) return null;
    const PAS = 16;
    let mieux = null;
    for (let i = 0; i <= PAS; i++) {
        const z = z0 + ((z1 - z0) * i) / PAS;
        const [bas, milieu, dessus] = [z - haut / 2 + 1e-3, z, z + haut / 2 - 1e-3].map((l) => traverses(polygone, l, boite.x0, boite.x1));
        for (const a of bas) for (const b of milieu) for (const c of dessus) {
            const x0 = Math.max(a[0], b[0], c[0]);
            const x1 = Math.min(a[1], b[1], c[1]);
            const largeur = x1 - x0;
            if (largeur < minimum) continue;
            const note = Math.min(largeur / voulue, 1) - Math.abs(i / PAS - 0.5) / 100;
            if (!mieux || note > mieux.note) mieux = { x: (x0 + x1) / 2, z, largeur, note };
        }
    }
    return mieux && { x: mieux.x, z: mieux.z, largeur: mieux.largeur };
}

/**
 * Pastille d'un coéquipier { x, z } dans le cadre `c` : sa position, ou, s'il est hors du cadre (mini-carte), ramenée
 * au bord à `marge` m du bord, dans sa direction ; `dehors` dit qu'il est plus loin que ce que montre la carte.
 * `rond` : le bord est le cercle inscrit dans le cadre (mini-carte ronde d'un écran tactile : un coin serait caché).
 */
export function pastilleDansCadre(c, { x, z }, marge = 0, { rond = false } = {}) {
    if (rond) {
        const { x: cx, z: cz } = centreDe(c);
        const r = Math.max(0, Math.min(c.largeur, c.hauteur) / 2 - marge);
        const d = Math.hypot(x - cx, z - cz);
        if (d <= r) return { x, z, dehors: false };
        return { x: cx + ((x - cx) * r) / d, z: cz + ((z - cz) * r) / d, dehors: true };
    }
    const px = Math.min(Math.max(x, c.x + marge), c.x + c.largeur - marge);
    const pz = Math.min(Math.max(z, c.z + marge), c.z + c.hauteur - marge);
    return { x: px, z: pz, dehors: px !== x || pz !== z };
}

/**
 * Pastilles des coéquipiers sur la carte (src/groupe.js autresJoueurs()) : [{ nom, initiale, couleur, x, z }] ;
 * `couleur` : rang de couleur du joueur (1 à 6, variable --nv-joueur-<n>). Un coéquipier sans position est ignoré.
 */
export function pastillesCoequipiers(vus) {
    return (Array.isArray(vus) ? vus : []).filter((v) => estTexte(v?.nom) && estPoint(v))
        .map((v) => ({ nom: v.nom, initiale: v.initiale ?? v.nom.slice(0, 1).toUpperCase(), couleur: v.rang, x: v.x, z: v.z }));
}
