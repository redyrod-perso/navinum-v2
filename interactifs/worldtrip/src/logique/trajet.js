/*
 * Lieu proche choisi dans la bulle de Lou (#709) : le personnage marche seul jusqu'à un point d'intérêt, en contournant les obstacles. Sans DOM ni
 * moteur 3D (testé par `npm test`).
 *
 * La place est découpée en cases de PAS m ; une case est libre si le personnage (cercle de RAYON m, avec une petite
 * marge) y tient. Recherche A* en 8 directions, sans couper les coins, jusqu'à une case d'où le point est à portée ;
 * puis le chemin est raccourci (on saute les étapes visibles en ligne droite). Sur une grande scène (#488), la recherche
 * reste dans la boîte qui englobe le départ et la cible, élargie de DETOUR m. Sans chemin dans cette boîte (un bassin à contourner,
 * #724), une seconde recherche s'éloigne jusqu'à GRAND_DETOUR m, sauf si la première a buté sur des murs de tous côtés (#731).
 */
import { dansCouloir } from './couloirs.js';
import { RAYON, libre as cercleLibre } from './deplacement.js';
import { etapeDegagee } from './mobiles.js';
import { distance } from './proximite.js';

export const PAS = 0.5;
const MARGE = 0.35;
/** Sous les maisons (`limites.etroits`, couloirs.js), un couloir ou sa porte ne laisse que cette place (m), jusqu'à AUTOUR m de lui. */
const MARGE_ETROITE = 0.03;
const AUTOUR = 0.8;
/** Écart (m) au-delà duquel la recherche ne cherche plus de détour autour de la boîte départ-cible. */
export const DETOUR = 40;
/** Écart (m) de la seconde recherche, quand la première ne trouve rien : de quoi faire le tour d'un port de 300 m (#779). */
export const GRAND_DETOUR = 360;

/** Premier écart (en points de 10 cm, une puissance de 2) entre les points contrôlés par premierObstacle(). */
const PREMIER_ECART = 32;
/** Cases explorées, et lignes droites essayées, entre deux pauses possibles de la recherche (poursuivre()) : moins de 1 ms. */
const CASES_PAR_FOIS = 128;
const LIGNES_PAR_FOIS = 4;
/** Autour d'un départ collé à un mur, où chercher la première case libre (m). */
const PORTEE_DEPART = 1.5;
/** Le point d'un cercle de rayon 1 le plus loin de son centre, en pas dans 8 directions. */
const RAYON_8 = Math.hypot(1, Math.SQRT2 - 1);
const VOISINES = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

function libre(x, z, obstacles, limites, marge = MARGE) {
    const r = RAYON + marge;
    if (x < limites.minX + r || x > limites.maxX - r || z < limites.minZ + r || z > limites.maxZ - r) return false;
    if (cercleLibre(x, z, r, obstacles)) return true;
    return Boolean(limites.etroits) && marge > MARGE_ETROITE && dansCouloir({ x, z }, limites.etroits, AUTOUR) && cercleLibre(x, z, RAYON + MARGE_ETROITE, obstacles);
}

/** La ligne droite de `a` à `b` est-elle praticable (contrôlée tous les 10 cm) ? `marge` (m) : place gardée en plus du personnage. */
export function ligneLibre(a, b, obstacles, limites, marge = MARGE) {
    return premierObstacle(a, b, obstacles, limites, marge, 0) < 0;
}

/**
 * Un point pris sur la ligne droite de `a` à `b` : son rang (tous les 10 cm depuis `a`), ou -1 si elle est praticable. Tous les points
 * sont contrôlés, dans l'ordre où un mur se trouve vite (#731) : `indice` d'abord (là où la ligne voisine a buté), puis un point tous
 * les 3,2 m, puis ceux du milieu…
 */
