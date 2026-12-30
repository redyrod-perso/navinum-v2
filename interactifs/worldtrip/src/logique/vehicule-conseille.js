/*
 * Véhicule conseillé (#811), sans DOM ni moteur 3D (testé par `npm test`) : une mission réglée avec `proposerVehicule` propose le ferry-boat ou la
 * ligne de la ville quand il épargne une longue marche. Proposé, jamais imposé : la ligne « À faire », la flèche, ses mètres et Lou mènent alors
 * au passeur de l'arrêt ; le joueur qui s'en éloigne a choisi de marcher, et tout le mène de nouveau à son but, jusqu'à l'objectif suivant.
 */
import { pointsDuFerry, traverseePermise } from './ferry.js';
import { LIGNE_MAX, dansLaPhrase } from './objectif.js';
import { distance } from './proximite.js';

export const CONSEIL = {
    /** L'arrêt est à moins de tant de mètres du joueur. */
    approche: 120,
    /** Mètres de marche épargnés, au moins (à vol d'oiseau). */
    gain: 200,
    /** Mètres dont on s'éloigne de l'arrêt, depuis le plus près qu'on en a été, avant d'être tenu pour un marcheur. */
    ecart: 35,
};

/** Meilleur trajet depuis `position` jusqu'à `cible` : { depuis, vers } (embarcadères), ou null si aucun n'épargne assez de marche. */
export function trajetConseille({ position, cible, vehicule, quartiers = [], fermes = [] }) {
    let meilleur = null;
    for (const depuis of vehicule.embarcaderes) {
        const pied = distance(position, depuis.passeur);
        if (pied > CONSEIL.approche) continue;
        for (const vers of vehicule.embarcaderes) {
            if (vers === depuis) continue;
            const gain = distance(position, cible) - pied - distance(vers.arrivee, cible);
            if (gain < CONSEIL.gain || gain <= (meilleur?.gain ?? 0)) continue;
            if (traverseePermise(vehicule, depuis.id, { quartiers, fermes, vers: vers.id }).permis) meilleur = { depuis, vers, gain };
        }
    }
    return meilleur && { depuis: meilleur.depuis, vers: meilleur.vers };
}

/**
 * Suivi du conseil : `pas({ objectif (objectifCourant()), position, vehicule, quartiers, fermes, libre })`, à chaque image, rend le trajet
 * conseillé (le même objet tant qu'il ne change pas) ou null. `libre` faux (à bord, mené par un lead) : rien, sans l'oublier.
 */
export function suiviVehicule() {
    let suivi = { cle: null };
    return {
        pas({ objectif, position, vehicule, quartiers, fermes, libre = true }) {
            if (!objectif.mission?.proposerVehicule || !objectif.cible || !vehicule || !libre) return null;
            if (suivi.cle !== objectif.cle) suivi = { cle: objectif.cle, trajet: null, pres: Infinity, marche: false };
            if (suivi.marche) return null;
            if (!suivi.trajet) {
                suivi.trajet = trajetConseille({ position, cible: objectif.cible, vehicule, quartiers, fermes });
                suivi.pres = Infinity;
                if (!suivi.trajet) return null;
            }
            const pied = distance(position, suivi.trajet.depuis.passeur);
            suivi.pres = Math.min(suivi.pres, pied);
            if (pied > suivi.pres + CONSEIL.ecart) Object.assign(suivi, { trajet: null, marche: true });
            return suivi.trajet;
        },
    };
}

/** « le tramway », dans une phrase : son nom court s'il en a un. */
const nomDit = (vehicule) => dansLaPhrase(vehicule.court ?? vehicule.nom);

/** L'objectif, passant par le véhicule : même type et même étape, autre cible, autre ligne ; `but` : sa vraie cible. `trajet` null : l'objectif tel quel. */
export function avecVehicule(objectif, trajet, vehicule) {
    if (!trajet) return objectif;
    const { depuis, vers } = trajet;
    const action = `Prends ${nomDit(vehicule)} ${vers.jusqua}`;
    const texte = action.length <= LIGNE_MAX ? action : `Prends ${nomDit(vehicule)}`;
    return {
        ...objectif,
        cle: `${objectif.cle}|vehicule|${depuis.id}`,
        action: texte,
        texte,
        repere: 'cible',
        but: objectif.cible,
        vehicule: { quoi: nomDit(vehicule), vers: vers.jusqua },
        cible: { ...pointsDuFerry(vehicule).find((p) => p.embarcadere === depuis.id), donnees: { nom: vehicule.passeur } },
    };
}
