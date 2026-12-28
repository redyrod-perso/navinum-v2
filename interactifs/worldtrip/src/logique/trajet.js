/*
 * Lieu proche choisi dans la bulle de Lou (#709) : le personnage marche seul jusqu'à un point d'intérêt, en contournant les obstacles. Sans DOM ni
 * moteur 3D (testé par `npm test`).
 *
 * La place est découpée en cases de PAS m ; une case est libre si le personnage (cercle de RAYON m, avec une petite
 * marge) y tient. Recherche A* en 8 directions, sans couper les coins, jusqu'à une case d'où le point est à portée ;
 * puis le chemin est raccourci (on saute les étapes visibles en ligne droite). Sur une grande scène (#488), la recherche
 * reste dans la boîte qui englobe le départ et la cible, élargie de DETOUR m. Sans chemin dans cette boîte (un bassin à contourner,
 * #724), une seconde recherche s'éloigne jusqu'à GRAND_DETOUR m.
 */
import { RAYON, libre as cercleLibre } from './deplacement.js';
import { distance } from './proximite.js';

export const PAS = 0.5;
const MARGE = 0.35;
/** Écart (m) au-delà duquel la recherche ne cherche plus de détour autour de la boîte départ-cible. */
export const DETOUR = 40;
/** Écart (m) de la seconde recherche, quand la première ne trouve rien. */
export const GRAND_DETOUR = 240;

function libre(x, z, obstacles, limites, marge = MARGE) {
    const r = RAYON + marge;
    if (x < limites.minX + r || x > limites.maxX - r || z < limites.minZ + r || z > limites.maxZ - r) return false;
    return cercleLibre(x, z, r, obstacles);
}

/** La ligne droite de `a` à `b` est-elle praticable (contrôlée tous les 10 cm) ? `marge` (m) : place gardée en plus du personnage. */
export function ligneLibre(a, b, obstacles, limites, marge = MARGE) {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1));
    for (let i = 0; i <= n; i++) {
        const t = i / n;
        if (!libre(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, obstacles, limites, marge)) return false;
    }
    return true;
}

/**
 * Chemin de `depart` { x, z } jusqu'à un endroit d'où `cible` { x, z } est à moins de `portee` m.
 * Rend la liste des étapes { x, z } (sans le départ), [] si l'on y est déjà, null si c'est impossible.
 */
export function chemin(depart, cible, contexte) {
    if (Math.hypot(cible.x - depart.x, cible.z - depart.z) <= contexte.portee) return [];
    return rechercher(depart, cible, contexte, DETOUR) ?? (depasse(depart, cible, contexte.limites) ? rechercher(depart, cible, contexte, GRAND_DETOUR) : null);
}

/** La place continue-t-elle au-delà de la première boîte de recherche ? Sinon, tout a déjà été exploré. */
function depasse(a, b, { minX, maxX, minZ, maxZ }) {
    return Math.min(a.x, b.x) - DETOUR > minX || Math.max(a.x, b.x) + DETOUR < maxX || Math.min(a.z, b.z) - DETOUR > minZ || Math.max(a.z, b.z) + DETOUR < maxZ;
}

