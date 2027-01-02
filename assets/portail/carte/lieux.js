/* Les lieux de la carte (#876), en mots : état d'un lieu d'après ses jeux, jeu conseillé, lieu où s'ouvre la page. Calcul seulement. */
import { texteJeu } from '../progression.js';

/**
 * État d'un lieu, d'après ceux de ses jeux (`etatJeu` de progression.js) : `termine` quand tous ceux qu'on peut jouer le sont, `en_cours` dès
 * qu'un seul est commencé ou fini, `bientot` si aucun n'est jouable, sinon `dispo`.
 * @param {string[]} etats
 */
export function etatDuLieu(etats) {
    const jouables = etats.filter((etat) => etat !== 'verrou');
    if (!jouables.length) return 'bientot';
    if (jouables.every((etat) => etat === 'termine')) return 'termine';
    return jouables.some((etat) => ['termine', 'en_cours'].includes(etat)) ? 'en_cours' : 'dispo';
}

/** L'état en mots, ceux du chemin ; `finis` sur `etats.length` pour un lieu de plusieurs jeux. Vide : rien à dire. */
export function texteDuLieu(etats) {
    const etat = etatDuLieu(etats);
    if (etat === 'bientot') return etats.length ? texteJeu('verrou').texte : 'Bientôt';
    const finis = etats.filter((e) => e === 'termine').length;
    if (etats.length > 1 && finis && finis < etats.length) return `${finis} sur ${etats.length} explorés`;
    return texteJeu(etat).texte;
}

/**
 * Jeu conseillé d'un lieu : celui commencé, sinon le premier à jouer, sinon le premier à rejouer.
 * @param {string[]} etats - un par jeu, dans l'ordre
 * @param {number} [interrompu] - rang du jeu déjà fini dont une partie attend (`estInterrompu`), conseillé d'abord ; -1 : aucun
 * @returns {number} son rang ; -1 : aucun jeu jouable
 */
export function jeuConseille(etats, interrompu = -1) {
    if (interrompu >= 0) return interrompu;
    for (const voulu of ['en_cours', 'dispo', 'termine']) {
        const rang = etats.indexOf(voulu);
        if (rang >= 0) return rang;
    }
    return -1;
}

/** Bouton d'un jeu : les mots du chemin, sauf « Jouer », qui devient « Partir ». Pas encore jouable : on peut lire sa présentation. */
export function actionDuJeu(etat, interrompu = false) {
    const { action } = texteJeu(etat, null, interrompu);
    return action === 'Jouer' ? 'Partir' : action || 'Découvrir';
}

/** Ce que dit un lecteur d'écran : « Le port, 1 sur 15, exploré ». Après les `nombre` lieux ouverts, le lieu « Bientôt » n'est pas compté. */
export const intitule = (nom, rang, nombre, texte) => [nom, rang < nombre && `${rang + 1} sur ${nombre}`, texte.toLowerCase()].filter(Boolean).join(', ');

/**
 * Lieu où s'ouvre la page d'un joueur : celui de sa partie en cours, sinon celui où il a joué en dernier, sinon le premier.
 * @param {string[][]} lieux - étapes de chaque lieu
 * @param {?{etapes: Object<string, {derniereFois?: string}>, reprendre: ?{etape: string}}} progression - null sans joueur
 */
export function dernierLieu(lieux, progression) {
    const enCours = lieux.findIndex((etapes) => etapes.includes(progression?.reprendre?.etape));
    if (enCours >= 0) return enCours;
    let choisi = 0, recent = 0;
    lieux.forEach((etapes, rang) => etapes.forEach((id) => {
        const date = Date.parse(progression?.etapes[id]?.derniereFois ?? '');
        if (date > recent) { recent = date; choisi = rang; }
    }));
    return choisi;
}
