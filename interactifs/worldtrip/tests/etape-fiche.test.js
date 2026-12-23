/*
 * Étape jouée devant un objet (#575) : tant que la mission est en cours, examiner l'objet ouvre la question, jamais sa
 * fiche. « Lis bien la fiche des jarres » et l'indice « Relis la fiche » étaient donc impossibles à suivre. Le panneau de
 * l'étape a maintenant « Lire la fiche ». Faux DOM minimal, comme voix-hud.test.js.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

class Noeud {
    constructor(nom) { this.nom = nom; this.enfants = []; this.parent = null; this.attributs = {}; this.texte = ''; this.listeClasses = new Set(); }
    append(...enfants) { for (const e of enfants) { e.parent = this; this.enfants.push(e); } }
    prepend(...enfants) { for (const e of enfants.reverse()) { e.parent = this; this.enfants.unshift(e); } }
    replaceChildren(...enfants) { this.enfants = []; this.append(...enfants); }
    setAttribute(n, v) { this.attributs[n] = String(v); if (n === 'class') this.listeClasses = new Set(String(v).split(/\s+/)); }
    getAttribute(n) { return this.attributs[n] ?? null; }
    removeAttribute(n) { delete this.attributs[n]; }
    addEventListener() {}
    get id() { return this.attributs.id; }
    showModal() { this.open = true; }
    close() { this.open = false; }
    remove() {}
    focus() {}
    get classList() {
        const c = this.listeClasses;
        return { contains: (x) => c.has(x), add: (...x) => x.forEach((y) => c.add(y)), remove: (...x) => x.forEach((y) => c.delete(y)), toggle: (x, f) => ((f ?? !c.has(x)) ? c.add(x) : c.delete(x)) };
    }
    get hidden() { return 'hidden' in this.attributs; }
    set hidden(v) { if (v) this.attributs.hidden = ''; else delete this.attributs.hidden; }
    get textContent() { return this.texte + this.enfants.map((e) => e.textContent).join(''); }
    set textContent(v) { this.enfants = []; this.texte = String(v); }
    get style() { return { setProperty() {} }; }
    get dataset() { return {}; }
    querySelectorAll() { return []; }
    querySelector() { return null; }
    /** Premier ancêtre portant la classe `classe`, ou null. */
    ancetre(classe) { let n = this.parent; while (n && !n.classList.contains(classe)) n = n.parent; return n; }
    /** Descendants portant la classe `classe`. */
    tous(classe) { return this.enfants.flatMap((e) => [...(e.classList.contains(classe) ? [e] : []), ...e.tous(classe)]); }
}
class Texte extends Noeud { constructor(t) { super('#texte'); this.texte = t; } }
const app = new Noeud('div');
globalThis.Node = Noeud;
globalThis.document = {
    createElement: (n) => new Noeud(n),
    createElementNS: (_, n) => new Noeud(n),
    createTextNode: (t) => new Texte(t),
    getElementById: () => app,
};
const { ouvrirEtape } = await import('../src/ecrans/missions.js');

const marco = { type: 'pnj', donnees: { nom: 'Marco', metier: 'passeur' } };
const jarres = { type: 'objet', donnees: { nom: 'Les jarres', texte: 'Depuis juin 1880, un ferry-boat y accoste.', forme: 'jarre' } };
const etape = (type) => ({ titre: 'Le passeur', etapes: [{ type, consigne: 'Examine les jarres', texte: 'Depuis quand ?', choix: [] }] });
const ouvrir = (point, type) => ouvrirEtape(point, etape(type), 0, { pnj: marco, reponses: [], essais: [], indices: [], surFermer() {} }).panneau.racine;

test('étape devant un objet : le texte de sa fiche est dans le panneau, à déplier', () => {
    const racine = ouvrir(jarres, 'quiz');
    const [fiche, ...autres] = racine.tous('wt-etape__fiche');
    assert.equal(autres.length, 0);
    assert.equal(fiche?.nom, 'details');
    assert.equal(fiche.textContent, `Lire la fiche${jarres.donnees.texte}`);
});

test('étape avec un personnage : pas de fiche', () => {
    for (const type of ['quiz', 'dialogue', 'collecte']) assert.equal(ouvrir(marco, type).tous('wt-etape__fiche').length, 0, type);
});
