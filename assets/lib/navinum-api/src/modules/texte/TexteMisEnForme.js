/** Balises gardées, sans aucun attribut ; `img` est traitée à part. */
const GARDEES = new Set(['p', 'br', 'strong', 'em', 'ul', 'ol', 'li']);

/** Balises retirées avec leur contenu ; toute autre balise laisse son texte. */
const RETIREES = new Set([
    'script', 'style', 'svg', 'math', 'template', 'iframe', 'object', 'embed', 'noscript', 'noembed', 'noframes',
    'textarea', 'title', 'select', 'xmp', 'plaintext', 'canvas', 'audio', 'video',
]);

const IDENTIFIANT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const VARIABLE = /\{([A-Za-z][A-Za-z0-9_]{0,39})\}/g;
const ALT_MAX = 250;

/** Imbrication au-delà de laquelle les balises ne sont plus recréées, puis le texte ignoré au double (moins de dix d'habitude). */
const PROFONDEUR_MAX = 100;

/**
 * Texte à mise en forme simple (#578) : affiche un champ `"format": "navinum-texte"` de la configuration.
 *
 * Le musée écrit ce texte dans l'admin (gras, italique, listes, images de la médiathèque) ; le serveur le nettoie à
 * l'enregistrement, et ce module le nettoie de nouveau à l'affichage, avec la même liste blanche : `p`, `br`, `strong`,
 * `em`, `ul`, `ol`, `li`, et `img` réduite à une image de la médiathèque avec son texte alternatif. Le texte est lu
 * dans un document inerte (rien ne s'y charge ni ne s'exécute), puis seuls les éléments permis sont recréés : aucun
 * attribut du texte n'est recopié. Un jeu n'utilise **jamais** `innerHTML` sur un tel texte.
 *
 * - **Mots variables** `{nom}` : déclarés par le jeu dans son schéma (`x-navinum.variables`), remplacés par du texte
 *   brut (une valeur qui contient des balises s'affiche telle quelle). Un mot sans valeur reste écrit `{nom}`.
 * - **Images** : le texte ne contient que l'identifiant de l'image ; son adresse vient de Navinum, avec la
 *   configuration (`medias`). Une image inconnue n'est pas affichée.
 *
 * @example
 * api.texte.afficher(document.querySelector('.bulle'), config.accueil, { variables: { personnage: 'Alice' } });
 */
export class TexteMisEnForme {
    /** @param {import('../../index.js').NavinumAPI} api */
    constructor(api) {
        this.api = api;
    }

    /**
     * Adresses des images de la médiathèque citées par les textes de la configuration : identifiant → adresse.
     * Suit la configuration reçue au lancement, en mode autonome, puis à chaud (`ctx.onConfigChange()`).
     *
     * @returns {Object<string, string>}
     */
    get medias() {
        return (this.api.contexte && this.api.contexte.medias) || this.api.configuration.medias || {};
    }

    /**
     * Le texte en nœuds DOM, prêts à être insérés dans la page.
     *
     * @param {string} texte - Valeur d'un champ `navinum-texte` (toute autre valeur donne un fragment vide)
     * @param {Object} [options]
     * @param {Object<string, string|number>} [options.variables] - Valeur de chaque mot variable, en texte brut
     * @param {Object<string, string>} [options.medias] - Adresses des images (défaut : celles de la configuration ;
     *        utile pour un aperçu, qui n'est pas encore enregistré)
     * @param {Document} [options.document] - Document où créer les nœuds (défaut : la page)
     * @returns {DocumentFragment}
     *
     * @example
     * bulle.append(api.texte.rendre(ecran.texte, { variables: { objet: 'le cordage' } }));
     */
    rendre(texte, options = {}) {
        const page = options.document || document;
        const fragment = page.createDocumentFragment();
        if (typeof texte !== 'string' || texte === '') return fragment;
        const { DOMParser: Analyseur } = page.defaultView || globalThis;
        const inerte = new Analyseur().parseFromString(`<!DOCTYPE html><body>${texte}`, 'text/html');
        const contexte = { page, variables: options.variables || {}, medias: options.medias || this.medias };
        recreer(inerte.body, fragment, contexte, 0);
        return fragment;
    }

    /**
     * Remplace le contenu d'un élément de la page par le texte mis en forme.
     *
     * @param {Element} element
     * @param {string} texte - Valeur d'un champ `navinum-texte`
     * @param {Object} [options] - Voir {@link TexteMisEnForme#rendre}
     * @returns {Element} `element`
     *
     * @example
     * // React : le texte est posé après le rendu, jamais par dangerouslySetInnerHTML
     * useEffect(() => { api.texte.afficher(ref.current, ecran.texte, { variables }); }, [ecran, variables]);
     */
    afficher(element, texte, options = {}) {
        element.replaceChildren(this.rendre(texte, { document: element.ownerDocument, ...options }));
        return element;
    }
}

/** Recrée dans `cible` les enfants permis de `source` (nœud du document inerte). */
function recreer(source, cible, contexte, profondeur) {
    for (const noeud of Array.from(source.childNodes)) {
        if (noeud.nodeType === 3) {
            cible.appendChild(contexte.page.createTextNode(remplacer(noeud.data, contexte.variables)));
            continue;
        }
        if (noeud.nodeType !== 1) continue; // commentaire…
        const balise = noeud.localName;
        if (RETIREES.has(balise)) continue;
        if (balise === 'img') {
            const image = recreerImage(noeud, contexte);
            if (image) cible.appendChild(image);
            continue;
        }
        let suite = cible;
        if (GARDEES.has(balise) && profondeur < PROFONDEUR_MAX) {
            suite = cible.appendChild(contexte.page.createElement(balise));
        }
        if (profondeur < PROFONDEUR_MAX * 2) recreer(noeud, suite, contexte, profondeur + 1);
    }
}

/** L'image de la médiathèque, avec l'adresse donnée par Navinum ; null si elle est inconnue ou sans texte alternatif. */
function recreerImage(noeud, { page, variables, medias }) {
    const id = (noeud.getAttribute('data-media') || '').trim().toLowerCase();
    const alt = (noeud.getAttribute('alt') || '').trim().slice(0, ALT_MAX).trim();
    const adresse = IDENTIFIANT.test(id) && Object.hasOwn(medias, id) ? medias[id] : null;
    if (!alt || typeof adresse !== 'string' || !/^(https?:\/\/|\/(?![/\\]))/i.test(adresse)) return null;
    const image = page.createElement('img');
    image.setAttribute('src', adresse);
    image.setAttribute('alt', remplacer(alt, variables));
    return image;
}

/** Mots variables remplacés en une seule passe : une valeur n'est jamais relue. */
function remplacer(texte, variables) {
    return texte.replace(VARIABLE, (mot, nom) => {
        const valeur = Object.hasOwn(variables, nom) ? variables[nom] : null;
        return typeof valeur === 'string' || typeof valeur === 'number' ? String(valeur) : mot;
    });
}

export default TexteMisEnForme;
