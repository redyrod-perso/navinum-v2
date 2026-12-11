/**
 * Avatar dessiné du joueur (#404) : des réglages (visage, peau, coupe et couleur des cheveux, yeux, bouche, accessoire,
 * couleur de la tenue, fond), jamais d'image. Le dessin est un SVG assemblé ici à partir de calques livrés avec la
 * librairie (aucune ressource en ligne) ; le serveur n'accepte que les valeurs du même catalogue
 * (`catalogue.json`, lu aussi par `App\Service\AvatarReglages`).
 *
 * - fonctions pures, utilisables partout (portail, interactifs, tests) : `NavinumAPI.avatar` (et `api.avatar`) ;
 * - réglages du joueur connecté : `joueur.avatarReglages` (null s'il n'a rien personnalisé), modifiés par le portail.
 *
 * Les couleurs de l'avatar sont des données du joueur, pas celles du thème : elles ne suivent pas `--nv-*`.
 * @module avatar/Avatar
 */
import CATALOGUE_JSON from './catalogue.json' with { type: 'json' };

/**
 * Réglages d'un avatar (version `v` du catalogue, puis un identifiant connu par réglage).
 * @typedef {Object} ReglagesAvatar
 * @property {number} v - Version du catalogue (1)
 * @property {string} visage - `ovale`, `rond`, `carre`, `long`
 * @property {string} peau - Couleur de peau (6)
 * @property {string} coupe - Coupe de cheveux (8)
 * @property {string} cheveux - Couleur des cheveux (8)
 * @property {string} yeux - `ronds`, `amande`, `rieurs`, `grands`
 * @property {string} bouche - `sourire`, `rire`, `neutre`, `surprise`
 * @property {string} accessoire - `aucun`, `lunettes`, `lunettes-soleil`, `chapeau`, `foulard`, `casquette`
 * @property {string} tenue - Couleur de la tenue (6)
 * @property {string} fond - Couleur du fond (6)
 */

/** Catalogue des pièces et des couleurs (gelé) : `formes`, `couleurs` ([libellé, #rrggbb]), `noms`, `defaut`, `modeles`. */
export const CATALOGUE = geler(CATALOGUE_JSON);

/** Réglages dans leur ordre (celui des réglages par défaut), sans `v`. */
export const REGLAGES = Object.freeze(Object.keys(CATALOGUE.defaut).filter((cle) => cle !== 'v'));

function geler(objet) {
    if (objet && typeof objet === 'object') {
        Object.values(objet).forEach(geler);
        Object.freeze(objet);
    }
    return objet;
}

/**
 * Entrée propre d'un objet du catalogue, sinon undefined : `constructor`, `__proto__` ou `toString` ne sont jamais
 * pris pour des identifiants connus (accès hérités du prototype).
 */
const propre = (objet, cle) => (objet && typeof cle === 'string' && Object.hasOwn(objet, cle) ? objet[cle] : undefined);

/** Valeurs connues d'un réglage (identifiants). */
export function valeurs(cle) {
    return Object.keys(propre(CATALOGUE.formes, cle) || propre(CATALOGUE.couleurs, cle) || {});
}

/**
 * Les réglages sont-ils exactement ceux du catalogue (version, chaque réglage connu, rien d'autre) ? Le serveur
 * applique la même règle.
 * @param {*} reglages
 * @returns {boolean}
 */
export function reglagesValides(reglages) {
    if (!reglages || typeof reglages !== 'object' || Array.isArray(reglages) || reglages.v !== CATALOGUE.v) return false;
    const cles = Object.keys(reglages);
    return cles.length === REGLAGES.length + 1 && REGLAGES.every((cle) => valeurs(cle).includes(reglages[cle]));
}

