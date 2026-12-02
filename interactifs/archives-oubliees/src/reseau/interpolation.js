/*
 * Interpolation des autres joueurs : on reçoit leur position quelques fois par seconde (signaux `position`, au plus
 * une toutes les 250 ms par défaut), on les dessine à chaque image. Chaque joueur distant est affiché un peu dans le
 * passé (`delai`), entre les deux positions reçues qui encadrent cet instant : le mouvement est continu même si les
 * messages arrivent irrégulièrement. Sans DOM ni Phaser : testé par `npm test`.
 *
 * Les heures sont celles de l'APPAREIL qui reçoit (performance.now()), pas celles du serveur : seul compte l'écart
 * entre deux réceptions.
 */

/** Réglages par défaut (ms, unités de tuile). */
export const INTERPOLATION_DEFAUT = Object.freeze({
    delai: 350, // retard d'affichage : un peu plus que l'intervalle des signaux (250 ms)
    teleport: 3, // au-delà de cette distance entre deux positions, on saute (reconnexion, retour au départ)
    extrapolation: 200, // un joueur qui bougeait continue au plus ce temps après sa dernière position connue
    max: 16, // positions gardées par joueur
});

/**
 * Suivi d'un joueur distant.
 * @param {Partial<typeof INTERPOLATION_DEFAUT>} [reglages]
 */
export function creerSuivi(reglages = {}) {
    const r = { ...INTERPOLATION_DEFAUT };
    for (const [cle, valeur] of Object.entries(reglages)) if (Number.isFinite(valeur)) r[cle] = valeur;
    /** Positions reçues, dans l'ordre : { t, x, y, orient, bouge }. */
    let points = [];

    return {
        /** Position reçue à l'heure locale `t`. */
        recevoir({ x, y, orient, bouge }, t) {
            const dernier = points[points.length - 1];
            if (dernier && t < dernier.t) return; // message en retard : ignoré
            if (dernier && Math.hypot(x - dernier.x, y - dernier.y) > r.teleport) points = [];
            points.push({ t, x, y, orient, bouge: Boolean(bouge) });
            if (points.length > r.max) points = points.slice(-r.max);
        },

        /** A-t-on déjà reçu une position ? */
        get connu() {
            return points.length > 0;
        },

        /**
         * Position à afficher à l'heure locale `t` : { x, y, orient, bouge }, ou null si rien n'a été reçu.
         * `bouge` : le joueur marchait à cet instant (pour l'animation).
         */
        position(t) {
            if (points.length === 0) return null;
            const cible = t - r.delai;
            const premier = points[0];
            if (cible <= premier.t || points.length === 1) {
                return { x: premier.x, y: premier.y, orient: premier.orient, bouge: points.length > 1 && premier.bouge };
            }
            for (let i = points.length - 1; i > 0; i -= 1) {
                const a = points[i - 1];
                const b = points[i];
                if (cible >= a.t && cible <= b.t) {
                    const k = b.t === a.t ? 1 : (cible - a.t) / (b.t - a.t);
                    const bouge = a.bouge || b.bouge;
                    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, orient: k < 0.5 ? a.orient : b.orient, bouge };
                }
            }
            // Au-delà de la dernière position : on prolonge un peu le mouvement s'il marchait, puis on attend
            const b = points[points.length - 1];
            const a = points[points.length - 2];
            if (!b.bouge || b.t === a.t) return { x: b.x, y: b.y, orient: b.orient, bouge: false };
            const depasse = Math.min(cible - b.t, r.extrapolation);
            const vx = (b.x - a.x) / (b.t - a.t);
            const vy = (b.y - a.y) / (b.t - a.t);
            return { x: b.x + vx * depasse, y: b.y + vy * depasse, orient: b.orient, bouge: cible - b.t <= r.extrapolation };
        },

        /** Oublie les positions reçues (le joueur a quitté la salle). */
        oublier() {
            points = [];
        },
    };
}
