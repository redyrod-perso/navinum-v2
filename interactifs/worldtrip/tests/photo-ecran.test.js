// Écran de la photo souvenir (#656) : téléchargement, tirage remplacé, appareil partagé sans trace, textes lus.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './faux-dom-images.js';

const ecoutes = new Map();
globalThis.window ??= globalThis;
window.addEventListener = (n, f) => ecoutes.set(n, f);
window.removeEventListener = (n, f) => { if (ecoutes.get(n) === f) ecoutes.delete(n); };
const vivantes = new Set();
let n = 0;
URL.createObjectURL = () => { n += 1; vivantes.add(`blob:${n}`); return `blob:${n}`; };
URL.revokeObjectURL = (a) => vivantes.delete(a);

const { ATTENTE_CONTINUER, EFFACER_APRES, ouvrirPhoto } = await import('../src/ecrans/photo.js');
const { panneauOuvert, fermerPanneau } = await import('../src/ecrans/panneau.js');
const { ouvrirSequence } = await import('../src/ecrans/sequence.js');
const { sequenceA } = await import('../src/logique/sequence.js');
const { default: PHOTOGRAPHE } = await import('../src/photographe1880.json', { with: { type: 'json' } });

const app = document.getElementById('app');
const suite = () => new Promise((r) => { setImmediate(r); });
const p = (texte) => ({ fichier: {}, nom: 'photo.jpg', texte });
const image = () => app.querySelector('.wt-photo__tirage');
const liens = () => app.tous.filter((e) => e.nom === 'a');
const continuer = () => app.tous.find((e) => e.nom === 'button' && e.textContent === 'Continuer');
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

test('« Continuer » n’arrive qu’avec la photo affichée (#848) : cliquer tout de suite ne la fait pas manquer', async () => {
    let arrive;
    let decodee;
    ouvrirPhoto(new Promise((r) => { arrive = r; }), { surFermer() {} });
    image().decode = () => new Promise((r) => { decodee = r; });
    assert.equal(continuer().hidden, true);
    // Ni « Continuer » ni la croix n'ont le focus : Entrée, pressée trop tôt, ne ferme rien
    assert.ok(document.activeElement.classes.includes('wt-panneau__titre'));
    arrive(p('Nette.'));
    await suite();
    assert.deepEqual([continuer().hidden, image().hidden], [true, true], 'pas encore décodée');
    decodee();
    await suite();
    assert.deepEqual([continuer().hidden, image().hidden], [false, false]);
    assert.equal(document.activeElement, continuer());
    fermerPanneau();
});

test('photo ratée : dite, et « Continuer » arrive', async () => {
    ouvrirPhoto(Promise.resolve(null), { surFermer() {} });
    await suite();
    assert.match(statut(), /voilée/);
    assert.equal(continuer().hidden, false);
    fermerPanneau();
});

test('photo en retard : « Continuer » arrive seul après un court moment, sans reprendre le focus de la croix ; il marche', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    let fermee = 0;
    ouvrirPhoto(new Promise(() => {}), { surFermer: () => { fermee += 1; } });
    const croix = app.querySelector('.wt-panneau__croix');
    croix.focus();
    mock.timers.tick(ATTENTE_CONTINUER - 1);
    assert.equal(continuer().hidden, true);
    mock.timers.tick(1);
    assert.equal(continuer().hidden, false);
    assert.equal(document.activeElement, croix);
    assert.match(statut(), /développe/);
    (continuer().ecoutes.click ?? continuer().onclick)();
    assert.deepEqual([fermee, panneauOuvert()], [1, false]);
    mock.timers.reset();
});

test('le tirage net se prépare pendant la séquence du photographe (#848)', () => {
    const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
    const corps = main.match(/async function montrerPhoto\(photo, rang\) \{([\s\S]*?)\n\}\n/)[1];
    assert.ok(corps.includes('.preparer()') && corps.indexOf('.preparer()') < corps.indexOf('await jouerLaSequence('));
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
    ecran.montrer(sequenceA(4.5, gestes));
    assert.equal(texte().textContent, 'À toi.');
    ecran.montrer(sequenceA(13, gestes), { bouge: true });
    assert.match(texte().textContent, /Tu as bougé/);
    assert.equal(app.querySelector('.wt-sequence__consigne').textContent, 'Chut !');
    ecran.fermer();
});

test('« Passer » ou Échap : le joueur ne veut pas de la photo ; fin de la séquence ou groupe parti : elle se montre (#809)', () => {
    const ouvrir = () => {
        const recus = [];
        const ecran = ouvrirSequence({ etat: sequenceA(0, PHOTOGRAPHE.gestes), surGeste() {}, surFermer: (passee) => recus.push(passee) });
        return { recus, ecran, racine: app.querySelector('dialog') };
    };
    const passe = ouvrir();
    const bouton = app.querySelector('.wt-sequence__passer');
    (bouton.ecoutes.click ?? bouton.onclick)();
    assert.deepEqual(passe.recus, [true]);
    const echap = ouvrir();
    echap.racine.ecoutes.cancel(); // le navigateur ferme ensuite le dialogue
    echap.racine.close();
    assert.deepEqual(echap.recus, [true]);
    const fin = ouvrir();
    fin.ecran.fermer();
    assert.deepEqual(fin.recus, [false]);
    const parti = ouvrir();
    fermerPanneau();
    assert.deepEqual(parti.recus, [false]);
    // Et le jeu va droit au bilan : aucune photo ouverte après un « Passer »
    const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
    const corps = main.match(/async function montrerPhoto\(photo, rang\) \{([\s\S]*?)\n\}\n/)[1];
    assert.match(corps, /if \(passee\) \{[^}]*ranger\(\);\s*apresPanneau\(\);\s*return;/);
    assert.ok(corps.indexOf('if (passee)') < corps.indexOf('ouvrirPhoto('));
});
