/*
 * Carrefour du chemin animé (#601) : une scène de départ (l'exposition) d'où partent plusieurs lignes, une par parcours,
 * chacune avec son nom, ses scènes (les jeux) et son arrivée. Calcul seulement ; rend un plan de la même forme que
 * `tracerChemin` (voir trace.js).
 *
 * Lignes côte à côte quand l'écran en a la place, de deux façons : `cote`, le texte d'un jeu à côté de sa scène ; `serree`
 * (4 lignes ou plus, ou fenêtre étroite), les jeux en quinconce d'une ligne à l'autre, le texte dessous et le nom du
 * parcours posé sur sa ligne. Sinon (téléphone, debout ou couché), tour à tour : la ligne en cours au centre, les
 * suivantes le long du bord gauche.
 */
import { SINUS } from './camera.js';
import { ECART_NOM, ECART_TEXTE, LARGEUR_MAX as LARGEUR_MAX_TEXTE } from './etiquette.js';
import { borner, melanger } from './outils.js';
import { PAS_MIN, RAYONS, detours, pointiller } from './trace.js';

/** Rayon de la scène de départ, et rayon le plus grand d'un jeu, en unités du sol. */
const RAYON_DEPART = 0.968;
const RAYON_JEU = RAYONS.jeu.large;
/** Largeur d'une ligne, en unités du sol : au plus, et marge laissée aux deux bords de l'écran. */
const LARGEUR_MAX = 4.2;
const BORDS = 0.6;
/** Longueur au sol d'une unité d'avancée, selon la disposition. */
const ECARTS = { cote: 3.9, serree: 5, tour: 4.7 };
/** Lignes au plus avec le texte à côté des scènes, et place (px) qu'il faut alors à ce texte. */
const LIGNES_COTE = 3;
const TEXTE_MIN = 130;
/** En dessous (px), une ligne à côté des autres ne peut plus montrer ses jeux. */
const LIGNE_MIN = 175;
/** Hauteur d'écran (px) qu'il faut aux lignes côte à côte. */
const HAUTEUR_MIN = 480;
/** Avancée du nom d'un parcours, de son premier jeu (avec ou sans nom à montrer), et de l'arrivée après le dernier jeu. */
const NOM = 0.72;
const PREMIER = 1.3;
const PREMIER_SANS_NOM = 0.95;
const ARRIVEE = 0.62;
/** Retard de chaque ligne sur la première, pour que les scènes voisines ne soient pas à la même hauteur. */
const RETARDS = { cote: [0, 0.34, 0.14], serree: [0.12, 0.62, 0.06, 0.72, 0.17] };
const RETARDS_NOMS = [0, 0.17, 0.02, 0.2, 0.06];
/**
 * Rapetissement au plus d'une ligne en haut de l'écran, plus loin de la caméra : les textes, eux, gardent leur taille.
 * Serrées, les lignes ont en plus des scènes voisines plus basses, donc plus près et plus écartées du centre.
 */
const RECUL = { cote: 0.86, serree: 0.74 };
/** Espace gardé de part et d'autre de la limite entre deux lignes, en unités du sol. */
const JEU = 0.04;

/** Lignes tour à tour, écran debout ou large : rayon du départ et d'un jeu, écart d'un jeu au centre (rien ne longe le bord droit). */
const TOUR_A_TOUR = {
    debout: { depart: 1.1, rayon: RAYONS.jeu.debout, gauche: 0.82, droite: 1.1 },
    large: { depart: RAYON_DEPART, rayon: RAYONS.jeu.large, gauche: 1.6, droite: 1.6 },
};
/** Lignes qui attendent leur tour : distance au bord gauche de l'écran, et entre elles (en tout au plus), en unités du sol. */
const RAIL = 0.16;
const ENTRE_RAILS = 0.14;
const RAILS_MAX = 0.56;
/** Avancée du nom après l'arrivée précédente (ou le départ), puis du premier jeu ; moins quand il n'y a pas de nom à montrer. */
const TOUR_NOM = 0.72;
const TOUR_NOM_ABSENT = 0.5;
const TOUR_PREMIER = 0.95;
const TOUR_PREMIER_SANS_NOM = 0.45;
/** Place prise par le grossissement de ce qui est en bas de l'écran, et par la marge du bord, en unités du sol. */
const AVANT_PLAN = 0.22;
/** Taille d'écran (px) en dessous de laquelle rien ne tient : la page garde sa liste. */
const ECRAN_MIN = { largeur: 300, hauteur: 260 };

/** Mesures communes à toutes les lignes, en unités du sol. */
function mesurer(nombre, { demi, echelle }) {
    const largeur = Math.min(LARGEUR_MAX, (2 * demi - BORDS) / Math.max(1, nombre));
    const rayon = Math.min(RAYON_JEU, 0.304 * largeur);
    const texte = RECUL.cote * (0.72 * largeur - rayon - ECART_TEXTE) - JEU;
    const serree = nombre > LIGNES_COTE || texte * echelle < TEXTE_MIN;
    if (!serree) return { serree, largeur, rayon, decalage: 0.22 * largeur, texte };
    const decalage = 0.13 * largeur;
    // Sous la scène, sans atteindre celles des lignes voisines
    return { serree, largeur, rayon, decalage, texte: 2 * (RECUL.serree * (largeur - 2 * decalage - rayon) - JEU) };
}

