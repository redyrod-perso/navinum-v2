/*
 * Boutons des messages vocaux dans l'écran d'exploration (#528) : à plusieurs, « Parler » et « Couper le son »
 * flottaient au milieu de l'écran (zone .wt-voix à part, placée en absolu au-dessus du joystick) depuis la disposition
 * arcade de #513. Ils sont rangés avec les boutons d'action du HUD (icône + libellé, icône seule sur téléphone) et
 * restent cachés tant que la voix n'est pas disponible (seul, mode borne). Faux DOM minimal : pas de navigateur ici.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

class Noeud {
    constructor(nom) { this.nom = nom; this.enfants = []; this.parent = null; this.attributs = {}; this.texte = ''; this.listeClasses = new Set(); }
    append(...enfants) { for (const e of enfants) { e.parent = this; this.enfants.push(e); } }
    prepend(...enfants) { for (const e of enfants.reverse()) { e.parent = this; this.enfants.unshift(e); } }
    replaceChildren(...enfants) { this.enfants = []; this.append(...enfants); }
    setAttribute(n, v) { this.attributs[n] = String(v); if (n === 'class') this.listeClasses = new Set(String(v).split(/\s+/)); }
    getAttribute(n) { return this.attributs[n] ?? null; }
    removeAttribute(n) { delete this.attributs[n]; }
    addEventListener() {}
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
    /** Premier ancêtre portant la classe `classe`, ou null. */
    ancetre(classe) { let n = this.parent; while (n && !n.classList.contains(classe)) n = n.parent; return n; }
    /** Descendants portant la classe `classe`. */
    tous(classe) { return this.enfants.flatMap((e) => [...(e.classList.contains(classe) ? [e] : []), ...e.tous(classe)]); }
}
class Texte extends Noeud { constructor(t) { super('#texte'); this.texte = t; } }
globalThis.Node = Noeud;
globalThis.document = {
    createElement: (n) => new Noeud(n),
    createElementNS: (_, n) => new Noeud(n),
    createTextNode: (t) => new Texte(t),
    getElementById: () => null,
    title: 'WorldTrip',
};
// etat.js crée la librairie à l'import : fausse librairie, page sans paramètres
globalThis.window = { location: { search: '' }, NavinumAPI: class { constructor() { this.voix = null; } static erreurs = {}; } };
const { ecranExploration } = await import('../src/ecrans/exploration.js');

const destination = { titre: 'Marché', scene: { texte: 'Un marché' } };
const ecran = () => ecranExploration({}, destination);

test('les boutons de la voix sont rangés avec les boutons d’action du HUD, pas dans une zone flottante', () => {
    const { voix } = ecran();
    for (const nom of ['parler', 'son', 'ecouter']) {
        assert.ok(voix[nom].ancetre('wt-hud__boutons'), `${nom} dans .wt-hud__boutons`);
        assert.equal(voix[nom].ancetre('wt-voix'), null, `${nom} hors d'une zone .wt-voix flottante`);
    }
});

test('icône 44 px sur téléphone : une icône et un libellé (nom accessible) comme les autres boutons', () => {
    const { voix } = ecran();
    for (const nom of ['parler', 'son', 'ecouter']) {
        assert.ok(voix[nom].tous('wt-icone').length >= 1, `${nom} : une icône`);
        assert.equal(voix[nom].tous('wt-hud__libelle').length, 1, `${nom} : un libellé`);
    }
});

test('cachés seul, visibles à plusieurs ; le libellé suit l’état (micro, son coupé)', () => {
    const e = ecran();
    assert.ok(e.voix.parler.hidden && e.voix.son.hidden && e.voix.ecouter.hidden);
    e.parole({ disponible: true, micro: false, sonCoupe: false });
    assert.equal(e.voix.parler.hidden, false);
    assert.equal(e.voix.son.hidden, false);
    assert.equal(e.voix.son.tous('wt-hud__libelle')[0].textContent, 'Couper le son');
    e.parole({ disponible: true, micro: true, restant: 4200, sonCoupe: true, parle: 'Léa' });
    assert.equal(e.voix.parler.tous('wt-hud__libelle')[0].textContent, 'Parler · 5 s');
    assert.equal(e.voix.son.tous('wt-hud__libelle')[0].textContent, 'Remettre le son');
    assert.equal(e.voix.son.getAttribute('aria-pressed'), 'true');
    assert.equal(e.voix.parle.textContent, 'Léa parle…');
    assert.ok(e.voix.parle.ancetre('wt-hud__infos'), '« Léa parle… » avec les infos du HUD');
    e.parole({ disponible: false, micro: false, sonCoupe: false });
    assert.ok(e.voix.parler.hidden && e.voix.son.hidden);
});

test('styles : plus de zone .wt-voix placée en absolu au milieu de la scène', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    assert.doesNotMatch(css, /\.wt-voix\s*\{[^}]*position:\s*absolute/);
});

test('styles : un bouton caché du HUD reste caché malgré son display (sinon « Parler » paraît en jouant seul)', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    assert.match(css, /\.wt-hud__boutons \.wt-hud__bouton\[hidden\]\s*\{\s*display:\s*none/);
});
