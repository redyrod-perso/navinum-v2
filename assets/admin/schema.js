/*
 * Secrets d'une configuration, trouvés d'après son JSON Schema (#589) : mêmes règles que le serveur
 * (`App\Service\ParcoursSchema`), mêmes cas de test (tests/Fixtures/parcours-schema.json) ; à changer ensemble.
 */
export const MASQUE = '•••';

export const estObjet = (v) => null !== v && 'object' === typeof v && !Array.isArray(v);
export const estSecret = (noeud) => true === noeud['x-navinum']?.secret;

/** Ce que désigne une `$ref` interne (« #/definitions/… »), sinon undefined. */
function cible(racine, ref) {
    if (!ref.startsWith('#')) return undefined;
    return ref.slice(1).split('/').filter((s) => '' !== s).reduce((noeud, s) => {
        const cle = decodeURIComponent(s).replaceAll('~1', '/').replaceAll('~0', '~');
        return null !== noeud && 'object' === typeof noeud && Object.hasOwn(noeud, cle) ? noeud[cle] : undefined;
    }, racine);
}

/** Suit la `$ref` d'un nœud (`{}` sans schéma) ; un secret déclaré à côté de la `$ref` ou dans la définition vaut. */
export function resoudre(racine, noeud) {
    let secret = false;
    const vues = new Set();
    let ici = estObjet(noeud) ? noeud : {};
    while ('string' === typeof ici.$ref) {
        secret ||= estSecret(ici);
        const suivant = vues.has(ici.$ref) ? undefined : cible(racine, ici.$ref);
        vues.add(ici.$ref);
        ici = estObjet(suivant) ? suivant : {};
    }
    return secret ? { ...ici, 'x-navinum': { ...ici['x-navinum'], secret: true } } : ici;
}

/** La valeur est-elle une liste pour ce nœud ? PHP rend un objet aux clés « 0 », « 1 »… comme une liste. */
function enListe(noeud, valeur) {
    if (!Array.isArray(valeur)) return false;
    const types = [noeud.type].flat();
    const liste = types.includes('array');
    return liste !== types.includes('object') ? liste : null !== noeud.items && 'object' === typeof noeud.items;
}

/** Schéma de l'élément `cle` d'une valeur (`{}` si le schéma n'en dit rien). */
function enfant(noeud, valeur, cle) {
    if (enListe(noeud, valeur)) return Array.isArray(noeud.items) ? noeud.items[cle] : noeud.items;
    return estObjet(noeud.properties) && Object.hasOwn(noeud.properties, cle) ? noeud.properties[cle] : noeud.additionalProperties;
}

/** Applique `f(cle, schéma)` à chaque élément d'une liste ou d'un objet ; une autre valeur est inchangée. */
export function surEnfants(noeud, valeur, f) {
    if (Array.isArray(valeur)) return valeur.map((v, i) => f(i, enfant(noeud, valeur, i)));
    if (estObjet(valeur)) return Object.fromEntries(Object.keys(valeur).map((cle) => [cle, f(cle, enfant(noeud, valeur, cle))]));
    return valeur;
}

/** La valeur avec chaque secret remplacé par le masque. */
export function masquer(schema, valeur, racine = schema) {
    const noeud = resoudre(racine, schema);
    if (estSecret(noeud)) return undefined === valeur ? valeur : MASQUE;
    return surEnfants(noeud, valeur, (cle, sous) => masquer(sous ?? {}, valeur[cle], racine));
}

/** Remet la valeur réelle à la place de chaque secret laissé masqué (même chemin dans `reelle`). */
export function demasquer(schema, valeur, reelle, racine = schema) {
    const noeud = resoudre(racine, schema);
    if (estSecret(noeud)) return MASQUE === valeur ? reelle : valeur;
    return surEnfants(noeud, valeur, (cle, sous) => demasquer(sous ?? {}, valeur[cle], null !== reelle && 'object' === typeof reelle ? reelle[cle] : undefined, racine));
}

/** Le champ est-il un secret, ou en contient-il un, d'après son schéma seul ? */
export function contientSecret(schema, racine = schema, vus = new Set()) {
    const noeud = resoudre(racine, schema);
    if (estSecret(noeud)) return true;
    const ref = schema?.$ref;
    if ('string' === typeof ref) {
        if (vus.has(ref)) return false; // définition récursive : déjà lue
        vus.add(ref);
    }
    return [noeud.items, noeud.additionalProperties, ...Object.values(noeud.properties ?? {})].flat()
        .some((sous) => estObjet(sous) && contientSecret(sous, racine, vus));
}

/**
 * Le champ (`ecrans.2.titre`) est-il un secret, dans un secret, ou en contient-il un ? Sans la valeur, un segment peut être
 * le rang d'une liste ou le nom d'un champ : les deux sont suivis.
 */
export function toucheUnSecret(schema, champ) {
    let noeuds = [resoudre(schema, schema)];
    for (const s of champ.split('.')) {
        noeuds = noeuds.flatMap((n) => [
            Array.isArray(n.items) ? n.items[s] : n.items,
            estObjet(n.properties) && Object.hasOwn(n.properties, s) ? n.properties[s] : n.additionalProperties,
        ]).filter(estObjet).map((n) => resoudre(schema, n));
        if (noeuds.some(estSecret)) return true;
    }
    return noeuds.some((n) => contientSecret(n, schema));
}
