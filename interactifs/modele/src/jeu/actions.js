/** Actions du joueur : appel à Navinum avec bouton désactivé et erreur affichée, mémoire, actions du bandeau. */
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

// --- Actions du jeu dans le bandeau (règle du kit : les commandes générales vont dans le bandeau) -----------------
export function basculerRegles() {
    etatLocal.regles = !etatLocal.regles;
    if (api.bandeau.actif()) {
        api.bandeau.majAction('regles', { actif: etatLocal.regles, libelle: etatLocal.regles ? 'Masquer les règles' : 'Afficher les règles' });
    }
    rendre();
}

export function actionsDePartie(enPartie) {
    if (!api.bandeau.actif()) return;
    api.bandeau.actions(enPartie
        ? [{ id: 'regles', icone: '❔', libelle: 'Afficher les règles', actif: etatLocal.regles, onClick: basculerRegles }]
        : []);
}