function premierObstacle(a, b, obstacles, limites, marge, indice) {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1));
    const pris = (i) => !libre(a.x + (b.x - a.x) * (i / n), a.z + (b.z - a.z) * (i / n), obstacles, limites, marge);
    if (indice <= n && pris(indice)) return indice;
    for (let i = 0; i <= n; i += PREMIER_ECART) if (pris(i)) return i;
    for (let e = PREMIER_ECART / 2; e >= 1; e /= 2) {
        for (let i = e; i <= n; i += 2 * e) if (pris(i)) return i;
    }
    return -1;
}

/**
 * Chemin de `depart` { x, z } jusqu'à un endroit d'où `cible` { x, z } est à moins de `portee` m.
 * Rend la liste des étapes { x, z } (sans le départ), [] si l'on y est déjà, null si c'est impossible.
 */
export function chemin(depart, cible, contexte) {
    return poursuivre(chercherChemin(depart, cible, contexte), Infinity).etapes;
}

/**
 * Le même chemin, cherché en plusieurs fois (#731) : à travers une ville, le calcul prend des centaines de ms sur un téléphone, et
 * figerait l'image. À avancer par poursuivre(), un peu à chaque image.
 */
export function chercherChemin(depart, cible, contexte) {
    return parEtapes({ x: depart.x, z: depart.z }, { x: cible.x, z: cible.z }, contexte);
}

/** Avance une recherche pendant `duree` ms environ : { etapes } (comme chemin()) quand elle est finie, sinon null. */
export function poursuivre(recherche, duree, horloge = () => performance.now()) {
    const fin = duree === Infinity ? Infinity : horloge() + duree;
    for (;;) {
        const { done, value } = recherche.next();
        if (done) return { etapes: value };
        if (fin !== Infinity && horloge() >= fin) return null;
    }
}

function* parEtapes(depart, cible, contexte) {
    if (Math.hypot(cible.x - depart.x, cible.z - depart.z) <= contexte.portee) return [];
    const sortie = decoller(depart, contexte);
    const pres = yield* rechercher(sortie, cible, contexte, DETOUR);
    // Rien trouvé sans jamais atteindre le bord de la boîte : tout ce qui est accessible a été exploré, chercher plus loin est inutile
    const etapes = pres.etapes ?? (pres.bord ? (yield* rechercher(sortie, cible, contexte, GRAND_DETOUR)).etapes : null);
    return etapes && sortie !== depart ? [sortie, ...etapes] : etapes;
}

/**
 * Départ de la recherche : `depart`, ou, s'il est collé à un mur (la marge n'y tient pas : la recherche n'en sortirait jamais, #731), le
 * point libre le plus proche qu'il atteint tout droit. `depart` s'il n'y en a pas.
 */
function decoller(depart, { obstacles, limites }) {
    if (libre(depart.x, depart.z, obstacles, limites)) return depart;
    for (let r = PAS / 2; r <= PORTEE_DEPART; r += PAS / 2) {
        for (let k = 0; k < 16; k++) {
            const p = { x: depart.x + Math.sin((k * Math.PI) / 8) * r, z: depart.z + Math.cos((k * Math.PI) / 8) * r };
            if (libre(p.x, p.z, obstacles, limites) && ligneLibre(depart, p, obstacles, limites, 0)) return p;
        }
    }
    return depart;
}

