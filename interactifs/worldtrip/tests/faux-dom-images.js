/*
 * Faux DOM des tests d'images (#622 : images.test.js, carte-fond.test.js), à importer avant les écrans du jeu : une image
 * n'arrive que quand le test le dit (arrive()).
 */
import assert from 'node:assert/strict';

/** Faux DOM : ce qu'emploient tutoriel.js, carte.js et panneau.js ; une image se charge quand le test le dit. */
class Noeud {
    constructor(nom) { this.nom = nom; this.enfants = []; this.attributs = {}; this.texte = ''; this.ecoutes = {}; this.parent = null; this.style = {}; }
    append(...enfants) { for (const x of enfants) { const e = typeof x === 'string' ? document.createTextNode(x) : x; e.remove(); e.parent = this; this.enfants.push(e); } }
    replaceChildren(...enfants) { for (const e of [...this.enfants]) e.remove(); this.append(...enfants); }
    remove() { if (this.parent) this.parent.enfants = this.parent.enfants.filter((e) => e !== this); this.parent = null; }
    setAttribute(n, v) { this.attributs[n] = String(v); if (n === 'src') demandes.push(this); }
    removeAttribute(n) { delete this.attributs[n]; }
    getAttribute(n) { return this.attributs[n] ?? null; }
    addEventListener(n, f) { this.ecoutes[n] = f; }
    showModal() { this.open = true; }
    close() { this.open = false; this.ecoutes.close?.(); }
    focus() { document.activeElement = this; }
    get hidden() { return 'hidden' in this.attributs; }
    set hidden(v) { if (v) this.attributs.hidden = ''; else delete this.attributs.hidden; }
    contains(n) { return n === this || this.enfants.some((e) => e.contains(n)); }
    set className(v) { this.attributs.class = v; }
    get className() { return this.attributs.class; }
    get classes() { return (this.attributs.class ?? '').split(' ').filter(Boolean); }
    get classList() {
        return {
            add: (c) => { this.attributs.class = [...new Set([...this.classes, c])].join(' '); },
            contains: (c) => (this.className ?? '').split(' ').includes(c),
            toggle: (c, oui) => { this.classList[oui ? 'add' : 'remove'](c); },
            remove: (c) => { this.attributs.class = this.classes.filter((x) => x !== c).join(' '); },
        };
    }
    get textContent() { return this.texte + this.enfants.map((e) => e.textContent).join(''); }
    set textContent(v) { this.replaceChildren(); this.texte = v; }
    get tous() { return this.enfants.flatMap((e) => [e, ...e.tous]); }
    querySelectorAll(nom) { return this.tous.filter((e) => e.nom === nom); }
    querySelector(s) { return this.tous.find((e) => (s.startsWith('.') ? e.classes.includes(s.slice(1)) : s.split(', ').includes(e.nom))) ?? null; }
}
/** Éléments `<img>` dont l'adresse a été demandée, dans l'ordre. */
export const demandes = [];
export const app = new Noeud('div');
globalThis.Node = Noeud;
globalThis.ResizeObserver = class { observe() {} };
globalThis.document = {
    activeElement: null,
    createElement: (n) => new Noeud(n),
    createElementNS: (_, n) => new Noeud(n),
    createTextNode: (t) => Object.assign(new Noeud('#texte'), { texte: t }),
    getElementById: () => app,
};
class NavinumAPI { constructor() { this.texte = { rendre: (t) => Object.assign(new Noeud('p'), { texte: t }) }; }

    boutons = {
        marquer: (b, { texte }) => { b.setAttribute('aria-busy', 'true'); b.setAttribute('data-attente', texte); },
        liberer: (b) => { b.removeAttribute('aria-busy'); b.removeAttribute('data-attente'); },
    };
}
globalThis.window = { NavinumAPI, location: { search: '' } };
document.title = 'Essai';
export const demandees = () => demandes.map((n) => n.getAttribute('src'));
const passer = () => new Promise((r) => { setImmediate(r); });
/** L'image `adresse` arrive (ou échoue) : `taille` = [largeur, hauteur]. */
export async function arrive(adresse, taille) {
    const noeud = demandes.findLast((n) => n.getAttribute('src') === adresse);
    assert.ok(noeud, `${adresse} demandée`);
    if (taille) [noeud.naturalWidth, noeud.naturalHeight] = taille;
    noeud.ecoutes[taille ? 'load' : 'error']();
    await passer();
}