/** Composantes [r, g, b] (0-255) d'une couleur `#rgb`, `#rrggbb`, `rgb(r, g, b)`, `[r, g, b]` ou `{ r, g, b }`, sinon null. */
function rvb(couleur) {
    if (Array.isArray(couleur) && couleur.length >= 3) return couleur.slice(0, 3).map(Number);
    if (couleur && typeof couleur === 'object') return [couleur.r, couleur.g, couleur.b].map(Number);
    if (typeof couleur !== 'string') return null;
    const t = couleur.trim().toLowerCase();
    let m = t.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/);
    if (m) return m.slice(1).map((h) => parseInt(h + h, 16));
    m = t.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/);
    if (m) return m.slice(1).map((h) => parseInt(h, 16));
    m = t.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/);
    return m ? m.slice(1).map(Number) : null;
}

/** Couleur dans l'espace CIELAB (D65) : les distances y suivent la perception. */
function lab([r, g, b]) {
    const lin = (c) => {
        const x = Math.min(255, Math.max(0, c)) / 255;
        return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    };
    const [R, G, B] = [lin(r), lin(g), lin(b)];
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const X = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
    const Y = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
    const Z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
    return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
}

/**
 * Couleur du catalogue la plus proche (ΔE dans CIELAB) pour le réglage `cle` (`peau`, `cheveux`, `tenue`, `fond`).
 * @param {string} cle
 * @param {*} couleur - Identifiant connu, `#rrggbb`, `#rgb`, `rgb()`, `[r, g, b]` ou `{ r, g, b }`
 * @returns {?string} identifiant, ou null si la couleur est illisible
 */
export function couleurProche(cle, couleur) {
    const palette = propre(CATALOGUE.couleurs, cle);
    if (!palette) return null;
    if (propre(palette, couleur)) return couleur;
    const cible = rvb(couleur);
    if (!cible || cible.some((c) => !Number.isFinite(c))) return null;
    const l = lab(cible);
    let meilleure = null;
    let distance = Infinity;
    for (const [id, [, hex]] of Object.entries(palette)) {
        const d = lab(rvb(hex)).reduce((s, v, i) => s + (v - l[i]) ** 2, 0);
        if (d < distance) {
            distance = d;
            meilleure = id;
        }
    }
    return meilleure;
}

/**
 * Réglages valides à partir d'une proposition venue d'ailleurs (anciens réglages, composition automatique d'après une
 * photo #405, saisie d'un jeu…) : chaque forme connue est gardée, chaque couleur ramenée à la plus proche de la
 * palette (identifiant ou couleur libre), le reste prend la valeur par défaut. Ne lève jamais d'erreur.
 * @param {*} proposition - Objet partiel, ex. `{ peau: '#c68e5f', cheveux: 'rgb(40, 30, 20)', coupe: 'longs' }`
 * @returns {ReglagesAvatar}
 * @example
 * const reglages = NavinumAPI.avatar.reglagesDepuis({ peau: '#c68e5f', coupe: 'boucles' });
 */
export function reglagesDepuis(proposition) {
    const p = proposition && typeof proposition === 'object' && !Array.isArray(proposition) ? proposition : {};
    const reglages = { v: CATALOGUE.v };
    for (const cle of REGLAGES) {
        const valeur = propre(CATALOGUE.couleurs, cle) ? couleurProche(cle, p[cle]) : (valeurs(cle).includes(p[cle]) ? p[cle] : null);
        reglages[cle] = valeur ?? CATALOGUE.defaut[cle];
    }
    return reglages;
}

/**
 * Cadrage d'un portrait (#405), en fractions du côté d'une image carrée : l'ovale où le joueur place son visage, et les
 * zones où {@link mesurerCouleurs} lit la peau (les deux joues) et les cheveux (au-dessus du front, juste au-dessus de
 * l'ovale). Le portail dessine l'ovale à ces mêmes positions. Chaque zone : `[x0, y0, x1, y1]`.
 * @type {{ovale: {cx: number, cy: number, rx: number, ry: number}, peau: number[][], cheveux: number[][]}}
 */
