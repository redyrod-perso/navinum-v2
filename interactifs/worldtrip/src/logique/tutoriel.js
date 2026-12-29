/*
 * Tutoriel (#531, #581) : écrans courts lus pendant que la destination charge. Sans DOM (testé par `npm test`).
 *
 * Trois sources, réglées dans l'admin et revérifiées ici :
 * - `destinations[].accueilTutoriel` : l'écran « Ta mission », dit par un personnage de la destination ;
 * - `tutoriel.ecrans` : les écrans des commandes, communs à toutes les destinations, dans l'ordre de la liste ; chacun
 *   peut être réservé à un appareil (clavier ou toucher) ou aux parties à plusieurs ;
 * - `tutoriel.bulles` (#582) : les conseils montrés ensuite dans le jeu, un texte par appareil (src/logique/conseils.js).
 *
 * Chacun se montre une seule fois à chaque joueur (`api.dejaVu`, sa `cle`) : « Ta mission » par scène, les commandes et
 * les écrans à plusieurs pour tout le jeu (clavier et toucher partagent la même clé).
 *
 * Les textes (`navinum-texte`) ne sont ni coupés ni nettoyés ici : le serveur l'a fait, `api.texte` le refait à
 * l'affichage (src/ecrans/tutoriel.js).
 */

/** Modèles d'écran : identifiant (configuration) → libellé de l'admin. */
export const MODELES = {
    illustration: 'Illustration et texte',
    'grande-image': 'Grande image et légende',
    zoom: 'Zoom sur une fonction (repères numérotés)',
    portrait: 'Portrait qui parle (le personnage qui accueille)',
};
export const APPAREILS = { tous: 'Tous', clavier: 'Clavier et souris', toucher: 'Écran tactile' };
/** Éléments du jeu montrés sous le texte d'accueil : là où le joueur suit sa réussite. */
export const ELEMENTS = { progression: 'Barre de progression', xp: 'XP et médailles', carnet: 'Carnet de voyage' };
/** Moments des bulles (#582), une fois chacun : identifiant (configuration) → libellé de l'admin. */
export const MOMENTS = { boussole: 'À l\'arrivée, première direction à suivre', personnage: 'Premier personnage à portée', mission: 'Première mission acceptée', objet: 'Premier objet ramassé', monument: 'Premier monument à découvrir' };
export const BORNES_TUTORIEL = { ecrans: 8, reperes: 4, zooms: 3, titre: 40, texte: 800, texteVoix: 200, legende: 60, bulle: 160 };

/** Clés de ce qui est déjà vu (`api.dejaVu`) : `lieu(scene)`, commandes, écrans à plusieurs, `bulle(moment)`. */
export const CLES = {
    lieu: (scene) => `tuto:lieu:${scene}`, commandes: 'tuto:commandes', plusieurs: 'tuto:plusieurs', bulle: (moment) => `tuto:bulle:${moment}`,
};

const objet = (valeur) => (valeur && typeof valeur === 'object' && !Array.isArray(valeur) ? valeur : {});
const liste = (valeur) => (Array.isArray(valeur) ? valeur : []);
const texte = (valeur, max) => (typeof valeur === 'string' ? valeur.trim().slice(0, max) : '');
/** Texte mis en forme : gardé entier, ou '' s'il n'a rien à montrer (`<p></p>`). */
const miseEnForme = (valeur) => (typeof valeur === 'string' && (/<img\b/i.test(valeur) || valeur.replace(/<[^>]*>|&nbsp;/g, '').trim()) ? valeur : '');

/** Image de la médiathèque : adresse http(s) ou chemin livré avec le jeu ; sinon null. */
export function adresseImage(valeur) {
    const v = texte(valeur, 2000);
    return /^https?:\/\//.test(v) || (v && !v.includes(':') && !v.startsWith('//')) ? v : null;
}

/** Portrait livré avec le jeu pour une apparence de personnage (rendu de son modèle 3D, outils/portraits/). */
export const portraitLivre = (apparence) => `images/portraits/${apparence}.webp`;

/** Repère { x, y } en % de l'image, ou null. */
function lireRepere(r) {
    const { x, y } = objet(r);
    return [x, y].every((v) => Number.isFinite(v) && v >= 0 && v <= 100) ? { x, y } : null;
}

/**
 * Écran « Ta mission » d'une destination (`accueilTutoriel`) : { modele: 'portrait', appareil: 'tous', titre, texte,
 * image, zooms, personnage, cle }, ou null sans texte. `personnages` : ceux de la destination, tous niveaux confondus (le
 * niveau n'est pas encore choisi), [{ emplacement, nom, metier, apparence }] ; celui de la configuration, sinon le premier.
 * Sans portrait choisi par le musée : celui de son apparence. `scene` : identifiant de la scène, pour la clé « déjà vu ».
 * `emplacementDe` : « scène/emplacement » → emplacement.
 */
export function lireAccueilTutoriel(valeur, { personnages = [], titre = '', scene = '', emplacementDe = (v) => v } = {}) {
    const a = objet(valeur);
    const contenu = miseEnForme(a.texte);
    if (!contenu) return null;
    const choisi = a.personnage ? personnages.find((p) => p.emplacement === emplacementDe(a.personnage)) : null;
    const { nom, metier, apparence } = choisi ?? personnages[0] ?? {};
    return {
        modele: 'portrait',
        appareil: 'tous',
        titre: texte(a.titre, BORNES_TUTORIEL.titre) || titre,
        texte: contenu,
        image: adresseImage(a.portrait) ?? (apparence ? portraitLivre(apparence) : null),
        zooms: liste(a.zooms).map(objet).filter((z) => Object.hasOwn(ELEMENTS, z.element)).slice(0, BORNES_TUTORIEL.zooms)
            .map((z) => ({ element: z.element, legende: texte(z.legende, BORNES_TUTORIEL.legende) })),
        personnage: nom ? { nom, metier: metier ?? '' } : null,
        cle: CLES.lieu(scene),
    };
}

