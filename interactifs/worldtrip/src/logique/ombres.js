/*
 * Ombre douce peinte sous les personnages dans les crans sans ombres portées (#714) : forme, teinte et pose, sans DOM ni
 * moteur 3D (testé par `npm test`). Affichage : src/scene/ombres.js.
 *
 * Le disque des modèles (outils/blender/humains.py) est une surface opaque couleur sable, éclairée comme le sol : plus claire
 * que des pavés foncés, on dirait une tache de lumière. Ici, l'ombre se mélange au sol : elle ne peut que l'assombrir.
 */

/**
 * `teinte` (RVB 0-255) mélangée au sol à `force` au centre ; `coeur` : part du rayon à pleine force, puis le bord se fond ;
 * `etendue` : rayon rapporté à celui du disque du modèle ; `hauteur` (m) au-dessus du sol : pas de scintillement avec le pavé.
 */
export const OMBRE_DOUCE = { teinte: [0, 0, 0], force: 0.5, coeur: 0.3, etendue: 1.3, hauteur: 0.03 };

/** Au-delà de cette pente (bord d'un quai, contremarche), l'ombre reste à plat. */
const PENTE_MAX = 0.8;
/** Écart (m) avec le sol à partir duquel le personnage est porté par autre chose : pont d'un bateau, plancher d'une voiture. */
const ECART_SUPPORT = 0.1;
/** Demi-distance (m) entre les deux points où la pente du sol est lue. */
const DEMI_PAS = 0.3;

/** Opacité de l'ombre à la part `t` du rayon (0 : centre, 1 : bord). */
export function opaciteOmbre(t) {
    const u = Math.min(1, Math.max(0, (t - OMBRE_DOUCE.coeur) / (1 - OMBRE_DOUCE.coeur)));
    return OMBRE_DOUCE.force * (1 - u * u * (3 - 2 * u));
}

/** Disque d'un mètre de rayon, en anneaux : { positions, normales, couleurs (RVBA, l'opacité dans A), indices }. */
export function geometrieOmbre({ cotes = 20, anneaux = 5 } = {}) {
    const positions = [0, 0, 0];
    const couleurs = [1, 1, 1, opaciteOmbre(0)];
    const indices = [];
    for (let a = 1; a <= anneaux; a += 1) {
        for (let c = 0; c < cotes; c += 1) {
            const angle = (2 * Math.PI * c) / cotes;
            const [ici, suivant] = [1 + (a - 1) * cotes + c, 1 + (a - 1) * cotes + ((c + 1) % cotes)];
            positions.push((Math.cos(angle) * a) / anneaux, 0, (Math.sin(angle) * a) / anneaux);
            couleurs.push(1, 1, 1, opaciteOmbre(a / anneaux));
            if (a === 1) indices.push(0, suivant, ici);
            else indices.push(ici - cotes, suivant, ici, ici - cotes, suivant - cotes, suivant);
        }
    }
    return { positions, normales: positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), couleurs, indices };
}

/**
 * Où se pose l'ombre d'un personnage en { x, y, z } : { y, pente: { x, z } } (montée par mètre). Debout sur le sol (`sol(x, z)`,
 * hauteurSol()) : sur le sol dessiné (`affiche(x, z)`, hauteurAffichee()). Porté par un véhicule (`support` { pente, angle },
 * assiette() de src/logique/ferry.js) : sous ses pieds, sur le plancher.
 */
export function appuiOmbre({ x, y, z }, { sol, affiche = sol, support = null }) {
    if (Math.abs(y - sol(x, z)) > ECART_SUPPORT) {
        return { y, pente: support ? { x: support.pente * Math.sin(support.angle), z: support.pente * Math.cos(support.angle) } : { x: 0, z: 0 } };
    }
    const lire = (dx, dz) => {
        const p = (affiche(x + dx, z + dz) - affiche(x - dx, z - dz)) / (2 * DEMI_PAS);
        return Math.abs(p) > PENTE_MAX ? 0 : p;
    };
    return { y: affiche(x, z), pente: { x: lire(DEMI_PAS, 0), z: lire(0, DEMI_PAS) } };
}

/** Écrit dans `cible`, au rang `i`, la matrice 4 × 4 de l'ombre de `rayon` (m, disque du modèle) sous `p`, sur son `appui`. */
export function poserOmbre(cible, i, p, rayon, { y, pente }) {
    const r = rayon * OMBRE_DOUCE.etendue;
    cible.set([
        r, r * pente.x, 0, 0,
        0, 1, 0, 0,
        0, r * pente.z, r, 0,
        p.x, y + OMBRE_DOUCE.hauteur, p.z, 1,
    ], i * 16);
}
