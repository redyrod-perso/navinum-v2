/*
 * Lecture d'une carte Tiled isométrique (format JSON) en un modèle du monde, sans Phaser.
 *
 * Calques attendus (noms fixés, le reste est ignoré) :
 * - `sol` (tuiles) : dessiné tel quel par Phaser ;
 * - `murs`, `obstacles` (tuiles) : chaque tuile devient un décor posé dans le monde, trié en profondeur ;
 * - `collisions` (tuiles, invisible) : toute tuile non vide est infranchissable ;
 * - `objets` (objets) : objets interactifs (propriété `id`), point de départ (`type`/`class` « depart ») et portes vers
 *   d'autres salles (`type`/`class` « porte », propriété `vers` : identifiant de la salle, #263), posées sur la tuile de
 *   sol devant l'ouverture.
 *
 * Dans une carte isométrique, Tiled donne la position d'un objet en pixels où UNE tuile vaut `tileheight` sur les deux
 * axes : x du monde = objet.x / tileheight.
 */

const VIDE = 0;
const MASQUE_GID = 0x1fffffff; // les 3 bits de poids fort de Tiled = retournements

/** Valeur d'une propriété Tiled (`properties: [{ name, type, value }]`), ou `defaut`. */
export function propriete(element, nom, defaut = undefined) {
    const trouvee = (element?.properties ?? []).find((p) => p.name === nom);
    return trouvee === undefined ? defaut : trouvee.value;
}

function calque(json, nom, type) {
    return (json.layers ?? []).find((c) => c.name === nom && c.type === type) ?? null;
}

/** Tileset qui contient un gid, et l'indice de la tuile dans ce tileset. */
export function tuileDuGid(tilesets, gid) {
    const brut = gid & MASQUE_GID;
    let choisi = null;
    for (const t of tilesets) {
        if (t.firstgid <= brut && (!choisi || t.firstgid > choisi.firstgid)) choisi = t;
    }
    return choisi ? { tileset: choisi.name, indice: brut - choisi.firstgid } : null;
}

/** Images par défaut des tilesets, si la carte n'en donne pas (graphismes communs aux salles). */
export const IMAGES_PAR_DEFAUT = { sol: 'graphismes/sol.png', blocs: 'graphismes/blocs.png' };

/** Chemin relatif `relatif` résolu depuis le fichier `depuis` (chemins relatifs à la page, sans « .. » restant). */
export function resoudreChemin(depuis, relatif) {
    if (/^([a-z]+:)?\//i.test(relatif)) return relatif;
    const parties = depuis.split('/').slice(0, -1);
    for (const p of relatif.split('/')) {
        if (p === '..') parties.pop();
        else if (p !== '.' && p !== '') parties.push(p);
    }
    return parties.join('/');
}

/**
 * Images des tilesets `sol` et `blocs` d'une carte (#264) : celles que déclare la carte Tiled (chemin relatif au fichier
 * de la carte), sinon les graphismes communs. Chaque salle peut ainsi avoir ses propres décors, aux mêmes indices.
 */
export function imagesTilesets(json, urlCarte) {
    const images = { ...IMAGES_PAR_DEFAUT };
    for (const t of json?.tilesets ?? []) {
        if (t.name in images && typeof t.image === 'string' && t.image) images[t.name] = resoudreChemin(urlCarte, t.image);
    }
    return images;
}

/**
 * Carte Tiled (JSON) → monde : { largeur, hauteur, solides (Uint8Array, 1 = infranchissable), decors, objets, portes,
 * depart }.
 * Lève une erreur si la carte n'est pas isométrique ou si un calque obligatoire manque.
 */
export function lireCarte(json) {
    if (json?.orientation !== 'isometric') throw new Error('Carte : orientation « isometric » attendue.');
    const { width: largeur, height: hauteur, tileheight } = json;
    const collisions = calque(json, 'collisions', 'tilelayer');
    if (!collisions) throw new Error('Carte : calque de tuiles « collisions » manquant.');
    if (!calque(json, 'sol', 'tilelayer')) throw new Error('Carte : calque de tuiles « sol » manquant.');

    const solides = new Uint8Array(largeur * hauteur);
    collisions.data.forEach((gid, i) => { solides[i] = gid === VIDE ? 0 : 1; });

    const decors = [];
    for (const nom of ['murs', 'obstacles']) {
        const c = calque(json, nom, 'tilelayer');
        c?.data.forEach((gid, i) => {
            if (gid === VIDE) return;
            const tuile = tuileDuGid(json.tilesets ?? [], gid);
            if (tuile) decors.push({ calque: nom, tx: i % largeur, ty: Math.floor(i / largeur), ...tuile });
        });
    }

    const objets = [];
    const portes = [];
    let depart = null;
    for (const o of calque(json, 'objets', 'objectgroup')?.objects ?? []) {
        const x = o.x / tileheight;
        const y = o.y / tileheight;
        const genre = o.type ?? o.class ?? '';
        if (genre === 'depart') {
            depart = { x, y };
        } else if (genre === 'porte' && propriete(o, 'vers')) {
            // Porte : la tuile de sol devant l'ouverture (franchissable), où l'on arrive en venant de l'autre salle
            portes.push({ vers: String(propriete(o, 'vers')), nom: o.name ?? '', tx: Math.floor(x), ty: Math.floor(y) });
        } else if (propriete(o, 'id')) {
            // Un objet interactif occupe la tuile où il est posé (il y bloque le passage, voir le calque collisions)
            objets.push({ id: propriete(o, 'id'), nom: o.name ?? '', tx: Math.floor(x), ty: Math.floor(y), image: propriete(o, 'image', '') });
        }
    }
    if (!depart) throw new Error('Carte : point de départ (objet de type « depart ») manquant.');
    return { largeur, hauteur, solides, decors, objets, portes, depart };
}

/** Une tuile est-elle infranchissable ? Hors de la carte : oui. */
export function estSolide(monde, tx, ty) {
    if (tx < 0 || ty < 0 || tx >= monde.largeur || ty >= monde.hauteur) return true;
    return monde.solides[ty * monde.largeur + tx] === 1;
}
