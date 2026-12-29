/**
 * Textes mis en forme (#578, `api.texte`) : mêmes entrées hostiles que le serveur
 * (tests/Fixtures/textes-mis-en-forme.json, voir aussi tests/Unit/Service/TexteMisEnFormeTest.php), lues par un vrai
 * analyseur HTML (jsdom).
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const NavinumAPI = require(path.join(__dirname, '..', 'dist', 'navinum-api.js'));
const cas = require(path.join(__dirname, '..', '..', '..', '..', 'tests', 'Fixtures', 'textes-mis-en-forme.json'));

const ID = '0193aaaa-bbbb-7ccc-8ddd-eeeeffff0001';
const ADRESSE = 'https://navinum.exemple.org/medias/port.webp';

function page() {
    const { window } = new JSDOM('<!DOCTYPE html><body><div id="bulle">ancien</div></body>', { runScripts: 'dangerously' });
    window.alert = () => { throw new Error('script exécuté'); };
    return { window, document: window.document, bulle: window.document.getElementById('bulle') };
}

function api(medias = { [ID]: ADRESSE }) {
    const a = new NavinumAPI({ baseURL: 'http://test', storage: null });
    a.configuration.medias = medias;
    return a;
}

for (const { nom, entree, attendu } of cas) {
    test(`texte mis en forme : ${nom}`, () => {
        const { bulle, document } = page();
        assert.equal(api().texte.afficher(bulle, entree), bulle);
        // À l'affichage, l'identifiant de l'image devient son adresse ; le reste est ce que garde le serveur
        // Relu par le même DOM : « < » dans un attribut s'écrit « < » ou « &lt; » selon la version de jsdom ou du navigateur
        const modele = document.createElement('div');
        modele.innerHTML = attendu.replaceAll(`data-media="${ID}"`, `src="${ADRESSE}"`);
        assert.equal(bulle.innerHTML, modele.innerHTML);
        assert.equal(document.querySelectorAll('script, svg, iframe, a, style').length, 0);
        for (const e of bulle.querySelectorAll('*')) {
            for (const { name } of e.attributes) assert.ok(e.localName === 'img' && ['src', 'alt'].includes(name), name);
        }
    });
}

test('mots variables : texte brut, une seule passe, seulement ceux donnés', () => {
    const { bulle } = page();
    const variables = {
        personnage: '<img src=x onerror=alert(1)><strong>Alice</strong>', objet: '{personnage}', nombre: 3, mauvais: { toString: () => 'x' },
    };
    api().texte.afficher(bulle, '<p>{personnage} : {objet}, {nombre}, {inconnu}, {mauvais}, {constructor}</p>', { variables });
    assert.equal(bulle.querySelectorAll('img, strong').length, 0);
    assert.equal(bulle.textContent, '<img src=x onerror=alert(1)><strong>Alice</strong> : {personnage}, 3, {inconnu}, {mauvais}, {constructor}');

    api().texte.afficher(bulle, `<img data-media="${ID}" alt="Portrait de {personnage}">`, { variables: { personnage: '" onerror="alert(1)' } });
    const img = bulle.querySelector('img');
    assert.equal(img.getAttribute('alt'), 'Portrait de " onerror="alert(1)');
    assert.deepEqual([...img.attributes].map((a) => a.name), ['src', 'alt']);
});

test('images : adresse donnée par Navinum seulement, inconnue ou douteuse non affichée', () => {
    const texte = `a<img data-media="${ID}" alt="Le port" src="https://ailleurs.exemple.org/x.png">`;
    const rendu = (a, options) => { const { bulle } = page(); return a.texte.afficher(bulle, texte, options).innerHTML; };
    assert.equal(rendu(api({})), 'a');
    for (const adresse of ['javascript:alert(1)', 'data:image/svg+xml,<svg/>', '//ailleurs.exemple.org/x.png', '/\\ailleurs.exemple.org/x.png', '', 3, null]) {
        assert.equal(rendu(api({ [ID]: adresse })), 'a', String(adresse));
    }
    assert.equal(rendu(api({}), { medias: { [ID]: '/medias/apercu.webp' } }), 'a<img src="/medias/apercu.webp" alt="Le port">');
});

test('valeur absente ou d’un autre type : fragment vide ; imbrication démesurée : pas d’erreur', () => {
    const { document } = page();
    for (const v of [undefined, null, 3, {}, ['<p>a</p>'], '']) {
        assert.equal(api().texte.rendre(v, { document }).childNodes.length, 0);
    }
    assert.ok(api().texte.rendre('<ul><li>'.repeat(1000) + 'x', { document }).querySelectorAll('*').length <= 100);
});

test('adresses des images : lancement, mode autonome, puis mise à jour à chaud', async () => {
    const reponse = (body) => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => body, text: async () => JSON.stringify(body) });
    const ancien = globalThis.fetch;
    let envoyer;
    globalThis.fetch = async (url) => {
        const chemin = String(url);
        if (chemin.includes('navinum.json')) return reponse({ id: ID, libelle: 'Jeu', configSchema: { type: 'object', properties: {} } });
        if (chemin.endsWith('/configuration')) return reponse({ interactif: { id: ID, libelle: 'Jeu' }, config: { a: 1 }, medias: { [ID]: '/medias/autonome.webp' } });
        if (chemin.includes('/api/launch/')) {
            return reponse({ interactif: { id: ID, libelle: 'Jeu' }, config: { a: 2 }, medias: { [ID]: '/medias/lance.webp' },
                mercure: { hub: 'http://test/hub', jeton: 'j', topics: { config: '/t' } } });
        }
        if (chemin.includes('/hub')) {
            const flux = new ReadableStream({ start(c) { envoyer = (d) => c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(d)}\n\n`)); } });
            return new Response(flux, { status: 200, headers: { 'content-type': 'text/event-stream' } });
        }
        return reponse({});
    };
    try {
        const autonome = new NavinumAPI({ baseURL: 'http://test', storage: null, presence: false });
        const charge = await autonome.configuration.charger({ manifeste: 'http://test/navinum.json', jeton: null });
        assert.equal(autonome.texte.medias[ID], '/medias/autonome.webp');
        assert.ok(!('medias' in charge), 'le jeu passe par api.texte');

        const lance = new NavinumAPI({ baseURL: 'http://test', storage: null, presence: false });
        const { ctx } = await lance.configuration.charger({ manifeste: 'http://test/navinum.json', jeton: 'abc' });
        assert.equal(lance.texte.medias[ID], '/medias/lance.webp');
        const recue = await new Promise((resolve) => {
            const stop = ctx.onConfigChange((config) => { resolve({ config, adresse: lance.texte.medias[ID] }); stop(); });
            const attendre = setInterval(() => {
                if (!envoyer) return;
                clearInterval(attendre);
                envoyer({ id: '1', type: 'config', version: 1, donnees: { config: { a: 3 }, medias: { [ID]: '/medias/chaud.webp' } } });
            }, 5);
        });
        assert.deepEqual(recue, { config: { a: 3 }, adresse: '/medias/chaud.webp' }, 'adresses à jour avant l’appel du jeu');
    } finally {
        globalThis.fetch = ancien;
    }
});