export const CADRAGE = Object.freeze({
    ovale: Object.freeze({ cx: 0.5, cy: 0.54, rx: 0.29, ry: 0.37 }),
    peau: Object.freeze([Object.freeze([0.3, 0.58, 0.4, 0.66]), Object.freeze([0.6, 0.58, 0.7, 0.66])]),
    cheveux: Object.freeze([Object.freeze([0.38, 0.07, 0.62, 0.14])]),
});

/** Écart (ΔE CIELAB) en deçà duquel un pixel est « de la même couleur » que la médiane de sa zone */
const ECART_MEME_COULEUR = 18;
/** Part des pixels d'une zone proches de sa médiane pour que la mesure soit sûre (sinon : ombre, mèche, fond…) */
const PART_SURE = 0.6;

const hex2 = (n) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0');

/** Couleur médiane d'un ensemble de zones, ou null si elles sont trop petites ou trop mêlées. */
function couleurDesZones(pixels, largeur, hauteur, zones) {
    const canaux = [[], [], []];
    for (const [x0, y0, x1, y1] of zones) {
        for (let y = Math.floor(y0 * hauteur); y < Math.min(hauteur, Math.ceil(y1 * hauteur)); y++) {
            for (let x = Math.floor(x0 * largeur); x < Math.min(largeur, Math.ceil(x1 * largeur)); x++) {
                const i = (y * largeur + x) * 4;
                canaux[0].push(pixels[i]);
                canaux[1].push(pixels[i + 1]);
                canaux[2].push(pixels[i + 2]);
            }
        }
    }
    const n = canaux[0].length;
    if (n < 16) return null;
    const mediane = canaux.map((c) => [...c].sort((a, b) => a - b)[n >> 1]);
    const reference = lab(mediane);
    let proches = 0;
    for (let i = 0; i < n; i++) {
        const l = lab([canaux[0][i], canaux[1][i], canaux[2][i]]);
        if (Math.hypot(l[0] - reference[0], l[1] - reference[1], l[2] - reference[2]) < ECART_MEME_COULEUR) proches++;
    }
    return proches / n >= PART_SURE ? `#${mediane.map(hex2).join('')}` : null;
}

/**
 * Couleurs de la peau et des cheveux mesurées sur un portrait cadré selon {@link CADRAGE}, sans réseau : rien ne quitte
 * l'appareil. Une couleur est `null` quand la mesure n'est pas sûre (zone trop mêlée : ombre, mèche, fond).
 * @param {Uint8ClampedArray|number[]} pixels - Pixels RGBA (`ImageData.data`) d'une image carrée cadrée
 * @param {number} largeur
 * @param {number} hauteur
 * @returns {{peau: ?string, cheveux: ?string}} couleurs `#rrggbb`
 * @example
 * const { data, width, height } = contexte.getImageData(0, 0, 512, 512);
 * const couleurs = NavinumAPI.avatar.mesurerCouleurs(data, width, height);
 */
export function mesurerCouleurs(pixels, largeur, hauteur) {
    if (!pixels || !(largeur > 0) || !(hauteur > 0) || pixels.length < largeur * hauteur * 4) return { peau: null, cheveux: null };
    return {
        peau: couleurDesZones(pixels, largeur, hauteur, CADRAGE.peau),
        cheveux: couleurDesZones(pixels, largeur, hauteur, CADRAGE.cheveux),
    };
}

/**
 * Réglages composés d'après une photo (#405), à partir des réglages en cours : les couleurs mesurées dans le
 * navigateur ({@link mesurerCouleurs}) l'emportent ; la proposition du serveur (`api.portail.analyserPortrait`) donne
 * les formes (coupe, accessoire…) et, en secours seulement, les couleurs que la mesure n'a pas sûres. Toute valeur
 * inconnue est ignorée ; le reste (visage, yeux, tenue…) ne change pas. Ne lève jamais d'erreur.
 * @param {*} actuels - Réglages en cours (ramenés au catalogue)
 * @param {{couleurs?: Object, proposition?: Object}} [sources] - `couleurs` mesurées, `proposition` du serveur
 *        (absente en mode « couleurs seulement »)
 * @returns {ReglagesAvatar}
 * @example
 * brouillon = NavinumAPI.avatar.reglagesDepuisPhoto(brouillon, { couleurs, proposition });
 */
