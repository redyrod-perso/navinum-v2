/*
 * Réglages d'un jeu (#822) : ce que la page lit dans le JSON Schema et dans la configuration, sans rien afficher (reglages.js).
 *
 * Un réglage est désigné par son chemin, `liste.2.titre`. `§id` : une section du sommaire ; `§etape` : titre, image et adresse de
 * l'étape, à côté de la configuration. Un point dans le nom d'un champ s'écrit `~1`, un tilde `~0`.
 *
 * Aucun nom de jeu ici : ce qu'un jeu veut de particulier, il le dit dans son manifeste (`x-navinum.ui`, kit du développeur).
 * Testé dans assets/lib/navinum-api/tests/reglages-admin.test.cjs.
 */
import { estObjet, estSecret, resoudre } from './schema.js';

export const ETAPE = '§etape';
const PORTAIL = {
    type: 'object', title: 'Dans le portail', required: ['titre', 'image', 'slug'],
    properties: {
        titre: { type: 'string', title: 'Titre de l’étape', maxLength: 255 },
        image: { type: 'string', title: 'Image de l’étape', description: 'Sans image : celle du jeu.', 'x-navinum': { imageDeLEtape: true } },
        slug: { type: 'string', title: 'Adresse de l’étape', maxLength: 80, description: 'Minuscules sans accent, chiffres et tirets. Vide : recalculée depuis le titre. Les QR codes déjà imprimés gardent l’ancienne adresse : réimprime-les si tu la changes.' },
    },
};
/** Réglages ajoutés par Navinum à tous les jeux : repliés. */
const REPLIES = ['modeBorne', 'bandeau'];
/** Champs qui nomment un élément quand le jeu ne le dit pas. */
const NOMS = ['titre', 'nom', 'libelle', 'title', 'name', 'texte'];

const coder = (nom) => String(nom).replaceAll('~', '~0').replaceAll('.', '~1');
const decoder = (s) => s.replaceAll('~1', '.').replaceAll('~0', '~');
export const seg = (p) => (p ? p.split('.').map(decoder) : []);
export const joindre = (p, nom) => (p ? `${p}.${coder(nom)}` : coder(nom));
export const parent = (p) => p.slice(0, Math.max(p.lastIndexOf('.'), 0));
export const feuille = (p) => decoder(p.slice(p.lastIndexOf('.') + 1));
export const estSection = (p) => p.startsWith('§') && p !== ETAPE && !p.startsWith(`${ETAPE}.`);
const dansChemin = (p, q) => q === p || q.startsWith(`${p}.`);

export const copie = (v) => (undefined === v ? undefined : JSON.parse(JSON.stringify(v)));
/** Sans accent ni majuscule, pour chercher. */
export const nu = (t) => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export const court = (t, n = 90) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
/** Texte d'une valeur mise en forme, sans ses balises. */
export const sansBalises = (t) => String(t ?? '').replace(/<\/(p|li)>|<br>/g, ' ').replace(/<[^>]+>/g, '').replaceAll('&nbsp;', ' ').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&').replace(/\s+/g, ' ').trim();

/** Égalité de deux valeurs JSON, ordre des clés indifférent. PHP écrit `[]` pour un objet vide. */
export function egal(a, b) {
    if (a === b) return true;
    if (null === a || null === b || 'object' !== typeof a || 'object' !== typeof b) return false;
    const [ka, kb] = [Object.keys(a), Object.keys(b)];
    if (!ka.length && !kb.length) return true;
    return Array.isArray(a) === Array.isArray(b) && ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && egal(a[k], b[k]));
}

/**
 * Comment se règle un nœud résolu : `objet`, `liste` (d'objets), `textes` (liste de valeurs simples), `cases` (plusieurs choix),
 * `choix`, `oui`, `nombre`, `riche`, `image`, `texte`, ou `json` : ce que la page ne sait pas dessiner se règle en JSON.
 */
