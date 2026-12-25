// Écran de fin d'un joueur qui a fini avant les autres (#629) : « Tes XP arrivent… » seulement s'il peut en gagner. La vraie
// gamification de la librairie, une partie et une page réduites à ce que l'écran utilise.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Gamification } from '../../../assets/lib/navinum-api/src/modules/gamification/Gamification.js';

class Node {
    constructor(texte = '') { this.texte = texte; this.enfants = []; this.classList = { remove() {}, add() {} }; }
    setAttribute() {}
    addEventListener() {}
    append(...n) { this.enfants.push(...n); }
    replaceChildren(...n) { this.enfants = n; }
    contains() { return false; }
    querySelectorAll() { return []; }
    get textContent() { return this.texte + this.enfants.map((e) => e.textContent).join(' '); }
}
const page = new Node();
globalThis.Node = Node;
globalThis.document = { title: 'Énigmes — Navinum', activeElement: null, getElementById: () => page, createElement: () => new Node(), createTextNode: (t) => new Node(t) };
/** Réponse du serveur au résultat envoyé. */
let reponse = null;
class NavinumAPI {
    constructor() {
        this.config = { log() {} };
        this.contexte = { track: async () => reponse };
        this.gamification = new Gamification(this);
        this.memoire = { ecrire: async () => null };
    }
}
globalThis.NavinumAPI = Object.assign(NavinumAPI, globalThis.NavinumAPI);
globalThis.window = { NavinumAPI, location: { search: '' } };

const { etatLocal } = await import('../src/etat.js');
const { surChangement } = await import('../src/jeu/partie.js');

const JOUEURS = [{ nom: 'Léa', moi: true, score: 2 }, { nom: 'Tom', moi: false, score: 0 }];
const enJeu = { etape: 'en_cours', groupe: 'G', moi: 'Léa', score: 2, joueurs: JOUEURS, epreuve: { rang: 1, mode: 'course', fin: null } };
const finie = { ...enJeu, etape: 'terminee' };
const PHRASE = /Tes XP arrivent à la fin de la partie/;

/** Léa finit sa part ; `gamification` : gains rendus par le serveur (null : joueur non identifié). */
async function finir(gamification) {
    reponse = { accepted: true, rattache: true, enAttente: true, gamification };
    let etat = finie;
    Object.assign(etatLocal, { config: { enigmes: [] }, finEnvoyee: false, gainsEnAttente: false, partie: { etat: () => etat, onChange: () => () => {} } });
    surChangement(finie, enJeu);
    await new Promise((r) => { setTimeout(r, 5); });
    return { changer: (e) => { etat = e; surChangement(e, finie); } };
}

test('joueur identifié : ses XP arrivent, tant que les autres jouent', async () => {
    const { changer } = await finir({ xp: [], medailles: [], totalXp: 40 });
    assert.match(page.textContent, /Les autres jouent encore/);
    assert.match(page.textContent, PHRASE);
    changer({ ...finie, epreuve: { ...finie.epreuve, fin: 1796112000 }, gagnant: 'Léa', victoire: true });
    assert.doesNotMatch(page.textContent, PHRASE);
});

test('joueur non identifié : aucun XP annoncé', async () => {
    await finir(null);
    assert.match(page.textContent, /Les autres jouent encore/);
    assert.doesNotMatch(page.textContent, PHRASE);
});
