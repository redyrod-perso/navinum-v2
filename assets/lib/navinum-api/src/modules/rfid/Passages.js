/** Temps pendant lequel un badge laissé sur le lecteur ne compte qu'une fois, par défaut (ms). */
export const ANTI_REBOND = 2000;

/** Identifiant opaque : tiré au hasard, sans aucun lien avec le numéro du badge. */
function tirer() {
    const octets = globalThis.crypto.getRandomValues(new Uint8Array(8));
    return `badge-${[...octets].map((o) => o.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Badges vus depuis l'ouverture de la page (#619) : du numéro lu à l'identifiant opaque donné aux jeux. Gardés en mémoire
 * seulement, hors de portée du reste de la page (la table n'est rangée dans aucun objet).
 *
 * @param {function(): number} horloge - Heure en ms, qui ne recule jamais
 * @returns {function(string): {badge: string, ecart: number, livre: boolean}} `noter(numero)`, à appeler à **chaque** lecture :
 *          fiche du badge ; `ecart` : temps depuis sa lecture précédente (un badge resté sur le lecteur est relu sans
 *          cesse, l'écart reste court) ; `livre` : déjà remis à un jeu, tenu par l'appelant
 * @private
 */
export function creerPassages(horloge) {
    const vus = new Map();
    return (numero) => {
        const maintenant = horloge();
        const fiche = vus.get(numero) ?? { badge: tirer(), livre: false, lu: -Infinity };
        vus.set(numero, fiche);
        fiche.ecart = maintenant - fiche.lu;
        fiche.lu = maintenant;
        return fiche;
    };
}
