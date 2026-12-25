/** Déroulement de la partie : chaque changement (le joueur, un autre joueur ou le serveur) redessine l'écran. */
import { annoncer } from '../affichage/dom.js';
import { attendreAnnonce, departDeLaPartie } from '../logique/attente.js';
import { ecranDe, memoireApresPartie, resteAJouer, titreDeFin } from '../logique/enigmes.js';
import { api, etatLocal } from '../etat.js';
import { rendre } from '../ecrans/rendre.js';
import { memoriser } from './actions.js';
import { suivreBadges } from './reponse.js';

/** Changement d'état de la partie (le joueur, un autre joueur ou le serveur). */
export function surChangement(etat, avant) {
    const ecran = ecranDe(etat);
    // Salon : le départ lancé par le leader est attendu avec relecture (#428) ; la relecture repasse par ici (onChange).
    // Un jeu à annonces (manche suivante dans l'état partagé) fait de même pour chacune (voir logique/attente.js).
    if (etat.etape === 'lobby') attendreAnnonce(etatLocal.partie, etatLocal.attentes, 'depart', departDeLaPartie);
    if (avant.etape !== etat.etape) {
        etatLocal.enigme = 0;
        etatLocal.retour = null;
        etatLocal.enigmeFocalisee = null;
    }
    suivreBadges(ecran === 'jeu');
    // Fin de partie : une fois ; le serveur reprend score, total et victoire de la partie. Chacun joue de son côté : celui
    // qui finit avant les autres attend ses gains, comptés à la fin de l'épreuve même s'il s'en va (#609, `resultat()`)
    if (ecran === 'fin' && !etatLocal.finEnvoyee) {
        etatLocal.finEnvoyee = true;
        api.gamification.resultat(etatLocal.partie, 'enigmes.terminees', { joueur: etat.moi }, {
            // Seulement si le joueur peut gagner des XP (identifié, jeu lancé par Navinum) : l'écran de fin le lui dit
            surAttente: () => {
                if (!resteAJouer(etatLocal.partie.etat())) return; // partie quittée ou finie entre-temps
                etatLocal.gainsEnAttente = true;
                rendre();
            },
        });
        const apres = memoireApresPartie(etatLocal.memoire, etat.score);
        etatLocal.memoire = apres.memoire;
        etatLocal.recordBattu = apres.battu;
        if (!etatLocal.config.modeBorne || etatLocal.joueurDuPoste) memoriser();
        annoncer(titreDeFin(etat));
    } else if (ecran === 'fin' && resteAJouer(avant) && !resteAJouer(etat)) {
        annoncer(titreDeFin(etat)); // les autres ont fini : le vrai résultat
    }
    if (ecran === 'accueil') {
        // Borne : après une partie, le joueur suivant donne son nom avant les écrans communs
        if (etatLocal.finEnvoyee && etatLocal.config.modeBorne && !etatLocal.joueurDuPoste) {
            etatLocal.pseudo = '';
            api.auth.deconnecter();
        }
        etatLocal.finEnvoyee = false;
        etatLocal.recordBattu = false;
        etatLocal.gainsEnAttente = false;
    }
    rendre();
}