export function reglagesDepuisPhoto(actuels, { couleurs: mesurees, proposition } = {}) {
    const reglages = reglagesDepuis(actuels);
    for (const source of [proposition, mesurees]) {
        if (!source || typeof source !== 'object') continue;
        for (const cle of REGLAGES) {
            const valeur = propre(source, cle);
            if (valeur === undefined || valeur === null) continue;
            const retenue = propre(CATALOGUE.couleurs, cle) ? couleurProche(cle, valeur) : (valeurs(cle).includes(valeur) ? valeur : null);
            if (retenue) reglages[cle] = retenue;
        }
    }
    return reglages;
}

/**
 * Réglages tirés au hasard (« Au hasard »).
 * @param {function(): number} [alea=Math.random] - Tirage dans [0, 1[ (une graine dans les tests)
 * @returns {ReglagesAvatar}
 */
export function auHasard(alea = Math.random) {
    const reglages = { v: CATALOGUE.v };
    for (const cle of REGLAGES) {
        const choix = valeurs(cle);
        reglages[cle] = choix[Math.min(choix.length - 1, Math.floor(alea() * choix.length))];
    }
    return reglages;
}

/**
 * Libellé d'une valeur pour le visiteur (« bouclés », « en amande »…), et du réglage (« Coupe ») : de quoi annoncer un
 * changement (« Coupe : bouclés ») ou nommer une vignette.
 * @param {string} cle - Réglage (`coupe`, `peau`…)
 * @param {string} [valeur] - Identifiant ; sans valeur, le nom du réglage
 * @returns {string}
 */
export function libelle(cle, valeur) {
    if (valeur === undefined) return propre(CATALOGUE.noms, cle) || String(cle);
    const forme = propre(propre(CATALOGUE.formes, cle), valeur);
    return forme ?? propre(propre(CATALOGUE.couleurs, cle), valeur)?.[0] ?? String(valeur);
}

/**
 * Couleurs `#rrggbb` des réglages (peau, cheveux, tenue, fond) : de quoi teindre le personnage d'un jeu (peau,
 * cheveux et vêtement d'un personnage 3D, par exemple).
 * @param {*} reglages - Réglages (ramenés au catalogue par {@link reglagesDepuis})
 * @returns {{peau: string, cheveux: string, tenue: string, fond: string}}
 */
export function couleurs(reglages) {
    const r = reglagesDepuis(reglages);
    return Object.fromEntries(Object.keys(CATALOGUE.couleurs).map((cle) => [cle, CATALOGUE.couleurs[cle][r[cle]][1]]));
}

/** Couleur assombrie (`f` = 0,2 : 20 % plus sombre) pour les ombres et les contours. */
function assombrir(hex, f) {
    return `#${rvb(hex).map((c) => Math.round(c * (1 - f)).toString(16).padStart(2, '0')).join('')}`;
}

const echapper = (texte) => String(texte).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------------------------------------------------------------- Calques (repère 100 × 100, visage centré en 50, 46) */

/** Visages : contour et demi-largeur (pour les oreilles). */
const VISAGES = {
    ovale: { forme: '<ellipse cx="50" cy="46" rx="20" ry="24"/>', demi: 20 },
    rond: { forme: '<ellipse cx="50" cy="47" rx="22" ry="22"/>', demi: 22 },
    carre: { forme: '<rect x="29" y="23" width="42" height="46" rx="13"/>', demi: 21 },
    long: { forme: '<ellipse cx="50" cy="46" rx="18" ry="26"/>', demi: 18 },
};

const BOUCLES_HAUT = [[30, 36], [33, 28], [39, 22], [46, 19], [54, 19], [61, 22], [67, 28], [70, 36]];
const BOUCLES_COTES = [[27, 44], [26, 52], [27, 60], [73, 44], [74, 52], [73, 60]];
const cercles = (points, r) => points.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('');

