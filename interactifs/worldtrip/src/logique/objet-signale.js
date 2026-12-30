/*
 * Objet signalé (#811), sans DOM ni moteur 3D (testé par `npm test`) : une mission réglée avec `signalerObjet` fait remarquer au compagnon l'objet
 * de sa première étape, tout près, quand le véhicule conseillé (vehicule-conseille.js) emmènerait le joueur loin de lui. Dit une seule fois, à la place de la
 * phrase sur le véhicule, qui vient ensuite : l'objet pris, ou laissé derrière. La ligne « À faire », la flèche et le guide ne changent pas.
 */
import { distance } from './proximite.js';

export const SIGNAL = {
    /** L'objet est à moins de tant de mètres du joueur : plus loin, il ne le verrait pas. */
    portee: 40,
    /** Mètres dont on s'éloigne de l'objet, depuis le plus près qu'on en a été, avant d'être tenu pour quelqu'un qui le laisse. */
    ecart: 20,
    /** Temps (ms) entre les deux phrases, au moins, pour qui le laisse : la bulle (7 à 8 s), puis un silence. */
    silence: 15000,
};

/** Objet que la mission fait signaler : celui posé à l'endroit où sa première étape fait chercher, ou null. */
export function objetSignale(destination, mission) {
    const ou = mission?.signalerObjet ? mission.etapes[0]?.ouChercher : null;
    return (ou && destination.points.find((p) => p.type === 'objet' && p.id === ou.id)) || null;
}

/** Objets à signaler des missions encore à confier, déjà dans `ramasses` : à dire à l'équipe avant même que la mission commence. */
export function signalesTrouves(destination, suivi, ramasses) {
    if (suivi.enCours) return [];
    return (destination.missions ?? []).filter((m) => !suivi.reussies.some((r) => r.id === m.id))
        .map((m) => objetSignale(destination, m)?.id).filter((id) => ramasses.includes(id));
}

/**
 * Suivi des objets signalés. `objet` : objetSignale() de la mission de l'objectif, ou null s'il est déjà pris (par le joueur ou son équipe).
 * - `aDire({ objectif, objet, position })` : l'objet à signaler maintenant au lieu d'annoncer l'objectif, ou null ;
 * - `dit({ objectif, objet, position, maintenant })` : il vient de l'être ; `oublier()` : sa bulle a été coupée, il le redira ;
 * - `pas({ objectif, objet, position, maintenant })`, à chaque image : vrai une seule fois, quand l'annonce de l'objectif peut venir.
 */
export function suiviSignal() {
    const dits = new Set();
    let attente = null;
    return {
        aDire({ objectif, objet, position }) {
            const ok = objet && objectif.type === 'offre' && objectif.vehicule && !dits.has(objectif.mission.id) && distance(position, objet) <= SIGNAL.portee;
            return ok ? objet : null;
        },
        dit({ objectif, objet, position, maintenant }) {
            dits.add(objectif.mission.id);
            attente = { cle: objectif.cle, mission: objectif.mission.id, pres: distance(position, objet), depuis: maintenant };
        },
        oublier() {
            if (attente) dits.delete(attente.mission);
            attente = null;
        },
        pas({ objectif, objet, position, maintenant }) {
            if (!attente) return false;
            if (objectif.cle !== attente.cle) { // il a son annonce à lui
                attente = null;
                return false;
            }
            if (objet) {
                const d = distance(position, objet);
                attente.pres = Math.min(attente.pres, d);
                if (d <= attente.pres + SIGNAL.ecart || maintenant - attente.depuis < SIGNAL.silence) return false;
            }
            attente = null;
            return true;
        },
    };
}
