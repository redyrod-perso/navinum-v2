/*
 * L'équipe vue par le jeu, d'après l'état de la partie (`api.multijoueur`) : avatars, présence, chronomètre commun.
 * L'écran à montrer selon l'étape vient de la librairie (`NavinumAPI.equipe.ecranDe()`, brique d'équipe, #369).
 * Fonctions pures, sans DOM ni Phaser : testées par `npm test`.
 */

/** Nombre d'avatars distincts (teintes du personnage) : un par joueur, 8 joueurs au plus. */
export const AVATARS = 8;
/** Teintes des avatars (canevas du jeu, pas l'interface) ; 0 = le personnage tel quel. */
export const TEINTES = Object.freeze([0xffffff, 0x8fd3ff, 0xffb36b, 0xa5f28c, 0xff9ad5, 0xfff07a, 0xbfa8ff, 0x7cf2d6]);
/** Durée par défaut d'une mission (s). */
export const DUREE_DEFAUT = 900;

/**
 * Avatar de chaque joueur : son rang dans la liste des joueurs de la partie (même ordre pour tous, donné par le
 * serveur), modulo AVATARS. Rend une Map nom → indice.
 */
export function avatars(joueurs) {
    const m = new Map();
    (joueurs || []).forEach((j, i) => m.set(j.nom, i % AVATARS));
    return m;
}

/**
 * Les autres joueurs à dessiner : { nom, avatar, present }. Un joueur déconnecté reste dessiné (estompé) : il peut
 * revenir (reconnexion) ; il disparaît quand il n'est plus dans la partie.
 */
export function autresJoueurs(etat) {
    const av = avatars(etat?.joueurs);
    const presents = new Set(etat?.presents || []);
    return (etat?.joueurs || []).filter((j) => !j.moi)
        .map((j) => ({ nom: j.nom, avatar: av.get(j.nom), present: presents.has(j.nom), leader: Boolean(j.leader) }));
}

/** Seul dans la partie (entraînement) : au plus un joueur qui ne l'a pas quittée ; sans partie, seul. */
export function seulDans(etat) {
    return (etat?.joueurs.filter((j) => !j.parti).length ?? 1) <= 1;
}

/**
 * Ligne « Équipe : … » de l'écran de jeu (#370) : moi « (vous) », un coéquipier absent « (déconnecté) », un présent
 * dans une autre salle suivi du titre de celle-ci (`ailleurs(nom)` : ce titre, ou null s'il est dans notre salle).
 */
export function texteEquipe(etat, ailleurs = () => null) {
    const presents = new Set(etat.presents);
    const ou = (j) => {
        const salle = ailleurs(j.nom);
        return salle === null ? '' : ` (${salle})`;
    };
    return `Équipe : ${etat.joueurs.map((j) => (j.moi ? `${j.nom} (vous)` : `${j.nom}${presents.has(j.nom) ? ou(j) : ' (déconnecté)'}`)).join(', ')}`;
}

/** Arrivées et départs entre deux listes de présents (sans soi-même). */
export function changementsPresence(avant, apres, moi) {
    const a = new Set((avant || []).filter((n) => n !== moi));
    const b = new Set((apres || []).filter((n) => n !== moi));
    return {
        arrives: [...b].filter((n) => !a.has(n)),
        partis: [...a].filter((n) => !b.has(n)),
    };
}

/** Phrase annoncée pour une arrivée ou un départ (lecteurs d'écran et bandeau du jeu). */
export function phrasePresence({ arrives, partis }) {
    const phrases = [];
    if (arrives.length) phrases.push(`${arrives.join(', ')} ${arrives.length > 1 ? 'sont arrivés' : 'est arrivé'} dans la salle.`);
    if (partis.length) phrases.push(`${partis.join(', ')} ${partis.length > 1 ? 'ont quitté' : 'a quitté'} la salle.`);
    return phrases.join(' ');
}

/** Durée de la mission (s), bornée : 1 à 60 min. */
export function dureeMission(valeur) {
    const n = Number(valeur);
    return Number.isFinite(n) ? Math.min(3600, Math.max(60, Math.round(n))) : DUREE_DEFAUT;
}

/**
 * Échéance commune (heure absolue du serveur, ms) : démarrage de la partie (`etat.debut`, donné par le serveur) +
 * durée de la mission. La même pour tous les joueurs, y compris celui qui se reconnecte en cours de partie.
 */
export function echeance(debut, dureeSecondes) {
    return Number.isFinite(debut) ? debut + dureeSecondes * 1000 : null;
}

/** Temps restant (ms) → « 12:05 » ; arrondi à la seconde supérieure (0:00 seulement à la fin). */
export function formaterRestant(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Annonces du chronomètre (s restantes) : une fois chacune, aux lecteurs d'écran. */
export const ANNONCES_CHRONO = Object.freeze([600, 300, 60, 10]);

/** Annonce à faire en passant de `avant` à `apres` secondes restantes, ou null. */
export function annonceChrono(avant, apres) {
    const seuil = ANNONCES_CHRONO.find((s) => avant > s && apres <= s);
    if (seuil === undefined) return null;
    return seuil >= 60 ? `Plus que ${seuil / 60} minute${seuil > 60 ? 's' : ''}.` : `Plus que ${seuil} secondes.`;
}

/** Code d'invitation lisible à l'oral : « ABC DEF ». */
export function codeLisible(code) {
    const c = String(code || '').replace(/\s+/g, '');
    return c.length === 6 ? `${c.slice(0, 3)} ${c.slice(3)}` : c;
}

/** Décalages du point de départ selon l'avatar (tuiles) : les joueurs n'apparaissent pas les uns sur les autres. */
const DECALAGES = Object.freeze([[0, 0], [0.7, 0], [0, 0.7], [-0.7, 0], [0, -0.7], [0.7, 0.7], [-0.7, -0.7], [0.7, -0.7]]);

/**
 * Point de départ du joueur d'avatar `avatar` : le départ de la carte, décalé selon l'avatar si la place est libre
 * (`libre(x, y)`, collisions du monde), sinon le départ lui-même.
 */
export function departDe(depart, avatar, libre) {
    const [dx, dy] = DECALAGES[Number.isInteger(avatar) ? avatar % DECALAGES.length : 0];
    const p = { x: depart.x + dx, y: depart.y + dy };
    return libre(p.x, p.y) ? p : { ...depart };
}
