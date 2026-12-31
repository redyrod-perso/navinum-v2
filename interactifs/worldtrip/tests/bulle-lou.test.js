/*
 * Bulle du bouton de Lou (#709) : ce qu'elle propose, ce qui la ferme, et la liste sans objet déjà ramassé.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './faux-dom-images.js';
import { distancesDes, pointsPresents } from '../src/logique/proximite.js';
import { REPLIQUES } from '../src/logique/repliques.js';

globalThis.window = Object.assign(new EventTarget(), { innerWidth: 375, innerHeight: 812 });
const Noeud = globalThis.Node;
Noeud.prototype.getBoundingClientRect = () => ({ left: 323, top: 68, right: 367, bottom: 112 });
Noeud.prototype.getClientRects = () => [1];
Object.defineProperty(Noeud.prototype, 'hidden', { get() { return 'hidden' in this.attributs; }, set(v) { if (v) this.attributs.hidden = ''; else delete this.attributs.hidden; } });
const { bulleLou } = await import('../src/ecrans/bulle-lou.js');
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');

function preparer(plus = {}) {
    const fait = [];
    const ancre = document.createElement('button');
    const bulle = bulleLou({ ancre, obstacles: () => [], quitter: () => { fait.push('quitter'); document.activeElement = null; } });
    for (const e of bulle.noeud.tous) e.style = { setProperty() {} };
    bulle.noeud.style = {};
    bulle.noeud.dataset = {};
    const lieux = [{ id: 'tram', nom: 'Le tramway', mention: null, distance: 27, aller: () => fait.push('tram') }, { id: 'billet', nom: 'Un billet', mention: 'étape de mission', distance: 40, aller: () => fait.push('billet') }];
    const ouvrir = () => bulle.ouvrir({ titre: 'Lou', lieux, arreter: () => fait.push('arret'), indice: { texte: 'Un indice', detail: '−5 XP', demander: () => fait.push('indice') }, ...plus });
    const bouton = (texte) => bulle.noeud.tous.find((e) => e.nom === 'button' && !e.hidden && e.textContent.includes(texte));
    const suivre = (guide, ids) => { bulle.dire('Suis-moi !'); bulle.suivre(() => ({ guide, distances: new Map(ids) })); };
    return { fait, ancre, bulle, ouvrir, bouton, suivre };
}
const toucher = (cible) => window.dispatchEvent(Object.defineProperty(new Event('pointerdown'), 'target', { value: cible }));
const clic = (b) => (b.onclick ?? b.ecoutes.click)();

test('ce qu’elle montre : la phrase de Lou, « Ne me guide plus » pendant le guide, les lieux et leur distance, l’indice', () => {
    const { bulle, ouvrir, bouton, suivre, ancre } = preparer();
    assert.equal(bulle.ouverte, false);
    ouvrir();
    assert.equal(ancre.getAttribute('aria-expanded'), 'true');
    assert.equal(bouton('Ne me guide plus'), undefined, 'elle ne guide pas encore');
    suivre(true, [['tram', 12.2], ['billet', 40]]);
    assert.ok(bulle.noeud.textContent.startsWith('Suis-moi\u00a0!'));
    assert.ok(bouton('Ne me guide plus'));
    assert.match(bouton('Le tramway').textContent, /12 m$/);
    assert.match(bouton('Un billet').textContent, /étape de mission/);
    assert.match(bouton('Un indice').textContent, /−5 XP/);
    suivre(false, [['tram', 12], ['billet', 40]]);
    assert.equal(bouton('Ne me guide plus'), undefined, 'arrivée : plus rien à arrêter');
});

test('un objet ramassé quitte la liste, même bulle ouverte ; le focus va au choix suivant', () => {
    const { bulle, ouvrir, bouton, suivre } = preparer();
    ouvrir();
    bouton('Un billet').focus();
    const points = pointsPresents([{ id: 'tram', type: 'pnj', x: 0, z: 3 }, { id: 'billet', type: 'objet', x: 0, z: 5 }], ['billet']);
    suivre(false, distancesDes({ x: 0, z: 0 }, points));
    assert.equal(bouton('Un billet'), undefined);
    assert.equal(document.activeElement, bouton('Le tramway'));
    suivre(false, []);
    assert.match(bulle.noeud.tous.find((e) => !e.hidden && e.classes.includes('wt-lou__vide')).textContent, /à moins de 60 m/);
});

test('elle se ferme en touchant ailleurs, pas en touchant dedans ni son bouton ; chaque choix la ferme', () => {
    const { bulle, ouvrir, bouton, suivre, ancre, fait } = preparer();
    ouvrir();
    suivre(true, [['tram', 12], ['billet', 40]]);
    toucher(bouton('Le tramway'));
    toucher(ancre);
    assert.equal(bulle.ouverte, true);
    toucher(document.createElement('div'));
    assert.equal(bulle.ouverte, false);
    assert.equal(ancre.getAttribute('aria-expanded'), 'false');
    assert.deepEqual(fait, [], 'fermer n’arrête pas le guide');
    for (const [texte, attendu] of [['Le tramway', 'tram'], ['Un indice', 'indice'], ['Ne me guide plus', 'arret']]) {
        ouvrir();
        suivre(true, [['tram', 12], ['billet', 40]]);
        clic(bouton(texte));
        assert.equal(bulle.ouverte, false);
        assert.equal(fait.pop(), attendu);
    }
    ouvrir();
    bulle.focus();
    bulle.fermer();
    assert.deepEqual(fait, ['quitter'], 'le focus revient à la scène');
});

test('sans indice ni lieu : ni bouton vide, ni liste vide', () => {
    const { ouvrir, bouton, bulle } = preparer({ indice: null, lieux: [] });
    ouvrir();
    assert.equal(bouton('Un indice'), undefined);
    assert.equal(bulle.noeud.tous.find((e) => e.nom === 'ul').hidden, true);
});

test('branchements : Échap ferme la bulle avant d’ouvrir le menu, un panneau la ferme, un nouvel objectif aussi ; plus de bouton « Autour de moi »', () => {
    assert.match(main, /menu: \(\) => \(jeu\.ecran\.lou\.ouverte \? jeu\.ecran\.lou\.fermer\(\) : menu\(\)\)/);
    assert.match(main, /function avantPanneau\(\) \{\n\s+jeu\.ecran\?\.lou\.fermer\(\);/);
    assert.match(main, /jeu\.objectif\?\.cle !== jeu\.bulleSur/);
    for (const f of ['main.js', 'styles.css', 'ecrans/exploration.js', 'ecrans/interactions.js', 'ecrans/compagnon.js', 'ecrans/menu.js', 'logique/repliques.js']) {
        assert.doesNotMatch(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), /Autour de moi|wt-guide|te montre…/, f);
    }
    assert.ok(REPLIQUES.rechercheSansLieu.every((r) => /lieux? proches?/.test(r)), 'endroit inconnu : elle propose les lieux proches');
});

test('à plusieurs (#765) : les indices déjà pris sont en tête de la liste, même sans lieu proche', () => {
    const { bulle, ouvrir, suivre } = preparer({ notes: ['Indice de Léa : Cherche au quai.', 'Ton indice : Près du phare.'] });
    ouvrir();
    const liste = bulle.noeud.tous.find((e) => e.nom === 'ul');
    assert.equal(liste.enfants[0].textContent, 'Indice de Léa : Cherche au quai.');
    assert.equal(liste.enfants.length, 4);
    assert.equal(liste.getAttribute('aria-label'), 'Indices et lieux proches');
    suivre(false, []);
    assert.deepEqual([liste.hidden, liste.enfants.length], [false, 2], 'les lieux partent, les indices restent');
    const sans = preparer();
    sans.ouvrir();
    sans.suivre(false, []);
    assert.equal(sans.bulle.noeud.tous.find((e) => e.nom === 'ul').hidden, true);
});

test('le joueur se remet à marcher (#783) : la bulle se ferme, le guide continue ; ouverte en marchant, elle attend le départ suivant', () => {
    const { bulle, ouvrir, fait } = preparer();
    const vraie = performance.now;
    const j = { x: 0, z: 0, t: 1000 };
    performance.now = () => j.t;
    const avancer = (v, duree) => { for (const fin = j.t + duree; j.t < fin;) { j.t += 1000 / 60; j.x += v / 60; bulle.marcher(j); } };
    try {
        ouvrir();
        avancer(0, 5000);
        assert.equal(bulle.ouverte, true, 'arrêté : elle reste');
        avancer(3, 1000);
        assert.equal(bulle.ouverte, false);
        assert.ok(!fait.includes('arret'), 'le guide continue');
        ouvrir();
        avancer(3, 10000);
        assert.equal(bulle.ouverte, true, 'ouverte en marchant');
        avancer(0, 1000);
        assert.equal(bulle.ouverte, true);
        avancer(3, 1000);
        assert.equal(bulle.ouverte, false);
    } finally { performance.now = vraie; }
    assert.match(main, /function suivreLaBulle\(\) \{\n\s+const \{ lou \} = jeu\.ecran;\n\s+lou\.marcher\(jeu\.monde\.etat\);/, 'à chaque image');
});

test('bulle que Lou ouvre d’elle-même : jamais « ! » ni « ? » seul sur sa ligne (relecture de #756)', async () => {
    const { bulleCompagnon } = await import('../src/ecrans/compagnon.js');
    const bulle = bulleCompagnon();
    bulle.noeud.classList ??= { add() {}, remove() {} };
    bulle.montrer('Un bateau ? Baisse la tête, voilà un pont !', 1);
    assert.equal(bulle.noeud.textContent, 'Un bateau\u00a0? Baisse la tête, voilà un pont\u00a0!');
});
