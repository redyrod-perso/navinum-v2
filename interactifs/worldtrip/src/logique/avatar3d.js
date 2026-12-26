/**
 * Tête de l'avatar sur le personnage 3D (#519, partie 3). Les réglages de l'avatar du joueur (#404, module `avatar` de
 * @navinum/api, ramenés au catalogue par `avatar.reglagesDepuis()`) deviennent l'apparence du personnage réaliste :
 * couleurs de peau, de cheveux (et sourcils) et de tenue (`avatar.couleurs()`), coupe (une des coiffures du modèle du
 * joueur, `coiffures` de outils/blender/humains.json) et accessoire (lunettes, lunettes de soleil, chapeau, foulard,
 * casquette). Les yeux, la bouche et la forme du visage ne se voient pas à la distance de la caméra : le personnage du
 * jeu ne les reprend pas ; les costumes de la photo souvenir, vus de près, oui (`formesVisage()`, #653). Sans
 * réglages (invité, joueur qui n'a rien personnalisé) : l'apparence par défaut du modèle.
 */
import { ACCESSOIRES, pieceVisible } from './voyage.js';

/** Coupe de l'avatar → matière des cheveux du modèle du joueur (`cheveux` : la coupe par défaut, « courts »). */
export const COUPES = Object.freeze({
    rase: 'cheveux_rase', courts: 'cheveux', herisses: 'cheveux_herisses', frange: 'cheveux_frange',
    'mi-longs': 'cheveux_milongs', longs: 'cheveux_longs', boucles: 'cheveux_boucles', chignon: 'cheveux_chignon',
});
export const COIFFURE_PAR_DEFAUT = 'cheveux';

/** Accessoire de l'avatar → pièces du modèle montrées (`verres` : les verres teintés des lunettes de soleil). */
export const ACCESSOIRES_AVATAR = Object.freeze({
    aucun: [], lunettes: ['lunettes'], 'lunettes-soleil': ['lunettes', 'verres'], chapeau: ['chapeau'],
    foulard: ['foulard'], casquette: ['casquette'],
});
const LUNETTES = ['lunettes', 'verres'];

const propre = (objet, cle) => (typeof cle === 'string' && Object.hasOwn(objet, cle) ? objet[cle] : undefined);

