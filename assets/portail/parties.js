/* Parties qui cherchent des joueurs (#500), en mots. Calcul seulement. */
import { annonce, quand } from './rendez_vous.js';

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

/**
 * Le nombre de parties ouvre-t-il la liste ou l'invitation ? Jamais sur place, où il s'affiche seul (#504). Une page en
 * ligne qui montre plusieurs expositions (accueil) garde son bouton s'il y a une partie dans l'une de celles en ligne (#313).
 * @param {string} mode - celui de la page
 * @param {Array<{mode: ?string, nombre: number}>} lieux - scènes de la page, et leurs parties ; sans mode : celui de la page
 */
export const nombreOuvrable = (mode, lieux) => mode !== 'sur_place' && lieux.some((lieu) => lieu.nombre > 0 && lieu.mode !== 'sur_place');

/** « 3 parties à rejoindre » */
export const aRejoindre = (nombre) => `${nombre} partie${nombre > 1 ? 's' : ''} à rejoindre`;

/** « 3 parties attendent des joueurs » */
export const partiesAttendent = (nombre) => (nombre > 1 ? `${nombre} parties attendent des joueurs` : '1 partie attend des joueurs');

/** La même, en question, dans la présentation d'un jeu. */
export const proposerParties = (nombre) => `${partiesAttendent(nombre)}\u00a0: ${nombre > 1 ? 'en rejoindre une' : 'la rejoindre'}\u00a0?`;

/** Partie d'un rendez-vous (#501) où personne n'est encore arrivé : pas d'hôte à montrer. */
export const sansHote = ({ rendezVous, joueurs }) => Boolean(rendezVous) && joueurs === 0;

/** « Tom attend un 2e joueur » ; rendez-vous sans joueur : « À 15 h, tous en équipe » */
export function quiAttend(partie, maintenant = Date.now()) {
    if (sansHote(partie)) return annonce(partie.rendezVous, maintenant);
    const { hote, joueurs } = partie;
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

/** Heure d'une partie de rendez-vous, dite à côté de son hôte : « rendez-vous à 15 h » */
export const rendezVousDe = ({ heure }, maintenant = Date.now()) => `rendez-vous ${quand(heure, maintenant).toLowerCase()}`;

/** Une partie dans la présentation de son jeu : « 1 joueur sur 4 · depuis 3 min », ou « 1 joueur sur 4 · rendez-vous à 15 h » */
export function placesPartie(partie, maintenant) {
    const { joueurs, max, depuis, rendezVous } = partie;
    const places = `${joueurs} joueur${joueurs > 1 ? 's' : ''} sur ${max}`;
    if (sansHote(partie)) return places; // l'heure est déjà dite, voir `quiAttend`
    return [places, rendezVous ? rendezVousDe(rendezVous, maintenant) : depuisQuand(depuis, maintenant)].filter(Boolean).join(' · ');
}

/** Une partie dans la fenêtre du choix : « WorldTrip · 1 joueur sur 4 · depuis 3 min » */
export const detailPartie = (partie, maintenant) => [partie.titre || partie.jeu, placesPartie(partie, maintenant)].filter(Boolean).join(' · ');

/**
 * Texte greffé sous celui d'une scène.
 * @param {Array<Object>} parties - une au moins
 * @param {number} [maintenant]
 * @returns {{texte: string, jeu: string, action: string}} plusieurs parties : leur nombre, et une fenêtre pour choisir
 */
export function texteParties(parties, maintenant) {
    if (parties.length > 1) return { texte: partiesAttendent(parties.length), jeu: '', action: 'Choisir' };
    return { texte: quiAttend(parties[0], maintenant), jeu: parties[0].titre || parties[0].jeu || '', action: 'Rejoindre' };
}
