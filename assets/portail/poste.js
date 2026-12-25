/* Écran du musée (#5) : où aller ensuite. Partagé entre portail--poste et portail--connexion, qui connaît la page de retour. */

/** Destination de l'écran, choisie dans l'admin. */
export const ACCUEIL = '/poste';

export const suites = {
    /** Un nouveau joueur est en place. `replace` : « Retour » ne ramène pas la page du joueur précédent. */
    connexion: () => window.location.replace(ACCUEIL),
    /** Adresse ouverte une fois la session fermée. */
    fin: ACCUEIL,
};

/** Rien du joueur ne reste dans l'onglet. */
export function viderOnglet() {
    try {
        window.sessionStorage.clear();
    } catch {
        // Rangement refusé : rien n'y a été écrit
    }
}

/**
 * Ouvre l'écran du pseudo (portail--pseudo).
 * @param {Object} demande
 * @param {function(string): Promise<boolean|void>} demande.valider - false : l'écran se referme ; une erreur s'y affiche
 * @param {function(): void} [demande.abandonner] - « Annuler » ou délai passé ; sans elle, l'écran se referme
 * @param {number} [demande.delai] - Temps pour choisir (ms)
 */
export const demanderPseudo = (demande) => window.dispatchEvent(new CustomEvent('portail:pseudo', { detail: demande }));