export function sorte(s, resoudreEnfant = (x) => x) {
    const types = [s.type].flat().filter((t) => undefined !== t && 'null' !== t);
    if (types.length > 1) return 'json';
    const type = types[0] ?? (estObjet(s.properties) ? 'object' : typeof s.enum?.[0]);
    if ('object' === type) return Object.keys(s.properties ?? {}).length ? 'objet' : 'json';
    if ('array' === type) {
        if (!estObjet(s.items)) return 'json';
        const element = resoudreEnfant(s.items);
        if (element.enum) return 'cases';
        const e = sorte(element, resoudreEnfant);
        return 'objet' === e ? 'liste' : ['texte', 'nombre'].includes(e) ? 'textes' : 'json';
    }
    if (s.enum) return true === s['x-navinum']?.media ? 'image' : 'choix';
    if ('boolean' === type) return 'oui';
    if (['integer', 'number'].includes(type)) return 'nombre';
    if ('string' !== type) return 'json';
    return true === s.options?.texteMisEnForme ? 'riche' : true === s['x-navinum']?.imageDeLEtape ? 'mediatheque' : 'texte';
}

/** `donnees` : ce qu'envoie le serveur (`ParcoursAdminController::reglages`). */
export function creerModele({ schema, sections, base, page }) {
    const racine = { type: 'object', required: schema.required ?? [], properties: { ...schema.properties, [ETAPE]: PORTAIL } };
    // Les réglages du jeu d'abord, puis les réglages communs, puis l'étape dans le portail
    const propres = sections.filter((s) => 'general' !== s.id && s.champs.length);
    const communs = sections.filter((s) => 'general' === s.id && s.champs.length);
    const plan = [
        ...propres.map((s) => ({ ...s, titre: 'jeu' === s.id ? 'Réglages du jeu' : s.titre })),
        ...communs.map((s) => ({ ...s, titre: 'Réglages communs' })),
        { id: 'portail', titre: 'Titre, image et adresse', champs: [ETAPE] },
    ];
    const depuis = (p) => ({ ...(estObjet(p.config) ? copie(p.config) : {}), [ETAPE]: copie(p.etape) });
    let garde = depuis(page);
    let conf = copie(garde);

    const vers = (noeud) => resoudre(schema, noeud);
    const genre = (s) => sorte(s, vers);

    /** Schéma résolu du réglage ; `{}` s'il n'est pas déclaré. */
    const schemaDe = (p) => seg(p).reduce((s, x) => vers('array' === s.type || (undefined === s.type && s.items) ? s.items : s.properties?.[x]), racine);
    const lire = (p, ou = conf) => seg(p).reduce((v, s) => (null !== v && 'object' === typeof v && Object.hasOwn(v, s) ? v[s] : undefined), ou);
    const estRang = (p) => p.includes('.') && Array.isArray(lire(parent(p)));
    /** Dans l'ordre du schéma, ou celui que demande le jeu (`x-navinum.ui.ordre`) : 1000 sans demande, comme la page habituelle. */
    const ranger = (l) => l.map((p) => [p, schemaDe(p).propertyOrder ?? 1000]).sort((a, b) => a[1] - b[1]).map(([p]) => p);
    const props = (p) => ranger(Object.keys(schemaDe(p).properties ?? {}).map((k) => joindre(p, k)));
    const obligatoire = (p) => estRang(p) || (parent(p) ? schemaDe(parent(p)) : racine).required?.includes(feuille(p)) === true;
    const ui = (p) => ({ ...(REPLIES.includes(p) ? { avance: true } : {}), ...(schemaDe(p)['x-navinum']?.ui ?? {}) });

    /** Le réglage est-il dans un secret, ou en est-il un ? */
    function secret(p) {
        for (let q = p; q; q = parent(q)) if (estSecret(schemaDe(q))) return true;
        return false;
    }

    function ecrire(p, valeur) {
        // Un réglage facultatif vidé redevient absent, s'il l'était
        const vide = '' === valeur || null === valeur || (Array.isArray(valeur) && !valeur.length);
        const chemin = seg(p);
        const dernier = chemin.pop();
        let o = conf;
        let ici = '';
        for (const s of chemin) {
            ici = joindre(ici, s);
            // PHP écrit `[]` pour un objet vide ; un objet facultatif absent se crée au premier réglage
            if (undefined === o[s] || null === o[s] || ('objet' === genre(schemaDe(ici)) && !estObjet(o[s]))) o[s] = {};
            o = o[s];
        }
        if (undefined === valeur || (vide && !obligatoire(p) && (null === valeur || undefined === lire(p, garde)))) delete o[dernier];
        else o[dernier] = valeur;
    }

    // --- Pages : une section, un élément d'une liste, une liste ou un objet trop grands pour rester sur place ---------------

    const simple = (s) => !['objet', 'liste', 'json'].includes(genre(s));
    const enfants = (s) => Object.values(s.properties ?? {}).map(vers);
    /** Liste réglée sur place : trois champs simples au plus. */
    const surPlace = (s) => 'liste' === genre(s) && enfants(vers(s.items)).length <= 3 && enfants(vers(s.items)).every((x) => simple(x) && 'array' !== x.type && 'riche' !== genre(x));
    const petit = (s) => 'objet' === genre(s) && enfants(s).length <= 5 && enfants(s).every(simple);

    function estPage(p) {
        if (estSection(p)) return true;
        const s = schemaDe(p);
        if ('liste' === genre(s)) return !surPlace(s);
        if ('objet' !== genre(s) || !p) return false;
        return estRang(p) ? !surPlace(schemaDe(parent(p))) : !petit(s);
    }
    const sectionDe = (p) => plan.find((s) => (estSection(p) ? `§${s.id}` === p : s.champs.includes(seg(p)[0])));
    const champsDe = (s) => ranger(s.champs.map((c) => (ETAPE === c ? c : coder(c))));
    /** Section d'une seule liste, ou d'un seul objet : elle le montre directement. */
    const seul = (section) => { const c = champsDe(sectionDe(section)); return 1 === c.length && estPage(c[0]) ? c[0] : null; };
    /** Seule page sous celle qui la contient, une liste y est montrée en entier : elle n'a pas besoin de la sienne. */
    const montree = (q) => 'liste' === genre(schemaDe(q)) && '' !== parent(q) && 1 === props(parent(q)).filter(estPage).length;
    /** Page où se règle ce chemin. */
    function pageDe(p) {
        if (estSection(p)) return p;
        const section = `§${sectionDe(p).id}`;
        for (let q = p; q; q = parent(q)) if (estPage(q) && !montree(q)) return seul(section) === q ? section : q;
        return section;
    }
    const auDessus = (p) => (estSection(p) ? null : parent(p) ? pageDe(parent(p)) : `§${sectionDe(p).id}`);
    /** Pages qui mènent à celle-ci, de la plus haute à la plus proche. */
    function fil(p) {
        const l = [];
        for (let q = auDessus(p); q; q = auDessus(q)) l.unshift(q);
        return l;
    }
    /** Pages sous celle-ci, pour le sommaire. */
    function sousPages(p) {
        const q = estSection(p) ? seul(p) : p;
        if (null === q) return champsDe(sectionDe(p)).filter(estPage);
        if ('liste' === genre(schemaDe(q))) return (lire(q) ?? []).map((_, i) => joindre(q, i));
        const l = props(q).filter(estPage);
        return 1 === l.length && montree(l[0]) ? (lire(l[0]) ?? []).map((_, i) => joindre(l[0], i)) : l;
    }

    // --- En clair ----------------------------------------------------------------------------------------------------------

    const choix = (s) => (s.enum ?? []).map((v, i) => ({ valeur: v, nom: String(s.options?.enum_titles?.[i] ?? ('' === v ? 'Aucun' : v)) }));
    const titre = (p) => (schemaDe(p).title ?? feuille(p)).replace(/ \((facultati\w+)\)$/i, '');

    /** Éléments que désigne un réglage (`x-navinum.ui.designe`) : [{ valeur, nom }], ou null. */
    function designes(p) {
        const { designe, depart = 0 } = ui(p);
        if ('string' !== typeof designe || Array.isArray(lire(p)) || !parent(p)) return null;
        const q = joindre(parent(p), designe);
        const l = lire(q);
        if (!Array.isArray(l)) return null;
        const enTexte = 'string' === schemaDe(p).type;
        return l.map((x, i) => ({ valeur: enTexte ? String(i + depart) : i + depart, nom: (estObjet(x) ? nom(joindre(q, i)) : String(x ?? '').trim()) || `${i + 1} (à remplir)` }));
    }

    /** Une valeur, en clair. */
    function dire(p, v = lire(p)) {
        const s = schemaDe(p);
        if (undefined === v || null === v || '' === v) return '';
        const nommer = (x, liste) => liste.find((c) => c.valeur === x)?.nom ?? String(x);
        switch (genre(s)) {
            case 'oui': return v ? 'Oui' : 'Non';
            case 'choix': case 'image': return nommer(v, designes(p) ?? choix(s));
            case 'cases': return [v].flat().map((x) => nommer(x, choix(vers(s.items)))).join(', ');
            case 'textes': return [v].flat().join(', ');
            case 'riche': return sansBalises(v);
            case 'liste': return `${v.length} élément${v.length > 1 ? 's' : ''}`;
            case 'nombre': return designes(p) ? nommer(v, designes(p)) : String(v);
            default: return 'object' === typeof v ? '' : String(v);
        }
    }

    /** Champ qui nomme les éléments d'une liste. */
    function champDuNom(liste) {
        const s = schemaDe(liste);
        const p = vers(s.items ?? {}).properties ?? {};
        const existe = (k) => 'string' === typeof k && Object.hasOwn(p, k);
        return [s['x-navinum']?.ui?.replie, s['x-navinum']?.titre, ...NOMS].find(existe)
            ?? Object.keys(p).find((k) => ['texte', 'riche'].includes(genre(vers(p[k]))) && !vers(p[k]).pattern && 'id' !== k);
    }

    /** Nom d'une page : son titre, ou pour un élément ce qu'il contient. */
    function nom(p) {
        if (estSection(p)) return sectionDe(p).titre;
        if (!estRang(p)) return titre(p);
        const c = champDuNom(parent(p));
        return court((c && dire(joindre(p, c))) || `${schemaDe(p).title ?? 'Élément'} ${Number(feuille(p)) + 1} (à remplir)`, 120);
    }

    /** Deux ou trois mots sous le nom d'un élément : réglages `resume`, nombre d'éléments de ses listes. Jamais un secret. */
    function resume(p) {
        const mots = [];
        for (const q of props(p)) {
            const v = lire(q);
            if (secret(q)) continue;
            if (true === ui(q).resume && dire(q)) mots.push(court(dire(q), 60));
            else if ('liste' === genre(schemaDe(q))) mots.push(`${titre(q)} : ${v?.length ?? 0}`);
        }
        return mots.join(' · ');
    }

    /** Adresse d'une image du réglage, ou de l'un de ses choix (`x-navinum.ui.images`) ; relative au dossier du jeu, ou null. */
    function image(p, v = lire(p)) {
        if (!v || 'object' === typeof v) return null;
        const modele = ui(p).images;
        if ('string' === typeof modele && !modele.includes('..') && !modele.startsWith('/') && !modele.includes(':')) return modele.replaceAll('{valeur}', encodeURIComponent(v));
        return ['image', 'mediatheque'].includes(genre(schemaDe(p))) ? String(v) : null;
    }
    const vignette = (p) => props(p).map((q) => (secret(q) ? null : image(q))).find(Boolean) ?? null;

    /**
     * Réglages d'une page : { essentiel, autres }. Repliés dans « Autres réglages » : ceux que le jeu dit avancés, les
     * identifiants, les facultatifs encore vides.
     */
    function repartir(page) {
        const q = estSection(page) ? seul(page) : page;
        const l = null === q ? champsDe(sectionDe(page)) : props(q);
        const replie = (p) => {
            const s = schemaDe(p);
            const g = genre(s);
            if (true === ui(p).avance) return true;
            if (['liste', 'objet', 'cases', 'oui'].includes(g)) return false;
            if ('id' === feuille(p) && s.pattern) return true;
            const v = lire(p);
            return !obligatoire(p) && (undefined === v || null === v || '' === v || (Array.isArray(v) && !v.length));
        };
        const autres = l.filter(replie);
        return autres.length === l.length ? { essentiel: l, autres: [] } : { essentiel: l.filter((p) => !autres.includes(p)), autres };
    }

    // --- Changements, recherche --------------------------------------------------------------------------------------------

    /** Chemins des réglages qui ne sont pas encore enregistrés. */
    function changements() {
        const l = [];
        const comparer = (p, a, b) => {
            if (egal(a, b)) return;
            const s = p ? schemaDe(p) : racine;
            if (!p || ('objet' === genre(s) && estObjet(a) && estObjet(b))) {
                for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) comparer(joindre(p, k), a[k], b[k]);
            } else if ('liste' === genre(s) && Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
                b.forEach((x, i) => comparer(joindre(p, i), a[i], x));
            } else {
                l.push(p);
            }
        };
        comparer('', garde, conf);
        return l;
    }
    /** `q` se règle-t-il dans la page ou le réglage `p` ? */
    const dans = (p, q) => (estSection(p) ? sectionDe(p).champs.includes(seg(q)[0]) : dansChemin(p, q));

    function* tous(p = '', v = conf) {
        if (p) yield { p, v };
        const s = p ? schemaDe(p) : racine;
        if (!p || ('objet' === genre(s) && estObjet(v))) {
            for (const k of Object.keys(s.properties)) if (!p || undefined !== v[k] || simple(vers(s.properties[k]))) yield* tous(joindre(p, k), v?.[k]);
        } else if ('liste' === genre(s) && Array.isArray(v)) {
            for (const [i, x] of v.entries()) yield* tous(joindre(p, i), x);
        }
    }
    /** Réglages et textes qui contiennent tous les mots : [{ p, titre, texte }], les noms de réglage d'abord. Jamais la valeur d'un secret. */
    function chercher(demande) {
        const mots = nu(demande).split(/\s+/).filter(Boolean);
        if (!mots.length) return null;
        const trouves = [];
        const vus = new Set();
        for (const { p } of tous()) {
            if (estRang(p) || ETAPE === p) continue;
            const t = titre(p);
            const parNom = mots.every((m) => nu(t).includes(m));
            const g = genre(schemaDe(p));
            const texte = ['objet', 'liste', 'json'].includes(g) || secret(p) ? '' : dire(p);
            if (!parNom && !mots.every((m) => nu(`${t} ${texte}`).includes(m))) continue;
            // Un même réglage dans chaque élément d'une liste : une fois
            const cle = parNom ? p.replace(/\.\d+(?=\.|$)/g, '') : p;
            if (vus.has(cle)) continue;
            vus.add(cle);
            trouves.push({ p, titre: t, texte: parNom ? '' : texte, rang: parNom ? 0 : 1 });
        }
        return trouves.sort((a, b) => a.rang - b.rang);
    }

    return {
        sections: plan.map((s) => `§${s.id}`), sectionDe: (p) => `§${sectionDe(p).id}`, seul, schemaDe, lire, ecrire, props, estRang, ui, secret, obligatoire,
        sorte: (p) => genre(schemaDe(p)), surPlace: (p) => surPlace(schemaDe(p)), estPage, pageDe, auDessus, fil, sousPages, choix, titre, designes, dire,
        nom, resume, image, vignette, repartir, changements, dans, chercher,
        existe: (p) => (estSection(p) ? undefined !== sectionDe(p) : undefined !== sectionDe(p) && estPage(p) && undefined !== lire(p)),
        /** Valeur reprise du jeu, si le réglage est seul de son nom (pas dans une liste) et qu'il en diffère ; sinon undefined. */
        reprise(p) {
            const b = p.startsWith(ETAPE) || seg(p).some((_, i, l) => i > 0 && Array.isArray(lire(l.slice(0, i).map(coder).join('.')))) ? undefined : lire(p, base);
            return undefined === b || egal(b, lire(p)) ? undefined : b;
        },
        avant: (p) => lire(p, garde),
        annuler() { conf = copie(garde); },
        aEnvoyer() { const { [ETAPE]: etape, ...config } = conf; return { config, etape }; },
        enregistre(p) { garde = depuis(p); conf = copie(garde); },
    };
}
