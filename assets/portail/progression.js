/* Progression d'un joueur dans une exposition (#600) et dans un jeu (#601, #602), son profil (#603), en mots. Calcul seulement. */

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

/**
 * Ordre des expositions sur l'accueil : celle de la partie à reprendre d'abord, puis l'ordre du serveur (réglé dans l'admin).
 * @param {string[][]} expositions - identifiants des étapes de chaque exposition, dans l'ordre du serveur
 * @param {?string} enCours - étape de la partie à reprendre
 * @returns {number[]} rangs d'origine, dans l'ordre à montrer
 */
export function ordreDesExpositions(expositions, enCours) {
    const rangs = expositions.map((_, rang) => rang);
    const premier = expositions.findIndex((etapes) => etapes.includes(enCours));
    return premier > 0 ? [premier, ...rangs.filter((rang) => rang !== premier)] : rangs;
}

/**
 * Suite des éléments de la liste, donc du clavier : la question d'une exposition est avant elle, sauf pour la première, où
 * elle est juste après (rien n'y mène), comme dans `templates/portail/accueil.html.twig`.
 * @template T
 * @param {number[]} ordre - voir `ordreDesExpositions`
 * @param {T[]} scenes - éléments des expositions, dans l'ordre du serveur
 * @param {Map<number, T>} questions - éléments des questions, par rang d'origine de leur exposition
 * @returns {T[]}
 */
export function suiteDeLAccueil(ordre, scenes, questions) {
    return ordre.flatMap((origine, rang) => {
        const question = questions.has(origine) ? [questions.get(origine)] : [];
        return rang ? [...question, scenes[origine]] : [scenes[origine], ...question];
    });
}

/** Un jeu, d'après son état (`termine`, `en_cours`, `dispo`, `verrou` : pas encore jouable, ou `apres` : un autre à finir d'abord). */
const JEUX = {
    termine: { texte: 'Exploré', action: 'Rejouer' },
    en_cours: { texte: 'En cours', action: 'Reprendre' },
    verrou: { texte: 'Bientôt disponible', action: '' },
};

/**
 * Texte d'un jeu et de son bouton, sur la page d'une exposition ; vide quand il n'y a rien à dire.
 * @param {string} etat - voir `etatJeu`
 * @param {?{titre: string}} [attendu] - voir `jeuAttendu`, pour l'état `apres`
 * @param {boolean} [interrompu] - voir `estInterrompu`
 */
export function texteJeu(etat, attendu, interrompu = false) {
    if (etat === 'apres') return { texte: attendu ? `Après « ${attendu.titre} »` : 'Pas encore ouvert', action: '' };
    const jeu = JEUX[etat] ?? { texte: '', action: 'Jouer' };
    return interrompu && etat === 'termine' ? { ...jeu, action: JEUX.en_cours.action } : jeu;
}

/**
 * Ce jeu est-il celui de la partie à reprendre ? Un jeu déjà fini, relancé puis interrompu, reste « Exploré » et se reprend (#882).
 * @param {string} id - identifiant de l'étape
 * @param {?{reprendre: ?{etape: string}}} progression - null sans joueur
 */
export const estInterrompu = (id, progression) => Boolean(id) && progression?.reprendre?.etape === id;

/**
 * Boutons de la présentation d'un jeu. Lien d'une partie ouverte (#499) : la rejoindre, et rien d'autre.
 * @param {string} etat - voir `etatJeu`
 * @param {boolean} [ouverte] - la page a été ouverte par ce lien
 * @param {boolean} [interrompu] - voir `estInterrompu`
 * @returns {{action: string, nouvelle: boolean}} `action` : vide si le jeu n'est pas jouable ; `nouvelle` : « Nouvelle partie »
 */
export function boutonsJeu(etat, ouverte = false, interrompu = false) {
    if (ouverte && !['verrou', 'apres'].includes(etat)) return { action: 'Rejoindre la partie', nouvelle: false };
    return { action: texteJeu(etat, null, interrompu).action, nouvelle: etat === 'en_cours' || (interrompu && etat === 'termine') };
}

/**
 * Jeux ouverts l'un après l'autre (#818) : le premier que le joueur doit encore finir pour ouvrir celui-ci ; null s'il n'y en a pas.
 * Le serveur le contrôle au lancement (`App\Portail\OuvertureDesJeux`).
 * @param {{apres?: Array<{id: string, titre: string}>}} etape - son entrée dans l'index de la page
 * @param {?{etapes: Object<string, {fini: boolean}>}} progression - null sans joueur
 */
export const jeuAttendu = (etape, progression) => (etape?.apres ?? []).find(({ id }) => !progression?.etapes[id]?.fini) ?? null;

/**
 * État d'une étape pour le joueur. `etape` : son entrée dans l'index de la page ; `progression` : null sans joueur. Un jeu déjà
 * commencé reste ouvert.
 */
export function etatJeu(id, etape, progression) {
    if (!etape?.lancable) return 'verrou';
    return progression?.etapes[id]?.etat ?? (jeuAttendu(etape, progression) ? 'apres' : 'dispo');
}

