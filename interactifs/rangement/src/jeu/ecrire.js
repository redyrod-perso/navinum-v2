/** Écriture dans l'état partagé de l'équipe (#347) : une action de `logique/equipe.js` appliquée par `modifier()`. */
import { Abandon } from '../logique/equipe.js';
import { etat, finiParLeServeur } from '../etat.js';
import { afficherMessage } from '../ecrans/commun.js';
import { majJeu } from '../ecrans/jeu.js';

/**
 * Écrit une action par `modifier()` ; rend son résultat, ou null si elle a été abandonnée (ce que le joueur a vu ne
 * tient plus) ou n'a pas pu être écrite (réseau : message).
 */
export async function ecrire(action) {
    let resultat = null;
    try {
        await etat.equipe.modifier((lu) => {
            resultat = action(lu);
            return resultat.etat;
        });
        return resultat;
    } catch (e) {
        // Épreuve finie par le serveur : l'état partagé ne s'écrit plus, la fin se déduit (rendre)
        if (!(e instanceof Abandon) && !finiParLeServeur()) {
            console.warn('[rangement] état partagé non écrit', e);
            afficherMessage('Connexion difficile : votre action n\'a pas été enregistrée.');
            if (etat.vue) majJeu();
        }
        return null;
    }
}
