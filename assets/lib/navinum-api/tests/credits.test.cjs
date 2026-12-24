/**
 * Lien « Crédits » du panneau du profil (#614) : adresse, borne partagée, rendu. Exécuté sur le bundle construit ;
 * DOM simulé, aucun appel réseau utile.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const NavinumAPI = require(path.join(__dirname, '..', 'dist', 'navinum-api.js'));

const JEU = '01a1ff1a-e2c7-7a84-a105-14bce90f8e06';

/** Coins affichés dans une page vide. `contexte` : celui du lancement (`?nv=`), null en mode autonome. */
function coins(contexte, manifeste = null) {
    const doc = new JSDOM('<!doctype html><body></body>').window.document;
    const api = new NavinumAPI({ baseURL: 'http://navinum.test/', fetch: async () => new Response('{}', { status: 404 }) });
    api.contexte = contexte;
    api.configuration.manifest = manifeste;
    const bandeau = new NavinumAPI.Bandeau(api);
    bandeau.afficher({ document: doc });
    return { bandeau, lien: doc.querySelector('.nv-profil__credits') };
}

test('crédits : le panneau du profil mène à la section du jeu sur la page du portail, dans un nouvel onglet', () => {
    const { bandeau, lien } = coins({ interactif: { id: JEU.toUpperCase() }, config: {} });
    assert.equal(lien.textContent, 'Crédits');
    assert.equal(lien.href, `http://navinum.test/credits#interactif-${JEU}`);
    assert.equal(lien.hidden, false, 'visible même sans joueur identifié');
    assert.deepEqual([lien.target, lien.rel], ['_blank', 'noopener'], 'la partie reste ouverte');
    bandeau.masquer();
});

test('crédits : jeu ouvert sans lancement, puis jeu inconnu', () => {
    assert.equal(coins(null, { id: JEU }).lien.href, `http://navinum.test/credits#interactif-${JEU}`, 'id du manifeste');
    assert.equal(coins(null).lien.href, 'http://navinum.test/credits');
    assert.equal(coins({ interactif: { id: '"><script>' }, config: {} }).lien.href, 'http://navinum.test/credits', 'id invalide ignoré');
});

test('crédits : pas de lien sur une borne partagée, l’adresse reste disponible pour le jeu', () => {
    const { bandeau, lien } = coins({ interactif: { id: JEU }, config: { modeBorne: true } });
    assert.equal(lien.hidden, true);
    assert.equal(lien.hasAttribute('href'), false);
    assert.equal(bandeau.urlCredits(), `http://navinum.test/credits#interactif-${JEU}`);
});