/** Coupes : cheveux de derrière (sous le visage) et de devant. */
const COUPES = {
    rase: { devant: '<path d="M30 37C30 19 70 19 70 37C63 28 37 28 30 37Z" opacity=".8"/>' },
    courts: { devant: '<path d="M28 40C25 17 75 17 72 40C69 31 61 26 50 27C39 26 31 31 28 40Z"/>' },
    herisses: { devant: '<path d="M28 39L29 24L35 30L38 16L45 26L50 12L55 25L62 15L65 29L71 22L72 39C65 29 35 29 28 39Z"/>' },
    frange: { devant: '<path d="M27 44C23 16 77 16 73 44L70 36L66 40L62 33L56 38L50 32L44 38L38 33L34 40L30 36Z"/>' },
    'mi-longs': {
        derriere: '<path d="M25 42C23 15 77 15 75 42L76 64C70 67 30 67 24 64Z"/>',
        devant: '<path d="M28 44C25 18 75 18 72 44C70 34 62 27 52 28C46 33 37 36 28 44Z"/>',
    },
    longs: {
        derriere: '<path d="M24 40C22 13 78 13 76 40L81 86C66 91 34 91 19 86Z"/>',
        devant: '<path d="M28 43C26 18 74 18 72 43C66 31 56 25 44 29C38 31 32 36 28 43Z"/>',
    },
    boucles: { derriere: cercles(BOUCLES_COTES, 6), devant: cercles(BOUCLES_HAUT, 7) },
    chignon: {
        derriere: '<circle cx="50" cy="16" r="9"/>',
        devant: '<path d="M28 40C27 19 73 19 72 40C66 28 34 28 28 40Z"/>',
    },
};

const SOMBRE = '#2b2420';
const LEVRES = '#7a2e2a';

const YEUX = {
    ronds: '<g fill="#fff"><circle cx="42" cy="46" r="3.9"/><circle cx="58" cy="46" r="3.9"/></g>'
        + `<g fill="${SOMBRE}"><circle cx="42" cy="46" r="2.8"/><circle cx="58" cy="46" r="2.8"/></g>`
        + '<g fill="#fff"><circle cx="43" cy="45" r=".9"/><circle cx="59" cy="45" r=".9"/></g>',
    amande: '<g fill="#fff"><ellipse cx="42" cy="46" rx="4.6" ry="2.9"/><ellipse cx="58" cy="46" rx="4.6" ry="2.9"/></g>'
        + `<g fill="${SOMBRE}"><ellipse cx="42" cy="46" rx="3.6" ry="2.1"/><ellipse cx="58" cy="46" rx="3.6" ry="2.1"/></g>`,
    rieurs: `<g fill="none" stroke="${SOMBRE}" stroke-width="1.8" stroke-linecap="round"><path d="M39 47q3-3.5 6 0"/><path d="M55 47q3-3.5 6 0"/></g>`,
    grands: '<g fill="#fff"><ellipse cx="42" cy="46" rx="4" ry="4.6"/><ellipse cx="58" cy="46" rx="4" ry="4.6"/></g>'
        + `<g fill="${SOMBRE}"><circle cx="42" cy="47" r="2.6"/><circle cx="58" cy="47" r="2.6"/></g>`
        + '<g fill="#fff"><circle cx="43" cy="45.8" r=".9"/><circle cx="59" cy="45.8" r=".9"/></g>',
};

const BOUCHES = {
    sourire: `<path d="M44 57q6 5 12 0" fill="none" stroke="${LEVRES}" stroke-width="1.8" stroke-linecap="round"/>`,
    rire: `<path d="M43 56q7 9 14 0Z" fill="${LEVRES}"/><path d="M46 59.5q4 2.5 8 0" fill="#e98a8a"/>`,
    neutre: `<path d="M45 58h10" stroke="${LEVRES}" stroke-width="1.8" stroke-linecap="round"/>`,
    surprise: `<ellipse cx="50" cy="58" rx="2.6" ry="3.2" fill="${LEVRES}"/>`,
};