/** Recherche dans la boîte départ-cible élargie de `detour` m : { etapes (ou null), bord : une case du bord de la boîte a été atteinte }. */
function* rechercher(depart, cible, { obstacles, limites, portee }, detour) {
    const colonnes = Math.floor((limites.maxX - limites.minX) / PAS);
    const lignes = Math.floor((limites.maxZ - limites.minZ) / PAS);
    const centre = (i, j) => ({ x: limites.minX + (i + 0.5) * PAS, z: limites.minZ + (j + 0.5) * PAS });
    const caseDe = (p) => [
        Math.max(0, Math.min(colonnes - 1, Math.floor((p.x - limites.minX) / PAS))),
        Math.max(0, Math.min(lignes - 1, Math.floor((p.z - limites.minZ) / PAS))),
    ];
    // Fenêtre de recherche : la boîte départ-cible élargie de `detour` m (toute la place sur une petite scène)
    const [iMin, jMin] = caseDe({ x: Math.min(depart.x, cible.x) - detour, z: Math.min(depart.z, cible.z) - detour });
    const [iMax, jMax] = caseDe({ x: Math.max(depart.x, cible.x) + detour, z: Math.max(depart.z, cible.z) + detour });
    // Une case de la fenêtre = un rang dans des tableaux : bien plus rapide qu'une Map quand toute la fenêtre est explorée (#724)
    const large = iMax - iMin + 1;
    const cases = large * (jMax - jMin + 1);
    const cle = (i, j) => (j - jMin) * large + i - iMin;
    const praticable = new Uint8Array(cases); // 0 : pas encore regardée, 1 : libre, 2 : prise
    const estLibre = (i, j) => {
        const k = cle(i, j);
        if (!praticable[k]) { const c = centre(i, j); praticable[k] = libre(c.x, c.z, obstacles, limites) ? 1 : 2; }
        return praticable[k] === 1;
    };
    // Arrivée : à portée, en gardant une marge pour que le point reste à portée une fois arrivé
    const arrive = (c) => Math.hypot(cible.x - c.x, cible.z - c.z) <= portee - PAS;
    // Reste du trajet au mieux, en 8 directions comme les pas : une distance à vol d'oiseau, trop optimiste, ferait explorer presque toute
    // la boîte (#731). Le léger surpoids départage les nombreux chemins de même longueur (1 pour 10 000 de détour au plus)
    const estimation = (x, z) => {
        const dx = Math.abs(cible.x - x);
        const dz = Math.abs(cible.z - z);
        return Math.max(0, Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz) - RAYON_8 * (portee - PAS)) * 1.0001;
    };

    const [i0, j0] = caseDe(depart);
    // Zéro : case jamais atteinte (coûts comptés à partir de 1, cases à partir de 1) : remplir ces tableaux figerait l'image (#779)
    const cout = new Float64Array(cases);
    cout[cle(i0, j0)] = 1;
    const venuDe = new Int32Array(cases);
    const ouverts = new Tas();
    ouverts.ajouter(cle(i0, j0), 0);
    const fermes = new Uint8Array(cases);
    let bord = false;
    let vues = 0;
    while (ouverts.taille) {
        if (++vues % CASES_PAR_FOIS === 0) yield;
        const k = ouverts.retirer();
        if (fermes[k]) continue;
        fermes[k] = 1;
        const i = iMin + (k % large);
        const j = jMin + Math.floor(k / large);
        if (arrive(centre(i, j))) return { bord, etapes: yield* raccourcir(depart, reconstruire(venuDe, k, (n) => centre(iMin + (n % large), jMin + Math.floor(n / large))), obstacles, limites) };
        // Un bord de la boîte qui n'est pas celui de la place : il y a peut-être un chemin au-delà
        bord ||= (i === iMin && iMin > 0) || (j === jMin && jMin > 0) || (i === iMax && iMax < colonnes - 1) || (j === jMax && jMax < lignes - 1);
        for (const [di, dj] of VOISINES) {
            const ni = i + di;
            const nj = j + dj;
            if (ni < iMin || nj < jMin || ni > iMax || nj > jMax || !estLibre(ni, nj)) continue;
            if (di && dj && (!estLibre(i + di, j) || !estLibre(i, j + dj))) continue; // pas de coin coupé
            const nk = cle(ni, nj);
            const g = cout[k] + (di && dj ? Math.SQRT2 : 1) * PAS;
            if (cout[nk] && g >= cout[nk]) continue;
            cout[nk] = g;
            venuDe[nk] = k + 1;
            ouverts.ajouter(nk, g + estimation(limites.minX + (ni + 0.5) * PAS, limites.minZ + (nj + 0.5) * PAS));
        }
    }
    return { bord, etapes: null };
}

