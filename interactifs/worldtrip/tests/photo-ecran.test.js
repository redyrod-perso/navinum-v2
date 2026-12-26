// Écran de la photo souvenir (#656) : téléchargement, tirage remplacé, appareil partagé sans trace, textes lus.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import './faux-dom-images.js';

const ecoutes = new Map();
globalThis.window ??= globalThis;
window.addEventListener = (n, f) => ecoutes.set(n, f);
window.removeEventListener = (n, f) => { if (ecoutes.get(n) === f) ecoutes.delete(n); };
const vivantes = new Set();
let n = 0;
URL.createObjectURL = () => { n += 1; vivantes.add(`blob:${n}`); return `blob:${n}`; };
URL.revokeObjectURL = (a) => vivantes.delete(a);

const { EFFACER_APRES, ouvrirPhoto } = await import('../src/ecrans/photo.js');
const { panneauOuvert, fermerPanneau } = await import('../src/ecrans/panneau.js');
const { ouvrirSequence } = await import('../src/ecrans/sequence.js');
const { sequenceA } = await import('../src/logique/sequence.js');
const { default: PHOTOGRAPHE } = await import('../src/photographe1880.json', { with: { type: 'json' } });

const app = document.getElementById('app');
const suite = () => new Promise((r) => { setImmediate(r); });
const p = (texte) => ({ fichier: {}, nom: 'photo.jpg', texte });
const image = () => app.querySelector('.wt-photo__tirage');
const liens = () => app.tous.filter((e) => e.nom === 'a');
const statut = () => app.querySelector('.wt-photo__statut').textContent;

test('appareil du visiteur : photo décrite, téléchargement ; un tirage plus récent la remplace, un raté la garde', async () => {
    let fermee = 0;
    let premiere;
    const ecran = ouvrirPhoto(new Promise((r) => { premiere = r; }), { surFermer: () => { fermee += 1; } });
    assert.match(statut(), /développe/);
    premiere(p('Nette.'));
    await suite();
    assert.deepEqual([image().alt, image().src, liens()[0].href, liens()[0].hidden], ['Nette.', 'blob:1', 'blob:1', false]);
    assert.match(statut(), /prête\. Nette\./);
    let lente;
    ecran.changer(new Promise((r) => { lente = r; }));
    ecran.changer(Promise.resolve(p('Floue.')));
    await suite();
    lente(p('Vieille.'));
    await suite();
    assert.equal(image().alt, 'Floue.');
    assert.match(statut(), /a changé/);
    ecran.changer(Promise.resolve(null));
    await suite();
    assert.equal(image().alt, 'Floue.');
    assert.equal(vivantes.size, 1);
    fermerPanneau();
    assert.deepEqual([fermee, vivantes.size, image()], [1, 0, null]);
});

test('photo ratée : dite, et « Continuer » reste', async () => {
    ouvrirPhoto(Promise.resolve(null), { surFermer() {} });
    await suite();
    assert.match(statut(), /voilée/);
    fermerPanneau();
});

test('appareil partagé : pas de téléchargement ; la photo s’efface seule, ou quand la page s’en va', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const ouvrir = async () => {
        ouvrirPhoto(Promise.resolve(p('Nette.')), { telecharger: false, ephemere: true, surFermer() {} });
        await suite();
        assert.equal(liens().length, 0);
        assert.equal(vivantes.size, 1);
        let refuse = 0;
        image().ecoutes.contextmenu({ preventDefault: () => { refuse += 1; } });
        assert.equal(refuse, 1);
    };
    await ouvrir();
    mock.timers.tick(EFFACER_APRES - 1);
    assert.equal(panneauOuvert(), true);
    mock.timers.tick(1);
    assert.deepEqual([panneauOuvert(), vivantes.size, image(), ecoutes.size], [false, 0, null, 0]);
    await ouvrir();
    ecoutes.get('pagehide')();
    assert.deepEqual([vivantes.size, image()], [0, null]);
    fermerPanneau();
    mock.timers.reset();
});

test('séquence : le premier texte décrit la fenêtre ; coéquipiers attendus, puis plans et textes de la configuration', () => {
    const { gestes } = PHOTOGRAPHE;
    const ecran = ouvrirSequence({ etat: sequenceA(-1, gestes), attente: ['Ada', 'Léo'], textes: { bouchon: 'À toi.', consigne: 'Chut !' }, surGeste() {}, surFermer() {} });
    const texte = () => app.querySelector('.wt-sequence__texte');
    assert.equal(texte().textContent, 'Le photographe attend Ada et Léo…');
    assert.equal(app.querySelector('dialog').getAttribute('aria-describedby'), texte().getAttribute('id'));
    ecran.montrer(sequenceA(9.5, gestes));
    assert.equal(texte().textContent, 'À toi.');
    ecran.montrer(sequenceA(18, gestes), { bouge: true });
    assert.match(texte().textContent, /Tu as bougé/);
    assert.equal(app.querySelector('.wt-sequence__consigne').textContent, 'Chut !');
    ecran.fermer();
});
