/*
 * Ambiances de lumière (#520, partie 3), sans DOM ni moteur 3D (testé par `npm test`).
 *
 * Une ambiance règle le soleil (direction, couleur, intensité), le reste de lumière (hémisphérique et environnement),
 * le ciel (sa couleur, la clarté de l'horizon, les nuages), la brume (part de la distance d'affichage où elle
 * commence), l'intensité des ombres portées et la correction tonale. Les ambiances sont dans la configuration de la
 * scène (`ambiances` et `ambiance` de son plan.json), jamais en dur dans le code : une scène sans ambiance garde les
 * réglages d'avant (AMBIANCE_NEUTRE). Pour la recette, `?ambiance=<nom>` en choisit une autre (absent en temps normal).
 *
 * Le ciel fait partie du décor, pas de l'interface (#616) : sa couleur vient de la scène (`couleurs.ciel` du plan), et le
 * thème (marque blanche) ne sert que de repli à une scène qui n'en déclare pas. Une ambiance peut la teinter
 * (`ciel.teinte`, multipliée) ou la remplacer (`ciel.couleur` : le gris d'un matin brumeux). L'occlusion cuite dans les
 * modèles ne dépend pas du soleil : elle vaut pour toutes les ambiances.
 */

/** Réglages d'avant les ambiances (#520, parties 1 et 2) : ceux d'une scène qui n'en déclare pas. */
export const AMBIANCE_NEUTRE = {
    nom: 'neutre',
    soleil: { direction: [-0.4, -1, 0.5], couleur: [1, 0.95, 0.85], intensite: 1.6 },
    hemisphere: 0.5,
    environnement: 1.1,
    ciel: { couleur: null, teinte: [1, 1, 1], clarte: 0, nuages: 0.4 },
    brume: 1,
    ombres: { obscurite: 0.35 },
    tons: { exposition: 1.15, contraste: 1.1, saturation: 20 },
};

/** Bornes des réglages numériques : une valeur hors bornes est ramenée dedans (configuration écrite à la main). */
const BORNES = {
    intensite: [0, 4], hemisphere: [0, 2], environnement: [0, 3], nuages: [0, 1], clarte: [0, 1], brume: [0.5, 1.5],
    obscurite: [0, 1], exposition: [0.3, 3], contraste: [0.5, 2], saturation: [-100, 100], teinte: [0, 2], couleur: [0, 1],
};
const borner = (cle, v, defaut) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return defaut;
    const [a, b] = BORNES[cle];
    return Math.min(b, Math.max(a, v));
};
const triplet = (cle, v, defaut) => (Array.isArray(v) && v.length === 3
    ? v.map((x, i) => borner(cle, x, defaut[i])) : [...defaut]);
/** Couleur [r, g, b] (0 à 255) de la configuration, ou null si elle est absente ou abîmée. */
const lireCouleur = (v) => (Array.isArray(v) && v.length === 3 && v.every((c) => Number.isFinite(c) && c >= 0 && c <= 255)
    ? [...v] : null);
const direction = (v, defaut) => {
    if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite)) return [...defaut];
    // Un soleil sous l'horizon ou à l'horizontale n'éclairerait rien : il garde au moins un peu de hauteur
    const d = [v[0], Math.min(v[1], -0.15), v[2]];
    const n = Math.hypot(...d);
    return d.map((c) => c / n);
};

/** Complète et borne une ambiance de la configuration (`a`, éventuellement incomplète) avec AMBIANCE_NEUTRE. */
export function lireAmbiance(nom, a = {}) {
    const n = AMBIANCE_NEUTRE;
    return {
        nom,
        soleil: {
            direction: direction(a.soleil?.direction, n.soleil.direction),
            couleur: triplet('couleur', a.soleil?.couleur, n.soleil.couleur),
            intensite: borner('intensite', a.soleil?.intensite, n.soleil.intensite),
        },
        hemisphere: borner('hemisphere', a.hemisphere, n.hemisphere),
        environnement: borner('environnement', a.environnement, n.environnement),
        ciel: {
            couleur: lireCouleur(a.ciel?.couleur),
            teinte: triplet('teinte', a.ciel?.teinte, n.ciel.teinte),
            clarte: borner('clarte', a.ciel?.clarte, n.ciel.clarte),
            nuages: borner('nuages', a.ciel?.nuages, n.ciel.nuages),
        },
        brume: borner('brume', a.brume, n.brume),
        ombres: { obscurite: borner('obscurite', a.ombres?.obscurite, n.ombres.obscurite) },
        tons: {
            exposition: borner('exposition', a.tons?.exposition, n.tons.exposition),
            contraste: borner('contraste', a.tons?.contraste, n.tons.contraste),
            saturation: borner('saturation', a.tons?.saturation, n.tons.saturation),
        },
    };
}

/**
 * Ambiance d'une scène : celle demandée (`?ambiance=`) si le plan la déclare, sinon celle par défaut du plan
 * (`plan.ambiance`), sinon la première déclarée ; AMBIANCE_NEUTRE si le plan n'en déclare aucune.
 */
export function choisirAmbiance(plan, demandee = null) {
    const liste = plan?.ambiances;
    if (!liste || typeof liste !== 'object' || !Object.keys(liste).length) return lireAmbiance('neutre');
    const nom = [demandee, plan.ambiance, Object.keys(liste)[0]].find((n) => n && Object.hasOwn(liste, n));
    return lireAmbiance(nom, liste[nom]);
}

/**
 * Couleurs du ciel (sRGB 0-1) : { bleu, horizon }. `bleu` : la couleur de l'ambiance, sinon celle de la scène
 * (`couleurs.ciel` du plan), sinon celle du thème (`couleurTheme`, [r, g, b] de 0 à 255 ou null), teintée par l'ambiance ;
 * le zénith en est tiré (src/logique/ciel.js). `horizon` : ce bleu éclairci selon `ciel.clarte` (0 : le bleu tel
 * quel), vers un blanc teinté pour moitié par le soleil, donc clair et un peu chaud ; c'est aussi la couleur de la brume.
 */
export function couleursCiel(plan, ambiance, couleurTheme = null) {
    const { couleur, teinte, clarte } = ambiance.ciel;
    const base = couleur ?? lireCouleur(plan?.couleurs?.ciel) ?? lireCouleur(couleurTheme) ?? [255, 255, 255];
    const bleu = base.map((c, i) => Math.min(1, (c / 255) * teinte[i]));
    return { bleu, horizon: bleu.map((c, i) => c + ((1 + ambiance.soleil.couleur[i]) / 2 - c) * clarte) };
}
