/**
 * « Déjà vu » (#579), sur le bundle construit (dist/navinum-api.js) : clés vues gardées dans la mémoire du joueur, à
 * part de l'état du jeu, sans jamais bloquer.
 *
 *   npm run build:dev && npm test
 */
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const NavinumAPI = require(path.join(__dirname, '..', 'dist', 'navinum-api.js'));

const MEMOIRE = '/api/visiteur/moi/memoire/i1';
const JOUEURS = { Léa: 'v1', Tom: 'v2' };

/**
 * Navinum simulé : une mémoire par jeton, remplacée en entier par PUT et limitée à 32 Ko comme sur le serveur.
 * `panne(appel)` rend une erreur à lever, une réponse, ou rien ; `delai` : attente de chaque réponse (ms).
 */
function serveur({ memoires = {}, panne = () => null, delai = 0 } = {}) {
    const etat = { memoires, panne, delai, appels: [] };
    global.fetch = async (url, init = {}) => {
        const method = init.method || 'GET';
        const chemin = new URL(url).pathname;
        const corps = init.body ? JSON.parse(init.body) : null;
        const jeton = (init.headers?.Authorization ?? '').replace('Bearer ', '');
        if (chemin === MEMOIRE) etat.appels.push(method);
        if (etat.delai) await new Promise((r) => setTimeout(r, etat.delai));
        const reponse = (status, body) => ({
            ok: status < 300, status, headers: { get: () => 'application/json' }, json: async () => body, text: async () => JSON.stringify(body),
        });
        if (chemin === '/api/visiteur/invite') {
            const id = JOUEURS[corps.pseudo];
            return reponse(201, { visiteur: { id, pseudo: corps.pseudo, anonyme: true }, token: `nvv2.${id}` });
        }
        if (chemin !== MEMOIRE) return reponse(404, { error: 'introuvable', code: 'INTROUVABLE' });
        const erreur = etat.panne({ method, corps });
        if (erreur instanceof Error) throw erreur;
        if (erreur) return reponse(erreur.status, erreur.body);
        if (method === 'PUT') {
            const taille = JSON.stringify(corps.etat).replace(/[^\x00-\x7f]/g, '\\u0000').replace(/\//g, '\\/').length;
            if (taille > 32768) return reponse(400, { error: 'trop gros', code: 'VALIDATION' });
            etat.memoires[jeton] = corps.etat;
        }
        if (method === 'DELETE') { delete etat.memoires[jeton]; return reponse(204, ''); }
        return reponse(200, { etat: etat.memoires[jeton] ?? null, modifieeLe: null });
    };
    return etat;
}

/** Nouvelle page de l'interactif i1 ; `joueur` null : mode autonome sans joueur. */
async function page({ joueur = 'Léa' } = {}) {
    const api = new NavinumAPI({ baseURL: 'http://navinum.test', retryDelay: 1, storage: null, incidents: false, presence: false, journalTempsReel: false });
    api.configuration.manifest = { id: 'i1' };
    if (joueur) await api.auth.connecter({ pseudo: joueur });
    return api;
}

const fetchNode = global.fetch;
afterEach(() => { global.fetch = fetchNode; });

test('déjà vu : une clé marquée est vue dans la page, puis à la visite suivante du joueur', async () => {
    serveur();
    const api = await page();
    assert.equal(await api.dejaVu.vu('aide'), false);
    assert.equal(await api.dejaVu.marquer('aide'), true);
    assert.equal(await api.dejaVu.vu('aide'), true);
    assert.equal(await api.dejaVu.vu('autre'), false);

    assert.equal(await (await page()).dejaVu.vu('aide'), true, 'relue chez Navinum par une autre page');
    assert.equal(await (await page({ joueur: 'Tom' })).dejaVu.vu('aide'), false, 'un autre joueur ne l’a pas vue');
});

test('déjà vu : plusieurs questions, une seule lecture ; marquer une clé déjà gardée n’écrit rien', async () => {
    const s = serveur({ memoires: { 'nvv2.v1': { _dejaVu: ['a'] } } });
    const api = await page();
    assert.deepEqual(await Promise.all(['a', 'b', 'c'].map((cle) => api.dejaVu.vu(cle))), [true, false, false]);
    assert.equal(await api.dejaVu.marquer('a'), true);
    assert.deepEqual(s.appels, ['GET']);
});

test('déjà vu : deux écritures rapprochées sont gardées toutes les deux', async () => {
    const s = serveur({ delai: 3 });
    const api = await page();
    assert.deepEqual(await Promise.all([api.dejaVu.marquer('a'), api.dejaVu.marquer('b', 'c')]), [true, true]);
    assert.deepEqual(s.memoires['nvv2.v1'], { _dejaVu: ['a', 'b', 'c'] });
});

test('déjà vu : écriture du jeu et clé marquée en même temps, dans les deux ordres : rien n’est perdu', async () => {
    const s = serveur({ delai: 3 });
    const api = await page();
    await Promise.all([api.dejaVu.marquer('a'), api.memoire.ecrire({ niveau: 2 })]);
    assert.deepEqual(s.memoires['nvv2.v1'], { niveau: 2, _dejaVu: ['a'] });
    await Promise.all([api.memoire.ecrire({ niveau: 3 }), api.dejaVu.marquer('b')]);
    assert.deepEqual(s.memoires['nvv2.v1'], { niveau: 3, _dejaVu: ['a', 'b'] });
});

test('déjà vu : la mémoire déjà remplie par le jeu est gardée, et le jeu ne voit pas la clé réservée', async () => {
    const s = serveur({ memoires: { 'nvv2.v1': { niveau: 4, options: { son: false } } } });
    const api = await page();
    await api.dejaVu.marquer('aide');
    assert.deepEqual(s.memoires['nvv2.v1'], { niveau: 4, options: { son: false }, _dejaVu: ['aide'] });
    assert.deepEqual(await api.memoire.lire(), { niveau: 4, options: { son: false } });
    assert.deepEqual(await api.memoire.ecrire({ niveau: 5 }), { niveau: 5 }, 'rendu sans la clé réservée');
    assert.deepEqual(s.memoires['nvv2.v1'], { niveau: 5, _dejaVu: ['aide'] });
});

test('déjà vu : ecrire() sans lecture préalable garde les clés vues lors d’une autre visite', async () => {
    const s = serveur({ memoires: { 'nvv2.v1': { niveau: 1, _dejaVu: ['aide'] } } });
    const api = await page();
    await api.memoire.ecrire({ niveau: 2 });
    assert.deepEqual(s.memoires['nvv2.v1'], { niveau: 2, _dejaVu: ['aide'] });
    await api.memoire.ecrire({ niveau: 3 });
    assert.deepEqual(s.appels, ['GET', 'PUT', 'PUT'], 'lecture une seule fois');
});

test('déjà vu : tant que le jeu n’a rien écrit, memoire.lire() rend null comme au premier passage', async () => {
    serveur();
    const api = await page();
    await api.dejaVu.marquer('aide');
    assert.equal(await api.memoire.lire(), null);
});

test('memoire : l’état écrit est celui du moment de l’appel, même si le jeu modifie son objet ensuite', async () => {
    const s = serveur({ delai: 3 });
    const api = await page();
    const etat = { niveau: 1 };
    const ecriture = api.memoire.ecrire(etat);
    etat.niveau = 99;
    await ecriture;
    assert.deepEqual(s.memoires['nvv2.v1'], { niveau: 1 });
});

test('déjà vu : effacer() remet à zéro sans toucher à l’état du jeu', async () => {
    const s = serveur({ memoires: { 'nvv2.v1': { niveau: 4, _dejaVu: ['a', 'b'] } } });
    const api = await page();
    assert.equal(await api.dejaVu.vu('a'), true);
    assert.equal(await api.dejaVu.effacer(), true);
    assert.equal(await api.dejaVu.vu('a'), false);
    assert.deepEqual(s.memoires['nvv2.v1'], { niveau: 4 });
});

test('déjà vu : effacer() quand le jeu n’a rien écrit ne laisse pas de mémoire vide', async () => {
    const s = serveur({ memoires: { 'nvv2.v1': { _dejaVu: ['a'] } } });
    const api = await page();
    assert.equal(await api.dejaVu.effacer(), true);
    assert.deepEqual(s.memoires, {});
});

test('déjà vu : marquer, effacer, marquer sans attendre : seule la dernière clé reste', async () => {
    const s = serveur({ memoires: { 'nvv2.v1': { niveau: 1, _dejaVu: ['ancien'] } }, delai: 3 });
    const api = await page();
    await Promise.all([api.dejaVu.marquer('a'), api.dejaVu.effacer(), api.dejaVu.marquer('b')]);
    assert.deepEqual(s.memoires['nvv2.v1'], { niveau: 1, _dejaVu: ['b'] });
    assert.deepEqual([await api.dejaVu.vu('ancien'), await api.dejaVu.vu('a'), await api.dejaVu.vu('b')], [false, false, true]);
});

test('déjà vu : effacer() pendant l’écriture d’une clé : elle ne revient pas', async () => {
    const s = serveur();
    const api = await page();
    let remise = null;
    s.panne = ({ method }) => { if (method === 'PUT' && !remise) remise = api.dejaVu.effacer(); return null; };
    await api.dejaVu.marquer('a');
    assert.equal(await remise, true);
    assert.equal(await api.dejaVu.vu('a'), false);
    assert.deepEqual(s.memoires, {});
});

test('memoire : effacer() oublie aussi les clés vues ; une clé marquée ensuite est gardée', async () => {
    const s = serveur({ memoires: { 'nvv2.v1': { niveau: 4, _dejaVu: ['a'] } }, delai: 3 });
    const api = await page();
    await api.memoire.lire();
    await Promise.all([api.memoire.effacer(), api.dejaVu.marquer('b')]);
    assert.deepEqual(s.memoires['nvv2.v1'], { _dejaVu: ['b'] });
    assert.equal(await api.dejaVu.vu('a'), false);
});

test('déjà vu : invité retenu tant que dure sa session ; le joueur suivant sur la même page repart de zéro', async () => {
    const s = serveur();
    const api = await page(); // Léa, invitée
    assert.equal(api.auth.joueur().anonyme, true);
    await api.dejaVu.marquer('aide');
    assert.deepEqual(s.memoires['nvv2.v1'], { _dejaVu: ['aide'] }, 'gardé avec le jeton de l’invitée');
    await api.auth.connecter({ pseudo: 'Tom' });
    assert.equal(await api.dejaVu.vu('aide'), false);
});

test('déjà vu : mode autonome sans joueur, retenu le temps de la page et sans aucun appel', async () => {
    const s = serveur();
    const api = await page({ joueur: null });
    assert.equal(await api.dejaVu.vu('aide'), false);
    assert.equal(await api.dejaVu.marquer('aide'), false, 'pas gardé par Navinum');
    assert.equal(await api.dejaVu.vu('aide'), true);
    assert.equal(await api.dejaVu.effacer(), false);
    assert.equal(await api.dejaVu.vu('aide'), false);
    assert.deepEqual(s.appels, []);
});

test('déjà vu : réseau en erreur, rien ne rejette ; la clé part avec l’écriture suivante', async () => {
    const s = serveur({ memoires: { 'nvv2.v1': { niveau: 2, _dejaVu: ['ancien'] } } });
    const api = await page();
    s.panne = () => new TypeError('Failed to fetch');
    assert.equal(await api.dejaVu.vu('ancien'), false, 'l’écran se montre');
    const appels = s.appels.length;
    assert.equal(await api.dejaVu.vu('autre'), false);
    assert.equal(s.appels.length, appels, 'l’écran suivant ne relance pas la lecture');
    assert.equal(await api.dejaVu.marquer('a'), false);
    assert.equal(await api.dejaVu.vu('a'), true, 'vu dans la page');
    await assert.rejects(api.memoire.ecrire({ niveau: 3 }), (e) => e instanceof NavinumAPI.NetworkError);

    s.panne = () => null;
    assert.equal(await api.dejaVu.marquer('b'), true);
    assert.deepEqual(s.memoires['nvv2.v1'], { niveau: 2, _dejaVu: ['ancien', 'a', 'b'] });
});

test('déjà vu : remise à zéro sans réseau, faite dans la page puis à l’écriture suivante du jeu', async () => {
    const s = serveur({ memoires: { 'nvv2.v1': { niveau: 2, _dejaVu: ['a'] } } });
    const api = await page();
    s.panne = () => new TypeError('Failed to fetch');
    assert.equal(await api.dejaVu.effacer(), false);
    s.panne = () => null;
    await api.memoire.lire();
    assert.equal(await api.dejaVu.vu('a'), false, 'une relecture ne la fait pas revenir');
    await api.memoire.ecrire({ niveau: 3 });
    assert.deepEqual(s.memoires['nvv2.v1'], { niveau: 3 });
});

test('déjà vu : erreur du serveur à la lecture, ecrire() du jeu passe quand même', async () => {
    const s = serveur({ panne: ({ method }) => (method === 'GET' ? { status: 500, body: { error: 'panne' } } : null) });
    const api = await page();
    assert.equal(await api.dejaVu.vu('a'), false);
    assert.deepEqual(await api.memoire.ecrire({ niveau: 3 }), { niveau: 3 });
    assert.deepEqual(s.memoires['nvv2.v1'], { niveau: 3 });
});

test('déjà vu : Navinum trop lent, l’écran se montre au bout de 2 s ; la réponse tardive sert ensuite', async (t) => {
    let repondre;
    const s = serveur({ memoires: { 'nvv2.v1': { _dejaVu: ['a'] } } });
    const api = await page();
    const normal = global.fetch;
    global.fetch = async (...args) => { await new Promise((r) => { repondre = r; }); return normal(...args); };
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const question = api.dejaVu.vu('a');
    await new Promise((r) => setImmediate(r));
    t.mock.timers.tick(2000);
    assert.equal(await question, false);
    repondre();
    await api.memoire.file;
    assert.equal(await api.dejaVu.vu('a'), true);
    assert.deepEqual(s.appels, ['GET']);
});

test('déjà vu : mémoire pleine, l’état du jeu passe avant', async () => {
    const plein = { texte: 'x'.repeat(32752) }; // 32 765 octets
    const s = serveur({ memoires: { 'nvv2.v1': plein } });
    const api = await page();
    assert.equal(await api.dejaVu.marquer('aide'), false);
    assert.equal(await api.dejaVu.vu('aide'), true, 'vu dans la page');
    assert.deepEqual(s.memoires['nvv2.v1'], plein);

    await api.memoire.ecrire({ niveau: 1 });
    assert.deepEqual(s.memoires['nvv2.v1'], { niveau: 1, _dejaVu: ['aide'] }, 'gardée dès qu’il y a la place');
    await api.memoire.ecrire({ texte: 'é/'.repeat(4094) }); // 8 octets par « é/ » pour le serveur
    assert.deepEqual(s.memoires['nvv2.v1'], { texte: 'é/'.repeat(4094) }, 'l’écriture du jeu réussit');
    await assert.rejects(api.memoire.ecrire({ texte: 'x'.repeat(32768) }), (e) => e.code === 'VALIDATION');
});

test('déjà vu : au-delà de 1 Ko, les clés les plus anciennes sont oubliées', async () => {
    const s = serveur();
    const api = await page();
    const cles = Array.from({ length: 60 }, (_, i) => `conseil:lieu-numero-${String(i).padStart(3, '0')}`);
    for (const cle of cles) await api.dejaVu.marquer(cle);
    const gardees = s.memoires['nvv2.v1']._dejaVu;
    assert.ok(JSON.stringify(gardees).length <= 1024);
    assert.ok(gardees.length > 30);
    assert.deepEqual(gardees, cles.slice(-gardees.length));
    assert.equal(await api.dejaVu.vu(cles[0]), true, 'toujours vue dans la page');
});

test('déjà vu : clé invalide ou valeur inattendue chez Navinum : ni erreur ni perte', async (t) => {
    t.mock.method(console, 'warn', () => {});
    const s = serveur({ memoires: { 'nvv2.v1': { niveau: 1, _dejaVu: 'abîmé' } } });
    const api = await page();
    assert.equal(await api.dejaVu.vu('a'), false);
    assert.equal(await api.dejaVu.marquer(''), false);
    assert.equal(await api.dejaVu.marquer(undefined, 'a'), true);
    assert.equal(console.warn.mock.callCount(), 2);
    assert.deepEqual(s.memoires['nvv2.v1'], { niveau: 1, _dejaVu: ['a'] });
});

test('déjà vu (#677) : vues sans joueur, les clés passent au joueur qui arrive dans la page, pas au suivant', async () => {
    const navinum = serveur({ memoires: { 'nvv2.v1': { niveau: 2, _dejaVu: ['b'] } } });
    const api = await page({ joueur: null });
    await api.dejaVu.marquer('a');
    await api.auth.connecter({ pseudo: 'Léa' });
    assert.equal(await api.dejaVu.vu('a'), true);
    await api.memoire.ecrire({ niveau: 3 });
    assert.deepEqual(navinum.memoires['nvv2.v1'], { niveau: 3, _dejaVu: ['b', 'a'] });
    await api.auth.connecter({ pseudo: 'Tom' });
    assert.equal(await api.dejaVu.vu('a'), false);
});
