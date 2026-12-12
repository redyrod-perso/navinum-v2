/** Actions du joueur : appel à Navinum avec bouton désactivé et erreur affichée, mémoire, règles. */
import { api, erreurs, etatLocal } from '../etat.js';
import { rendre } from '../ecrans/rendre.js';

/** Exécute une action du joueur : bouton désactivé pendant l'appel, erreur affichée (messages de la librairie). */
export async function agir(action) {
    etatLocal.erreur = null;
    etatLocal.occupe = true;
    rendre();
    try {
        await action();
    } catch (e) {
        etatLocal.erreur = erreurs.decrire(e).message;
    } finally {
        etatLocal.occupe = false;
        rendre();
    }
}

/** Mémoire du joueur : jamais bloquante (un échec n'empêche pas de jouer). */
export function memoriser() {
    api.memoire.ecrire(etatLocal.memoire).catch(() => null);
}

// --- Commandes générales du jeu (règles, pause, son) : dans le jeu lui-même (#427), plus dans les coins Navinum ---
export function basculerRegles() {
    etatLocal.regles = !etatLocal.regles;
    rendre();
}