/** Accessoires (couleurs fixes, sauf la casquette et le ruban du chapeau, à la couleur de la tenue). */
function accessoire(nom) {
    switch (nom) {
        case 'lunettes':
            return '<g fill="#fff" fill-opacity=".15" stroke="#2b2b2b" stroke-width="1.6"><circle cx="42" cy="46" r="5.5"/><circle cx="58" cy="46" r="5.5"/></g>'
                + '<path d="M47.5 46h5M36.5 45l-6-2M63.5 45l6-2" stroke="#2b2b2b" stroke-width="1.4" fill="none"/>';
        case 'lunettes-soleil':
            return '<g fill="#1d1d1f"><rect x="35" y="42" width="13" height="8" rx="3"/><rect x="52" y="42" width="13" height="8" rx="3"/></g>'
                + '<path d="M48 45h4M35 44l-5-2M65 44l5-2" stroke="#1d1d1f" stroke-width="1.5" fill="none"/>';
        case 'chapeau':
            return '<ellipse cx="50" cy="26" rx="30" ry="5" fill="#6b4a2b"/><path d="M35 26C35 8 65 8 65 26Z" fill="#7d5733"/>'
                + `<path d="M35.6 21h28.8v4H35.6Z" style="${teinte('tenue')}"/>`;
        case 'foulard':
            return '<path d="M34 70C42 77 58 77 66 70L65 79C56 84 44 84 35 79Z" fill="#e8c547"/><path d="M58 78l6 12l4-3Z" fill="#d1ae35"/>';
        case 'casquette':
            return `<path d="M28 33C28 13 72 13 72 33Z" style="${teinte('tenue')}"/><path d="M50 31C62 28 80 30 85 35C72 36 58 35 50 34Z" style="${teinte('tenue-ombre')}"/>`
                + '<circle cx="50" cy="14.5" r="1.6" fill="#fff" fill-opacity=".7"/>';
        default:
            return '';
    }
}

/** Teinte d'un calque : variable de couleur posée sur le `<svg>` (`--avatar-peau`…). */
const teinte = (variable, propriete = 'fill') => `${propriete}:var(--avatar-${variable})`;

/**
 * Dessin de l'avatar en SVG (texte), à partir de ses réglages (ramenés au catalogue : rien d'autre n'est jamais
 * inséré). Calques empilés (fond, cheveux de derrière, buste, cou, oreilles, visage, joues, nez, yeux, sourcils,
 * bouche, cheveux de devant, accessoire), teintés par des variables de couleur posées sur le `<svg>` : `--avatar-fond`,
 * `--avatar-peau`, `--avatar-peau-ombre`, `--avatar-cheveux`, `--avatar-sourcils`, `--avatar-tenue`,
 * `--avatar-tenue-ombre`. Nom accessible « Avatar de <nom> » (`role="img"`, `<title>`), ou décoratif sans nom (`aria-hidden`).
 * @param {*} reglages - {@link ReglagesAvatar} (null : l'avatar par défaut)
 * @param {{nom?: string, taille?: number}} [options] - `nom` du joueur ; `taille` en px (largeur et hauteur ; sans
 *        taille, le SVG remplit son conteneur)
 * @returns {string}
 * @example
 * vignette.innerHTML = NavinumAPI.avatar.dessiner(joueur.avatarReglages, { nom: joueur.pseudo, taille: 48 });
 */