/** File de priorité (tas binaire) des cases à explorer, la plus petite `f` d'abord ; deux listes de nombres, sans objet par case (#731). */
class Tas {
    constructor() { this.cases = []; this.f = []; }

    get taille() { return this.cases.length; }

    ajouter(k, f) {
        const { cases, f: fs } = this;
        let n = cases.length;
        while (n > 0) {
            const p = (n - 1) >> 1;
            if (fs[p] <= f) break;
            cases[n] = cases[p];
            fs[n] = fs[p];
            n = p;
        }
        cases[n] = k;
        fs[n] = f;
    }

    retirer() {
        const { cases, f: fs } = this;
        const premier = cases[0];
        const k = cases.pop();
        const f = fs.pop();
        const taille = cases.length;
        if (!taille) return premier;
        let n = 0;
        for (;;) {
            let m = 2 * n + 1;
            if (m >= taille) break;
            if (m + 1 < taille && fs[m + 1] < fs[m]) m += 1;
            if (fs[m] >= f) break;
            cases[n] = cases[m];
            fs[n] = fs[m];
            n = m;
        }
        cases[n] = k;
        fs[n] = f;
        return premier;
    }
}

function reconstruire(venuDe, fin, centreDe) {
    const etapes = [];
    for (let k = fin; k !== -1; k = venuDe[k] - 1) etapes.push(centreDe(k));
    return etapes.reverse();
}

/** Saute les étapes intermédiaires quand la ligne droite est praticable. */
function* raccourcir(depart, etapes, obstacles, limites) {
    const resultat = [];
    let depuis = depart;
    let n = 0;
    while (n < etapes.length) {
        let loin = n;
        let mur = 0;
        for (let m = etapes.length - 1; m > n; m--) {
            mur = premierObstacle(depuis, etapes[m], obstacles, limites, MARGE, mur);
            if (mur < 0) { loin = m; break; }
            if (m % LIGNES_PAR_FOIS === 0) yield;
        }
        resultat.push(etapes[loin]);
        depuis = etapes[loin];
        n = loin + 1;
    }
    return resultat;
}

/** Étape atteinte quand le personnage en est à moins de ATTEINT m. */
export const ATTEINT = 0.3;
/** Temps sans se rapprocher de l'étape (ms) au bout duquel un trajet est abandonné (personnage coincé). */
export const TRAJET_BLOQUE = 1500;
/** Contourner un passant ou un attelage éloigne un moment de l'étape : on patiente jusqu'à TRAJET_GENE ms sans s'en rapprocher (#784). */
export const TRAJET_GENE = 8000;

/** Coincé après s'être écarté de son chemin, on y revient avant d'abandonner (#837), tant de fois par étape au plus. */
const RETOURS_MAX = 3;
const RETOUR_RECUL = 6;

/**
 * Un passant l'a écarté du chemin, qui seul est sûr : de là, un coin de mur peut couper la ligne droite vers l'étape. Le point du chemin
 * (de `depuis` à `etape`) à rejoindre tout droit, le plus proche ou jusqu'à RETOUR_RECUL m en arrière ; null : il y est déjà, ou n'y arrive pas.
 */
function retourAuChemin(depuis, etape, position, { obstacles, limites }) {
    const [dx, dz] = [etape.x - depuis.x, etape.z - depuis.z];
    const l = Math.hypot(dx, dz);
    if (!l) return null;
    const s = Math.max(0, Math.min(l, ((position.x - depuis.x) * dx + (position.z - depuis.z) * dz) / l));
    const sur = (m) => ({ x: depuis.x + (dx * m) / l, z: depuis.z + (dz * m) / l });
    if (distance(position, sur(s)) <= ATTEINT) return null;
    for (let recul = 0; recul <= RETOUR_RECUL; recul += 1) {
        const point = sur(Math.max(0, s - recul));
        if (ligneLibre(position, point, obstacles, limites, 0)) return point;
    }
    return null;
}

