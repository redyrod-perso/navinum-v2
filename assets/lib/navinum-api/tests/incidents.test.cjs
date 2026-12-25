/**
 * Remontée des incidents (#546), sur le bundle construit (dist/navinum-api.js) : erreurs de la librairie (API, temps
 * réel) et incidents signalés par un jeu, groupés, bornés et envoyés à `POST /api/incidents` avec le jeton du joueur.
 *
 *   npm run build:dev && npm test
 */
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const NavinumAPI = require(path.join(__dirname, '..', 'dist', 'navinum-api.js'));
const { version } = require(path.join(__dirname, '..', 'package.json'));

/** fetch simulé : routes "METHODE chemin" → { status, body } ou fonction(requête). */
function fakeFetch(routes) {
    const calls = [];
    const fn = async (url, init = {}) => {
        const u = new URL(url);
        const method = init.method || 'GET';
        const call = { method, path: decodeURIComponent(u.pathname), headers: init.headers || {}, keepalive: Boolean(init.keepalive), body: typeof init.body === 'string' ? JSON.parse(init.body) : null };
        calls.push(call);
        let route = routes[`${method} ${call.path}`];
        if (typeof route === 'function') route = await route(call);
        if (!route) route = { status: 404, body: { error: 'introuvable', code: 'INTROUVABLE' } };
        if (route.throw) throw route.throw;
        return {
            ok: route.status >= 200 && route.status < 300,
            status: route.status,
            headers: { get: (h) => (h.toLowerCase() === 'content-type' ? 'application/json' : null) },
            json: async () => route.body,
            text: async () => JSON.stringify(route.body),
        };
    };
    fn.calls = calls;
    return fn;
}

function memoryStorage() {
    const data = {};
    return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
}

/** API de test ; `serveur` reçoit les lots envoyés à /api/incidents (réponse 202 par défaut). */
function creer({ reponse = { status: 202, body: { recus: 1 } }, routes = {}, joueur = 'Léa', ...options } = {}) {
    const lots = [];
    global.fetch = fakeFetch({
        'POST /api/incidents': (call) => { lots.push(call); return typeof reponse === 'function' ? reponse(call) : reponse; },
        ...routes,
    });
    const api = new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: memoryStorage(), ...options });
    if (joueur) api.auth.joueurCourant = { id: `v-${joueur}`, pseudo: joueur, anonyme: true, token: `nvv2.${joueur}`, expiresAt: new Date(Date.now() + 3600e3).toISOString() };
    return { api, lots };
}

const echoue = (promesse) => promesse.then(() => assert.fail('erreur attendue'), () => {});

afterEach(() => { delete global.window; });

test('incidents (#546) : erreurs de l’API groupées, envoyées avec le jeton du joueur, la connexion et le contexte', async () => {
    const { api, lots } = creer({ routes: { 'GET /api/expositions': { status: 500, body: { error: 'Panne', code: 'SERVEUR' } } } });
    const vus = [];
    api.onError((info) => vus.push(info.code));
    await echoue(api.client.get('/api/expositions?page=2'));
    await echoue(api.client.get('/api/expositions'));
    assert.deepEqual(vus, ['SERVEUR', 'SERVEUR'], 'api.onError inchangé');
    assert.equal(api.incidents.enAttente, 1, 'même incident : un seul groupe');

    await api.incidents.envoyer();
    assert.equal(lots.length, 1);
    const [lot] = lots;
    assert.equal(lot.headers.Authorization, 'Bearer nvv2.Léa');
    assert.equal(lot.headers['X-Navinum-Connexion'], api.tempsReel.journal.connexion, 'relié au journal temps réel');
    assert.equal(lot.body.incidents.length, 1);
    const [incident] = lot.body.incidents;
    assert.deepEqual({ ...incident, premiere: 0, derniere: 0 }, {
        module: 'api', code: 'SERVEUR', nombre: 2, premiere: 0, derniere: 0, message: 'Panne', statut: 500,
        requete: { methode: 'GET', chemin: '/api/expositions' },
    }, 'chemin sans paramètres de requête');
    assert.ok(incident.derniere >= incident.premiere);
    assert.equal(lot.body.contexte.versionLibrairie, version);
    assert.equal(NavinumAPI.VERSION, version);
    assert.deepEqual(Object.keys(lot.body.contexte.appareil), ['type', 'systeme', 'navigateur']);
    assert.equal(lot.body.perdus, undefined);
    assert.equal(api.incidents.enAttente, 0);
    await api.incidents.envoyer();
    assert.equal(lots.length, 1, 'rien de plus à envoyer');
});

