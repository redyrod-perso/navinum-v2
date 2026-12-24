/* Parties qui cherchent des joueurs (#500), en mots. Calcul seulement. */

/**
 * Parties à rejoindre depuis une scène de la page : celles de son exposition ou de son jeu, dont le portail sait lancer
 * l'étape. Une partie lancée hors du portail n'a pas d'étape : elle n'est pas proposée.
 * @template {{etape: ?string}} T
 * @param {T[]} parties - `api.multijoueur.ouvertes`, les plus récentes d'abord
 * @param {'exposition'|'interactif'} lieu
 * @param {string} id
 * @param {Object<string, {lancable: boolean}>} etapes - étapes connues de la page
 * @returns {T[]} dans le même ordre
 */
export const partiesDe = (parties, lieu, id, etapes) => parties.filter((partie) => partie[lieu] === id && etapes[partie.etape]?.lancable);

/** « Tom attend un 2e joueur » */
export function quiAttend({ hote, joueurs }) {
    const rang = joueurs + 1;
    return `${hote.pseudo} attend un ${rang}${rang > 1 ? 'e' : 'er'} joueur`;
}

/** « depuis 3 min », sans coupure de ligne ; « à l'instant » aussi si l'horloge de l'appareil retarde. Vide sans date. */
export function depuisQuand(date, maintenant = Date.now()) {
    const minutes = Math.floor((maintenant - Date.parse(date)) / 60000);
    if (Number.isNaN(minutes)) return '';
    if (minutes < 1) return 'à l\'instant';
    return minutes < 60 ? `depuis\u00a0${minutes}\u00a0min` : `depuis\u00a0${Math.floor(minutes / 60)}\u00a0h`;
}

/** Une partie dans la fenêtre du choix : « WorldTrip · 1 joueur sur 4 · depuis 3 min » */
export const detailPartie = ({ titre, jeu, joueurs, max, depuis }, maintenant) => [
    titre || jeu, `${joueurs} joueur${joueurs > 1 ? 's' : ''} sur ${max}`, depuisQuand(depuis, maintenant),
].filter(Boolean).join(' · ');

/**
 * Texte greffé sous celui d'une scène.
 * @param {Array<Object>} parties - une au moins
 * @returns {{texte: string, jeu: string, action: string}} plusieurs parties : leur nombre, et une fenêtre pour choisir
 */
export function texteParties(parties) {
    if (parties.length > 1) return { texte: `${parties.length} parties attendent des joueurs`, jeu: '', action: 'Choisir' };
    return { texte: quiAttend(parties[0]), jeu: parties[0].titre || parties[0].jeu || '', action: 'Rejoindre' };
}
