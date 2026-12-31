/**
 * Page du portail de l'admin (#820) : assets/admin/portail.js, module de l'admin sans dépendance. Le serveur est remplacé par une
 * fonction ; ses règles : PageDuPortailTest.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { JSDOM } = require('jsdom');

const module_ = () => import(pathToFileURL(path.join(__dirname, '..', '..', '..', 'admin', 'portail.js')).href);
const tour = (ms = 5) => new Promise((r) => { setTimeout(r, ms); });

const expo = (id, libelle, plus = {}) => ({
    id, libelle, image: null, jeux: 2, parcours: [{ id: `p-${id}`, libelle: `Parcours ${id}` }], sans_borne: [], visible: true, synopsis: '', question: '', reponse: '',
    mode: 'en_ligne', couleur: null, forme: 'plat', scene_reglable: true, ...plus,
});
const PAGE = () => ({
    etat: 'etat-1', terminees: 1, mode: 'en_ligne', presence: { musee: { un: '', plusieurs: '' }, exposition: { un: '', plusieurs: '' }, interactif: { un: '', plusieurs: '' } },
    expositions: [expo('a', 'Cuisine'), expo('b', 'Peintres', { sans_borne: ['Quiz'] }), expo('c', 'Mers')],
});

async function ouvrir(repondre = null, depart = PAGE()) {
    const { window } = new JSDOM(`<!DOCTYPE html><body><div data-portail><div data-page hidden></div><section data-voir hidden></section><div data-barre hidden></div><div data-bascule hidden></div>
        <div data-message></div><dialog data-fenetre></dialog></div></body>`, { url: 'https://exemple.test/admin/portail' });
    Object.assign(window.HTMLDialogElement.prototype, { showModal() { this.open = true; }, close() { this.open = false; } });
    window.HTMLElement.prototype.scrollIntoView = () => {};
    window.matchMedia = () => ({ matches: false, addEventListener() {} });
    const apercus = [];
    window.HTMLFormElement.prototype.submit = function envoyer() { apercus.push(Object.fromEntries(new window.FormData(this))); };
    Object.assign(globalThis, { window, document: window.document });
    const racine = document.querySelector('[data-portail]');
    const A = '00000000-0000-0000-0000-00000000000a';
    racine.dataset.portail = JSON.stringify({ jeton: 'J', page: depart, adresses: { mettreEnLigne: '/m', apercu: '/a', musee: '/admin', portail: '/', scene: `/s/${A}`, parcours: `/p/${A}` } });
    const envois = [];
    let etat = 1;
    const { differences, monterPortail } = await module_();
    monterPortail(racine, { envoyer: async (adresse, { changements, ...reste }) => {
        assert.equal(adresse, '/m');
        envois.push({ ...reste, changements: JSON.parse(changements) });
        const reponse = repondre?.(envois.length, JSON.parse(changements));
        if (reponse) return reponse;
        const d = JSON.parse(changements);
        const page = { ...structuredClone(depart), etat: `etat-${++etat}` };
        page.mode = d.mode ?? page.mode;
        for (const [id, champs] of Object.entries(d.expositions ?? {})) Object.assign(page.expositions.find((e) => e.id === id), champs);
        if (d.ordre) page.expositions.sort((x, y) => d.ordre.indexOf(x.id) - d.ordre.indexOf(y.id));
        return { ok: true, page };
    } });
    const $ = (s) => document.querySelector(s);
    const cle = (c) => [...document.querySelectorAll('[data-cle]')].find((e) => e.dataset.cle === c);
    const saisir = (c, valeur) => { const e = cle(c); e.focus(); e.value = valeur; e.dispatchEvent(new window.Event('input', { bubbles: true })); };
    const cocher = (c, valeur = true) => { const e = cle(c); e.checked = valeur; e.dispatchEvent(new window.Event('change', { bubbles: true })); };
    const touche = (e, key) => e.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const bouton = (texte, dans = document) => [...dans.querySelectorAll('button')].find((b) => b.textContent === texte);
    const noms = () => [...document.querySelectorAll('.adm-ouvre strong')].map((e) => e.textContent);
    const publier = async () => { bouton('Mettre en ligne…').click(); bouton('Mettre en ligne', $('dialog')).click(); await tour(); };
    return { window, envois, apercus, $, cle, saisir, cocher, touche, bouton, noms, publier, differences };
}

test('rien ne part avant « Mettre en ligne », qui liste les changements ; Annuler remet l’ancien portail', async () => {
    const { envois, $, cle, saisir, cocher, touche, bouton, noms, publier } = await ouvrir();
    assert.equal($('[data-barre]').hidden, true);
    cle('poignee:c').focus();
    touche(cle('poignee:c'), 'ArrowUp');
    assert.deepEqual(noms(), ['Cuisine', 'Mers', 'Peintres']);
    assert.equal(document.activeElement, cle('poignee:c'), 'le clavier reste sur la poignée');
    cle('ouvre:a').click();
    saisir('a.synopsis', 'À table');
    assert.equal(document.activeElement.value, 'À table', 'la saisie n’est pas redessinée');
    cocher('a.mode:sur_place');
    assert.equal(envois.length, 0);
    assert.match($('[data-barre]').textContent, /3 changements pas encore en ligne/);
    assert.match($('[data-infos="a"]').textContent, /2 changements/);

    bouton('Mettre en ligne…').click();
    assert.deepEqual([...$('dialog').querySelectorAll('li strong')].map((e) => e.textContent), ['Ordre des expositions', 'Cuisine : présentation', 'Cuisine : où joue-t-on ?']);
    [...$('dialog').querySelectorAll('li button')].at(-1).click(); // défaire le mode
    assert.equal(cle('a.mode:en_ligne').checked, true);
    await publier();
    assert.deepEqual(envois, [{ _token: 'J', etat: 'etat-1', changements: { ordre: ['a', 'c', 'b'], expositions: { a: { synopsis: 'À table' } } } }]);
    assert.equal($('[data-barre]').hidden, true);
    assert.equal($('dialog').open, false);

    // Un changement fait depuis n'est ni envoyé, ni perdu
    saisir('a.question', 'Pourquoi ?');
    $('[data-message] button').click();
    await tour();
    assert.match($('[data-barre]').textContent, /manque la réponse/);
    assert.equal(cle('a.question').value, 'Pourquoi ?');
    saisir('a.question', '');
    assert.equal($('[data-barre]').hidden, true, 'rien d’autre à mettre en ligne');
    assert.deepEqual(envois[1], { _token: 'J', etat: 'etat-2', changements: { ordre: ['a', 'b', 'c'], expositions: { a: { synopsis: '' } } } });
});

test('une question sans réponse, ou un texte sans {n}, empêche la mise en ligne et montre le champ', async () => {
    const { envois, $, cle, saisir, bouton } = await ouvrir();
    cle('ouvre:b').click();
    saisir('b.question', 'Pourquoi ?');
    assert.match($('[data-barre]').textContent, /manque la réponse/);
    cle('ouvre:b').click();
    bouton('Mettre en ligne…').click();
    assert.notEqual($('dialog').open, true);
    assert.equal(document.activeElement, cle('b.reponse'));
    saisir('b.reponse', 'Parce que.');
    assert.equal($('[data-reglage="b.reponse"] .adm-erreur').textContent, '');
    saisir('presence.musee.un', 'Quelqu’un');
    assert.match($('[data-barre]').textContent, /\{n\}/);
    assert.equal(envois.length, 0);
});

test('conflit : les changements sont reposés sur le portail à jour, à relire', async () => {
    const neuf = { ...PAGE(), etat: 'etat-9' };
    neuf.expositions = [expo('d', 'Neuve'), expo('b', 'Peintres', { synopsis: 'Écrit ailleurs' }), expo('a', 'Cuisine')];
    const { envois, $, cle, saisir, touche, noms, publier } = await ouvrir((n) => (1 === n ? { ok: false, error: 'Le portail a changé', page: neuf } : null));
    cle('ouvre:a').click();
    saisir('a.synopsis', 'À table');
    touche(cle('poignee:a'), 'ArrowDown');
    await publier();
    assert.equal($('dialog').open, true);
    assert.match($('dialog [role=alert]').textContent, /Le portail a changé/);
    assert.deepEqual(noms(), ['Peintres', 'Cuisine', 'Neuve'], 'mon ordre ; la nouvelle à la fin');
    assert.equal(cle('a.synopsis').value, 'À table');
    cle('ouvre:b').click();
    assert.equal(cle('b.synopsis').value, 'Écrit ailleurs');
    assert.equal(envois.length, 1);
});

test('refus du serveur : le message est sous le champ, la saisie reste ; il part dès qu’on corrige', async () => {
    const { $, cle, saisir, publier } = await ouvrir(() => ({ ok: false, error: 'Trop long', erreurs: { 'a.question': 'Trop long' } }));
    cle('ouvre:a').click();
    saisir('a.question', 'Q');
    saisir('a.reponse', 'R');
    await publier();
    assert.equal($('[data-reglage="a.question"] .adm-erreur').textContent, 'Trop long');
    assert.equal(document.activeElement, cle('a.question'));
    saisir('a.question', 'Q ?');
    assert.equal($('[data-reglage="a.question"] .adm-erreur').textContent, '');
    assert.equal(cle('a.reponse').value, 'R');
});

test('panne : les changements restent', async () => {
    const { $, cle, saisir, publier } = await ouvrir(() => ({ ok: false, error: 'Le serveur ne répond pas' }));
    cle('ouvre:a').click();
    saisir('a.synopsis', 'À table');
    await publier();
    assert.match($('dialog [role=alert]').textContent, /ne répond pas/);
    assert.equal($('[data-barre]').hidden, false);
});

test('tout annuler, puis revenir ; quitter la page prévient seulement s’il reste des changements', async () => {
    const { window, $, cle, saisir, bouton } = await ouvrir();
    const quitter = () => { const e = new window.Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
    assert.equal(quitter(), false);
    cle('ouvre:a').click();
    saisir('a.synopsis', 'À table');
    assert.equal(quitter(), true);
    bouton('Tout annuler').click();
    assert.equal(cle('a.synopsis').value, '');
    assert.equal(quitter(), false);
    $('[data-message] button').click();
    assert.equal(cle('a.synopsis').value, 'À table');
});

test('couleur, scène sans image, jeux non prévus sur place', async () => {
    const depart = PAGE();
    depart.expositions[2].scene_reglable = false;
    const { $, cle, cocher, publier, envois } = await ouvrir(null, depart);
    cle('ouvre:c').click();
    assert.match($('.adm-reglages').textContent, /1 parcours : Parcours c\. Nom et dates : dans Programmation\./);
    assert.equal(cle('c.couleur:#e9c46a'), undefined);
    cle('ouvre:b').click();
    cle('b.couleur:#e9c46a').click();
    assert.equal(cle('b.couleur:#e9c46a').getAttribute('aria-pressed'), 'true');
    cocher('b.mode:sur_place');
    assert.match($('.adm-reglages .alert').textContent, /Quiz/);
    await publier();
    assert.deepEqual(envois[0].changements, { expositions: { b: { couleur: '#e9c46a', mode: 'sur_place' } } });
});

test('l’aperçu reçoit les changements, une exposition cachée le quitte ; « Voir l’actuel » n’envoie rien de changé', async () => {
    const { apercus, $, cle, cocher, bouton } = await ouvrir();
    assert.deepEqual([apercus.length, apercus[0].changements, apercus[0].vue], [1, '{}', 'accueil']);
    cle('ouvre:b').click();
    assert.equal(apercus.at(-1).devant, 'b');
    cocher('b.visible', false);
    assert.deepEqual(JSON.parse(apercus.at(-1).changements), { expositions: { b: { visible: false } } });
    assert.deepEqual([...$('select').options].map((o) => o.value), ['accueil', 'a', 'c']);
    bouton('Voir l’actuel').click();
    assert.equal(apercus.at(-1).changements, '{}');
    assert.equal($('.adm-voir-mot').hidden, false);
});

test('toucher l’aperçu ouvre le bon réglage ; un message d’ailleurs est ignoré', async () => {
    const { window, $, cle } = await ouvrir();
    const cadre = $('iframe');
    Object.defineProperty(cadre, 'contentWindow', { value: { location: { href: 'https://exemple.test/a' } } });
    cadre.dispatchEvent(new window.Event('load'));
    const toucher = (data, origin = 'https://exemple.test', source = cadre.contentWindow) => {
        const e = new window.Event('message');
        Object.assign(e, { source, origin, data: { type: 'navinum:apercu-touche', ...data } });
        window.dispatchEvent(e);
    };
    toucher({ exposition: 'c' }, 'https://ailleurs.test');
    toucher({ exposition: 'c' }, undefined, {});
    assert.equal($('.adm-choisi'), null);
    toucher({ exposition: 'c', question: true });
    assert.equal(document.activeElement, cle('c.question'));
    toucher({ presence: true });
    assert.equal(document.activeElement, cle('presence.musee.plusieurs'));
});
