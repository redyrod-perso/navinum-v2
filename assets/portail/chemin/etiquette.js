/*
 * Place du texte d'une scène du chemin animé (#600) : à côté d'elle, du côté libre ; dessus ou dessous si le plan le dit
 * (`scene.texte`, #601). Et place du nom d'une ligne. Calcul seulement ; la page mesure et déplace son HTML.
 */
import { projeter } from './camera.js';
import { borner } from './outils.js';
import { placerPartie } from './partie.js';

/** Largeur au plus d'un texte posé à côté de sa scène, en px. */
export const LARGEUR_MAX = 340;
/**
 * Texte posé au-dessus d'une scène : largeur au plus, en px, puis, en rayons de la scène, la hauteur qu'il ne franchit
 * jamais et celle où l'œil voit finir la scène.
 */
const LARGEUR_DESSUS = 560;
const HAUTEUR_DESSUS = 1.14;
const HAUT_SCENE = 1;
/** Marge gardée au bord de l'écran, en px. */
export const BORD = 8;
/** Espace entre le bord de la scène et son texte, en unités du sol. */
export const ECART_TEXTE = 0.17;
/** Espace entre une scène et son texte posé dessous, en unités du sol. */
const ECART_DESSOUS = 0.1;
/** Espace entre une ligne et son nom posé à côté, en unités du sol. */
export const ECART_NOM = 0.4;
/** Décalage vers le haut, en unités du sol : le texte est à la hauteur des objets, pas au ras du sol. */
const HAUSSE = 0.25;
/** Bandes du haut et du bas de l'écran laissées à l'en-tête et aux boutons, en px : le texte s'y efface en fondu. */
export const HAUT = 52;
export const BAS = 58;
/** Hauteur, en px, sur laquelle un texte s'efface à l'approche de ces bandes. */
const FONDU_HAUT = 34;
const FONDU_BAS = 46;
/** De même pour un texte posé au-dessus de sa scène : entier tant qu'il est sous l'en-tête, il s'efface en passant derrière. */
const FONDU_DESSUS = 20;

/** Largeur donnée au texte d'une scène, en px : la place qui reste à côté d'elle quand le visiteur est devant. */
export function largeurEtiquette(cadre, { x, rayon, cote, texte }) {
    if (texte?.place === 'dessus') return Math.round(Math.min(LARGEUR_DESSUS, cadre.largeur * 0.9));
    if (texte?.largeur) return Math.round(texte.largeur * cadre.echelle);
    const bord = cadre.centreX + (x + cote * (rayon + ECART_TEXTE)) * cadre.echelle;
    return Math.round(borner(cote > 0 ? cadre.largeur - bord - BORD : bord - BORD, 0, LARGEUR_MAX));
}

/** Opacité d'un texte de l'écran : 0 sous l'en-tête ou sous les boutons du bas, en fondu. */
const effacer = (vue, haut, bas) => borner((haut - HAUT) / FONDU_HAUT) * borner((vue.hauteur - BAS - bas) / FONDU_BAS);

/** De combien remonter (px, négatif) un texte qui commence à `haut` devant sa scène, pour qu'il ne s'efface pas en bas de l'écran. */
const remonter = (vue, haut, hauteur) => Math.min(0, vue.hauteur - BAS - FONDU_BAS - haut - hauteur * 0.7);

/**
 * Haut d'un texte qui porte une partie ouverte, mesuré depuis le centre de sa scène, en px. Devant la scène, il reste entier
 * et lisible entre l'en-tête et les boutons du bas, quitte à s'écarter de la place vide ; s'il est trop haut, son début passe
 * d'abord. Le même écart vaut tout le long du chemin : le texte ne glisse pas par rapport à sa scène.
 */
function hauteurGreffee(vue, scene, centre, { hauteur, greffe }) {
    const { libre } = placerPartie(scene);
    const ecart = projeter(vue, libre.x, 0, libre.z).y - centre.y - greffe;
    const haut = vue.centreY + ecart;
    return ecart + Math.max(HAUT + FONDU_HAUT - haut, remonter(vue, haut, hauteur));
}