/**
 * Ce que la présentation d'un jeu dit au joueur de ses parties : « Exploré · meilleur score : 12 · 3 parties ». Vide pour un
 * jeu jamais ouvert.
 * @param {string} etat - voir `etatJeu`
 * @param {{meilleurScore: ?number, parties: number}} [suivi] - `progression.etapes[id]`
 * @param {?{titre: string}} [attendu] - voir `jeuAttendu`
 */
export function detailJeu(etat, suivi, attendu) {
    if (etat === 'apres' && attendu) return `Finis d'abord « ${attendu.titre} » : ce jeu s'ouvrira ensuite.`;
    const { texte } = texteJeu(etat);
    if (!suivi) return texte;
    const score = etat === 'termine' && suivi.meilleurScore !== null ? `meilleur score : ${suivi.meilleurScore}` : '';
    return [texte, score, `${suivi.parties} partie${suivi.parties > 1 ? 's' : ''}`].filter(Boolean).join(' · ');
}

/**
 * Gains d'une partie, au retour sur la page de l'exposition ; null si elle n'a rien rapporté.
 * @param {{xp: number, medailles: Array<{libelle: string}>}} [gains] - `progression.gains`
 * @returns {?{surtitre: string, titre: string, xp: string, annonce: string}} `surtitre` et `titre` vides sans médaille ;
 *   `annonce` : le tout en une phrase, pour un lecteur d'écran
 */
export function texteGains(gains) {
    const noms = (gains?.medailles ?? []).map(({ libelle }) => libelle);
    const xp = gains?.xp > 0 ? `+${gains.xp} XP` : '';
    if (!xp && !noms.length) return null;
    const surtitre = noms.length > 1 ? `${noms.length} nouvelles médailles` : noms.length ? 'Nouvelle médaille' : '';
    const titre = noms.join(', ');
    return { surtitre, titre, xp, annonce: [surtitre && `${surtitre} : ${titre}`, xp].filter(Boolean).join('. ') };
}

/** « Jade et Malo, et 1 autre qui ne se montre pas » : qui joue, dans la présentation d'un jeu (#400). */
export function quiJoue(pseudos, caches) {
    if (!pseudos.length) return caches > 0 ? 'Aucun ne se montre aux autres.' : '';
    const noms = pseudos.length > 1 ? `${pseudos.slice(0, -1).join(', ')} et ${pseudos.at(-1)}` : pseudos[0];
    if (!caches) return noms;
    return `${noms}, et ${caches} autre${caches > 1 ? 's' : ''} qui ne se montre${caches > 1 ? 'nt' : ''} pas`;
}

/**
 * Le joueur en mots, sur son profil (#603) : « Niveau 3 », « 420 XP, encore 80 pour le niveau 4 ».
 * @param {{totalXp: number, niveau: {numero: number, xpSuivant: ?number}}} progression
 * @param {boolean} compte - faux : joueur invité
 */
export function texteJoueur({ totalXp, niveau }, compte) {
    const { numero, xpSuivant } = niveau;
    const reste = xpSuivant === null ? '' : `, encore ${xpSuivant - totalXp} pour le niveau ${numero + 1}`;
    return { niveau: compte ? `Niveau ${numero}` : `Invité, niveau ${numero}`, xp: `${totalXp} XP${reste}` };
}

/** « 2 médailles sur 14 » */
export function compteMedailles(medailles) {
    const obtenues = medailles.filter(({ obtenue }) => obtenue).length;
    return medailles.length ? `${obtenues} médaille${obtenues > 1 ? 's' : ''} sur ${medailles.length}` : 'Aucune médaille à gagner pour le moment';
}

/**
 * Une médaille en mots : obtenue, ce qu'elle récompense ; sinon, la façon de la gagner.
 * @param {Object} medaille - voir `api.portail.medailles()`
 * @returns {{etat: string, nom: string, texte: string, lieu: string}} `lieu` : le jeu ou l'exposition où la gagner
 */
export function texteMedaille({ libelle, description, condition, interactif, exposition, obtenue, obtenueLe }) {
    const date = obtenueLe && new Date(obtenueLe).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    return {
        etat: obtenue ? `Obtenue${date ? ` le ${date}` : ''}` : 'À gagner',
        nom: libelle,
        texte: (obtenue ? description || condition : condition || description) || '',
        lieu: obtenue ? '' : interactif || exposition || '',
    };
}

/**
 * Images de la présentation déjà affichées ? Le texte compte aussi : une même image a le sien pour une étape qui l'a choisie, et
 * aucun quand c'est celle du jeu (#650).
 * @param {Array<{adresse: string, texteAlternatif: string}>} vues
 * @param {Array<{adresse: string, texteAlternatif: string}>} images
 */
export const memesImages = (vues, images) => vues.length === images.length
    && images.every(({ adresse, texteAlternatif }, i) => adresse === vues[i].adresse && texteAlternatif === vues[i].texteAlternatif);
