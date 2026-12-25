/**
 * Lancement qui ne vaut plus (jeton inconnu ou expiré), sur le bundle construit : une sortie vers le portail, dans tous les jeux.
 *
 *   npm run build:dev && npm test
 */
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const NavinumAPI = require(path.join(__dirname, '..', 'dist', 'navinum-api.js'));

const EXPO = '01a2ac37-b7f7-70f3-ab2c-b794cfcd1778';
const fetchNode = global.fetch;
afterEach(() => { global.fetch = fetchNode; });

function page() {
    const { window } = new JSDOM('<p>Jeu</p>', { url: 'https://jeux.navinum.test/interactifs/quiz/?nv=abc' });
    window.matchMedia = () => ({ matches: false });
    return window;
}

/** Ouvre le jeu dans `window` ; `reponse` : celle de `GET /api/launch/abc`. */
async function ouvrir(window, { status = 200, body }) {
    global.fetch = async () => ({ ok: status < 300, status, headers: { get: () => 'application/json' }, json: async () => body, text: async () => '' });
    const api = new NavinumAPI({ baseURL: 'https://navinum.test', incidents: false, journalTempsReel: false, retryAttempts: 0, retryDelay: 1, fenetre: window });
    const pages = [];
    api.bandeau.naviguer = (url) => pages.push(url);
    const erreur = await api.launch('abc').then(() => null, (e) => e);
    return { erreur, pages, fenetre: window.document.querySelector('.nv-presence') };
}
const refus = (status, code) => ({ status, body: { error: 'Refusé', code } });
const lancement = { body: { interactif: { id: 'i1' }, config: {}, exposition: { id: EXPO, libelle: 'Cuisine' }, poste: null, mercure: null } };

test('jeton inconnu, expiré ou mal recopié : « Retour à l’accueil », et le jeu reçoit toujours l’erreur', async () => {
    for (const reponse of [refus(404, 'LIEN_INVALIDE'), refus(410, 'LIEN_EXPIRE'), { status: 404, body: { detail: 'No route found' } }]) {
        const e = await ouvrir(page(), reponse);
        assert.ok(e.erreur);
        assert.match(e.fenetre.textContent, /Ce jeu doit être relancé.*Retour à l’accueil$/);
        e.fenetre.querySelector('button').click();
        assert.deepEqual(e.pages, ['https://navinum.test/']);
    }
});

test('jeu déjà lancé dans cet onglet : retour à la page de son exposition', async () => {
    const window = page();
    assert.equal((await ouvrir(window, lancement)).fenetre, null);
    const e = await ouvrir(window, refus(404, 'LIEN_INVALIDE'));
    e.fenetre.querySelector('button').click();
    assert.deepEqual(e.pages, [`https://navinum.test/expositions/${EXPO}`]);
});

test('page retenue d’un autre site : ignorée', async () => {
    const window = page();
    window.sessionStorage.setItem('navinum.relance:/interactifs/quiz/', 'https://navinum.test.ailleurs.test/');
    const e = await ouvrir(window, refus(410, 'LIEN_EXPIRE'));
    e.fenetre.querySelector('button').click();
    assert.deepEqual(e.pages, ['https://navinum.test/']);
});

test('serveur en panne : rien par-dessus le jeu, qui peut réessayer', async () => {
    const e = await ouvrir(page(), refus(503, 'SERVEUR'));
    assert.ok(e.erreur);
    assert.equal(e.fenetre, null);
});
