/*
 * Objets interactifs : lequel est à portée du joueur, et suivi des objets examinés. Calculé dans le monde : la
 * distance est celle entre le personnage et le BORD de la tuile de l'objet (on ne peut pas entrer dans un meuble).
 */

/** Distance d'un point (x, y) du monde au carré de la tuile (tx, ty) ; 0 s'il est dedans. */
export function distanceATuile(x, y, tx, ty) {
    const px = Math.max(tx, Math.min(x, tx + 1));
    const py = Math.max(ty, Math.min(y, ty + 1));
    return Math.hypot(x - px, y - py);
}

/** Objet le plus proche à portée (distance au bord ≤ portee), ou null. */
export function objetAPortee(objets, x, y, portee) {
    let meilleur = null;
    let dMin = Infinity;
    for (const objet of objets) {
        const d = distanceATuile(x, y, objet.tx, objet.ty);
        if (d <= portee && d < dMin) {
            meilleur = objet;
            dMin = d;
        }
    }
    return meilleur;
}

/**
 * Fiches des objets : la carte place les objets (id, tuile), la configuration donne leur texte. Un objet de la carte
 * sans fiche reçoit un texte par défaut ; une fiche sans objet sur la carte est ignorée.
 */
export function fichesDesObjets(objetsCarte, fiches = []) {
    const parId = new Map((Array.isArray(fiches) ? fiches : []).filter((f) => f && f.id).map((f) => [String(f.id), f]));
    return objetsCarte.map((o) => {
        const f = parId.get(o.id) ?? {};
        return {
            ...o,
            titre: String(f.titre || o.nom || o.id),
            texte: String(f.texte || ''),
            image: String(f.image || o.image || ''),
            legende: String(f.legende || ''),
        };
    });
}

/** Suivi des objets examinés : `examiner(id)` rend vrai la première fois ; `complet` quand tous l'ont été. */
export function suiviExamens(ids) {
    const vus = new Set();
    const tous = new Set(ids);
    return {
        examiner(id) {
            if (!tous.has(id) || vus.has(id)) return false;
            vus.add(id);
            return true;
        },
        estVu: (id) => vus.has(id),
        get nombre() { return vus.size; },
        get total() { return tous.size; },
        get complet() { return tous.size > 0 && vus.size === tous.size; },
    };
}

/**
 * Données d'une découverte (objet examiné, salle explorée) envoyée à Navinum : avec le groupe de la partie en cours
 * (#587), la découverte compte une fois par partie ; sans partie, une fois par lancement.
 */
export const donneesDecouverte = (donnees, partie) => (partie?.groupe ? { groupe: partie.groupe, ...donnees } : donnees);
