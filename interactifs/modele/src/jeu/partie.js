/** Déroulement de la partie : chaque changement (le joueur, un autre joueur ou le serveur) redessine l'écran. */
import { annoncer } from '../affichage/dom.js';
import { ecranDe, memoireApresPartie, titreDeFin } from '../logique/enigmes.js';
import { api, etatLocal } from '../etat.js';
import { rendre } from '../ecrans/rendre.js';
import { memoriser } from './actions.js';

/** Changement d'état de la partie (le joueur, un autre joueur ou le serveur). */
export function surChangement(etat, avant) {
    const ecran = ecranDe(etat);
    if (avant.etape !== etat.etape) {
        etatLocal.enigme = 0;
        etatLocal.retour = null;
        etatLocal.enigmeFocalisee = null;
    }
    // Fin de partie : une fois ; le serveur reprend score, total et victoire de la partie
    if (ecran === 'fin' && !etatLocal.finEnvoyee) {
        etatLocal.finEnvoyee = true;
        api.gamification.evenement('enigmes.terminees', { groupe: etat.groupe, joueur: etat.moi }).catch(() => null);
        const apres = memoireApresPartie(etatLocal.memoire, etat.score);
        etatLocal.memoire = apres.memoire;
        etatLocal.recordBattu = apres.battu;
        if (!etatLocal.config.modeBorne) memoriser();
        annoncer(titreDeFin(etat));
    }
    if (ecran === 'accueil') {
        // Borne : après une partie, le joueur suivant donne son nom avant les écrans communs
        if (etatLocal.finEnvoyee && etatLocal.config.modeBorne) etatLocal.pseudo = '';
        etatLocal.finEnvoyee = false;
        etatLocal.recordBattu = false;
    }
    rendre();
}
