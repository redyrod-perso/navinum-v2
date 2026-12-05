/*
 * Palette d'ambiance du plateau (#319) : les couleurs du voile, des bords, du tracé, des ennemis et des objets,
 * déclarées ici et nulle part ailleurs. L'interface (panneau, boutons, textes, écrans) garde les variables --nv-* du
 * thème Navinum ; seul le plateau (canvas) prend ces couleurs.
 *
 * Trois palettes, au choix dans la configuration (`palette`) :
 * - `theme` (par défaut) : dérivée du thème Navinum (api.theme.variables()), donc de la marque blanche du musée ;
 * - `parchemin` : voile de papier ancien, ors et encre, pour des images claires ou des œuvres anciennes ;
 * - `nuit` : voile d'encre bleu nuit, bords cyan, pour des images sombres ou contrastées.
 *
 * Lisibilité sur n'importe quelle image : chaque pièce du plateau est cernée de `sombre` puis de `clair` (double
 * contour) ; c'est ce qui évite le retour des gardiens dorés invisibles sur une pierre dorée (1.2.1).
 * Logique pure, sans DOM : testée par `npm test`.
 */

/** Rôles de couleur du plateau. */
export const ROLES = ['sombre', 'clair', 'voile', 'bord', 'trace', 'meche', 'rodeur', 'gardien', 'traqueur', 'bonus', 'piege'];

/** Couleurs de secours quand le thème Navinum n'est pas appliqué (jeu ouvert hors de Navinum). */
const SECOURS_THEME = {
    fond: '#0b1426', surface: '#16233d', texte: '#f4efe6', accent: '#ff7a59', progression: '#3cc6b8',
    recompense: '#f2c14e', erreur: '#ff5a5f',
};

/** Palettes fixes (couleurs propres au plateau). */
export const PALETTES = {
    parchemin: {
        sombre: '#2b2118', clair: '#fff6e3', voile: '#d8c6a1', bord: '#c8962e', trace: '#b8321f', meche: '#ffb347',
        rodeur: '#9e1b32', gardien: '#2f5d8a', traqueur: '#6b2d82', bonus: '#2e7d5b', piege: '#b8321f',
    },
    nuit: {
        sombre: '#0b0a18', clair: '#f5f3ff', voile: '#1f1d40', bord: '#5ce1e6', trace: '#ff4fa3', meche: '#ffd166',
        rodeur: '#ff5a5f', gardien: '#ffd166', traqueur: '#c77dff', bonus: '#5ce1e6', piege: '#ff8c42',
    },
};

/**
 * Couleurs des joueurs (#333) : corail, lavande, bleu, rose, vert, sable, distinctes des bords, de la mèche et des
 * ennemis de chaque palette. Couleurs de secours en attendant les variables `--nv-joueur-1` à `6` du thème (#332) ;
 * contrastes vérifiés avec le graphisme à plusieurs (partie 2/2).
 */
export const COULEURS_JOUEURS = {
    theme: ['#ff9e7a', '#b39ddb', '#5b8def', '#f48fb1', '#9ccc65', '#e6d3a3'],
    parchemin: ['#d0603f', '#7b5ea7', '#2f6fb0', '#b0417a', '#3f7f3a', '#8a6d3b'],
    nuit: ['#ff9a76', '#b8a4ff', '#6fa8ff', '#ff7ac6', '#8ee06b', '#e8d5b0'],
};

/** Couleurs des six joueurs pour une palette (inconnue : `theme`). */
export function couleursJoueurs(nom) {
    return [...(COULEURS_JOUEURS[nom] ?? COULEURS_JOUEURS.theme)];
}

/** Noms des palettes proposées dans la configuration (le premier est le défaut). */
export const NOMS_PALETTES = ['theme', ...Object.keys(PALETTES)];

/** Palette dérivée du thème Navinum : chaque rôle du plateau prend une variable du thème. */
function paletteDuTheme(variables = {}) {
    const v = { ...SECOURS_THEME, ...Object.fromEntries(Object.entries(variables).filter(([, valeur]) => valeur)) };
    return {
        sombre: v.fond, clair: v.texte, voile: v.surface, bord: v.progression, trace: v.accent, meche: v.recompense,
        rodeur: v.erreur, gardien: v.recompense, traqueur: v.erreur, bonus: v.progression, piege: v.erreur,
    };
}

/**
 * Palette d'ambiance du plateau.
 * @param {string} nom - `theme`, `parchemin` ou `nuit` (inconnu : `theme`)
 * @param {Object} variables - variables du thème (api.theme.variables()), pour la palette `theme`
 * @returns {Object<string, string>} une couleur CSS par rôle de {@link ROLES}
 */
export function paletteAmbiance(nom, variables = {}) {
    return PALETTES[nom] ? { ...PALETTES[nom] } : paletteDuTheme(variables);
}

/** Composantes [r, g, b] d'une couleur hexadécimale (#rgb ou #rrggbb), ou null. */
export function hexEnRgb(couleur) {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(couleur).trim());
    if (!m) return null;
    const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
    return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16));
}

/** Rapport de contraste WCAG entre deux couleurs [r, g, b]. */
export function contraste(a, b) {
    const lum = ([r, g, b]) => {
        const [R, G, B] = [r, g, b].map((v) => {
            const c = v / 255;
            return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * R + 0.7152 * G + 0.0722 * B;
    };
    const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
}

/** Mélange de deux couleurs [r, g, b] (f = part de la seconde), en chaîne CSS. */
export function melange(a, b, f) {
    const [r, g, bl] = a.map((v, k) => Math.round(v + (b[k] - v) * f));
    return `rgb(${r}, ${g}, ${bl})`;
}