export function dessinerAvatar(reglages, { nom, taille } = {}) {
    const r = reglagesDepuis(reglages);
    const c = couleurs(r);
    const visage = VISAGES[r.visage];
    const coupe = COUPES[r.coupe];
    const variables = {
        fond: c.fond,
        peau: c.peau,
        'peau-ombre': assombrir(c.peau, 0.18),
        cheveux: c.cheveux,
        sourcils: assombrir(c.cheveux, 0.1),
        tenue: c.tenue,
        'tenue-ombre': assombrir(c.tenue, 0.25),
    };
    const style = Object.entries(variables).map(([nomVariable, hex]) => `--avatar-${nomVariable}:${hex}`).join(';');
    const dimensions = Number.isFinite(taille) && taille > 0 ? ` width="${Math.round(taille)}" height="${Math.round(taille)}"` : '';
    const accessible = nom ? ` role="img" aria-label="Avatar de ${echapper(nom)}"` : ' aria-hidden="true"';
    const titre = nom ? `<title>Avatar de ${echapper(nom)}</title>` : '';
    const calques = [
        `<rect width="100" height="100" style="${teinte('fond')}"/>`,
        coupe.derriere ? `<g style="${teinte('cheveux')}">${coupe.derriere}</g>` : '',
        `<path d="M14 100C16 80 30 72 50 72C70 72 84 80 86 100Z" style="${teinte('tenue')}"/>`,
        `<rect x="43" y="60" width="14" height="15" style="${teinte('peau')}"/><rect x="43" y="66" width="14" height="4" style="${teinte('peau-ombre')}" opacity=".5"/>`,
        `<g style="${teinte('peau')}"><ellipse cx="${50 - visage.demi}" cy="48" rx="4.5" ry="6"/><ellipse cx="${50 + visage.demi}" cy="48" rx="4.5" ry="6"/></g>`,
        `<g style="${teinte('peau')}">${visage.forme}</g>`,
        '<g fill="#ff7a7a" opacity=".25"><circle cx="38" cy="54" r="3.6"/><circle cx="62" cy="54" r="3.6"/></g>',
        `<path d="M50 48q-2.6 5 0 6" fill="none" style="${teinte('peau-ombre', 'stroke')}" stroke-width="1.5" stroke-linecap="round"/>`,
        YEUX[r.yeux],
        `<g fill="none" style="${teinte('sourcils', 'stroke')}" stroke-width="1.6" stroke-linecap="round"><path d="M38.5 40q3.5-2 7 0"/><path d="M54.5 40q3.5-2 7 0"/></g>`,
        BOUCHES[r.bouche],
        `<g style="${teinte('cheveux')}">${coupe.devant}</g>`,
        accessoire(r.accessoire),
    ];
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"${dimensions} style="${style}"${accessible}>${titre}${calques.join('')}</svg>`;
}

/**
 * Élément DOM de l'avatar (un `<span class="nv-avatar">` qui contient le SVG), pour un interactif sans framework.
 * @param {*} reglages - {@link ReglagesAvatar}
 * @param {{nom?: string, taille?: number, document?: Document}} [options]
 * @returns {HTMLElement}
 * @example
 * carte.prepend(NavinumAPI.avatar.element(joueur.avatarReglages, { nom: joueur.pseudo, taille: 40 }));
 */
export function element(reglages, { nom, taille, document: doc = globalThis.document } = {}) {
    const span = doc.createElement('span');
    span.className = 'nv-avatar';
    span.innerHTML = dessinerAvatar(reglages, { nom, taille });
    return span;
}

/**
 * Fonctions de l'avatar, regroupées : `NavinumAPI.avatar` et `api.avatar`.
 * @type {{CATALOGUE: Object, REGLAGES: string[], valeurs: function, reglagesValides: function, reglagesDepuis: function,
 *         couleurProche: function, auHasard: function, libelle: function, couleurs: function, dessiner: function,
 *         dessinerAvatar: function, element: function, CADRAGE: Object, mesurerCouleurs: function,
 *         reglagesDepuisPhoto: function}}
 */
export const avatar = Object.freeze({
    CATALOGUE,
    REGLAGES,
    valeurs,
    reglagesValides,
    reglagesDepuis,
    couleurProche,
    auHasard,
    libelle,
    couleurs,
    dessiner: dessinerAvatar,
    dessinerAvatar,
    element,
    CADRAGE,
    mesurerCouleurs,
    reglagesDepuisPhoto,
});

export default avatar;