/** Vrai si l'écran a la place de dessiner un carrefour, quel que soit son nombre de lignes ; sinon la page garde sa liste. */
export const carrefourPossible = ({ largeur, hauteur }) => largeur >= ECRAN_MIN.largeur && hauteur >= ECRAN_MIN.hauteur;

/** Vrai si l'écran a la place de `nombre` lignes côte à côte ; sinon elles prennent leur tour. */
export function lignesPossibles(nombre, cadre) {
    return cadre.large && cadre.hauteur >= HAUTEUR_MIN && mesurer(nombre, cadre).largeur * cadre.echelle >= LIGNE_MIN;
}

/** Nœuds `[v, x]` du départ jusqu'au nom du parcours : la ligne s'écarte en zigzag, puis descend droit. */
function descendre(x, nom, retard, serree, seule) {
    const noeuds = [[0, 0]];
    if (seule) noeuds.push([0.35, -0.5], [0.5, 0.4]);
    else if (Math.abs(x) > 0.1) noeuds.push([0.3, x * 0.24], [0.37, x * 0.6], [0.47, x * 0.46], [0.58, x * 1.02]);
    else noeuds.push([0.3, -0.12], [0.39, 0.42], [0.49, -0.38], [0.6, 0.12]);
    if (!serree && retard > 0.2) noeuds.push([0.6 + retard * 0.5, x - 0.28]);
    noeuds.push([nom, x]);
    if (serree && retard > 0.4) noeuds.push([nom + 0.2, x + 0.24], [nom + 0.34, x - 0.2]);
    return noeuds;
}

/**
 * Plan d'un carrefour. `scenes` : le départ, puis les jeux de la première ligne, ceux de la deuxième… En plus de
 * `tracerChemin` : `scenes[i].ligne` (-1 pour le départ) et `scenes[i].texte` (voir etiquette.js) ; `lignes[j]` : `teinte`
 * (rang de sa couleur dans `couleurs.lignes`), `rangs` (ses scènes), `nom` (`{ v, x, z, cote, sur, largeur }`, null sans
 * nom à montrer) et `arrivee` (`{ v, x, z }`) ; `tourATour` : une seule ligne en cours à la fois.
 * @param {Array<{jeux: number, nomme: boolean}>} parcours - un par ligne ; `nomme` faux : son nom n'est pas montré
 * @param {Object} cadre - voir `cadrer`
 * @param {{suite?: number}} [options] - avancée possible après la dernière arrivée
 */
export function tracerCarrefour(parcours, cadre, { suite = 0.12 } = {}) {
    const tourATour = !lignesPossibles(parcours.length, cadre);
    const { scenes, lignes, ecart } = (tourATour ? tracerTourATour : tracerCoteACote)(parcours, cadre);
    const fin = Math.max(0, ...lignes.map((ligne) => ligne.fin)) + suite;
    const pas = Math.max(PAS_MIN, ecart * SINUS * cadre.echelle * 1.2);
    return { scenes, haltes: [], lignes, tourATour, ecart, fin, pas, hauteurPage: Math.ceil(fin * pas + cadre.hauteur) };
}

function tracerCoteACote(parcours, cadre) {
    const { serree, largeur, rayon, decalage, texte } = mesurer(parcours.length, cadre);
    const ecart = ECARTS[serree ? 'serree' : 'cote'];
    const depart = { rang: 0, v: 0, x: 0, z: 0, rayon: RAYON_DEPART, cote: 1, ligne: -1, texte: { place: 'dessus' } };
    const scenes = [depart];
    const retards = RETARDS[serree ? 'serree' : 'cote'];
    const lignes = parcours.map(({ jeux, nomme }, j) => {
        const x = (j - (parcours.length - 1) / 2) * largeur;
        const retard = retards[j % retards.length];
        const nom = NOM + (serree ? RETARDS_NOMS[j % RETARDS_NOMS.length] : retard);
        const premier = (nomme ? PREMIER : PREMIER_SANS_NOM) + retard;
        const noeuds = descendre(x, nom, retard, serree, parcours.length === 1);
        const rangs = [];
        let [v0, x0] = [nom, x];
        for (let i = 0; i < jeux; i++) {
            const sens = (i + j) % 2 ? 1 : -1;
            const scene = {
                rang: scenes.length, v: premier + i, x: x + sens * decalage, z: -ecart * (premier + i), rayon, cote: -sens, ligne: j,
                texte: { place: serree ? 'dessous' : 'cote', largeur: texte },
            };
            if (i) noeuds.push(...detours([v0, x0], [scene.v, scene.x], i + j, Infinity).map(([v, xd]) => [v, borner(xd, x - 0.42 * largeur, x + 0.42 * largeur)]));
            noeuds.push([scene.v, scene.x]);
            [v0, x0] = [scene.v, scene.x];
            rangs.push(scene.rang);
            scenes.push(scene);
        }
        const arrivee = v0 + ARRIVEE;
        noeuds.push([melanger(v0, arrivee, 0.68), x0 + (x0 > x ? -0.4 : 0.4)], [arrivee, x]);
        return {
            noeuds,
            points: pointiller(noeuds, ecart, [depart, ...rangs.map((rang) => scenes[rang])]),
            debut: 0,
            fin: arrivee,
            teinte: j,
            rangs,
            // Du côté opposé à la première scène, dont les objets peuvent monter jusqu'au nom
            nom: nomme ? { v: nom, x, z: -ecart * nom, sur: serree, cote: j % 2 ? -1 : 1, largeur: serree ? RECUL.serree * largeur - 2 * JEU : RECUL.cote * (0.5 * largeur - ECART_NOM) - JEU } : null,
            arrivee: { v: arrivee, x, z: -ecart * arrivee },
        };
    });
    return { scenes, lignes, ecart };
}

