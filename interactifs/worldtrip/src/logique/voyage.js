/*
 * Contenu d'une destination : PNJ et objets posés sur les emplacements nommés de sa scène (#387), sans DOM ni moteur
 * 3D (testé par `npm test`). Chaque élément devient un point d'intérêt (repère, « Autour de moi », action) et un
 * obstacle (le personnage ne le traverse pas ; un objet ramassé n'en est plus un).
 */

/** Silhouette d'un PNJ au sol (m) et hauteur de son repère. */
export const PNJ = { rayon: 0.3, haut: 1.75, repere: 2.4 };

/**
 * Formes d'objets du jeu : un nœud de `public/modeles/objets.glb` chacune (outils/blender/objets.py), posé au centre
 * de l'emplacement et tourné selon son angle. `rayon` : emprise au sol (obstacle), `haut` : hauteur, `repere` :
 * hauteur du repère au-dessus du sol.
 */
export const FORMES = {
    cagette: { rayon: 0.32, haut: 0.45, repere: 1.3 },
    amphore: { rayon: 0.3, haut: 0.9, repere: 1.7 },
};

/** Contenu du lot 1, gardé tel quel (Rosa et ses deux objets ; identifiants des textes de la configuration). */
export const CONTENU_LOT1 = {
    marche: {
        pnj: [{ id: 'pnj', emplacement: 'etal-poissons' }],
        objets: [
            { id: 'objet1', emplacement: 'devant-citrons', forme: 'cagette' },
            { id: 'objet2', emplacement: 'pres-fontaine', forme: 'amphore' },
        ],
    },
};

/**
 * Éléments d'une destination → points d'intérêt { id, type, emplacement, x, z, angle, hauteur, forme? }. Un élément
 * dont l'emplacement est inconnu de la scène, réservé à l'autre type, déjà pris, ou dont la forme est inconnue est
 * ignoré : `signaler(message)` le dit (console en mode debug), le jeu continue.
 */
export function pointsDeScene(scene, contenu = {}, signaler = () => {}) {
    const emplacements = new Map(scene.emplacements.map((e) => [e.id, e]));
    const pris = new Set();
    const points = [];
    const poser = (element, type) => {
        const e = emplacements.get(element.emplacement);
        if (!e) return signaler(`${element.id} : emplacement « ${element.emplacement} » inconnu de la scène ${scene.id}`);
        if (!e.pour.includes(type)) return signaler(`${element.id} : l'emplacement « ${e.id} » n'accueille pas de ${type}`);
        if (pris.has(e.id)) return signaler(`${element.id} : l'emplacement « ${e.id} » est déjà pris`);
        if (type === 'objet' && !Object.hasOwn(FORMES, element.forme)) return signaler(`${element.id} : forme « ${element.forme} » inconnue`);
        pris.add(e.id);
        const hauteur = type === 'pnj' ? PNJ.repere : FORMES[element.forme].repere;
        points.push({ id: element.id, type, emplacement: e.id, x: e.x, z: e.z, angle: e.angle, hauteur, ...(type === 'objet' ? { forme: element.forme } : {}) });
        return null;
    };
    for (const p of contenu.pnj ?? []) poser(p, 'pnj');
    for (const o of contenu.objets ?? []) poser(o, 'objet');
    return points;
}

/** Obstacles des éléments posés : cercle au sol (et boîte englobante pour la caméra) ; « objet » pour les ramassés. */
export function obstaclesDesPoints(points) {
    return points.map((p) => {
        const { rayon, haut } = p.type === 'pnj' ? PNJ : FORMES[p.forme];
        return {
            nom: p.id,
            ...(p.type === 'objet' ? { objet: p.id } : {}),
            cercle: { x: p.x, z: p.z, r: rayon },
            min: [p.x - rayon, 0, p.z - rayon],
            max: [p.x + rayon, haut, p.z + rayon],
        };
    });
}

/** Tous les obstacles d'une destination : ceux de la scène et ceux de ses éléments. */
export function obstaclesDeDestination(scene, points) {
    return [...scene.obstacles, ...obstaclesDesPoints(points)];
}