test('incidents (#546) : interactif et version du manifeste dans le contexte ; incident signalé par le jeu', async () => {
    const { api, lots } = creer();
    api.configuration.manifest = { id: '01a1ff1a-e2c7-7a84-a105-14bce90f8e06', version: '1.6.2' };
    assert.equal(api.incidents.signaler(new Error('Tuile 12 absente'), { module: 'carte', code: 'CARTE_INDISPONIBLE' }), true);
    assert.equal(api.incidents.signaler('texte seul', { module: 'Pas Valable', code: 'pas-valable' }), true);
    assert.equal(api.incidents.signaler({ code: 'SCORE_REFUSE', message: 'refusé' }), true);
    const erreurApi = new NavinumAPI.NavinumAPIError('Partie pleine', 409);
    erreurApi.code = 'GROUPE_COMPLET';
    assert.equal(api.incidents.signaler(erreurApi), true, 'code du catalogue pour une erreur de la librairie');
    await api.incidents.envoyer();
    const { incidents, contexte } = lots[0].body;
    assert.equal(contexte.interactif, '01a1ff1a-e2c7-7a84-a105-14bce90f8e06');
    assert.equal(contexte.versionInteractif, '1.6.2');
    assert.deepEqual(incidents.map((i) => [i.module, i.code, i.message, i.statut ?? null]), [
        ['carte', 'CARTE_INDISPONIBLE', 'Tuile 12 absente', null],
        ['interactif', 'INCONNU', 'texte seul', null],
        ['interactif', 'SCORE_REFUSE', 'refusé', null],
        ['interactif', 'GROUPE_COMPLET', 'Partie pleine', 409],
    ]);
});

test('incidents (#546) : rien gardé ni envoyé si désactivé (option incidents: false)', async () => {
    const { api, lots } = creer({ incidents: false, routes: { 'GET /api/expositions': { status: 500, body: {} } } });
    await echoue(api.client.get('/api/expositions'));
    assert.equal(api.incidents.actif, false);
    assert.equal(api.incidents.signaler(new Error('x')), false);
    assert.equal(api.incidents.enAttente, 0);
    await api.incidents.envoyer();
    assert.equal(lots.length, 0);
});

test('badges (#5) : refus décrits par le catalogue, jamais remontés comme incidents', async () => {
    for (const code of ['BADGE_DEJA_ENREGISTRE', 'BADGE_DEJA_UTILISE', 'BADGE_DESACTIVE', 'BADGE_RESERVE', 'BADGE_INCONNU', 'BADGE_A_REPASSER']) {
        const { api } = creer({ routes: { 'POST /api/visiteur/moi/badge': { status: 409, body: { error: 'Refusé', code } } } });
        const erreur = await api.client.post('/api/visiteur/moi/badge', {}).catch((e) => e);
        assert.equal(NavinumAPI.erreurs.decrire(erreur).code, code);
        assert.equal(api.incidents.enAttente, 0, code);
    }
});

test('incidents (#546) : refus attendus d’une saisie ignorés ; ignorer() en ajoute', async () => {
    const { api } = creer({ routes: {
        'POST /api/session/G/join': { status: 409, body: { error: 'Nom déjà pris', code: 'NOM_DEJA_PRIS' } },
        'POST /api/session/G/start': { status: 409, body: { error: 'En cours', code: 'PARTIE_EN_COURS' } },
    } });
    await echoue(api.client.post('/api/session/G/join', {}));
    assert.equal(api.incidents.enAttente, 0, 'NOM_DEJA_PRIS ignoré par défaut');
    await echoue(api.client.post('/api/session/G/start', {}));
    assert.equal(api.incidents.enAttente, 1);
    api.incidents.ignorer('PARTIE_EN_COURS');
    await echoue(api.client.post('/api/session/G/start', {}));
    assert.equal(api.incidents.groupes.values().next().value.nombre, 1, 'plus compté une fois ignoré');
});

test('incidents (#546) : sans joueur identifié, les incidents attendent ; envoyés une fois le joueur connu', async () => {
    const { api, lots } = creer({ joueur: null });
    api.incidents.signaler(new Error('avant connexion'));
    await api.incidents.envoyer();
    assert.equal(lots.length, 0, 'route fermée aux non-joueurs : rien n’est tenté');
    assert.equal(api.incidents.enAttente, 1);
    api.auth.joueurCourant = { id: 'v-Tom', pseudo: 'Tom', token: 'nvv2.Tom' };
    await api.incidents.envoyer();
    assert.equal(lots.length, 1);
    assert.equal(lots[0].headers.Authorization, 'Bearer nvv2.Tom');
});