/** Nouveau trajet : `etapes` de chemin(), parcourues dans l'ordre. */
export function nouveauTrajet(etapes, maintenant) {
    return { etapes: [...etapes], progres: { distance: Infinity, depuis: maintenant } };
}

/**
 * Une image d'un trajet en cours (`trajet` modifié) : { etape } vers laquelle marcher, ou { fin: true } (arrivé),
 * ou { fin: false } (coincé : on ne s'est pas rapproché de l'étape depuis TRAJET_BLOQUE ms). Le suivi de la
 * progression repart à chaque étape atteinte (#387 : sans cela, tout trajet de plusieurs étapes était abandonné
 * 1,5 s après la première). `parmi` (#784) : { mobiles, obstacles, limites, rayon, gene } ; une étape sous un passant ou un attelage est
 * remplacée par une place à côté de lui, et l'on patiente plus longtemps quand l'un d'eux gêne le passage (`gene`). Écarté du chemin par l'un
 * d'eux, puis arrêté par un mur, on revient d'abord sur le chemin, au lieu d'abandonner (#837).
 */
export function suivreTrajet(trajet, position, maintenant, parmi = null) {
    let atteinte = false;
    trajet.depuis ??= { x: position.x, z: position.z };
    const viser = () => (parmi?.mobiles.length ? etapeDegagee(trajet.etapes[0], trajet.etapes[1] ?? null, position, parmi) : trajet.etapes[0]);
    let etape = null;
    while (trajet.etapes.length) {
        etape = viser();
        if (distance(position, etape) >= ATTEINT && distance(position, trajet.etapes[0]) >= ATTEINT) break;
        trajet.depuis = trajet.etapes.shift();
        atteinte = true;
    }
    if (!trajet.etapes.length) return { fin: true };
    const { progres } = trajet;
    const cote = etape !== trajet.etapes[0]; // à côté de l'étape recouverte, puis l'étape elle-même : la distance ne se compare plus
    const d = distance(position, etape);
    if (atteinte || d < progres.distance - 0.05) trajet.progres = { distance: d, depuis: maintenant, debut: maintenant, cote };
    else if (parmi && (parmi.gene || cote || progres.cote) && maintenant - (progres.debut ?? maintenant) < TRAJET_GENE) {
        Object.assign(progres, { depuis: maintenant, cote, distance: cote === Boolean(progres.cote) ? progres.distance : d });
    } else if (maintenant - progres.depuis > TRAJET_BLOQUE) {
        // L'étape du chemin, jamais un point de retour déjà visé : sinon le compte repart à chaque retour, et l'on n'abandonne plus
        const rang = trajet.etapes.findIndex((e) => !e.retour);
        const but = trajet.etapes[rang];
        const n = trajet.retours?.but === but ? trajet.retours.n + 1 : 1;
        const point = parmi && n <= RETOURS_MAX ? retourAuChemin(trajet.depuis, but, position, parmi) : null;
        if (!point) return { fin: false };
        trajet.retours = { but, n };
        trajet.etapes.splice(0, rang, { ...point, retour: true });
        trajet.progres = { distance: distance(position, point), depuis: maintenant, debut: maintenant };
        return { etape: point };
    }
    return { etape };
}

/**
 * Commande qui fait marcher le personnage `position` vers `etape`, à passer à pasPersonnage() avec `lacet: 0` (la
 * caméra n'y joue aucun rôle) : directionMonde({ x: -dx, y: -dz }, 0) = (dx, dz).
 */
export function commandeVers(position, etape) {
    const dx = etape.x - position.x;
    const dz = etape.z - position.z;
    const d = Math.hypot(dx, dz);
    if (d === 0) return { x: 0, y: 0, intensite: 0 };
    return { x: -dx / d, y: -dz / d, intensite: 1 };
}
