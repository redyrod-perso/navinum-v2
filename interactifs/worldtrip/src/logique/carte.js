/*
 * Carte d'une grande scène (#492), sans DOM ni moteur 3D (testé par `npm test`) : conversion entre positions du jeu et
 * plan vu du dessus, lieux découverts, destinations du voyage rapide, cadre de la mini-carte et de la carte agrandie,
 * plaques de rue proches.
 *
 * Le plan de la scène (src/scenes/<id>/plan.json) donne :
 * - `carte` : { image, minX, minZ, maxX, maxZ, source } : l'image du plan (ressource hors Git, outils/ign/carte.py),
 *   le rectangle du jeu qu'elle couvre, nord en haut (x vers l'est = vers la droite, z vers le sud = vers le bas), et
 *   la mention de sa source, affichée sous la carte agrandie ;
 * - `lieux` : [{ id, nom, x, z, angle }] : lieux nommés où le voyage rapide mène ; un lieu est découvert quand le
 *   joueur passe à moins de RAYON_DECOUVERTE m (gardé dans le carnet, src/logique/carnet.js) ;
 * - `plaques` (src/scenes/<id>/plaques.json) : [{ x, z, noms }] : plaques de rue aux carrefours.
 */
import { distance } from './proximite.js';
import { quartierDe } from './quartiers.js';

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

/** Position du jeu { x, z } → position sur le plan { u, v }, en fraction de sa largeur et de sa hauteur (0 à 1 dedans). */
export function versCarte(carte, { x, z }) {
    return { u: (x - carte.minX) / carte.largeur, v: (z - carte.minZ) / carte.hauteur };
}

/** Position sur le plan { u, v } → position du jeu { x, z } (inverse de versCarte()). */
export function depuisCarte(carte, { u, v }) {
    return { x: carte.minX + u * carte.largeur, z: carte.minZ + v * carte.hauteur };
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
 * - 'ici' : le lieu le plus proche à moins de RAYON_ICI m (« vous êtes ici », pas de voyage) ;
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

/** Carrefours dont les plaques se lisent depuis `position` (moins de `portee` m), du plus proche au plus loin. */
export function plaquesProches(plaques, position, portee = PORTEE_PLAQUE) {
    return plaques.map((p) => ({ ...p, distance: distance(position, p) }))
        .filter((p) => p.distance <= portee)
        .sort((a, b) => a.distance - b.distance);
}