/**
 * De combien écarter de sa scène un texte posé au-dessus, en px : devant elle, il est au milieu de l'espace libre entre
 * l'en-tête et la scène (#674). Le même écart vaut tout le long du chemin : le texte ne glisse pas par rapport à sa scène.
 */
function ecarterDessus(vue, { rayon }, hauteur) {
    const r = rayon * vue.echelle;
    const milieu = (HAUT + vue.centreY - HAUT_SCENE * r) / 2;
    return Math.max(0, vue.centreY - HAUTEUR_DESSUS * r - (milieu + hauteur / 2));
}

/**
 * Place du texte d'une scène.
 * @param {Object} vue - voir `placerCamera`
 * @param {{x: number, z: number, rayon: number, cote: number, texte?: {place: string}}} scene - scène d'un plan ;
 *   `texte.place` : `cote` (défaut), `dessus` ou `dessous`
 * @param {{largeur: number, hauteur: number, greffe?: ?number}} taille - taille du texte, en px ; `greffe` : hauteur où y
 *   commence celui d'une partie ouverte, posé en face de sa place vide quand le texte est à côté de la scène
 * @returns {{x: number, y: number, opacite: number}} coin en haut à gauche, en px ; `opacite` 0 : hors de l'écran, ou sous
 *   l'en-tête ou les boutons du bas
 */
export function placerEtiquette(vue, scene, { largeur, hauteur, greffe = null }) {
    const dansLEcran = (x) => borner(x, BORD, Math.max(BORD, vue.largeur - largeur - BORD));
    const place = scene.texte?.place;
    if (place === 'dessus') {
        const p = projeter(vue, scene.x, 0, scene.z);
        const y = p.y - HAUTEUR_DESSUS * scene.rayon * p.k - hauteur - ecarterDessus(vue, scene, hauteur);
        return { x: p.x - largeur / 2, y, opacite: borner((y + FONDU_DESSUS - HAUT) / FONDU_DESSUS) };
    }
    if (place === 'dessous') {
        const p = projeter(vue, scene.x, 0, scene.z - scene.rayon - ECART_DESSOUS);
        // Une partie en plus, dans une fenêtre basse : le texte remonte sur le bas de sa scène pour rester lisible
        const y = p.y + (greffe === null ? 0 : remonter(vue, vue.centreY + p.y - projeter(vue, scene.x, 0, scene.z).y, hauteur));
        return { x: dansLEcran(p.x - largeur / 2), y, opacite: effacer(vue, y, y + hauteur * 0.7) };
    }
    const p = projeter(vue, scene.x + scene.cote * (scene.rayon + ECART_TEXTE), 0, scene.z);
    const y = greffe === null ? p.y - hauteur / 2 - HAUSSE * p.k : p.y + hauteurGreffee(vue, scene, p, { hauteur, greffe });
    return { x: dansLEcran(scene.cote > 0 ? p.x : p.x - largeur), y, opacite: effacer(vue, y, y + hauteur * 0.7) };
}

/** Largeur donnée au plus au nom d'une ligne, en px. */
export const largeurNom = (cadre, nom) => Math.round(nom.largeur * cadre.echelle);

/**
 * Place du nom d'une ligne : posé dessus (`nom.sur`), ou à côté.
 * @param {{x: number, z: number, cote: number, sur: boolean}} nom - `lignes[j].nom` d'un carrefour
 * @returns {{x: number, y: number, opacite: number}} comme `placerEtiquette`
 */
export function placerNom(vue, nom, { largeur, hauteur }) {
    const p = projeter(vue, nom.x + (nom.sur ? 0 : nom.cote * ECART_NOM), 0, nom.z);
    let { x } = p;
    if (nom.sur) x -= largeur / 2;
    else if (nom.cote < 0) x -= largeur;
    const y = p.y - hauteur / 2;
    return { x: borner(x, BORD, Math.max(BORD, vue.largeur - largeur - BORD)), y, opacite: effacer(vue, y, y + hauteur) };
}
