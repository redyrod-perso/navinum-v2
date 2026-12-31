/*
 * Ronde de la voiture d'une ligne (#558), sans DOM ni moteur 3D (testé par `npm test`) : quand aucun joueur n'est à bord,
 * elle va d'arrêt en arrêt avec ses voyageurs, marque une pause à chacun, et repart en sens inverse au bout de la ligne.
 *
 * - Un joueur près de l'arrêt (`retenue`) : elle l'attend, on monte sans qu'elle saute d'un arrêt à l'autre.
 * - Au terminus, l'attelage doit changer de bout. La voiture ne se retourne que si personne ne la regarde (`vue`) ; sinon,
 *   elle attend.
 * - Mouvements réduits : elle reste à l'arrêt (monde.js ne fait pas avancer la ronde).
 *
 * Chaque joueur a sa ronde, comme sa foule ; un trajet de l'équipe la reprend à son arrivée, la même pour tous.
 */
import { positionBateau } from './ferry.js';
import { distance } from './proximite.js';
import { RAMPE, trajetSurLigne, voitureSurTrace } from './ligne.js';

/** Un joueur à moins de ceci (m) du conducteur d'un arrêt retient la voiture arrêtée là. */
export const PORTEE_ATTENTE = 12;
/** La voiture ne se retourne pas à moins de ceci (m) du joueur, même dans son dos. */
export const RECUL_DEMI_TOUR = 20;

/** Voiture arrêtée à l'arrêt `id` (le premier s'il n'est pas desservi), tournée dans le `sens` 1 ou -1 du tracé. */
export function nouvelleRonde(ligne, id = null, sens = 1) {
    return { arret: Math.max(0, ligne.embarcaderes.findIndex((e) => e.id === id)), sens, trajet: null, t: 0 };
}

/** Arrêt où le véhicule attend en début de partie : celui où est le joueur (`position`), sinon le premier de la ligne (#756). */
export const premierArret = (ligne, position) => (ligne.embarcaderes.find((e) => distance(e.passeur, position) < PORTEE_ATTENTE) ?? ligne.embarcaderes[0]).id;

/** Position { x, z, angle } de la voiture de la ronde. */
export function positionRonde(ronde, ligne) {
    if (!ronde.trajet) return voitureSurTrace(ligne.trace, ligne.embarcaderes[ronde.arret].s, ronde.sens);
    const { x, z, angle } = positionBateau(ronde.trajet, ronde.t);
    return { x, z, angle };
}

/**
 * Ronde après `dt` s → { ronde, evenement } : 'part', 'arrive', 'demi-tour' ou null. `retenue` : un joueur attend à
 * l'arrêt ; `vue` : la voiture se voit, ou elle est trop près pour se retourner.
 */
export function pasRonde(ronde, ligne, dt, { retenue = false, vue = false } = {}) {
    const t = ronde.t + dt;
    if (ronde.trajet) {
        if (t < ronde.trajet.duree) return { ronde: { ...ronde, t }, evenement: null };
        return { ronde: { ...ronde, arret: ligne.embarcaderes.indexOf(ronde.trajet.arrivee), trajet: null, t: 0 }, evenement: 'arrive' };
    }
    if (t < ligne.pause || retenue) return { ronde: { ...ronde, t }, evenement: null };
    const suivant = ligne.embarcaderes[ronde.arret + ronde.sens];
    if (suivant) return { ronde: { ...ronde, trajet: trajetSurLigne(ligne, ligne.embarcaderes[ronde.arret], suivant, { vitesse: ligne.vitesse, rampe: RAMPE }), t: 0 }, evenement: 'part' };
    // Terminus : elle se retourne sans être vue, et repart après une nouvelle pause
    if (vue) return { ronde: { ...ronde, t }, evenement: null };
    return { ronde: { ...ronde, sens: -ronde.sens, t: 0 }, evenement: 'demi-tour' };
}