/** Lignes l'une après l'autre : chacune attend le long du bord gauche, vient au centre, puis s'arrête avant la suivante. */
function tracerTourATour(parcours, { large, demi, echelle }) {
    const { rayon, ...mesures } = TOUR_A_TOUR[large ? 'large' : 'debout'];
    const ecart = ECARTS.tour;
    const attentes = parcours.length - 1;
    const entre = Math.min(ENTRE_RAILS, RAILS_MAX / Math.max(1, attentes - 1));
    // La suivante est la plus près du centre : aucune ne croise les autres en y venant
    const rail = (j) => -(demi - RAIL - entre * (attentes - j));
    const depart = {
        rang: 0, v: 0, x: 0, z: 0, rayon: mesures.depart, cote: large ? -1 : 1, ligne: -1, texte: { place: large ? 'cote' : 'dessus' },
    };
    const scenes = [depart];
    let libre = 0; // avancée où finit la ligne d'avant
    const lignes = parcours.map(({ jeux, nomme }, j) => {
        const nom = libre + (nomme ? TOUR_NOM : TOUR_NOM_ABSENT);
        const premier = nom + (nomme ? TOUR_PREMIER : TOUR_PREMIER_SANS_NOM);
        // Bord gauche laissé aux lignes qui attendent encore pendant celle-ci
        const bord = j < attentes ? -rail(j + 1) - ENTRE_RAILS : demi;
        const droite = Math.min(mesures.droite, demi - rayon - 0.35);
        const gauche = Math.min(mesures.gauche, bord - rayon - 0.1);
        const x = rail(j);
        const noeuds = [[0, 0]];
        if (j) {
            const plusBas = 0.03 * (attentes - j);
            const pres = -0.5 - entre * (j - 1);
            noeuds.push([0.28 + plusBas, pres - 0.1], [0.36 + plusBas, pres], [0.5 + plusBas, x + 0.35], [0.6 + plusBas, x]);
            noeuds.push([nom - 0.42, x], [nom - 0.24, 0.54 * x], [nom - 0.17, 0.58 * x]);
        } else noeuds.push([0.58 * nom, 0.4], [0.7 * nom, -0.25]);
        noeuds.push([nom, 0]);
        const rangs = [];
        let [v0, x0] = [nom, 0];
        for (let i = 0; i < jeux; i++) {
            const cote = (i + j) % 2 ? 1 : -1;
            const xs = cote < 0 ? droite : -gauche;
            const place = (cote < 0 ? bord : demi) - (rayon + ECART_TEXTE - Math.abs(xs)) - AVANT_PLAN;
            const scene = {
                rang: scenes.length, v: premier + i, x: xs, z: -ecart * (premier + i), rayon, cote, ligne: j,
                texte: { place: 'cote', largeur: Math.min(place, LARGEUR_MAX_TEXTE / echelle) },
            };
            if (i) noeuds.push(...detours([v0, x0], [scene.v, scene.x], i + j, Infinity).map(([v, xd]) => [v, borner(xd, 0.2 - bord, demi - 0.35)]));
            else noeuds.push([melanger(v0, scene.v, 0.35), -0.5 * xs]);
            noeuds.push([scene.v, scene.x]);
            [v0, x0] = [scene.v, scene.x];
            rangs.push(scene.rang);
            scenes.push(scene);
        }
        const arrivee = v0 + ARRIVEE;
        noeuds.push([v0 + 0.4, 0.3 * x0], [v0 + 0.5, 0.55 * x0], [arrivee, 0]);
        libre = arrivee;
        return {
            noeuds,
            points: pointiller(noeuds, ecart, [depart, ...rangs.map((rang) => scenes[rang])]),
            debut: j ? nom - 0.24 : 0,
            fin: arrivee,
            teinte: j,
            rangs,
            nom: nomme ? { v: nom, x: 0, z: -ecart * nom, sur: false, cote: 1, largeur: Math.min(demi - ECART_NOM - AVANT_PLAN, LARGEUR_MAX_TEXTE / echelle) } : null,
            arrivee: { v: arrivee, x: 0, z: -ecart * arrivee },
        };
    });
    return { scenes, lignes, ecart };
}
