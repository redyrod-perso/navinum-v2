// Petit outil de rendu (src/affichage/dom.js) : enfants imbriqués (#320). Faux DOM minimal : node n'a pas de document.
import { test } from 'node:test';
import assert from 'node:assert/strict';

class Node {}
class Texte extends Node {
    constructor(texte) { super(); this.texte = texte; }
}
class Element extends Node {
    constructor(balise) { super(); this.balise = balise; this.enfants = []; this.attributs = {}; }
    setAttribute(nom, valeur) { this.attributs[nom] = String(valeur); }
    addEventListener() {}
    append(...n) { this.enfants.push(...n); }
    get texte() { return this.enfants.map((e) => e.texte).join(''); }
}
globalThis.Node = Node;
globalThis.document = { createElement: (b) => new Element(b), createTextNode: (t) => new Texte(t) };

const { el } = await import('../src/affichage/dom.js');

test('el() aplatit les enfants à toute profondeur (paires dt/dd des résultats par joueur)', () => {
    const joueurs = [{ nom: 'Vadim', resolues: ['Le premier livre imprimé'] }, { nom: 'Lou', resolues: [] }];
    const dl = el('dl', {},
        [el('dt', {}, 'Temps'), el('dd', {}, '10 min 54 s')],
        joueurs.map((j) => [el('dt', {}, j.nom), el('dd', {}, j.resolues.join(', ') || '—')]));
    assert.deepEqual(dl.enfants.map((e) => e.balise), ['dt', 'dd', 'dt', 'dd', 'dt', 'dd']);
    assert.equal(dl.texte, 'Temps10 min 54 sVadimLe premier livre impriméLou—');
    assert.ok(!dl.texte.includes('[object'), 'jamais d\'élément converti en texte');
});

test('el() ignore null et false, et garde les textes et nombres', () => {
    const p = el('p', {}, null, false, ['a', [0, [null, 'b']]]);
    assert.equal(p.texte, 'a0b');
});