/** Recherche dans la boîte départ-cible élargie de `detour` m. */
function rechercher(depart, cible, { obstacles, limites, portee }, detour) {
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
    const estimation = (c) => Math.max(0, Math.hypot(cible.x - c.x, cible.z - c.z) - (portee - PAS));

    const [i0, j0] = caseDe(depart);
    const cout = new Float64Array(cases).fill(Infinity);
    cout[cle(i0, j0)] = 0;
    const venuDe = new Int32Array(cases).fill(-1);
    const ouverts = new Tas();
    ouverts.ajouter({ i: i0, j: j0, f: estimation(centre(i0, j0)) });
    const fermes = new Uint8Array(cases);
    while (ouverts.taille) {
        const { i, j } = ouverts.retirer();
        const k = cle(i, j);
        if (fermes[k]) continue;
        fermes[k] = 1;
        if (arrive(centre(i, j))) return raccourcir(depart, reconstruire(venuDe, k, (n) => centre(iMin + (n % large), jMin + Math.floor(n / large))), obstacles, limites);
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            const ni = i + di;
            const nj = j + dj;
            if (ni < iMin || nj < jMin || ni > iMax || nj > jMax || !estLibre(ni, nj)) continue;
            if (di && dj && (!estLibre(i + di, j) || !estLibre(i, j + dj))) continue; // pas de coin coupé
            const nk = cle(ni, nj);
            const g = cout[k] + (di && dj ? Math.SQRT2 : 1) * PAS;
            if (g >= cout[nk]) continue;
            cout[nk] = g;
            venuDe[nk] = k;
            ouverts.ajouter({ i: ni, j: nj, f: g + estimation(centre(ni, nj)) });
        }
    }
    return null;
}

/** File de priorité (tas binaire) des cases à explorer, la plus petite `f` d'abord. */
class Tas {
    constructor() { this.cases = []; }

    get taille() { return this.cases.length; }

    ajouter(c) {
        const t = this.cases;
        t.push(c);
        for (let n = t.length - 1; n > 0;) {
            const p = (n - 1) >> 1;
            if (t[p].f <= t[n].f) break;
            [t[p], t[n]] = [t[n], t[p]];
            n = p;
        }
    }

    retirer() {
        const t = this.cases;
        const premier = t[0];
        const dernier = t.pop();
        if (t.length) {
            t[0] = dernier;
            for (let n = 0; ;) {
                const g = 2 * n + 1;
                const d = g + 1;
                let m = n;
                if (g < t.length && t[g].f < t[m].f) m = g;
                if (d < t.length && t[d].f < t[m].f) m = d;
                if (m === n) break;
                [t[m], t[n]] = [t[n], t[m]];
                n = m;
            }
        }
        return premier;
    }
}

function reconstruire(venuDe, fin, centreDe) {
    const etapes = [];
    for (let k = fin; k !== -1; k = venuDe[k]) etapes.push(centreDe(k));
    return etapes.reverse();
}

/** Saute les étapes intermédiaires quand la ligne droite est praticable. */
function raccourcir(depart, etapes, obstacles, limites) {
    const resultat = [];
    let depuis = depart;
    let n = 0;
    while (n < etapes.length) {
        let loin = n;
        for (let m = etapes.length - 1; m > n; m--) {
            if (ligneLibre(depuis, etapes[m], obstacles, limites)) { loin = m; break; }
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

/** Nouveau trajet : `etapes` de chemin(), parcourues dans l'ordre. */
export function nouveauTrajet(etapes, maintenant) {
    return { etapes: [...etapes], progres: { distance: Infinity, depuis: maintenant } };
}

/**
 * Une image d'un trajet en cours (`trajet` modifié) : { etape } vers laquelle marcher, ou { fin: true } (arrivé),
 * ou { fin: false } (coincé : on ne s'est pas rapproché de l'étape depuis TRAJET_BLOQUE ms). Le suivi de la
 * progression repart à chaque étape atteinte (#387 : sans cela, tout trajet de plusieurs étapes était abandonné
 * 1,5 s après la première).
 */
export function suivreTrajet(trajet, position, maintenant) {
    let atteinte = false;
    while (trajet.etapes.length && distance(position, trajet.etapes[0]) < ATTEINT) {
        trajet.etapes.shift();
        atteinte = true;
    }
    if (!trajet.etapes.length) return { fin: true };
    const d = distance(position, trajet.etapes[0]);
    if (atteinte || d < trajet.progres.distance - 0.05) trajet.progres = { distance: d, depuis: maintenant };
    else if (maintenant - trajet.progres.depuis > TRAJET_BLOQUE) return { fin: false };
    return { etape: trajet.etapes[0] };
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
