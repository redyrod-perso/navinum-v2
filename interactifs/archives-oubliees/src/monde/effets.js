/*
 * Effets d'ambiance des salles (#264) : torches murales, poussière en suspension, étincelles. Sans Phaser : ce module
 * lit les objets `effet` de la carte et calcule où et comment les dessiner ; src/scenes/salle.js ne fait qu'exécuter.
 *
 * Objets de la carte (calque `objets`, `type` « effet », propriété `effet`) :
 * - `torche` : posée sur une tuile de mur, propriété `face` (« gauche » : face visible d'un mur du fond, vers +y du
 *   monde ; « droite » : face visible d'un mur de gauche, vers +x). L'applique et sa flamme sont rendues dans Blender
 *   (graphismes/<salle>/effets.png, 64 × 128, cadrées comme une tuile haute) ;
 * - `poussiere` : grains de poussière qui flottent dans toute la salle ;
 * - `etincelles` : reflets qui scintillent autour du point (propriété `rayon`, en tuiles).
 *
 * prefers-reduced-motion : rien ne bouge. Les torches restent allumées (applique, flamme et halo fixes), la poussière et
 * les étincelles ne sont pas créées.
 */
import { propriete } from './carte.js';
import { profondeurPoint, profondeurTuile } from './profondeur.js';
import { TUILE, versEcran } from './projection.js';

export const EFFETS = Object.freeze(['torche', 'poussiere', 'etincelles']);

/** Images de la planche effets.png : applique puis flamme, pour chaque face. */
export const IMAGES_TORCHE = Object.freeze({ gauche: { applique: 0, flamme: 2 }, droite: { applique: 1, flamme: 3 } });

/** Position de la flamme dans la tuile du mur (unités du monde) et sa hauteur à l'écran (px), d'après commun.py. */
const FLAMME = Object.freeze({ avancee: 1.26, milieu: 0.5, hauteur: 67 });

/** Effets déclarés par une carte Tiled (JSON) : [{ effet, x, y, tx, ty, face?, rayon? }] ; les inconnus sont ignorés. */
export function lireEffets(json) {
    const calque = (json?.layers ?? []).find((c) => c.name === 'objets' && c.type === 'objectgroup');
    const effets = [];
    for (const o of calque?.objects ?? []) {
        if ((o.type ?? o.class) !== 'effet') continue;
        const effet = propriete(o, 'effet');
        if (!EFFETS.includes(effet)) continue;
        const x = o.x / json.tileheight;
        const y = o.y / json.tileheight;
        const e = { effet, x, y, tx: Math.floor(x), ty: Math.floor(y) };
        if (effet === 'torche') e.face = propriete(o, 'face') === 'droite' ? 'droite' : 'gauche';
        if (effet === 'etincelles') e.rayon = Math.min(3, Math.max(0.1, Number(propriete(o, 'rayon', 0.5)) || 0.5));
        effets.push(e);
    }
    return effets;
}

/** Image des torches d'une salle : effets.png, à côté de la planche de ses tuiles hautes (#264). */
export function imageEffets(images) {
    return images.blocs.replace(/[^/]*$/, 'effets.png');
}

/** Flamme d'une torche à l'écran (point de départ du halo). */
export function flammeEcran(torche) {
    const { tx, ty, face } = torche;
    const p = face === 'gauche'
        ? versEcran(tx + FLAMME.milieu, ty + FLAMME.avancee)
        : versEcran(tx + FLAMME.avancee, ty + FLAMME.milieu);
    return { x: p.x, y: p.y - FLAMME.hauteur };
}

/**
 * Ce que la scène dessine : torches (images, profondeur juste devant leur mur, halo, animées ou non), poussière et
 * étincelles (absentes si `reduit`).
 */
export function planEffets(effets, { reduit = false } = {}) {
    const plan = { torches: [], poussiere: false, etincelles: [] };
    for (const e of effets) {
        if (e.effet === 'torche') {
            const base = versEcran(e.tx + 1, e.ty + 1);
            plan.torches.push({
                applique: IMAGES_TORCHE[e.face].applique,
                imageFlamme: IMAGES_TORCHE[e.face].flamme,
                base,
                profondeur: profondeurTuile(e.tx, e.ty) + 1, // devant son mur, derrière la rangée suivante
                flamme: flammeEcran(e),
                anime: !reduit,
            });
        } else if (reduit) {
            continue;
        } else if (e.effet === 'poussiere') {
            plan.poussiere = true;
        } else if (e.effet === 'etincelles') {
            const c = versEcran(e.x, e.y);
            plan.etincelles.push({ x: c.x, y: c.y - 40, rayon: e.rayon * TUILE.hauteur, profondeur: profondeurPoint(e.x, e.y) + 5 });
        }
    }
    return plan;
}

/**
 * Point au hasard pour un grain de poussière : au-dessus du sol de la salle (hors bord de murs), entre 4 et 90 px de
 * haut. `hasard` : fonction qui rend un nombre dans [0, 1[ (Math.random par défaut).
 */
export function pointPoussiere(monde, hasard = Math.random) {
    const x = 1 + hasard() * Math.max(0, monde.largeur - 2);
    const y = 1 + hasard() * Math.max(0, monde.hauteur - 2);
    const p = versEcran(x, y);
    return { x: p.x, y: p.y - 4 - hasard() * 86 };
}