test('incidents (#546) : bornés (30 différents en attente, 20 par lot, perdus comptés, 40 envois par page)', async () => {
    const { api, lots } = creer();
    for (let i = 0; i < 35; i++) api.incidents.signaler(`incident ${i}`, { code: `CODE_${i}` });
    api.incidents.signaler('incident 0', { code: 'CODE_0' });
    assert.equal(api.incidents.enAttente, 30);
    await api.incidents.envoyer();
    assert.equal(lots[0].body.incidents.length, 20);
    assert.equal(lots[0].body.perdus, 5);
    assert.equal(lots[0].body.incidents[0].nombre, 2, 'regroupé');
    assert.equal(api.incidents.enAttente, 10, 'la suite part au prochain envoi');
    await api.incidents.envoyer();
    assert.equal(lots[1].body.incidents.length, 10);
    assert.equal(lots[1].body.perdus, undefined);

    api.incidents.envois = 40;
    api.incidents.signaler('encore');
    await api.incidents.envoyer();
    assert.equal(lots.length, 2, 'plus aucun envoi au-delà de 40 par page');
});

test('incidents (#546) : pas de boucle — un envoi refusé ne crée aucun incident ; gardé si réessayable, abandonné sinon', async () => {
    let reponse = { status: 500, body: { error: 'Panne', code: 'SERVEUR' } };
    const { api, lots } = creer({ reponse: () => reponse });
    const vus = [];
    api.onError((info) => vus.push(info.code));
    api.incidents.signaler('premier', { code: 'A_B' });
    await api.incidents.envoyer();
    assert.equal(lots.length, 1, 'une seule requête, sans nouvelle tentative');
    assert.deepEqual(vus, [], 'ni api.onError');
    assert.equal(api.incidents.enAttente, 1, 'panne : lot gardé pour le prochain envoi');
    assert.equal(api.incidents.groupes.values().next().value.nombre, 1, 'aucun incident ajouté par l’envoi raté');

    reponse = { status: 400, body: { error: 'Lot invalide', code: 'VALIDATION' } };
    await api.incidents.envoyer();
    assert.equal(api.incidents.enAttente, 0, 'lot refusé : abandonné');

    reponse = { status: 429, body: { error: 'Trop', code: 'TROP_DE_REQUETES' } };
    api.incidents.signaler('troisième', { code: 'A_B' });
    await api.incidents.envoyer();
    assert.equal(api.incidents.enAttente, 1, 'débit : gardé');
    await api.incidents.envoyer();
    assert.equal(lots.length, 3, 'pause après un refus de débit');
    api.incidents.pauseJusque = 0;
    reponse = { status: 202, body: { recus: 1 } };
    await api.incidents.envoyer();
    assert.equal(lots.length, 4);
    assert.equal(api.incidents.enAttente, 0);
});

