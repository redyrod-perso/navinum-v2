/*
 * Repli du bloc « À faire » (#766), sans DOM (testé par `npm test`) : ouvert au début d'une mission (#828), il se replie dès que le joueur
 * marche, pour rendre la scène. Rouvert d'un toucher en marchant, il reste jusqu'au départ suivant : le joueur est en train de le lire.
 */

/** Étape changée pendant que le joueur marche (un coéquipier l'a fait avancer) : le temps de la voir (ms). */
export const DUREE_EN_MARCHE = 4000;
/** Vitesse (m/s) à partir de laquelle le joueur marche : un personnage qui se pose ou glisse contre un mur n'en est pas là. */
const VITESSE = 0.5;
/** Déplacement (m) en une image qui n'est pas de la marche : voyage rapide, « Aller près de ». */
const SAUT = 15;
/** Temps sur lequel la vitesse est mesurée (ms) : pas image par image, sinon un à-coup compterait pour un arrêt. */
const MESURE = 200;

/** Rend { ouvrir(maintenant, { seul }), pas(position { x, z }, maintenant) } ; `seul` : ouvert par le jeu ; `pas()` rend vrai s'il faut replier. */
export function repliEnMarche() {
    let repere = null; // { x, z, a } : où était le joueur au début de la mesure
    let marche = false;
    let ouverture = { a: 0, seul: false };
    return {
        ouvrir(maintenant, { seul }) {
            ouverture = { a: maintenant, seul };
        },
        pas({ x, z }, maintenant) {
            if (!repere) repere = { x, z, a: maintenant };
            const duree = maintenant - repere.a;
            if (duree < MESURE) return false;
            const parcouru = Math.hypot(x - repere.x, z - repere.z);
            repere = { x, z, a: maintenant };
            const avant = marche;
            marche = parcouru < SAUT && (parcouru * 1000) / duree >= VITESSE;
            return marche && (!avant || (ouverture.seul && maintenant - ouverture.a >= DUREE_EN_MARCHE));
        },
    };
}

/**
 * Quand le bloc s'ouvre de lui-même (#828) : au début d'une mission, et pas à chaque objectif. `pas(objectif)`, à chaque nouvel objectif de la
 * ville, le premier compris (une mission reprise n'en est pas le début) ; la même mission rejouée compte à nouveau.
 */
export function suiviOuverture() {
    let derniere; // mission en cours à l'objectif d'avant ; undefined : aucun encore
    return {
        pas({ mission, rang }) {
            const id = rang === undefined ? null : mission.id; // une mission seulement proposée n'est pas commencée
            const debut = derniere !== undefined && id !== null && id !== derniere;
            derniere = id;
            return debut;
        },
    };
}
