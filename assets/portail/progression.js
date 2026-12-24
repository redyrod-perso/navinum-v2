/* Progression d'un joueur dans une exposition (#600), pour l'accueil du portail. Calcul seulement. */

/** Nombre de jeux, comme l'écrit le serveur (`templates/portail/accueil.html.twig`). */
const nombreDeJeux = (n) => (n ? `${n} jeu${n > 1 ? 'x' : ''}` : 'Jeux à venir');

/**
 * @param {string[]} etapes - identifiants des étapes de l'exposition, dans l'ordre
 * @param {{etapes: Object<string, {etat: string}>, reprendre: ?{etape: string}}|null} progression - réponse de
 *   `/api/visiteur/moi/progression` ; null : visiteur sans joueur
 * @returns {{etats: string[], texte: string, reprendre: ?string}} `etats` : un par jeu, pour l'anneau (vide sans joueur) ;
 *   `texte` : la même chose en mots ; `reprendre` : étape de la partie en cours, si elle est dans cette exposition
 */
export function progressionExposition(etapes, progression) {
    if (!progression) return { etats: [], texte: nombreDeJeux(etapes.length), reprendre: null };
    const etats = etapes.map((id) => progression.etapes[id]?.etat ?? 'dispo');
    const finis = etats.filter((etat) => etat === 'termine').length;
    let texte = nombreDeJeux(etapes.length);
    if (finis) texte = finis === etapes.length ? 'Tout exploré' : `${finis} sur ${etapes.length} explorés`;
    const enCours = progression.reprendre?.etape;
    return { etats, texte, reprendre: etapes.includes(enCours) ? enCours : null };
}

/** Un jeu, d'après son état (`termine`, `en_cours`, `dispo`, ou `verrou` : pas encore jouable). */
const JEUX = {
    termine: { texte: 'Exploré', action: 'Rejouer' },
    en_cours: { texte: 'En cours', action: 'Reprendre' },
    verrou: { texte: 'Bientôt disponible', action: '' },
};

/** Texte d'un jeu et de son bouton, sur la page d'une exposition ; vide quand il n'y a rien à dire. */
export const texteJeu = (etat) => JEUX[etat] ?? { texte: '', action: 'Jouer' };