test('incidents (#546) : message court, sans e-mail ni jeton ; appareil approximatif', () => {
    const { messageCourt, appareil } = NavinumAPI.Incidents.outils;
    assert.equal(messageCourt('Compte lea@exemple.fr refusé, jeton nvv2.abc.def, eyJhbGc.eyJzdWIi.sig, n° 0612345678'),
        'Compte [e-mail] refusé, jeton [jeton], [jeton], n° [nombre]');
    assert.equal(messageCourt('x'.repeat(300)).length, 200);
    assert.equal(messageCourt(null), '');
    assert.deepEqual(appareil({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1' }),
        { type: 'telephone', systeme: 'ios', navigateur: 'safari' });
    assert.deepEqual(appareil({ userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-X200) AppleWebKit/537.36 Chrome/131.0 Safari/537.36' }),
        { type: 'tablette', systeme: 'android', navigateur: 'chrome' });
    assert.deepEqual(appareil({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36' }),
        { type: 'telephone', systeme: 'android', navigateur: 'chrome' });
    assert.deepEqual(appareil({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0' }),
        { type: 'ordinateur', systeme: 'windows', navigateur: 'firefox' });
    assert.deepEqual(appareil(null), { type: 'inconnu', systeme: 'autre', navigateur: 'autre' });
});

test('incidents (#546) : erreur de connexion au hub temps réel remontée (module temps-reel), onError du jeu toujours appelé', async () => {
    const { api, lots } = creer();
    const erreurs = [];
    const stop = api.tempsReel.suivre({ hub: 'http://navinum.test/.well-known/mercure', jeton: 'j', topics: { partie: '/navinum/parties/x' } }, {
        fetch: async () => ({ ok: false, status: 403, body: null }),
        onError: (e) => erreurs.push(e.status),
    });
    await new Promise((r) => setTimeout(r, 10));
    stop();
    assert.deepEqual(erreurs, [403]);
    await api.incidents.envoyer();
    assert.deepEqual(lots[0].body.incidents.map((i) => [i.module, i.code, i.statut]), [['temps-reel', 'NON_AUTORISE', 403]]);
});

test('incidents (#546) : page quittée, envoi immédiat en keepalive', async () => {
    const ecouteurs = {};
    global.window = { addEventListener: (t, f) => { (ecouteurs[t] = ecouteurs[t] || []).push(f); }, removeEventListener: () => {} };
    const { api, lots } = creer();
    api.incidents.signaler('avant de partir');
    assert.equal(ecouteurs.pagehide.length, 1);
    api.incidents.signaler('encore');
    assert.equal(ecouteurs.pagehide.length, 1, 'écoutée une seule fois');
    ecouteurs.pagehide[0]();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(lots.length, 1);
    assert.equal(lots[0].keepalive, true);
});

test('incidents (#628) : débit autorisé dépassé ignoré ; blocage pour trop de tentatives et autres refus remontés', async () => {
    const { api } = creer({ routes: {
        'POST /api/session/G/signal': { status: 429, body: { error: 'Signaux trop rapprochés', code: 'TROP_DE_REQUETES' } },
        'POST /api/visiteur/connexion': { status: 429, body: { error: 'Trop de tentatives', code: 'TROP_DE_TENTATIVES' } },
    } });
    await echoue(api.client.post('/api/session/G/signal', {}));
    assert.equal(api.incidents.enAttente, 0);
    await echoue(api.client.post('/api/visiteur/connexion', {}));
    assert.deepEqual([...api.incidents.groupes.values()].map((i) => i.code), ['TROP_DE_TENTATIVES']);
});

test('incidents (#628) : page quittée pendant une requête ou une connexion au hub → rien ; vraie coupure → remontée', async () => {
    const ecouteurs = {};
    global.window = { addEventListener: (t, f) => { (ecouteurs[t] = ecouteurs[t] || []).push(f); }, removeEventListener: () => {} };
    const declencher = (t, ev = {}) => ecouteurs[t].forEach((f) => f(ev));
    let couper;
    const { api } = creer({ routes: { 'GET /api/expositions': () => new Promise((_, rejeter) => { couper = () => rejeter(new TypeError('Failed to fetch')); }) } });
    const vus = [];
    api.onError((info) => vus.push(info.code));
    const requete = async (pendant) => {
        const appel = echoue(api.client.get('/api/expositions'));
        await new Promise((r) => setTimeout(r, 0));
        pendant();
        couper();
        await appel;
    };
    const incidents = () => [...api.incidents.groupes.values()].map((i) => `${i.module} ${i.code}`);

    await requete(() => declencher('pagehide'));
    api.incidents.depuisTempsReel(new TypeError('network error'));
    assert.deepEqual(incidents(), []);
    assert.deepEqual(vus, ['RESEAU'], 'api.onError inchangé');

    // Coupure apprise au retour de la page (cache du navigateur)
    await requete(() => declencher('pageshow', { persisted: true }));
    assert.deepEqual(incidents(), []);

    // Page revenue depuis un moment, ou jamais quittée : une vraie coupure remonte
    api.incidents.pageRevenue = Date.now() - 3000;
    api.incidents.delaiDepart = 30;
    const avant = Date.now();
    await requete(() => {});
    api.incidents.depuisTempsReel(new TypeError('network error'));
    assert.deepEqual(incidents(), [], 'pas encore retenue : la page est peut-être en train d’être quittée');
    await new Promise((r) => setTimeout(r, 60));
    assert.deepEqual(incidents(), ['api RESEAU', 'temps-reel RESEAU']);
    assert.ok(api.incidents.groupes.values().next().value.premiere < avant + 25, 'datée de la coupure');

    // Firefox : la requête est coupée dès le clic, avant `pagehide`
    api.incidents.groupes.clear();
    await requete(() => {});
    declencher('pagehide');
    await new Promise((r) => setTimeout(r, 60));
    assert.deepEqual(incidents(), []);

    // Appareil hors ligne : vraie coupure, retenue tout de suite même si le joueur s'en va
    const navigateur = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true });
    try {
        await requete(() => {});
        assert.deepEqual(incidents(), ['api RESEAU']);
    } finally {
        if (navigateur) Object.defineProperty(globalThis, 'navigator', navigateur); else delete globalThis.navigator;
    }
    declencher('pageshow');
    // Panne du serveur pendant le départ : ce n'est pas la page qui l'a causée
    declencher('pagehide');
    api.incidents.depuisTempsReel(Object.assign(new Error('Hub Mercure indisponible'), { status: 503 }));
    assert.ok(api.incidents.groupes.size > 0 && incidents().includes('temps-reel SERVEUR'));
});
