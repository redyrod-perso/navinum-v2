/**
 * Boutons « en cours » (#689), sur le bundle construit : une image affichée avant le travail, second appui, erreur, page cachée, retour
 * arrière du navigateur, annonce, aspect du thème.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const NavinumAPI = require(path.join(__dirname, '..', 'dist', 'navinum-api.js'));
const { boutons } = NavinumAPI;
const css = readFileSync(path.join(__dirname, '../../../../public/theme/navinum.css'), 'utf8');

/** Page visible dont les images n'arrivent que sur demande : `peindre()`. */
function page({ cachee = false } = {}) {
    const { window } = new JSDOM('<button class="nv-bouton">Entrer</button><p id="annonce" aria-live="polite"></p>');
    const images = [];
    let hidden = cachee;
    Object.defineProperty(window.document, 'hidden', { get: () => hidden });
    window.requestAnimationFrame = (f) => images.push(f);
    return {
        window, bouton: window.document.querySelector('button'), annonce: window.document.getElementById('annonce'), images,
        peindre: async () => { images.splice(0).forEach((f) => f(0)); await pause(5); },
        cacher: () => { hidden = true; window.document.dispatchEvent(new window.Event('visibilitychange')); },
        retour: (persisted) => window.dispatchEvent(Object.assign(new window.Event('pageshow'), { persisted })),
    };
}
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
const etat = (b) => [b.getAttribute('aria-busy'), b.getAttribute('data-attente')];

test('boutons : marqué aussitôt, une image affichée avant le travail, puis rendu', async () => {
    const p = page();
    const faits = [];
    const fin = boutons.occuper(p.bouton, () => { faits.push(etat(p.bouton)); return 'ville'; }, { texte: 'On y va…' });
    assert.deepEqual(etat(p.bouton), ['true', 'On y va…'], 'marqué avant toute attente');
    assert.equal(p.bouton.textContent, 'Entrer', 'son nom ne change pas');
    await pause(20);
    assert.equal(faits.length, 0, 'aucun travail tant que rien n’est affiché');
    await p.peindre();
    assert.equal(await fin, 'ville');
    assert.deepEqual(faits, [['true', 'On y va…']]);
    assert.deepEqual(etat(p.bouton), [null, null]);
});

test('boutons : second appui ignoré ; annonce faite une seule fois', async () => {
    const p = page();
    let fois = 0;
    const ecrits = [];
    new p.window.MutationObserver(() => { if (p.annonce.textContent) ecrits.push(p.annonce.textContent); }).observe(p.annonce, { childList: true });
    const action = async () => { fois += 1; await pause(150); };
    const premier = boutons.occuper(p.bouton, action, { texte: 'Connexion…' });
    assert.equal(await boutons.occuper(p.bouton, action, { texte: 'Connexion…' }), undefined);
    await p.peindre();
    await boutons.occuper(p.bouton, action);
    await premier;
    assert.equal(fois, 1);
    assert.deepEqual(ecrits, ['Connexion…']);
});

test('boutons : erreur relancée et bouton rendu, même avec `garder`', async () => {
    const p = page({ cachee: true });
    await assert.rejects(boutons.occuper(p.bouton, () => { throw new Error('réseau'); }, { garder: true }), /réseau/);
    assert.equal(boutons.estOccupe(p.bouton), false);
    assert.equal(await boutons.occuper(p.bouton, () => 2), 2, 'il resert');
});

test('boutons : page cachée, avant ou pendant, ou image qui ne vient pas : le travail part quand même', async () => {
    const cachee = page({ cachee: true });
    assert.equal(await boutons.occuper(cachee.bouton, () => 1), 1);
    assert.equal(cachee.images.length, 0, 'aucune image demandée');
    const p = page();
    const fin = boutons.occuper(p.bouton, () => 2);
    p.cacher();
    assert.equal(await fin, 2);
    const debut = Date.now();
    await boutons.image({ doc: page().window.document });
    assert.ok(Date.now() - debut >= 250 && Date.now() - debut < 1500, 'délai de secours');
});

test('boutons : `garder` reste en cours jusqu’au retour arrière du navigateur', async () => {
    const p = page({ cachee: true });
    await boutons.occuper(p.bouton, () => null, { texte: 'On y va…', garder: true });
    assert.deepEqual(etat(p.bouton), ['true', 'On y va…']);
    p.retour(false);
    assert.equal(boutons.estOccupe(p.bouton), true, 'page neuve : rien à rendre');
    p.retour(true);
    assert.deepEqual(etat(p.bouton), [null, null]);
});

test('boutons : sans bouton (formulaire validé au clavier), l’action seule', async () => {
    assert.equal(await boutons.occuper(null, () => 3), 3);
});

test('boutons, thème : seul `transform` est animé, signe fixe en mouvements réduits, aucune couleur en dur', () => {
    const { window } = new JSDOM(`<style>${css}</style>`);
    const regles = [...window.document.styleSheets[0].cssRules];
    const tourne = regles.find((r) => r.name === 'nv-tourne');
    assert.deepEqual([...tourne.cssRules].flatMap((r) => Array.from(r.style)), ['transform']);
    const reduit = regles.filter((r) => r.media && /reduced-motion/.test(r.media.mediaText)).flatMap((r) => [...r.cssRules])
        .find((r) => /nv-bouton\[aria-busy="true"\]::before/.test(r.selectorText));
    assert.match(reduit.cssText, /animation: none/);
    const occupe = regles.filter((r) => /aria-busy/.test(r.selectorText ?? '')).map((r) => r.cssText).join('');
    assert.doesNotMatch(occupe, /#[0-9a-f]{3}|rgb/i);
});

test('entrée en partie : le bouton touché tourne, « Jouer seul » compris, avant le travail du jeu', async () => {
    const p = page();
    const { document } = p.window;
    let libre;
    const suite = new Promise((r) => { libre = r; });
    let appels = 0;
    const partie = { etat: () => ({ etape: 'hors' }), onChange: () => () => {}, creer: () => suite };
    const api = new NavinumAPI({ baseURL: 'https://navinum.test', document });
    api.configuration.manifest = { configSchema: { 'x-navinum': { joueurs: { seul: true } } } };
    const entree = api.multijoueur.entree(partie, { seulChoisi: () => { appels += 1; return suite; } });
    const zone = document.body.appendChild(document.createElement('div'));
    const avant = global.document;
    global.document = document; // comme dans un navigateur : la page de la librairie
    try {
        entree.afficher(zone);
        const occupes = () => [...zone.querySelectorAll('[aria-busy="true"]')].map((b) => b.dataset.cle);
        const toucher = (cle) => zone.querySelector(`[data-cle="${cle}"]`).click();
        toucher('seul');
        toucher('seul');
        assert.deepEqual(occupes(), ['seul']);
        assert.equal(appels, 0, 'le jeu n’a pas commencé avant l’image');
        await p.peindre();
        assert.equal(appels, 1, 'une seule fois');
        libre();
        await pause(5);
        assert.deepEqual(occupes(), []);
        toucher('creer');
        assert.deepEqual(occupes(), ['creer']);
    } finally {
        global.document = avant;
    }
});
