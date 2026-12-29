/*
 * Compteurs du bouton du carnet (#513, #780) : objets, monuments et missions, ce qui a augmenté d'un état à l'autre, et le nom lu du
 * bouton. Sans DOM (testé par `npm test`).
 */

const NOMS = { objets: ['objet', 'objets'], monuments: ['monument', 'monuments'], missions: ['mission', 'missions'] };

/** Les compteurs, dans l'ordre où ils sont montrés (noms des icônes de src/affichage/icones.js : `drapeau` pour les missions). */
export const COMPTEURS = Object.freeze(Object.keys(NOMS));

const compte = (cle, n) => `${n} ${NOMS[cle][n > 1 ? 1 : 0]}`;

/**
 * Nom lu du bouton du carnet : « Carnet : 1 objet sur 3, 1 monument sur 3, 0 mission sur 2 ». `c` : { objets, monuments, missions }, chacun
 * { faites, total } ; un compteur sans rien à compter (total 0) n'est pas dit.
 */
export function nomDuCarnet(c) {
    const textes = COMPTEURS.filter((cle) => c?.[cle]?.total > 0).map((cle) => `${compte(cle, c[cle].faites)} sur ${c[cle].total}`);
    return textes.length ? `Carnet : ${textes.join(', ')}` : 'Carnet';
}

/**
 * `avant` et `apres` : { objets, monuments, missions }, chacun { faites, total } (avant : null au premier affichage, rien n'augmente).
 * Rend [{ cle, gain, texte }] des compteurs qui ont augmenté, texte lu compris (« +1 objet : 3 sur 6 »). Une baisse ou un autre
 * total (nouvelle destination) ne compte pas. Les XP gagnés sont montrés et lus par l'en-tête commun.
 */
export function gainsDuScore(avant, apres) {
    if (!avant) return [];
    return COMPTEURS.flatMap((cle) => {
        const [a, b] = [avant[cle], apres[cle]];
        const gain = b.faites - a.faites;
        if (!(gain > 0) || a.total !== b.total) return [];
        return [{ cle, gain, texte: `+${compte(cle, gain)} : ${b.faites} sur ${b.total}` }];
    });
}

/** Durée d'un gain (ms) si la variable CSS manque (#525) : celle de styles.css (--wt-duree-gain). */
export const DUREE_GAIN_DEFAUT = 600;

/**
 * Durée CSS (« 600ms », « 0.6s ») en millisecondes (#525) : la durée du gain n'est écrite qu'une fois, dans styles.css
 * (--wt-duree-gain), et le JS la lit. Valeur absente ou illisible : `defaut`.
 */
export function dureeCss(texte, defaut = DUREE_GAIN_DEFAUT) {
    const m = /^\s*(\d+(?:\.\d+)?|\.\d+)\s*(ms|s)\s*$/.exec(texte ?? '');
    if (!m) return defaut;
    return Math.round(Number(m[1]) * (m[2] === 's' ? 1000 : 1));
}
