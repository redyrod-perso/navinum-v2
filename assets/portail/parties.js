/* Parties qui cherchent des joueurs (#500), en mots. Calcul seulement. */

/**
 * Parties à rejoindre depuis une scène de la page : celles de son exposition ou de son jeu, dont le portail sait lancer
 * l'étape. Un jeu est désigné par son étape : le même interactif peut être placé dans plusieurs. Une partie lancée hors du
 * portail n'a pas d'étape : elle n'est pas proposée.
 * @template {{etape: ?string}} T
 * @param {T[]} parties - `api.multijoueur.ouvertes`, les plus récentes d'abord
 * @param {'exposition'|'etape'} lieu
 * @param {string} id
 * @param {Object<string, {lancable: boolean}>} etapes - étapes connues de la page
 * @returns {T[]} dans le même ordre
 */
export const partiesDe = (parties, lieu, id, etapes) => parties.filter((partie) => partie[lieu] === id && etapes[partie.etape]?.lancable);

/**
 * Nombre de parties à rejoindre dans des étapes, le même pour tous les visiteurs : un invité le reçoit pour tout le musée.
 * @param {Object<string, number>} parEtape - `parEtape` de `api.multijoueur.ouvertes`
 * @param {string[]} ids - étapes montrées par la page ; une étape donnée deux fois ne compte qu'une fois
 * @param {Object<string, {lancable: boolean}>} etapes - étapes connues de la page
 */
export const nombreParties = (parEtape, ids, etapes) => [...new Set(ids)].reduce((somme, id) => somme + (etapes[id]?.lancable ? parEtape[id] ?? 0 : 0), 0);

/** « 3 parties à rejoindre » */
export const aRejoindre = (nombre) => `${nombre} partie${nombre > 1 ? 's' : ''} à rejoindre`;

/** « 3 parties attendent des joueurs » */
export const partiesAttendent = (nombre) => (nombre > 1 ? `${nombre} parties attendent des joueurs` : '1 partie attend des joueurs');

/** La même, en question, dans la présentation d'un jeu. */
export const proposerParties = (nombre) => `${partiesAttendent(nombre)}\u00a0: ${nombre > 1 ? 'en rejoindre une' : 'la rejoindre'}\u00a0?`;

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

/** Une partie dans la présentation de son jeu : « 1 joueur sur 4 · depuis 3 min » */
export const placesPartie = ({ joueurs, max, depuis }, maintenant) => [
    `${joueurs} joueur${joueurs > 1 ? 's' : ''} sur ${max}`, depuisQuand(depuis, maintenant),
].filter(Boolean).join(' · ');

/** Une partie dans la fenêtre du choix : « WorldTrip · 1 joueur sur 4 · depuis 3 min » */
export const detailPartie = (partie, maintenant) => [partie.titre || partie.jeu, placesPartie(partie, maintenant)].filter(Boolean).join(' · ');

/**
 * Texte greffé sous celui d'une scène.
 * @param {Array<Object>} parties - une au moins
 * @returns {{texte: string, jeu: string, action: string}} plusieurs parties : leur nombre, et une fenêtre pour choisir
 */
export function texteParties(parties) {
    if (parties.length > 1) return { texte: partiesAttendent(parties.length), jeu: '', action: 'Choisir' };
    return { texte: quiAttend(parties[0]), jeu: parties[0].titre || parties[0].jeu || '', action: 'Rejoindre' };
}
