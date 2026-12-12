/** Lancement de la partie de l'équipe (#370) ; la salle d'attente est l'écran commun de la librairie (#426). */
import { annoncer } from '../affichage/dom.js';
import { erreurs, etat } from '../etat.js';
import { ecranAccueil } from './accueil.js';

/**
 * Démarre la partie (hôte). Avec des énigmes : épreuve vérifiée par le serveur (`enigmes` de la configuration :
 * solutions, dépendances, validation à deux, indices ; durée et mode lus par le serveur dans la configuration).
 */
export function demarrerPartie() {
    return etat.partie.demarrer('salle-archives', etat.enigmes.length ? { epreuve: '/enigmes' } : {});
}

/** Entraînement : la partie à un joueur se lance dès sa création ; en cas d'échec, la salle d'attente commune. */
export async function lancerEntrainement() {
    try {
        await demarrerPartie();
    } catch (err) {
        etat.entrainement = false;
        ecranAccueil(); // salle d'attente : l'hôte (seul) peut relancer, ou quitter
        annoncer(erreurs.decrire(err).message);
    }
}
