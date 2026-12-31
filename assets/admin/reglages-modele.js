/*
 * Réglages d'un jeu (#822, listes #823) : ce que la page lit dans le JSON Schema et dans la configuration, sans rien afficher (reglages.js).
 *
 * Un réglage est désigné par son chemin, `liste.2.titre`. `§id` : une section du sommaire ; `§etape` : titre, image et adresse de
 * l'étape, à côté de la configuration. Un point dans le nom d'un champ s'écrit `~1`, un tilde `~0`.
 *
 * Chaque objet d'une liste porte une identité (`ID`, jamais envoyée) : déplacé, il reste le même, et ses changements le suivent.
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

const ID = Symbol('identité');
/** Une copie neuve : ses éléments n'ont pas d'identité. */
export const copie = (v) => (undefined === v ? undefined : JSON.parse(JSON.stringify(v)));
/** Une copie des mêmes éléments. */
function cloner(v) {
    if (Array.isArray(v)) return v.map(cloner);
    if (!estObjet(v)) return v;
    const o = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cloner(x)]));
    if (undefined !== v[ID]) o[ID] = v[ID];
    return o;
}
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
export function creerModele({ schema, sections, base, page, libre = false }) {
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
    let dernier = 0;
    /** Donne une identité aux objets des listes qui n'en ont pas : celle de l'élément pareil (ou de même `id`) de `ancien`, sinon une neuve. */
    function marquer(v, ancien) {
        if (estObjet(v)) {
            for (const [k, x] of Object.entries(v)) marquer(x, estObjet(ancien) ? ancien[k] : undefined);
        } else if (Array.isArray(v)) {
            const libres = Array.isArray(ancien) ? ancien.filter((x) => estObjet(x) && !v.some((y) => y?.[ID] === x[ID])) : [];
            const prendre = (test) => { const i = libres.findIndex(test); return i < 0 ? undefined : libres.splice(i, 1)[0]; };
            const neufs = v.filter((x) => estObjet(x) && undefined === x[ID]);
            const pareils = new Map(neufs.map((x) => [x, prendre((y) => egal(x, y))]));
            for (const x of neufs) {
                const avant = pareils.get(x) ?? (undefined === x.id ? undefined : prendre((y) => y.id === x.id));
                x[ID] = avant?.[ID] ?? ++dernier;
                marquer(x, avant);
            }
        }
        return v;
    }
    let garde = marquer(depuis(page));
    let conf = cloner(garde);
    let connus = null; // changements déjà calculés
    const medias = []; // images ajoutées à la médiathèque depuis l'ouverture de la page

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

    /** Objet ou liste qui contient le réglage, et sa clé ; un objet facultatif absent se crée au premier réglage. */
    function contenant(p) {
        const chemin = seg(p);
        const cle = chemin.pop();
        let o = conf;
        let ici = '';
        for (const s of chemin) {
            ici = joindre(ici, s);
            // PHP écrit `[]` pour un objet vide
            if (undefined === o[s] || null === o[s] || ('objet' === genre(schemaDe(ici)) && !estObjet(o[s]))) o[s] = {};
            o = o[s];
        }
        return [o, cle];
    }

    function ecrire(p, valeur) {
        connus = null;
        // Un réglage facultatif vidé redevient absent, s'il l'était
        const vide = '' === valeur || null === valeur || (Array.isArray(valeur) && !valeur.length);
        const [o, cle] = contenant(p);
        const ancien = avant(p);
        if (undefined === valeur || (vide && !obligatoire(p) && (null === valeur || undefined === ancien))) delete o[cle];
        else o[cle] = marquer(valeur, ancien);
    }

    /** Valeur enregistrée de ce réglage ; un élément de liste est retrouvé où qu'il soit. */
    function avant(p) {
        let [a, b] = [garde, conf];
        for (const s of seg(p)) {
            const id = Array.isArray(b) ? b[s]?.[ID] : undefined;
            const cle = undefined !== id && Array.isArray(a) ? a.findIndex((x) => x?.[ID] === id) : s;
            a = null !== a && 'object' === typeof a && Object.hasOwn(a, cle) ? a[cle] : undefined;
            b = b?.[s];
        }
        return a;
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

    // --- Listes : ajouter, dupliquer, déplacer, retirer ---------------------------------------------------------------------
    // Chaque geste rend de quoi l'annuler, valable tant qu'aucun autre geste ne l'a suivi.

    const bornes = (l) => { const { minItems = 0, maxItems = Infinity } = schemaDe(l); return { min: minItems, max: maxItems }; };
    const taille = (l) => lire(l)?.length ?? 0;
    const fixe = (l) => bornes(l).min === bornes(l).max;
    const peutAjouter = (l) => taille(l) < bornes(l).max;
    const peutRetirer = (l) => taille(l) > bornes(l).min;

    /** Réglage voisin qui désigne un ou plusieurs éléments de cette liste (la bonne réponse), ou null. */
    function juste(l) {
        if (!parent(l) || estRang(l)) return null;
        const q = props(parent(l)).find((x) => ui(x).designe === feuille(l) && 'json' !== genre(schemaDe(x)));
        if (!q) return null;
        const s = schemaDe(q);
        const plusieurs = 'array' === s.type;
        const e = plusieurs ? vers(s.items) : s;
        const depart = ui(q).depart ?? 0;
        const valeur = (rang) => ('string' === e.type ? String(rang + depart) : rang + depart);
        return {
            p: q, plusieurs, valeur, permis: (rang) => !e.enum || e.enum.includes(valeur(rang)),
            rangs: (v = lire(q)) => [v ?? []].flat().map((x) => Number(x) - depart),
        };
    }
    /** Ce réglage se coche-t-il à côté des éléments qu'il désigne ? */
    function jugee(p) {
        const { designe } = ui(p);
        if ('string' !== typeof designe || !parent(p) || estRang(p)) return false;
        const l = joindre(parent(p), designe);
        return ('textes' === genre(schemaDe(l)) || surPlace(schemaDe(l))) && juste(l)?.p === p;
    }
    function designer(l, rangs) {
        const j = juste(l);
        const v = rangs.map(j.valeur);
        ecrire(j.p, j.plusieurs ? v : v[0]);
    }
    /** La bonne réponse suit son élément : `f` donne son nouveau rang, null s'il n'est plus là. Jamais une autre à sa place. */
    function suivreJuste(l, f) {
        const j = juste(l);
        if (j && j.rangs().length) designer(l, j.rangs().map(f).filter((x) => null !== x));
    }

    const inserer = (l, rang, x) => {
        connus = null;
        const [o, cle] = contenant(l);
        if (!Array.isArray(o[cle])) o[cle] = [];
        o[cle].splice(rang, 0, x);
        suivreJuste(l, (i) => (i >= rang ? i + 1 : i));
    };
    function deplacer(l, de, a) {
        if (a < 0 || a >= taille(l) || de === a) return null;
        connus = null;
        const v = lire(l);
        v.splice(a, 0, v.splice(de, 1)[0]);
        suivreJuste(l, (i) => (i === de ? a : i > de && i <= a ? i - 1 : i < de && i >= a ? i + 1 : i));
        return () => deplacer(l, a, de);
    }
    function retirer(p) {
        const l = parent(p);
        const rang = Number(feuille(p));
        const designe = juste(l)?.rangs().includes(rang);
        const [x] = lire(l).splice(rang, 1);
        connus = null;
        suivreJuste(l, (i) => (i === rang ? null : i > rang ? i - 1 : i));
        if (!taille(l)) ecrire(l, lire(l));
        return () => {
            inserer(l, rang, x);
            const j = designe && juste(l);
            if (j && (j.plusieurs || !j.rangs().length)) designer(l, [...j.rangs(), rang].sort((a, b) => a - b));
        };
    }
    /** Identifiant libre, `souche-2` ; vide si le jeu veut une autre forme : l'organisateur l'écrira. */
    function identifiant(s, souche, pris) {
        for (let n = 2; n < 1000; n++) {
            const id = `${souche.slice(0, (s.maxLength ?? Infinity) - String(n).length - 1)}-${n}`;
            if (pris.includes(id)) continue;
            try { return !s.pattern || new RegExp(s.pattern, 'u').test(id) ? id : ''; } catch { return ''; }
        }
        return '';
    }
    const ids = (v) => (v ?? []).map((x) => x?.id);
    function dupliquer(p) {
        const [l, rang] = [parent(p), Number(feuille(p))];
        const x = copie(lire(p));
        if (estObjet(x) && 'string' === typeof x.id && x.id) x.id = identifiant(schemaDe(joindre(p, 'id')), x.id.replace(/-\d+$/, ''), ids(lire(l)));
        inserer(l, rang + 1, marquer([x])[0]);
        return () => { retirer(joindre(l, rang + 1)); };
    }
    /** Valeur de départ d'un réglage : celle du schéma, sinon la plus simple. Ce qui désigne une bonne réponse reste à choisir. */
    function depart(p, freres = [], niveau = 0) {
        const s = schemaDe(p);
        if (undefined !== s.default) return copie(s.default);
        const type = [s.type].flat()[0] ?? (s.properties ? 'object' : undefined);
        if ('object' === type) {
            const o = {};
            for (const q of niveau > 6 ? [] : props(p).filter((x) => obligatoire(x) && !ui(x).designe)) o[feuille(q)] = depart(q, [], niveau + 1);
            if ('' === o.id) o.id = identifiant(schemaDe(joindre(p, 'id')), nu(s.title ?? 'element').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), ids(freres));
            return o;
        }
        if ('array' === type) {
            const l = [];
            while (l.length < Math.min(s.minItems ?? 0, 50) && niveau <= 6) l.push(depart(joindre(p, l.length), l, niveau + 1));
            return l;
        }
        if (s.enum) return copie(s.enum[0]);
        return { string: '', boolean: false, integer: s.minimum ?? 0, number: s.minimum ?? 0 }[type] ?? null;
    }
    /** Ajoute un élément à la fin : { p, annuler }. */
    function ajouter(l) {
        const p = joindre(l, taille(l));
        inserer(l, taille(l), marquer([depart(p, lire(l))])[0]);
        return { p, annuler: () => { retirer(p); } };
    }
    /** De quoi remettre ce réglage, et la bonne réponse avec sa liste, comme maintenant. */
    function photo(p, source = lire) {
        const j = 'liste' === genre(schemaDe(p)) || 'textes' === genre(schemaDe(p)) ? juste(p) : null;
        const v = [p, j?.p].filter(Boolean).map((q) => [q, cloner(source(q))]);
        return () => v.forEach(([q, x]) => ecrire(q, cloner(x)));
    }

    // --- Repères, retour d'un seul changement, remplacement -------------------------------------------------------------------

    /** De quoi retrouver un réglage après un changement d'ordre : une fonction qui rend son chemin du moment, null s'il n'est plus là. */
    function repere(p) {
        if (estSection(p)) return () => p;
        let v = conf;
        const pas = seg(p).map((cle) => {
            const id = Array.isArray(v) ? v[cle]?.[ID] : undefined;
            v = v?.[cle];
            return { cle, id };
        });
        return () => {
            let [ou, ici] = [conf, ''];
            for (const { cle, id } of pas) {
                const k = undefined === id ? cle : (Array.isArray(ou) ? ou : []).findIndex((x) => x?.[ID] === id);
                if (-1 === k) return null;
                ici = joindre(ici, k);
                ou = ou?.[k];
            }
            return ici;
        };
    }
    /** Chemin d'un réglage nommé par le serveur ou par une page du jeu : ses segments. */
    const chemin = (segments) => segments.reduce((p, s) => joindre(p, s), '');
    const connu = (p) => estSection(p) || undefined !== sectionDe(p);

    /**
     * Annule un seul changement (`ecarts()`) ; false si la liste ne le permet pas (`minItems`, `maxItems`). Un élément retiré revient
     * après son voisin d'avant.
     */
    function annulerUn({ p, sorte: quoi, element }) {
        if ('ajoute' === quoi) {
            if (!peutRetirer(parent(p))) return false;
            retirer(p);
        } else if ('retire' === quoi) {
            if (!peutAjouter(p)) return false;
            const [l, avantLui] = [lire(p) ?? [], avant(p)];
            const rang = avantLui.findIndex((x) => x[ID] === element[ID]);
            const place = avantLui.slice(0, rang).map((x) => l.findIndex((y) => y?.[ID] === x[ID])).findLast((i) => i >= 0);
            const ici = (place ?? -1) + 1;
            inserer(p, ici, cloner(element));
            const j = juste(p);
            const jugeait = j?.rangs(avant(j.p)).includes(rang);
            if (jugeait && (j.plusieurs || !j.rangs().length)) designer(p, [...j.rangs(), ici].sort((a, b) => a - b));
        } else if ('ordre' === quoi) {
            const l = lire(p);
            const ancien = [...l];
            const ordre = avant(p).map((x) => x[ID]);
            const place = (x) => { const i = ordre.indexOf(x[ID]); return i < 0 ? ordre.length : i; };
            l.sort((a, b) => place(a) - place(b));
            connus = null;
            suivreJuste(p, (i) => l.indexOf(ancien[i]));
        } else {
            const { designe, depart: premier = 0 } = ui(p);
            const [va, vb] = 'string' === typeof designe && parent(p) ? [avant(parent(p))?.[designe], lire(parent(p))?.[designe]] : [];
            if (Array.isArray(va) && Array.isArray(vb) && !egal(va, vb)) {
                // Le rang d'avant dans la liste d'aujourd'hui : l'élément désigné, où qu'il soit
                const cle = (x) => x?.[ID] ?? x;
                const rangs = [avant(p) ?? []].flat().map((x) => vb.findIndex((y) => cle(y) === cle(va[Number(x) - premier]))).filter((i) => i >= 0);
                designer(joindre(parent(p), designe), rangs);
            } else photo(p, avant)();
        }
        return true;
    }

    /** Chemin du premier réglage dont la valeur n'a pas la forme que la page sait montrer, ou null. Le reste est l'affaire du serveur. */
    function malForme(p, v) {
        const g = p ? genre(schemaDe(p)) : 'objet';
        if (undefined === v || null === v || 'json' === g) return null;
        const vide = Array.isArray(v) && !v.length; // PHP écrit `[]` pour un objet vide
        const forme = { objet: estObjet(v) || vide, liste: Array.isArray(v) && v.every(estObjet), textes: Array.isArray(v) && v.every((x) => 'object' !== typeof x), cases: Array.isArray(v) }[g] ?? 'object' !== typeof v;
        if (!forme) return p || '';
        if (!['objet', 'liste'].includes(g)) return null;
        for (const [k, x] of Object.entries(v)) {
            const q = joindre(p, k);
            const faux = 'liste' === g || Object.hasOwn((p ? schemaDe(p) : racine).properties, k) ? malForme(q, x) : null;
            if (null !== faux) return faux;
        }
        return null;
    }
    /**
     * Remplace toute la configuration, pas l'étape : fichier importé, JSON, éditeur du jeu, valeurs du jeu. Rend { ignores, annuler } ;
     * `ignores` : réglages que le jeu ne connaît pas, laissés de côté. Lève une erreur si une valeur n'a pas la bonne forme.
     */
    function remplacer(config) {
        if (!estObjet(config)) throw new Error('Un objet est attendu : { … }.');
        const inconnus = libre ? [] : Object.keys(config).filter((k) => !connu(coder(k)));
        const neuve = Object.fromEntries(Object.entries(copie(config)).filter(([k]) => !inconnus.includes(k)));
        const faux = malForme('', neuve);
        if (null !== faux) throw new Error(`« ${titre(faux)} » n’a pas la bonne forme.`);
        const annuler = tout();
        conf = { ...marquer(neuve, garde), [ETAPE]: conf[ETAPE] };
        connus = null;
        return { ignores: inconnus, annuler };
    }
    /** De quoi tout remettre comme maintenant. */
    function tout() {
        const v = cloner(conf);
        return () => { conf = cloner(v); connus = null; };
    }

    // --- En clair ----------------------------------------------------------------------------------------------------------

    const choix = (s) => [...(s.enum ?? []).map((v, i) => ({ valeur: v, nom: String(s.options?.enum_titles?.[i] ?? ('' === v ? 'Aucun' : v)) })), ...(true === s['x-navinum']?.media ? medias : [])];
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
            case 'textes': return [v].flat().map((x) => ('' === x ? '(vide)' : x)).join(', ');
            case 'riche': return sansBalises(v);
            case 'liste': return `${v.length} élément${v.length > 1 ? 's' : ''}`;
            case 'nombre': return designes(p) ? nommer(v, designes(p)) : String(v);
            default: return 'object' === typeof v ? '' : String(v);
        }
    }

    /** Valeur enregistrée, en clair ; ce qu'elle désigne est cherché dans la liste d'avant. */
    function direAvant(p) {
        const { designe, depart: premier = 0 } = ui(p);
        const v = avant(p);
        const l = 'string' === typeof designe && parent(p) ? avant(joindre(parent(p), designe)) : null;
        if (!Array.isArray(l)) return dire(p, v);
        const c = champDuNom(joindre(parent(p), designe));
        return [v ?? []].flat().map((x) => { const e = l[Number(x) - premier]; return String((estObjet(e) ? c && e[c] : e) ?? x); }).join(', ');
    }
    /** Nom d'un élément qui n'est plus dans la liste. */
    function nomDe(l, element) {
        const c = champDuNom(l);
        return court((c && dire(joindre(joindre(l, 0), c), element[c])) || schemaDe(joindre(l, 0)).title || 'Élément', 120);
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
        const l = (null === q ? champsDe(sectionDe(page)) : props(q)).filter((p) => !jugee(p));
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

    /** La bonne réponse a seulement suivi son élément : ce n'est pas un changement de plus. */
    function aSuivi(p, a, b) {
        const { designe, depart: premier = 0 } = ui(p);
        if ('string' !== typeof designe || !Array.isArray(a[designe]) || !Array.isArray(b[designe]) || egal(a[designe], b[designe])) return false;
        const vises = (o) => [o[feuille(p)] ?? []].flat().map((x) => { const e = o[designe][Number(x) - premier]; return e?.[ID] ?? e; });
        const [va, vb] = [vises(a), vises(b)];
        return va.length === vb.length && va.every((x) => undefined !== x && vb.includes(x));
    }
    /**
     * Ce qui n'est pas encore enregistré : [{ p, sorte }]. `valeur` : ce réglage a changé ; `ajoute` : cet élément est neuf ; `retire` :
     * un élément (`element`) n'est plus dans la liste `p` ; `ordre` : la liste `p` n'est plus dans le même ordre.
     */
    function ecarts() {
        if (connus) return connus;
        const l = [];
        const comparer = (p, a, b) => {
            if (egal(a, b)) return;
            const s = p ? schemaDe(p) : racine;
            const g = p ? genre(s) : 'objet';
            if ('objet' === g && estObjet(a) && estObjet(b)) {
                for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!p || !aSuivi(joindre(p, k), a, b)) comparer(joindre(p, k), a[k], b[k]);
            } else if ('liste' === g && [a ?? [], b ?? []].every((v) => Array.isArray(v) && v.every(estObjet))) {
                const [va, vb] = [a ?? [], b ?? []];
                const [ia, ib] = [va, vb].map((v) => v.map((x) => x[ID]));
                va.forEach((element, i) => { if (!ib.includes(ia[i])) l.push({ p, sorte: 'retire', element }); });
                vb.forEach((x, i) => {
                    const j = ia.indexOf(ib[i]);
                    if (j < 0) l.push({ p: joindre(p, i), sorte: 'ajoute' }); else comparer(joindre(p, i), va[j], x);
                });
                const restes = ib.filter((id) => ia.includes(id));
                if (ia.filter((id) => ib.includes(id)).some((id, i) => id !== restes[i])) l.push({ p, sorte: 'ordre' });
            } else {
                l.push({ p, sorte: 'valeur' });
            }
        };
        comparer('', garde, conf);
        connus = l;
        return l;
    }
    /** Leurs chemins. */
    const changements = () => ecarts().map((e) => e.p);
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
        nom, resume, image, vignette, repartir, ecarts, changements, dans, chercher,
        fixe, bornes, peutAjouter, peutRetirer, juste, jugee, designer, ajouter, dupliquer, deplacer, retirer, photo,
        repere, chemin, connu, annulerUn, remplacer, tout, direAvant, nomDe,
        /** De quoi remettre la valeur enregistrée. */
        retour: (p) => photo(p, avant),
        ajouterMedia(valeur, nomDuMedia) { if (!medias.some((x) => x.valeur === valeur)) medias.push({ valeur, nom: nomDuMedia }); },
        existe: (p) => (estSection(p) ? undefined !== sectionDe(p) : undefined !== sectionDe(p) && estPage(p) && undefined !== lire(p)),
        /** Valeur reprise du jeu, si le réglage est seul de son nom (pas dans une liste) et qu'il en diffère ; sinon undefined. */
        reprise(p) {
            const b = p.startsWith(ETAPE) || seg(p).some((_, i, l) => i > 0 && Array.isArray(lire(l.slice(0, i).map(coder).join('.')))) ? undefined : lire(p, base);
            return undefined === b || egal(b, lire(p)) ? undefined : b;
        },
        annuler() { conf = cloner(garde); connus = null; },
        /** Le jeu ou l'éditeur règle un champ : son chemin doit exister et la valeur avoir la bonne forme. */
        permet: (p, v) => connu(p) && undefined !== lire(parent(p) || p) && Object.keys(schemaDe(p)).length > 0 && null === malForme(p, v),
        aEnvoyer() { const { [ETAPE]: etape, ...config } = conf; return { config, etape }; },
        enregistre(p) { garde = marquer(depuis(p)); conf = cloner(garde); connus = null; },
    };
}
