/*
 * Pages de monuments du carnet (#543) : sur une page à découvrir (pas de « Voir sur la carte ») ou une page découverte
 * sans « Le saviez-vous ? », le texte « null » s'affichait, car `replaceChildren()` écrit un enfant `null` comme texte.
 * Faux DOM minimal qui reproduit ce comportement du navigateur : pas de navigateur ici.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

class Noeud {
    constructor(nom) { this.nom = nom; this.enfants = []; this.texte = ''; this.ecouteurs = {}; this.attributs = {}; }
    // Comme le DOM : ce qui n'est pas un nœud devient un nœud texte (String(null) === 'null')
    append(...enfants) { for (const e of enfants) this.enfants.push(e instanceof Noeud ? e : new Texte(String(e))); }
    replaceChildren(...enfants) { this.enfants = []; this.append(...enfants); }
    setAttribute(n, v) { this.attributs[n] = String(v); }
    addEventListener(type, f) { this.ecouteurs[type] = f; }
    get textContent() { return this.texte + this.enfants.map((e) => e.textContent).join(''); }
    set textContent(v) { this.enfants = []; this.texte = String(v); }
}
class Texte extends Noeud { constructor(t) { super('#texte'); this.texte = t; } }
globalThis.Node = Noeud;
globalThis.document = { createElement: (n) => new Noeud(n), createTextNode: (t) => new Texte(t) };

const { pagesMonuments } = await import('../src/ecrans/interactions.js');

const monument = (id, saviez) => ({ id, lieu: id, lieuNom: `Lieu ${id}`, nom: `Monument ${id}`, texte: `Texte ${id}`, saviez });
const monuments = {
    faites: 1,
    total: 3,
    pages: [
        { destination: 0, titre: 'Marseille', decouvert: true, monument: monument('a', null) },
        { destination: 0, titre: 'Marseille', decouvert: false, monument: monument('b', 'Anecdote b') },
        { destination: 0, titre: 'Marseille', decouvert: true, monument: monument('c', 'Anecdote c') },
    ],
};

function pages(voirSurLaCarte) {
    const [barre, page] = pagesMonuments(monuments, voirSurLaCarte, () => {});
    const suivante = barre.enfants[2];
    const textes = [];
    for (let i = 0; i < monuments.pages.length; i += 1) {
        textes.push(page.textContent);
        suivante.ecouteurs.click();
    }
    return textes;
}

test('aucune page de monument n’affiche « null » (à découvrir, sans « Le saviez-vous ? »)', () => {
    for (const voir of [() => () => {}, () => null]) {
        const [sansSaviez, aDecouvrir, complete] = pages(voir);
        for (const texte of [sansSaviez, aDecouvrir, complete]) assert.ok(!texte.includes('null'), texte);
        assert.ok(sansSaviez.includes('Texte a') && !sansSaviez.includes('Le saviez-vous'));
        assert.ok(aDecouvrir.includes('Approchez-vous') && !aDecouvrir.includes('Voir sur la carte'));
        assert.ok(complete.includes('Anecdote c'));
    }
});

test('monument vu de loin (#573) : sa page dit d’où on le voit, une fois découverte seulement', () => {
    const page = (decouvert) => pagesMonuments({
        faites: 0, total: 1, pages: [{ destination: 0, titre: 'Marseille', decouvert, monument: { ...monument('fort', ''), depuis: 'le quai' } }],
    }, () => null, () => {})[1].textContent;
    assert.ok(page(true).includes('Vu depuis le quai') && !page(true).includes('· découvert'));
    assert.ok(page(false).includes('Lieu fort · à découvrir') && !page(false).includes('Vu depuis'));
});