/** `#rrggbb` → [r, g, b] (0-255), sinon null. */
export function rvb(hex) {
    const m = /^#([0-9a-f]{6})$/i.exec(typeof hex === 'string' ? hex : '');
    if (!m) return null;
    const n = Number.parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Apparence 3D d'un avatar : { peau, cheveux, tenue : [r, g, b] ou null, coiffure, accessoires }, ou null sans
 * réglages (apparence par défaut).
 * @param {?object} reglages - réglages ramenés au catalogue (`avatar.reglagesDepuis()`), ou null
 * @param {?object} couleurs - `avatar.couleurs(reglages)` : { peau, cheveux, tenue } en `#rrggbb`
 */
export function apparenceAvatar(reglages, couleurs) {
    if (!reglages || typeof reglages !== 'object' || !couleurs || typeof couleurs !== 'object') return null;
    return {
        peau: rvb(couleurs.peau),
        cheveux: rvb(couleurs.cheveux),
        tenue: rvb(couleurs.tenue),
        coiffure: propre(COUPES, reglages.coupe) ?? COIFFURE_PAR_DEFAUT,
        accessoires: [...(propre(ACCESSOIRES_AVATAR, reglages.accessoire) ?? [])],
    };
}

/** La matière est-elle une des coiffures du modèle du joueur ? */
export const estCoiffure = (matiere) => matiere === COIFFURE_PAR_DEFAUT || String(matiere).startsWith('cheveux_');

/**
 * Pièce de matière `matiere` d'un joueur (le joueur ou un coéquipier) visible avec l'apparence de son avatar (null :
 * apparence par défaut) : sa seule coupe, ses seuls accessoires, jamais le tablier ; le reste comme `pieceVisible()`.
 */
export function pieceDuJoueur(apparence, matiere) {
    if (estCoiffure(matiere)) return matiere === (apparence?.coiffure ?? COIFFURE_PAR_DEFAUT);
    if (LUNETTES.includes(matiere) || ACCESSOIRES.includes(matiere)) return Boolean(apparence?.accessoires?.includes(matiere));
    return pieceVisible(null, matiere);
}

/**
 * Couleur de l'avatar pour la matière `matiere` (peau ; cheveux, toutes les coiffures et sourcils), sinon null (la
 * couleur du modèle, ou celle que le jeu donne au t-shirt).
 */
export function teinteAvatar(apparence, matiere) {
    if (!apparence) return null;
    if (matiere === 'peau') return apparence.peau;
    if (estCoiffure(matiere) || matiere === 'sourcils') return apparence.cheveux;
    return null;
}

/**
 * Couleur du t-shirt du joueur : à plusieurs, celle de son rang (`couleurRang`, qui le distingue sur la carte et dans
 * la liste de l'équipe) ; seul, celle de la tenue de son avatar, à défaut celle du menu (`couleurMenu`).
 */
export function couleurTenue(apparence, { couleurRang = null, couleurMenu = null } = {}) {
    return couleurRang ?? apparence?.tenue ?? couleurMenu;
}

/**
 * Formes de visage des costumes de la photo souvenir (#653, `formes` de outils/blender/costumes1880.json) : réglage de
 * l'avatar → valeur → forme glTF du modèle ; null : la forme du corps de base.
 */
export const FORMES_VISAGE = Object.freeze({
    visage: Object.freeze({ ovale: null, rond: 'visage_rond', carre: 'visage_carre', long: 'visage_long' }),
    yeux: Object.freeze({ ronds: 'yeux_ronds', amande: 'yeux_amande', rieurs: 'yeux_rieurs', grands: 'yeux_grands' }),
    bouche: Object.freeze({ sourire: 'bouche_sourire', rire: 'bouche_rire', neutre: 'bouche_neutre', surprise: 'bouche_surprise' }),
});

/**
 * Formes à appliquer (poids 1, toutes les autres à 0) pour le visage, les yeux et la bouche de l'avatar ; sans réglages
 * (invité) ou valeur inconnue : le corps de base, avec un sourire.
 * @param {?object} reglages - réglages ramenés au catalogue (`avatar.reglagesDepuis()`), ou null
 * @returns {string[]}
 */
export function formesVisage(reglages) {
    if (!reglages || typeof reglages !== 'object') return ['bouche_sourire'];
    return Object.entries(FORMES_VISAGE).map(([cle, formes]) => propre(formes, reglages[cle])).filter(Boolean);
}

/** Pièces d'un costume de la photo (#653) : la coupe de l'avatar (son chignon à part) et ses lunettes ; la coiffe du costume remplace la sienne. */
export function pieceDuCostume(apparence, matiere) {
    if (estCoiffure(matiere)) return matiere === (apparence?.coiffure ?? COIFFURE_PAR_DEFAUT);
    if (matiere === 'chignon') return apparence?.coiffure === COUPES.chignon;
    if (LUNETTES.includes(matiere)) return Boolean(apparence?.accessoires?.includes(matiere));
    return true;
}

/** Clarté la plus basse d'une peau sur la photo (0-255) : plus sombre, les traits se perdaient dans le sépia (#653). */
const CLARTE_PEAU = 78;

/** Peau d'un costume : la même teinte, éclaircie seulement si elle est sous CLARTE_PEAU. */
export function peauDePhoto(rgb) {
    if (!rgb) return null;
    const clarte = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
    if (clarte >= CLARTE_PEAU) return rgb;
    const gain = CLARTE_PEAU / Math.max(clarte, 1);
    return rgb.map((c) => Math.min(255, Math.round(c * gain)));
}

/** Couleur de l'avatar pour une matière d'un costume : le ruban du canotier prend celle de sa tenue ; null : le modèle. */
export function teinteCostume(apparence, matiere) {
    if (matiere === 'ruban') return apparence?.tenue ?? null;
    if (matiere === 'peau') return peauDePhoto(apparence?.peau);
    return teinteAvatar(apparence, matiere === 'chignon' ? COUPES.chignon : matiere);
}