/**
 * `config.tutoriel` → { actif, ecrans, bulles }. Un écran sans titre, sans texte ou de modèle inconnu est ignoré et signalé.
 * `bulles` : moment → { clavier, toucher } (textes) ; une bulle décochée, ou tout le tutoriel, n'a plus de texte.
 */
export function lireTutoriel(valeur, signaler = () => {}) {
    const t = objet(valeur);
    const ecrans = liste(t.ecrans).slice(0, BORNES_TUTORIEL.ecrans).flatMap((e0, i) => {
        const e = objet(e0);
        const ecran = {
            index: i, // rang dans la configuration (aperçu de l'admin, #580)
            modele: e.modele,
            appareil: e.appareil ?? 'tous',
            aPlusieurs: e.aPlusieurs === true,
            titre: texte(e.titre, BORNES_TUTORIEL.titre),
            texte: miseEnForme(e.texte),
            texteVoix: miseEnForme(e.texteVoix),
            image: adresseImage(e.image),
            reperes: liste(e.reperes).slice(0, BORNES_TUTORIEL.reperes).map(lireRepere).filter(Boolean),
        };
        const defaut = !Object.hasOwn(MODELES, ecran.modele) ? `modèle « ${ecran.modele} » inconnu`
            : !Object.hasOwn(APPAREILS, ecran.appareil) ? `appareil « ${ecran.appareil} » inconnu`
                : !ecran.titre ? 'titre vide' : !ecran.texte ? 'texte vide' : null;
        if (defaut) signaler(`tutoriel, écran ${i + 1} : ${defaut}`);
        return defaut ? [] : [ecran];
    });
    const actif = t.actif !== false;
    const bulles = Object.fromEntries(Object.keys(MOMENTS).map((moment) => {
        const b = objet(objet(t.bulles)[moment]);
        const montree = actif && b.active !== false;
        return [moment, { clavier: montree ? miseEnForme(b.clavier) : '', toucher: montree ? miseEnForme(b.toucher) : '' }];
    }));
    return { actif, ecrans, bulles };
}

/**
 * Écrans à montrer, dans l'ordre : « Ta mission » (`accueil`, ou null), puis ceux des commandes pour cet `appareil`
 * (« clavier » ou « toucher ») ; ceux « à plusieurs » seulement en partie à plusieurs. `voix` : les messages vocaux sont
 * permis, la ligne qui en parle est montrée (à plusieurs seulement). `vus` : clés déjà vues, dont les écrans ne reviennent pas. Le personnage qui accueille est aussi celui des écrans « portrait ».
 */
export function ecransDuTutoriel(tutoriel, { accueil = null, appareil, aPlusieurs = false, voix = false, vus = [] }) {
    if (!tutoriel.actif) return [];
    const commandes = tutoriel.ecrans
        .filter((e) => (e.appareil === 'tous' || e.appareil === appareil) && (aPlusieurs || !e.aPlusieurs))
        .map((e) => ({
            ...e,
            cle: e.aPlusieurs ? CLES.plusieurs : CLES.commandes,
            texteVoix: aPlusieurs && voix ? e.texteVoix : '',
            ...(e.modele === 'portrait' ? { image: e.image ?? accueil?.image ?? null, zooms: [], personnage: accueil?.personnage ?? null } : {}),
        }));
    return [...(accueil ? [accueil] : []), ...commandes].filter((e) => !vus.includes(e.cle));
}

/** Clés « déjà vu » d'une liste d'écrans, sans doublon. */
export const clesDesEcrans = (ecrans) => [...new Set(ecrans.map((e) => e.cle))];

/**
 * « Commandes au clavier » / « au doigt » : rang, dans la liste `autres` (l'autre appareil), de l'écran qui répond à
 * celui de rang `rang` dans `ecrans` : le n-ième écran propre à un appareil répond au n-ième de l'autre. Null si cet
 * écran vaut pour tous les appareils, ou si l'autre n'en a aucun.
 */
export function rangAutreAppareil(ecrans, rang, autres) {
    const propres = (l) => l.flatMap((e, i) => (e.appareil === 'tous' ? [] : [i]));
    const n = propres(ecrans).indexOf(rang);
    const la = propres(autres);
    return n < 0 || !la.length ? null : la[Math.min(n, la.length - 1)];
}

/**
 * Touche → 'suivant', 'precedent', 'ignorer' (à empêcher) ou null (au navigateur : Échap ferme le dialogue, Entrée active
 * le bouton qui a le focus). Une touche gardée enfoncée ne fait pas défiler les écrans ; la flèche droite s'arrête au
 * dernier (elle ne termine pas).
 */
export function gesteClavier({ key, repeat = false, modifiee = false, surBouton = false }, rang, total) {
    if (modifiee || !['ArrowRight', 'ArrowLeft', 'Enter'].includes(key)) return null;
    if (repeat) return 'ignorer';
    if (key === 'Enter') return surBouton ? null : 'suivant';
    if (key === 'ArrowRight') return rang < total - 1 ? 'suivant' : 'ignorer';
    return rang > 0 ? 'precedent' : 'ignorer';
}
