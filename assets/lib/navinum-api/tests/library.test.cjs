/**
 * Tests de la librairie @navinum/api, exécutés sur le bundle construit (dist/navinum-api.js),
 * c'est-à-dire le fichier réellement chargé par les interactifs.
 *
 *   npm run build:dev && npm test
 *
 * fetch, le hub Mercure (flux SSE) et le stockage sont simulés : aucun serveur n'est nécessaire.
 */
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const NavinumAPI = require(path.join(__dirname, '..', 'dist', 'navinum-api.js'));

// Verrous « un seul onglet » (#506) : les Web Locks de Node (Node 24, absents de Node 22 utilisé par la CI) sont
// communs à tout le processus. Retirés ici ; les tests qui les vérifient passent un double (`fauxVerrous`).
if (globalThis.navigator) Object.defineProperty(globalThis.navigator, 'locks', { value: undefined, configurable: true });

/**
 * Web Locks simulés (`navigator.locks`) : verrous exclusifs, `ifAvailable`, `steal` (la demande de la page qui tenait
 * le verrou est rejetée par une AbortError, comme dans le navigateur) et `query()`. Un double par « navigateur ».
 */
function fauxVerrous() {
    const tenus = new Map(); // nom → jeton de la demande qui tient le verrou
    return {
        request(nom, options, rappel) {
            return new Promise((resolve, reject) => {
                const actuel = tenus.get(nom);
                if (actuel && options.ifAvailable) {
                    Promise.resolve().then(() => rappel(null)).then(resolve, reject);
                    return;
                }
                if (actuel && !options.steal) {
                    reject(new Error('fauxVerrous : attente d’un verrou tenu non simulée'));
                    return;
                }
                if (actuel) {
                    tenus.delete(nom);
                    actuel.rejeter(Object.assign(new Error('Verrou pris par une autre page'), { name: 'AbortError' }));
                }
                const jeton = { rejeter: reject };
                tenus.set(nom, jeton);
                const rendre = () => { if (tenus.get(nom) === jeton) tenus.delete(nom); };
                Promise.resolve()
                    .then(() => rappel({ name: nom, mode: 'exclusive' }))
                    .then((v) => { rendre(); resolve(v); }, (e) => { rendre(); reject(e); });
            });
        },
        async query() {
            return { held: [...tenus.keys()].map((name) => ({ name, mode: 'exclusive' })), pending: [] };
        },
    };
}

// --- Doubles de test ---------------------------------------------------------------------------

/** fetch simulé : routes "METHODE chemin" → { status, body, contentType } ou fonction(requête). */
function fakeFetch(routes) {
    const calls = [];
    const fn = async (url, init = {}) => {
        const u = new URL(url);
        if (u.pathname.startsWith('/.well-known/mercure')) return FakeHub.repondre(u, init);
        const method = init.method || 'GET';
        const call = { method, path: decodeURIComponent(u.pathname), search: u.search, headers: init.headers || {}, keepalive: Boolean(init.keepalive), body: typeof init.body === 'string' ? JSON.parse(init.body) : (init.body ?? null) };
        calls.push(call);
        let route = routes[`${method} ${call.path}`];
        if (typeof route === 'function') {   // une route peut répondre plus tard, ou jamais : l'appel s'arrête alors à son délai
            route = await Promise.race([route(call), new Promise((_, rejeter) => {
                init.signal?.addEventListener('abort', () => rejeter(Object.assign(new Error('AbortError'), { name: 'AbortError' })));
            })]);
        }
        if (!route) route = { status: 404, body: { error: 'introuvable' } };
        if (route.throw) throw route.throw;
        const contentType = route.contentType || 'application/json';
        return {
            ok: route.status >= 200 && route.status < 300,
            status: route.status,
            headers: { get: (h) => (h.toLowerCase() === 'content-type' ? contentType : null) },
            json: async () => route.body,
            text: async () => (typeof route.body === 'string' ? route.body : JSON.stringify(route.body)),
            blob: async () => route.body,
        };
    };
    fn.calls = calls;
    return fn;
}

/** Connexion SSE simulée au hub : flux lisible par la librairie, dans lequel le test « publie ». */
class FakeConnexion {
    constructor(url, init) {
        this.url = url;
        this.headers = init.headers || {};
        this.closed = false;
        this.body = new ReadableStream({ start: (c) => { this.controller = c; } });
        if (init.signal) {
            init.signal.addEventListener('abort', () => {
                this.closed = true;
                try { this.controller.error(new Error('AbortError')); } catch (e) { /* déjà fermé */ }
            });
        }
    }
    get topics() { return new URL(this.url).searchParams.getAll('topic'); }
    ecrire(texte) { if (!this.closed) this.controller.enqueue(new TextEncoder().encode(texte)); }
    /** Publie un message (objet JSON) avec son identifiant SSE. */
    emit(data, id) { this.ecrire(`${id ? `id: ${id}\n` : ''}data: ${JSON.stringify(data)}\n\n`); }
    /** Coupure réseau : le flux se termine, la librairie se reconnecte. */
    couper() { this.closed = true; this.controller.close(); }
}

/** Hub Mercure simulé : connexions ouvertes, réponses imposées (401…), présence. */
const FakeHub = {
    instances: [],
    statuts: [],          // statuts imposés aux prochaines connexions (ex. [401])
    abonnements: {},      // topic → { subscriptions, lastEventID, link } (link : en-tête Link de la réponse)
    lectures: [],         // requêtes de présence reçues
    reset() { this.instances = []; this.statuts = []; this.abonnements = {}; this.lectures = []; },
    ouvertes(topic) { return this.instances.filter((c) => !c.closed && (!topic || c.topics.includes(topic))); },
    async repondre(u, init) {
        if (u.pathname.startsWith('/.well-known/mercure/subscriptions/')) {
            const topic = decodeURIComponent(u.pathname.slice('/.well-known/mercure/subscriptions/'.length));
            this.lectures.push({ topic, headers: init.headers || {} });
            const { link, ...body } = this.abonnements[topic] || { subscriptions: [], lastEventID: null };
            const headers = { get: (nom) => (nom.toLowerCase() === 'link' && link ? link : null) };
            return { ok: true, status: 200, headers, json: async () => body };
        }
        const statut = this.statuts.shift();
        if (statut) return { ok: false, status: statut, body: null };
        const connexion = new FakeConnexion(u.toString(), init);
        this.instances.push(connexion);
        return { ok: true, status: 200, body: connexion.body };
    },
};

let numero = 0;
/** Enveloppe Navinum d'un événement. */
const env = (type, donnees) => ({ id: `urn:uuid:${++numero}`, type, version: 1, date: new Date().toISOString(), donnees });

function memoryStorage() {
    const data = new Map();
    return {
        getItem: (k) => (data.has(k) ? data.get(k) : null),
        setItem: (k, v) => data.set(k, String(v)),
        removeItem: (k) => data.delete(k),
    };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

function makeApi(routes, extra = {}) {
    global.fetch = fakeFetch(routes);
    return new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: memoryStorage(), ...extra });
}

beforeEach(() => {
    FakeHub.reset();
});

// --- ApiClient ---------------------------------------------------------------------------------

test('les réponses application/ld+json (API Platform) sont décodées en objet', async () => {
    const api = makeApi({ 'GET /api/essai': { status: 200, contentType: 'application/ld+json; charset=utf-8', body: { member: [{ id: '1', nom: 'A' }] } } });
    const liste = await api.client.get('/api/essai');
    assert.deepEqual(liste.member, [{ id: '1', nom: 'A' }]);
});

test('ressources saisies dans l’admin : lecture seule (aucune création, modification ni suppression)', () => {
    const api = makeApi({});
    for (const nom of ['expositions', 'interactifs', 'visiteurs']) {
        assert.equal(typeof api[nom].getAll, 'function', `${nom}.getAll`);
        for (const ecriture of ['create', 'update', 'patch', 'delete']) {
            assert.equal(api[nom][ecriture], undefined, `${nom}.${ecriture} ne doit pas exister`);
        }
    }
    // Les écritures permises à un interactif restent des méthodes dédiées
    assert.equal(typeof api.sessions.create, 'function');
});

// #216 : méthodes qui appelaient des routes inexistantes, et alias obsolètes, retirés
test('aucune méthode vers une route inexistante ni alias obsolète', () => {
    const api = makeApi({});
    // `api.rfid` désigne depuis #5 la lecture des badges, plus l'ancienne ressource de l'admin
    assert.equal(api.rfid.getAll, undefined);
    for (const nom of ['parcours', 'logVisites']) assert.equal(api[nom], undefined, `api.${nom} retiré`);
    assert.equal(api.expositions.getActive, undefined);
    assert.equal(api.interactifs.logInteraction, undefined);
    for (const m of ['identifier', 'courant', 'oublier', 'getByRfid', 'register', 'auth']) {
        assert.equal(api.visiteurs[m], undefined, `visiteurs.${m} retiré`);
    }
});

// #476 : catalogue historique des groupes fermé côté serveur ; on entre en partie par l'API des parties (code ou nom)
test('groupes historiques retirés : ni api.rfidGroupes, ni api.multijoueur.groupes', () => {
    const api = makeApi({});
    assert.equal(api.rfidGroupes, undefined);
    assert.equal(api.multijoueur.groupes, undefined);
    assert.equal(NavinumAPI.RfidGroupeAPI, undefined);
});

// --- Sessions en temps réel --------------------------------------------------------------------

const ABONNEMENT = { hub: 'http://navinum.test/.well-known/mercure', jeton: 'jwt-1', expire: '2026-11-28T14:00:00+00:00', topics: { partie: '/navinum/parties/abc' } };

test('tempsReel.suivre : jeton en en-tête, relecture à la connexion, enveloppes seulement', async () => {
    const api = makeApi({});
    const evenements = [];
    let ouvertures = 0;
    const stop = api.tempsReel.suivre(ABONNEMENT, { onEvenement: (ev) => evenements.push(ev.type), onOpen: () => ouvertures++ });
    await flush();
    const es = FakeHub.instances[0];
    assert.deepEqual(es.topics, ['/navinum/parties/abc', `/navinum/connexions/${api.tempsReel.journal.connexion}`], 'topic marqueur de la connexion (#425)');
    assert.equal(es.headers.Authorization, 'Bearer jwt-1', 'canal privé : jeton envoyé au hub');
    assert.equal(es.headers['Last-Event-ID'], undefined);
    assert.equal(ouvertures, 1);

    es.emit(env('partie.etat', { session: {} }), 'urn:uuid:a');
    es.ecrire(': battement\n\n');
    es.ecrire('data: {illisible\n\n');
    es.emit({ type: 'sans-enveloppe' });
    // un message en plusieurs morceaux et plusieurs lignes data:
    const morceau = JSON.stringify(env('partie.fin', { gagnant: 'Léa' }), null, 1).split('\n').map((l) => `data: ${l}`).join('\n');
    es.ecrire(`id: urn:uuid:b\n${morceau.slice(0, 20)}`);
    es.ecrire(`${morceau.slice(20)}\n\n`);
    await flush();
    assert.deepEqual(evenements, ['partie.etat', 'partie.fin']);

    stop();
    assert.equal(es.closed, true);
    es.emit(env('partie.etat', {}));
    await flush();
    assert.equal(evenements.length, 2, 'plus rien après l’arrêt');
});

test('tempsReel : reprise après coupure avec Last-Event-ID, relecture de l’état', async () => {
    const api = makeApi({});
    const evenements = [];
    let ouvertures = 0;
    const stop = api.tempsReel.suivre(ABONNEMENT, { onEvenement: (ev) => evenements.push(ev.id), onOpen: () => ouvertures++ });
    await flush();
    const premiere = FakeHub.instances[0];
    premiere.ecrire('retry: 5\n\n');
    premiere.emit(env('partie.etat', {}), 'urn:uuid:dernier');
    await flush();
    premiere.couper();
    await attendre(30);
    const seconde = FakeHub.instances[1];
    assert.ok(seconde, 'reconnexion');
    assert.equal(seconde.headers['Last-Event-ID'], 'urn:uuid:dernier', 'le hub rejoue ce qui a été manqué');
    assert.equal(ouvertures, 2, 'état relu à la reconnexion');
    stop();
});

test('tempsReel : jeton refusé → renouvelé une fois puis reconnexion ; sinon arrêt sans exception', async () => {
    const api = makeApi({});
    FakeHub.statuts = [401];
    const erreurs = [];
    let renouvellements = 0;
    const stop = api.tempsReel.suivre(ABONNEMENT, {
        renouveler: async () => { renouvellements++; return { ...ABONNEMENT, jeton: 'jwt-2' }; },
        onError: (e) => erreurs.push(e.status),
    });
    await flush(); await flush();
    assert.equal(renouvellements, 1);
    assert.equal(FakeHub.instances[0].headers.Authorization, 'Bearer jwt-2');
    stop();

    FakeHub.reset();
    FakeHub.statuts = [401, 401];
    const stop2 = api.tempsReel.suivre(ABONNEMENT, { renouveler: async () => ABONNEMENT, onError: (e) => erreurs.push(e.status) });
    await flush(); await flush(); await flush();
    assert.deepEqual(erreurs, [401], 'refusé deux fois : arrêt signalé');
    assert.equal(FakeHub.instances.length, 0);
    stop2();
});

/** Abonnement ouvert sur un hub simulé qui se reconnecte vite, avec les réponses imposées à chaque renouvellement (#628). */
async function ecouteRapide(reponses) {
    const api = makeApi({});
    const vu = { ouvertures: 0, renouvellements: 0, erreurs: [] };
    const stop = api.tempsReel.suivre(ABONNEMENT, {
        onOpen: () => vu.ouvertures++,
        onError: (e) => vu.erreurs.push(e.name),
        renouveler: async () => {
            vu.renouvellements++;
            const reponse = reponses.shift();
            if (reponse instanceof Error) throw reponse;
            return { ...ABONNEMENT, jeton: reponse };
        },
    });
    await flush();
    FakeHub.instances[0].ecrire('retry: 5\n\n');
    await flush();
    return { vu, stop };
}
const reseauCoupe = () => new NavinumAPI.NetworkError('Erreur de connexion au serveur');

test('tempsReel (#628) : réseau coupé pendant le renouvellement du jeton → retenté, l’écoute reprend et l’état est relu', async () => {
    const panne = new NavinumAPI.NavinumAPIError('Trop de demandes', 429);
    const { vu, stop } = await ecouteRapide([reseauCoupe(), panne, 'jwt-2', reseauCoupe(), 'jwt-3']);
    FakeHub.statuts = [401, 401, 401];
    FakeHub.instances[0].couper();
    await attendre(120);
    assert.equal(vu.renouvellements, 3, 'deux échecs passagers, puis le nouveau jeton');
    assert.equal(FakeHub.instances.length, 2);
    assert.equal(FakeHub.instances[1].headers.Authorization, 'Bearer jwt-2');
    assert.equal(vu.ouvertures, 2, 'état relu');

    // Plus tard dans la journée, le second jeton expire à son tour
    FakeHub.statuts = [401, 401];
    FakeHub.instances[1].couper();
    await attendre(120);
    assert.equal(vu.renouvellements, 5);
    assert.equal(FakeHub.instances[2].headers.Authorization, 'Bearer jwt-3');
    assert.equal(vu.ouvertures, 3);
    stop();
});

test('tempsReel (#628) : hub en panne juste après le renouvellement, puis jeton expiré → redemandé', async () => {
    const { vu, stop } = await ecouteRapide(['jwt-2', 'jwt-3']);
    FakeHub.statuts = [401, 503, 401];
    FakeHub.instances[0].couper();
    await attendre(120);
    assert.equal(vu.renouvellements, 2);
    assert.equal(FakeHub.instances[1].headers.Authorization, 'Bearer jwt-3');
    stop();
});

test('tempsReel (#628) : vrai refus du renouvellement → écoute arrêtée, sans boucle', async () => {
    const { vu, stop } = await ecouteRapide([new NavinumAPI.NavinumAPIError('Interdit', 403), 'jwt-2']);
    FakeHub.statuts = [401];
    FakeHub.instances[0].couper();
    await attendre(120);
    assert.equal(vu.renouvellements, 1);
    assert.equal(FakeHub.instances.length, 1, 'aucune nouvelle connexion');
    assert.deepEqual(vu.erreurs, ['NavinumAPIError']);
    stop();
});

test('tempsReel (#628) : page suspendue pendant le renouvellement → une seule connexion au retour', async () => {
    const api = makeApi({});
    const attentes = [];
    FakeHub.statuts = [401];
    const stop = api.tempsReel.suivre(ABONNEMENT, { renouveler: () => new Promise((r) => attentes.push(r)) });
    await flush(); await flush();
    assert.equal(attentes.length, 1);
    stop.suspendre();
    stop.relancer();
    await flush();
    attentes[0]({ ...ABONNEMENT, jeton: 'jwt-2' });
    await flush(); await flush();
    assert.equal(FakeHub.ouvertes().length, 1);
    stop();
});

test('presence et invitations (#628) : réseau coupé pendant le renouvellement → l’écoute reprend', async () => {
    let coupures = 0;   // prochains appels qui échouent
    let demandes = 0;
    const mercure = (topic) => ({ hub: 'http://navinum.test/.well-known/mercure', jeton: `jwt-${++demandes}`, topic, topics: [topic] });
    const reponse = (corps) => () => (coupures-- > 0 ? { throw: new TypeError('Failed to fetch') } : { status: 200, body: corps() });
    const api = connecter(makeApi({
        'GET /api/portail/presence': { status: 200, body: { disponible: true, musee: 1 } },
        'POST /api/portail/presence/abonnement': reponse(() => ({ mercure: mercure('/presence') })),
        'GET /api/invitations': reponse(() => ({ invitations: [], mercure: mercure('/invitations') })),
    }), 'Léa');
    for (const [topic, suivre] of [
        ['/presence', () => api.presence.suivre({})],
        ['/invitations', () => api.multijoueur.invitations.suivre({}, () => {})],
    ]) {
        FakeHub.reset();
        const stop = suivre();
        await attendre(20);
        assert.equal(FakeHub.ouvertes(topic).length, 1, topic);
        FakeHub.instances[0].ecrire('retry: 5\n\n');
        await flush();
        coupures = 1;
        FakeHub.statuts = [401, 401];
        FakeHub.instances[0].couper();
        await attendre(100);
        assert.equal(FakeHub.ouvertes(topic).length, 1, `${topic} : écoute reprise`);
        stop();
    }
});

test('tempsReel : présence initiale lue sur le hub puis suivie en direct (même connexion)', async () => {
    const api = makeApi({});
    const topic = ABONNEMENT.topics.partie;
    FakeHub.abonnements[topic] = { lastEventID: 'urn:uuid:point', subscriptions: [
        { subscriber: 's1', topic, active: true, payload: { joueur: 'Léa' } },
    ] };
    const listes = [];
    const stop = api.tempsReel.suivre(ABONNEMENT, { presence: true, onPresence: (l) => listes.push(l.map((p) => p.payload.joueur).join(',')) });
    await flush(); await flush();
    assert.equal(FakeHub.lectures[0].topic, topic);
    assert.equal(FakeHub.lectures[0].headers.Authorization, 'Bearer jwt-1');
    const es = FakeHub.instances[0];
    assert.deepEqual(es.topics, [topic, '/.well-known/mercure/subscriptions/%2Fnavinum%2Fparties%2Fabc{/subscriber}', `/navinum/connexions/${api.tempsReel.journal.connexion}`]);
    assert.equal(es.headers['Last-Event-ID'], 'urn:uuid:point', 'aucun départ ni arrivée manqué entre lecture et connexion');

    es.emit({ type: 'Subscription', subscriber: 's2', topic, active: true, payload: { joueur: 'Tom' } });
    es.emit({ type: 'Subscription', subscriber: 's1', topic, active: false, payload: { joueur: 'Léa' } });
    es.emit({ type: 'Subscription', subscriber: 's9', topic: '/autre', active: true, payload: { joueur: 'X' } });
    await flush();
    assert.deepEqual(listes, ['Léa', 'Léa,Tom', 'Tom']);
    stop();
});

test('tempsReel : Last-Event-ID lu dans l’en-tête Link du hub (FrankenPHP 1.14, rien dans le corps, #425)', async () => {
    // Réponse réelle du hub : `{"id","type":"subscriptions","subscriptions":[]}` sans `lastEventID` ; l'identifiant n'est
    // que dans `Link`. La librairie lisait le corps : chaque connexion partait sans Last-Event-ID.
    const api = makeApi({});
    const topic = ABONNEMENT.topics.partie;
    FakeHub.abonnements[topic] = {
        subscriptions: [],
        link: '</.well-known/mercure>; rel="mercure"; last-event-id="urn:uuid:01a2694c-511c-7c2f-8195-6229940964fb"',
    };
    const stop = api.tempsReel.suivre(ABONNEMENT, { presence: true, onPresence: () => {} });
    await flush(); await flush();
    assert.equal(FakeHub.instances[0].headers['Last-Event-ID'], 'urn:uuid:01a2694c-511c-7c2f-8195-6229940964fb');
    stop();

    // En-tête prioritaire sur le corps ; ni l'un ni l'autre : pas de Last-Event-ID
    FakeHub.reset();
    FakeHub.abonnements[topic] = { subscriptions: [], lastEventID: 'urn:uuid:ancien', link: '<https://hub.test/.well-known/mercure>; rel="mercure"; last-event-id=urn:uuid:recent' };
    const stop2 = api.tempsReel.suivre(ABONNEMENT, { presence: true, onPresence: () => {} });
    await flush(); await flush();
    assert.equal(FakeHub.instances[0].headers['Last-Event-ID'], 'urn:uuid:recent');
    stop2();
    FakeHub.reset();
    FakeHub.abonnements[topic] = { subscriptions: [], link: '</.well-known/mercure>; rel="mercure"' };
    const stop3 = api.tempsReel.suivre(ABONNEMENT, { presence: true, onPresence: () => {} });
    await flush(); await flush();
    assert.equal(FakeHub.instances[0].headers['Last-Event-ID'], undefined);
    stop3();
});

test('tempsReel : présence suivie en direct avec les événements du hub réel (type « subscription » en minuscules, #261)', async () => {
    // FrankenPHP 1.14 (hub Mercure) publie `"type":"subscription"` : l'ancienne comparaison stricte avec « Subscription »
    // ignorait toutes les arrivées et tous les départs ; seule la liste lue à la connexion comptait.
    const api = makeApi({});
    const topic = ABONNEMENT.topics.partie;
    FakeHub.abonnements[topic] = { lastEventID: 'urn:uuid:point', subscriptions: [] };
    const listes = [];
    const evenements = [];
    const stop = api.tempsReel.suivre(ABONNEMENT, {
        presence: true,
        onPresence: (l) => listes.push(l.map((p) => p.payload.joueur).join(',')),
        onEvenement: (ev) => evenements.push(ev),
    });
    await flush(); await flush();
    const es = FakeHub.instances[0];
    es.emit({ id: '/.well-known/mercure/subscriptions/x/s2', type: 'subscription', subscriber: 's2', topic, active: true, payload: { joueur: 'Tom' } });
    es.emit({ id: '/.well-known/mercure/subscriptions/x/s2', type: 'subscription', subscriber: 's2', topic, active: false, payload: { joueur: 'Tom' } });
    await flush();
    assert.deepEqual(listes, ['', 'Tom', '']);
    assert.equal(evenements.length, 0, 'un événement de présence n’est pas un événement Navinum');
    stop();
});

test('tempsReel : présence relue à chaque reconnexion (hub redémarré : les anciens abonnés ne sont jamais annoncés partis, #261)', async () => {
    const api = makeApi({});
    const topic = ABONNEMENT.topics.partie;
    FakeHub.abonnements[topic] = { lastEventID: 'urn:uuid:point', subscriptions: [
        { subscriber: 's1', topic, active: true, payload: { joueur: 'Léa' } },
        { subscriber: 's2', topic, active: true, payload: { joueur: 'Tom' } },
    ] };
    const listes = [];
    const stop = api.tempsReel.suivre(ABONNEMENT, { presence: true, onPresence: (l) => listes.push(l.map((p) => p.payload.joueur).sort().join(',')) });
    await flush(); await flush();
    const premiere = FakeHub.instances[0];
    premiere.ecrire('retry: 5\n\n');
    await flush();
    // Le hub redémarre : Léa et Tom se reconnectent avec de nouveaux identifiants ; puis Tom ferme sa page
    FakeHub.abonnements[topic] = { lastEventID: null, subscriptions: [
        { subscriber: 's3', topic, active: true, payload: { joueur: 'Léa' } },
        { subscriber: 's4', topic, active: true, payload: { joueur: 'Tom' } },
    ] };
    premiere.couper();
    await attendre(30); await flush();
    assert.ok(FakeHub.instances[1], 'reconnexion');
    assert.equal(FakeHub.lectures.length, 2, 'présence relue à la reconnexion');
    FakeHub.instances[1].emit({ type: 'subscription', subscriber: 's4', topic, active: false, payload: { joueur: 'Tom' } });
    await flush();
    assert.equal(listes[listes.length - 1], 'Léa', 'Tom est parti : aucun ancien identifiant ne le garde présent');
    stop();
});

test('tempsReel : sans abonnement ni hub, rien n’est ouvert', async () => {
    const api = makeApi({});
    const stop = api.tempsReel.suivre(null, {});
    stop();
    assert.equal(FakeHub.instances.length, 0);
});

test('horloge : décalage corrigé de la moitié de l’aller-retour, temps restant ; jamais bloquante', async () => {
    let local = 1_000_000;
    const api = makeApi({ 'GET /api/horloge': () => { local += 100; return { status: 200, body: { maintenant: 2_000_050, date: '' } }; } });
    api.horloge.local = () => local;
    // départ 1_000_000, réponse serveur 2_000_050, arrivée 1_000_100 : aller-retour 100, décalage 2_000_050 + 50 − 1_000_100
    const decalage = await api.horloge.synchroniser({ mesures: 1 });
    assert.equal(decalage, 1_000_000);
    assert.equal(api.horloge.maintenant(), local + 1_000_000);
    assert.equal(api.horloge.restant(api.horloge.maintenant() + 5000), 5000);
    assert.equal(api.horloge.restant(new Date(0).toISOString()), 0, 'échéance passée');
    assert.equal(api.horloge.restant('illisible'), 0);
    assert.equal(api.horloge.ecoule(api.horloge.maintenant() - 1234), 1234);

    const horsLigne = makeApi({ 'GET /api/horloge': { status: 500, body: {} } });
    assert.equal(await horsLigne.horloge.synchroniser({ mesures: 2 }), 0);
    assert.equal(horsLigne.horloge.synchronisee, false);
});

// --- Identification ----------------------------------------------------------------------------

const dans = (minutes) => new Date(Date.now() + minutes * 60000).toISOString();

/** Serveur visiteur simulé : invités, reprise par appareil, renouvellement, déconnexion. */
function serveurVisiteurs() {
    const etat = { invites: 0, appareils: new Map(), revoques: new Set(), reprises: 0, renouvellements: 0 };
    const routes = {
        'POST /api/visiteur/invite': (call) => {
            const id = `v${++etat.invites}`;
            etat.appareils.set(`nva1.${id}`, { id, pseudo: call.body.pseudo });
            return { status: 201, body: { visiteur: { id, pseudo: call.body.pseudo, anonyme: true }, token: `nvv2.${id}.t0`, expiresAt: dans(30), appareil: `nva1.${id}` } };
        },
        'POST /api/visiteur/reprendre': (call) => {
            const a = etat.appareils.get(call.body.appareil);
            if (!a || a.pseudo !== call.body.pseudo || etat.revoques.has(call.body.appareil)) return { status: 401, body: { error: 'non reconnu', code: 'NON_IDENTIFIE' } };
            etat.reprises++;
            return { status: 200, body: { visiteur: { id: a.id, pseudo: a.pseudo, anonyme: true }, token: `nvv2.${a.id}.r${etat.reprises}`, expiresAt: dans(30) } };
        },
        'POST /api/visiteur/renouveler': () => ({ status: 200, body: { token: `nvv2.renouvele.${++etat.renouvellements}`, expiresAt: dans(30) } }),
        'POST /api/visiteur/deconnexion': (call) => { etat.deconnecte = call.headers.Authorization; return { status: 204, body: '', contentType: 'text/plain' }; },
        'GET /api/visiteur/moi': { status: 200, body: { visiteur: { id: 'v1' } } },
    };
    return { etat, routes };
}

test('auth (invité) : session valide réutilisée ; expirée → même profil repris sur l’appareil', async () => {
    const { etat, routes } = serveurVisiteurs();
    const api = makeApi(routes);

    const zoe = await api.auth.modeInvite.connecter({ pseudo: 'Zoé' });
    assert.equal(zoe.id, 'v1');
    assert.equal(zoe.appareil, 'nva1.v1');
    assert.equal((await api.auth.modeInvite.connecter({ pseudo: ' Zoé ' })).token, 'nvv2.v1.t0', 'session encore valide');
    assert.equal(fetch.calls.at(-1).path, '/api/visiteur/moi');

    // 30 min d'inactivité : jeton expiré → reprise, même visiteur
    api.client.config.storage.setItem('navinum.visiteur', JSON.stringify({ ...api.auth.stockage.lire(), expiresAt: dans(-1) }));
    const reprise = await api.auth.modeInvite.connecter({ pseudo: 'Zoé' });
    assert.equal(reprise.id, 'v1', 'même profil (XP, médailles)');
    assert.equal(reprise.token, 'nvv2.v1.r1');
    assert.equal(reprise.appareil, 'nva1.v1', 'secret d’appareil conservé');
    assert.deepEqual(fetch.calls.at(-1).body, { pseudo: 'Zoé', appareil: 'nva1.v1' });
    assert.equal(etat.invites, 1);

    // Autre pseudo : nouvel invité
    assert.equal((await api.auth.modeInvite.connecter({ pseudo: 'Tom' })).id, 'v2');
});

test('auth (invité) : appareil révoqué → nouvel invité ; ancien jeton nvv1 échangé ; hors ligne → conservé', async () => {
    const { etat, routes } = serveurVisiteurs();
    const api = makeApi(routes);
    await api.auth.modeInvite.connecter({ pseudo: 'Léa' });
    etat.revoques.add('nva1.v1');
    api.client.config.storage.setItem('navinum.visiteur', JSON.stringify({ ...api.auth.stockage.lire(), expiresAt: dans(-1) }));
    assert.equal((await api.auth.modeInvite.connecter({ pseudo: 'Léa' })).id, 'v2', 'déconnecté partout : nouveau visiteur');

    routes['POST /api/visiteur/reprendre'] = (call) => ({ status: 200, body: { visiteur: { id: 'ancien', pseudo: call.body.pseudo }, token: 'nvv2.ancien.x', expiresAt: dans(30), appareil: 'nva1.ancien' } });
    api.client.config.storage.setItem('navinum.visiteur', JSON.stringify({ id: 'ancien', pseudo: 'Léa', token: 'nvv1.ancien.sig' }));
    const migre = await api.auth.modeInvite.connecter({ pseudo: 'Léa' });
    assert.deepEqual(fetch.calls.at(-1).body, { pseudo: 'Léa', ancienJeton: 'nvv1.ancien.sig' });
    assert.equal(migre.appareil, 'nva1.ancien');

    routes['GET /api/visiteur/moi'] = { throw: new TypeError('Failed to fetch') };
    assert.equal((await api.auth.modeInvite.connecter({ pseudo: 'Léa' })).id, 'ancien', 'hors ligne : on garde le visiteur connu');
});

test('auth : la session est prolongée par l’activité de la partie (ctx.track)', async () => {
    const { etat, routes } = serveurVisiteurs();
    const token = 'd'.repeat(48);
    routes[`GET /api/launch/${token}`] = { status: 200, body: { interactif: { id: 'i' }, config: {}, visiteur: null, mercure: null } };
    routes[`POST /api/launch/${token}/visiteur`] = { status: 200, body: { visiteur: { id: 'v1' } } };
    routes[`POST /api/launch/${token}/events`] = { status: 202, body: { accepted: true } };
    const api = makeApi(routes);
    const ctx = await api.launch(token);
    await api.auth.connecter({ pseudo: 'Léa' });

    await ctx.track('quiz.started', {});
    await flush();
    assert.equal(etat.renouvellements, 0, 'jeton récent : pas de renouvellement');

    api.auth.joueurCourant.expiresAt = dans(10); // il reste 10 min
    await ctx.track('quiz.answered', {});
    await flush(); await flush();
    assert.equal(etat.renouvellements, 1);
    assert.equal(api.auth.joueur().token, 'nvv2.renouvele.1');
    assert.equal(api.auth.stockage.lire().token, 'nvv2.renouvele.1', 'conservé sur l’appareil');
});

test('auth : mode borne (memoriser: false) et déconnexion côté serveur', async () => {
    const { etat, routes } = serveurVisiteurs();
    const api = makeApi(routes);
    const joueur = await api.auth.connecter({ pseudo: 'Borne', memoriser: false });
    assert.equal(joueur.pseudo, 'Borne');
    assert.equal(api.auth.stockage.lire(), null, 'rien conservé sur la borne');

    await api.auth.deconnecter();
    assert.equal(etat.deconnecte, `Bearer ${joueur.token}`, 'session révoquée côté serveur');
    assert.equal(api.auth.joueur(), null);

    await api.auth.connecter({ pseudo: 'Moi' });
    api.auth.oublier();
    assert.equal(etat.deconnecte, `Bearer ${joueur.token}`, 'oublier() ne révoque pas');
    assert.equal(api.auth.stockage.lire(), null);
});

test('stockage désactivé (storage: null) : rien n’est conservé', async () => {
    const api = makeApi({ 'POST /api/visiteur/invite': { status: 201, body: { visiteur: { id: 'v1', pseudo: 'Ana' }, token: 't' } } }, { storage: null });
    await api.auth.modeInvite.connecter({ pseudo: 'Ana' });
    assert.equal(api.auth.stockage.lire(), null);
});

// --- Mémoire du joueur (#176) ------------------------------------------------------------------

test('memoire : sans joueur, rien n’est lu ni écrit', async () => {
    const api = makeApi({});
    assert.equal(await api.memoire.lire({ interactif: 'i1' }), null);
    assert.equal(await api.memoire.ecrire({ niveau: 2 }, { interactif: 'i1' }), null);
    assert.equal(global.fetch.calls.length, 0, 'aucun appel sans joueur');
    await assert.rejects(() => api.memoire.ecrire([1, 2]), (e) => e.code === 'VALIDATION');
});

test('memoire : lire, écrire (remplace) et effacer l’état du joueur pour l’interactif', async () => {
    let etat = null;
    const api = makeApi({
        'POST /api/visiteur/invite': { status: 201, body: { visiteur: { id: 'v1', pseudo: 'Léa', anonyme: true }, token: 'nvv2.lea' } },
        'GET /api/visiteur/moi/memoire/i1': () => ({ status: 200, body: { etat, modifieeLe: etat ? '2026-11-30T00:00:00+01:00' : null } }),
        'PUT /api/visiteur/moi/memoire/i1': (call) => { etat = call.body.etat; return { status: 200, body: { etat, modifieeLe: '2026-11-30T00:00:00+01:00' } }; },
        'DELETE /api/visiteur/moi/memoire/i1': () => { etat = null; return { status: 204, body: '' }; },
    });
    await api.auth.connecter({ pseudo: 'Léa' });
    api.configuration.manifest = { id: 'i1' }; // mode autonome : interactif du manifeste

    assert.equal(await api.memoire.lire(), null, 'rien au départ');
    assert.deepEqual(await api.memoire.ecrire({ niveau: 3, record: 18600 }), { niveau: 3, record: 18600 });
    const put = global.fetch.calls.find((c) => c.method === 'PUT');
    assert.equal(put.headers.Authorization, 'Bearer nvv2.lea', 'jeton du joueur');
    assert.deepEqual(put.body, { etat: { niveau: 3, record: 18600 } });
    assert.deepEqual(await api.memoire.lire(), { niveau: 3, record: 18600 });
    await api.memoire.effacer();
    assert.equal(await api.memoire.lire(), null);
});

test('memoire (#687) : écrite en quittant la page, la requête lui survit (keepalive) ; jamais sinon', async () => {
    const api = makeApi({
        'POST /api/visiteur/invite': { status: 201, body: { visiteur: { id: 'v1', pseudo: 'Léa', anonyme: true }, token: 'nvv2.lea' } },
        'GET /api/visiteur/moi/memoire/i1': { status: 200, body: { etat: null, modifieeLe: null } },
        'PUT /api/visiteur/moi/memoire/i1': (call) => ({ status: 200, body: { etat: call.body.etat, modifieeLe: '2026-12-27T00:00:00+01:00' } }),
    });
    await api.auth.connecter({ pseudo: 'Léa' });
    const appel = global.fetch;
    const envois = [];
    global.fetch = Object.assign((url, options) => { if (options.method === 'PUT') envois.push(options.keepalive); return appel(url, options); }, appel);
    await api.memoire.ecrire({ x: 1 }, { interactif: 'i1' });
    await api.memoire.ecrire({ x: 2 }, { interactif: 'i1', keepalive: true });
    await api.memoire.ecrire({ x: 3 }, { interactif: 'i1', keepalive: false });
    global.fetch = appel;
    assert.deepEqual(envois, [undefined, true, undefined]);
});

/** `sessionStorage` de l'onglet, le temps d'un test. */
function onglet(t) {
    const session = new Map();
    global.sessionStorage = { getItem: (k) => session.get(k) ?? null, setItem: (k, v) => session.set(k, v), removeItem: (k) => session.delete(k) };
    t.after(() => { delete global.sessionStorage; });
    return session;
}

test('memoire (#677) : sans joueur, l’état attend dans l’onglet, pour cet interactif, jusqu’à l’arrivée du joueur', async (t) => {
    const routes = { 'POST /api/visiteur/invite': { status: 201, body: { visiteur: { id: 'v1', pseudo: 'Léa', anonyme: true }, token: 'nvv2.lea' } } };
    const api = makeApi(routes);
    assert.equal(api.memoire.attente(), null, 'sans stockage de session : rien, sans erreur');
    onglet(t);
    assert.equal(api.memoire.mettreEnAttente({ ville: 2 }), false, 'interactif inconnu');
    api.configuration.manifest = { id: 'i1' };
    for (const non of [null, [1], 'x']) assert.equal(api.memoire.mettreEnAttente(non), false);
    assert.equal(api.memoire.mettreEnAttente({ ville: 2 }), true);

    const recharge = makeApi(routes); // page rechargée, même onglet
    recharge.configuration.manifest = { id: 'i2' };
    assert.equal(recharge.memoire.attente(), null, 'autre interactif');
    recharge.configuration.manifest = { id: 'i1' };
    assert.deepEqual(recharge.memoire.attente(), { ville: 2 });

    await recharge.auth.connecter({ pseudo: 'Léa' });
    assert.deepEqual(recharge.memoire.attente(), { ville: 2 }, 'le jeu la reprend, puis l’oublie');
    assert.equal(recharge.memoire.mettreEnAttente({ ville: 3 }), false, 'joueur connecté : ecrire()');
    recharge.auth.oublier();
    assert.equal(recharge.memoire.attente(), null, '« Ce n’est pas moi » : rien pour la personne suivante');
});

test('memoire (#677) : rien n’attend sur un appareil partagé', (t) => {
    onglet(t);
    const api = makeApi({});
    api.configuration.manifest = { id: 'i1' };
    api.memoire.mettreEnAttente({ ville: 2 });
    api.contexte = { config: { modeBorne: true }, interactif: { id: 'i1' } };
    assert.equal(api.memoire.attente(), null);
    assert.equal(api.memoire.mettreEnAttente({ ville: 1 }), false);
});

test('auth (#677) : allerSeConnecter, annulable et redemandé aussitôt ; changement de joueur transmis une fois', async (t) => {
    const session = onglet(t);
    const visites = [];
    global.window = { location: { href: 'https://jeux.test/x/?nv=abc', assign: (u) => visites.push(u) } };
    t.after(() => { delete global.window; });
    const api = makeApi({}, { baseURL: 'https://musee.test/' });
    const base = 'https://musee.test/connexion?retour=' + encodeURIComponent('https://jeux.test/x/?nv=abc');
    api.auth.changerJoueur();
    api.auth.allerSeConnecter({ rubrique: 'compte' });
    api.auth.allerSeConnecter({ rubrique: 'creer' });
    api.auth.allerSeConnecter({ rubrique: 'autre' });
    assert.deepEqual(visites, [`${base}&changer=1#connexion-compte`, `${base}#connexion-creer`, base]);
    assert.equal(session.size, 0, 'revenir sans joueur n’est pas un échec');
    assert.equal(await api.auth.reprendre(), null);
});

/** Jeu lancé avec `nv`, invité « Tom » gardé sur l'appareil ; `joueur` : réponse de la remise au retour du portail. */
function jeuDUnInvite(t, { joueur, reprendre, rattacher = { status: 200, body: { visiteur: { id: 'v1', pseudo: 'Tom', anonyme: true } } }, autres = {} }) {
    const session = onglet(t);
    const nv = 'a'.repeat(48);
    const visites = [];
    global.window = { location: { href: `https://jeux.test/x/?nv=${nv}`, assign: (u) => visites.push(u) } };
    t.after(() => { delete global.window; });
    const dans30 = new Date(Date.now() + 1800e3).toISOString();
    const routes = {
        [`GET /api/launch/${nv}`]: { status: 200, body: { interactif: { id: 'i1' }, config: {}, visiteur: { id: 'v1', pseudo: 'Tom', anonyme: true } } },
        [`POST /api/launch/${nv}/visiteur`]: rattacher,
        [`POST /api/launch/${nv}/joueur`]: joueur ?? { status: 401, body: { error: 'x', code: 'NON_IDENTIFIE' } },
        'POST /api/visiteur/reprendre': reprendre ?? { status: 200, body: { visiteur: { id: 'v1', pseudo: 'Tom', anonyme: true }, token: 'nvv2.verifie', expiresAt: dans30 } },
        'GET /api/visiteur/moi/progression': { status: 200, body: { totalXp: 0, medailles: 0, xpParTypologie: [] } },
        'POST /api/portail/interactifs/i1/lancer': { status: 201, body: { url: `https://jeux.test/x/?nv=${'c'.repeat(48)}`, etape: 'e1' } },
        ...autres,
    };
    const ouvrir = async () => {
        const api = makeApi(routes, { baseURL: 'https://musee.test' });
        api.auth.stockage.ecrire({ id: 'v1', pseudo: 'Tom', anonyme: true, token: 'nvv2.tom', expiresAt: dans30, appareil: 'nva1.tom', mode: 'invite' });
        await api.launch(nv);
        return api;
    };
    return { ouvrir, session, visites, nv, dans30 };
}

test('auth (#677) : l’invité part créer son compte, et revient avec son compte plutôt qu’en invité', async (t) => {
    const { ouvrir, visites, nv, dans30 } = jeuDUnInvite(t, {
        joueur: { status: 200, body: { visiteur: { id: 'v1', pseudo: 'Tom', anonyme: false }, token: 'nvv2.compte', expiresAt: new Date(Date.now() + 1800e3).toISOString(), appareil: 'nva1.neuf' } },
    });
    const api = await ouvrir();
    assert.equal((await api.auth.reprendre()).token, 'nvv2.tom', 'sans passage par la connexion : le joueur de l’appareil');
    await api.auth.allerCreerCompte();
    const appel = fetch.calls.find((c) => c.path === '/api/portail/interactifs/i1/lancer');
    assert.deepEqual([appel.body, appel.headers.Authorization], [{ lancement: nv }, 'Bearer nvv2.tom'], 'lancement neuf, à la même étape (#681)');
    assert.deepEqual(visites, [`https://musee.test/connexion?retour=${encodeURIComponent(`https://jeux.test/x/?nv=${'c'.repeat(48)}`)}&invite=1#connexion-creer`]);
    assert.ok(!visites[0].includes('nvv2.'), 'jamais le jeton du joueur dans l’adresse');

    const retour = await ouvrir();
    const joueur = await retour.auth.reprendre();
    assert.deepEqual([joueur.token, joueur.anonyme, joueur.mode, joueur.appareil], ['nvv2.compte', false, 'compte', 'nva1.neuf']);
    assert.equal(retour.auth.stockage.lire().token, 'nvv2.compte');
    assert.ok(dans30);
});

test('auth (#677) : création de compte annulée : le même invité, revérifié ; hors ligne, il reste utilisable', async (t) => {
    let reponse;
    const { ouvrir, dans30 } = jeuDUnInvite(t, { reprendre: () => reponse });
    reponse = { status: 200, body: { visiteur: { id: 'v1', pseudo: 'Tom', anonyme: true }, token: 'nvv2.verifie', expiresAt: dans30 } };
    await (await ouvrir()).auth.allerCreerCompte();
    let joueur = await (await ouvrir()).auth.reprendre();
    assert.deepEqual([joueur.id, joueur.token, joueur.appareil], ['v1', 'nvv2.verifie', 'nva1.tom']);

    reponse = { status: 503, body: {} };
    await (await ouvrir()).auth.allerCreerCompte();
    joueur = await (await ouvrir()).auth.reprendre();
    assert.equal(joueur.token, 'nvv2.tom');

    // Compte créé, mais plus remis (retour après le délai) : l'ancienne session de l'invité est fermée
    reponse = { status: 401, body: { code: 'NON_IDENTIFIE' } };
    await (await ouvrir()).auth.allerCreerCompte();
    const api = await ouvrir();
    assert.equal(await api.auth.reprendre(), null);
    assert.equal(api.auth.stockage.lire(), null);
});

test('auth (#677) : invité non rattaché à ce lancement : le lancement neuf le transmet, sinon la page reste', async (t) => {
    let url = `https://jeux.test/x/?nv=${'b'.repeat(48)}`;
    const { ouvrir, visites } = jeuDUnInvite(t, {
        rattacher: { status: 409, body: { error: 'x', code: 'DEJA_RATTACHE' } },
        autres: { 'POST /api/portail/interactifs/i1/lancer': () => (url ? { status: 200, body: { url } } : { status: 404, body: { code: 'INTROUVABLE' } }) },
    });
    await (await ouvrir()).auth.allerCreerCompte();
    assert.ok(visites[0].includes('b'.repeat(48)) && visites[0].includes('&invite=1'));
    url = null;
    await assert.rejects(async () => (await ouvrir()).auth.allerCreerCompte(), (e) => NavinumAPI.erreurs.est(e, 'NON_IDENTIFIE'));
    assert.equal(visites.length, 1, 'jamais vers un compte vide');
});

test('auth (#677) : l’invité du jeu devient le compte sur le portail, ses autres sessions fermées', async (t) => {
    const expiresAt = new Date(Date.now() + 1800e3).toISOString();
    let remise = { status: 200, body: { visiteur: { id: 'v1', pseudo: 'Tom', anonyme: true }, token: 'nvv2.remis', expiresAt, appareil: 'nva1.remis' } };
    const { ouvrir } = jeuDUnInvite(t, {
        joueur: () => remise,
        autres: { 'POST /api/visiteur/inscription': { status: 201, body: { visiteur: { id: 'v1', pseudo: 'Tom', anonyme: false }, token: 'nvv2.compte', expiresAt } } },
    });
    const portail = await ouvrir();
    portail.auth.stockage.ecrire({ id: 'autre', pseudo: 'Zoé', anonyme: true, token: 'nvv2.zoe', expiresAt }); // joueur du portail
    const lancement = portail.contexte;
    portail.contexte = null; // le portail lit le lancement du jeu sans s'y rattacher (#681)
    const invite = await portail.auth.inviteDuLancement(lancement);
    assert.equal(portail.auth.stockage.lire().id, 'autre', 'tant que le compte n’est pas créé, rien ne change sur le portail');
    const compte = await portail.auth.creerCompte({ email: 'a@b.test', motDePasse: 'secret-123', conditions: true, invite });
    const appel = fetch.calls.find((c) => c.path === '/api/visiteur/inscription');
    assert.equal(appel.headers.Authorization, 'Bearer nvv2.remis');
    assert.equal(appel.body.fermerAutresSessions, true);
    assert.ok(!fetch.calls.some((c) => c.path.endsWith('/visiteur')), 'le compte n’est pas rattaché à l’ancien lancement');
    assert.deepEqual([compte.id, compte.appareil, portail.auth.stockage.lire().id], ['v1', 'nva1.remis', 'v1']);

    await assert.rejects(() => portail.auth.creerCompte({ email: 'a@b.test', motDePasse: 'secret-123', conditions: true, invite: { ...invite, expiresAt: '2020-01-01T00:00:00Z' } }),
        (e) => NavinumAPI.erreurs.est(e, 'NON_IDENTIFIE'), 'invité périmé : pas de compte vide');
    remise = { status: 401, body: { code: 'NON_IDENTIFIE' } };
    await assert.rejects(() => portail.auth.inviteDuLancement(lancement), (e) => NavinumAPI.erreurs.est(e, 'NON_IDENTIFIE'));
});

test('auth oauth (#688) : l’invité du jeu transmis à la place du joueur du portail, périmé refusé', async (t) => {
    const { ouvrir, dans30 } = jeuDUnInvite(t, { autres: { 'POST /api/visiteur/oauth/google/demarrer': { status: 200, body: { url: 'https://fournisseur.test/' } } } });
    const portail = await ouvrir();
    const lieu = { href: 'https://musee.test/connexion?retour=x&invite=1#connexion-creer', assign(url) { this.parti = url; } };
    portail.auth.modeOAuth.lieu = () => lieu;
    await portail.auth.reprendre();
    const invite = { id: 'v2', pseudo: 'Ada', anonyme: true, token: 'nvv2.ada', expiresAt: dans30 };
    await assert.rejects(() => portail.auth.connecter({ mode: 'oauth', fournisseur: 'google', invite: { ...invite, expiresAt: '2020-01-01T00:00:00Z' } }),
        (e) => NavinumAPI.erreurs.est(e, 'NON_IDENTIFIE'));
    portail.auth.connecter({ mode: 'oauth', fournisseur: 'google', invite });
    await flush(); await flush();
    const depart = fetch.calls.filter((c) => c.path.endsWith('/demarrer'));
    assert.deepEqual(depart.map((c) => [c.headers.Authorization, c.body]),
        [['Bearer nvv2.ada', { retour: 'https://musee.test/connexion?retour=x&invite=1', memoriser: true, fermerAutresSessions: true }]]);
    assert.equal(lieu.parti, 'https://fournisseur.test/');
});

test('memoire (#688) : la mémoire de l’invité suit la personne dans son compte, jamais ailleurs', async (t) => {
    const memoires = { 'nvv2.tom': { niveau: 3 } };
    const jeton = (c) => c.headers.Authorization.slice(7);
    let arrive;
    const { ouvrir, visites, session, dans30 } = jeuDUnInvite(t, {
        reprendre: () => ({ status: 200, body: { visiteur: { id: 'v1', pseudo: 'Tom', anonyme: true }, token: 'nvv2.tom', expiresAt: new Date(Date.now() + 1800e3).toISOString() } }),
        joueur: () => (arrive ? { status: 200, body: { visiteur: arrive, token: `nvv2.${arrive.id}`, expiresAt: dans30, appareil: 'nva1.x' } } : { status: 401, body: { code: 'NON_IDENTIFIE' } }),
        autres: {
            'GET /api/visiteur/moi/memoire/i1': (c) => ({ status: 200, body: { etat: memoires[jeton(c)] ?? null } }),
            'PUT /api/visiteur/moi/memoire/i1': (c) => { memoires[jeton(c)] = c.body.etat; return { status: 200, body: { etat: c.body.etat } }; },
            'DELETE /api/visiteur/moi/memoire/i1': (c) => { delete memoires[jeton(c)]; return { status: 204, body: '' }; },
        },
    });
    const allerRetour = async (visiteur) => {
        arrive = null;
        const depart = await ouvrir();
        await depart.auth.allerSeConnecter({ rubrique: 'compte' });
        arrive = visiteur;
        const api = await ouvrir();
        return { api, joueur: await api.auth.reprendre() };
    };

    // Compte sans mémoire : celle de l'invité devient la sienne, sans rien coder dans le jeu
    let { api, joueur } = await allerRetour({ id: 'neuf', pseudo: 'Zoé', anonyme: false });
    assert.match(visites[0], /&invite=compte#connexion-compte$/);
    assert.equal(joueur.id, 'neuf');
    assert.deepEqual(await api.memoire.lire(), { niveau: 3 });
    assert.deepEqual([memoires['nvv2.neuf'], api.memoire.attente()], [{ niveau: 3 }, null]);
    await api.memoire.effacer();
    assert.equal(await api.memoire.lire(), null, 'recommencer de zéro');

    // Compte qui en a une : la sienne, et le jeu peut réunir les deux
    memoires['nvv2.ancien'] = { niveau: 8 };
    ({ api } = await allerRetour({ id: 'ancien', pseudo: 'Zoé', anonyme: false }));
    assert.deepEqual([await api.memoire.lire(), api.memoire.attente()], [{ niveau: 8 }, { niveau: 3 }]);
    await api.memoire.effacer();
    assert.deepEqual([await api.memoire.lire(), api.memoire.attente()], [null, null], 'effacée : elle ne revient pas');

    // Renoncé, devenu le compte lui-même, ou un autre invité : rien à réunir
    ({ api, joueur } = await allerRetour(null));
    assert.deepEqual([joueur.id, api.memoire.attente(), await api.memoire.lire()], ['v1', null, { niveau: 3 }]);
    ({ api } = await allerRetour({ id: 'v1', pseudo: 'Tom', anonyme: false }));
    assert.equal(api.memoire.attente(), null);
    ({ api } = await allerRetour({ id: 'autre', pseudo: 'Ada', anonyme: true }));
    assert.deepEqual([api.memoire.attente(), await api.memoire.lire()], [null, null]);

    api.auth.oublier(); // « Ce n'est pas moi »
    assert.ok(!session.has('navinum.memoireEnAttente'));
});

test('auth (#688) : sans lancement neuf, un invité peut toujours se connecter ; hors ligne, la page reste', async (t) => {
    let reponse = { status: 404, body: { code: 'INTROUVABLE' } };
    const { ouvrir, visites, nv } = jeuDUnInvite(t, { autres: { 'POST /api/portail/interactifs/i1/lancer': () => reponse } });
    await (await ouvrir()).auth.allerSeConnecter();
    assert.deepEqual(visites, [`https://musee.test/connexion?retour=${encodeURIComponent(`https://jeux.test/x/?nv=${nv}`)}#connexion-compte`]);
    reponse = { status: 503, body: {} };
    await assert.rejects(async () => (await ouvrir()).auth.allerSeConnecter());
    assert.equal(visites.length, 1);
});

test('auth (#677) : invité devenu un compte ailleurs : reconnu au rattachement', async (t) => {
    const { ouvrir } = jeuDUnInvite(t, { rattacher: { status: 200, body: { visiteur: { id: 'v1', pseudo: 'Tom', anonyme: false } } } });
    const api = await ouvrir();
    const joueur = await api.auth.reprendre();
    assert.deepEqual([joueur.anonyme, joueur.mode, api.auth.stockage.lire().anonyme], [false, 'compte', false]);
});

test('coins (#677) : actions du profil sans joueur, invité, compte, appareil partagé', async (t) => {
    const { ouvrir, visites } = jeuDUnInvite(t, {});
    const api = await ouvrir();
    api.auth.stockage.effacer();
    const { vue, fabrique } = vueSimulee();
    const ordre = [];
    const bandeau = new NavinumAPI.Bandeau(api, { vue: fabrique });
    const actions = () => { const e = vue.dernier(); return [e.choisirPseudo, e.seConnecter, e.creerCompte]; };
    bandeau.afficher({ document: null, avantConnexion: async () => { ordre.push('garde'); } });
    assert.deepEqual(actions(), [false, true, true], 'sans joueur');
    bandeau.proposerPseudo(() => ordre.push('pseudo'));
    assert.deepEqual(actions(), [true, true, true], 'le jeu sait demander un pseudo');
    bandeau.panneau(true);
    await bandeau.compte('pseudo');
    assert.deepEqual([ordre, vue.dernier().panneauOuvert, visites.length], [['pseudo'], false, 0]);
    await bandeau.compte('connexion');
    assert.deepEqual(ordre, ['pseudo', 'garde'], 'le jeu garde sa progression avant de partir');
    assert.match(visites[0], /#connexion-compte$/);
    await bandeau.compte('creer');
    assert.match(visites[1], /#connexion-creer$/);
    assert.ok(!visites[1].includes('invite=1'), 'personne à transmettre');
    await bandeau.compte('autre');
    assert.equal(visites.length, 2);

    const invite = { id: 'v1', pseudo: 'Tom', anonyme: true, token: 'nvv2.tom' };
    api.auth.joueurCourant = invite;
    api.auth.notifier(invite);
    assert.deepEqual(actions(), [false, true, true], 'invité : les deux choix (#688)');
    api.auth.stockage.ecrire({ ...invite, expiresAt: new Date(Date.now() + 1800e3).toISOString() });
    await bandeau.compte('connexion');
    assert.match(visites.pop(), /&invite=compte#connexion-compte$/);
    api.auth.allerCreerCompte = async () => { throw NavinumAPI.erreurs.creer('RESEAU'); };
    await bandeau.compte('creer');
    assert.deepEqual([vue.dernier().panneauOuvert, vue.dernier().notifications[0].type], [true, 'alerte'], 'échec dit dans le panneau');
    api.auth.notifier({ ...invite, anonyme: false });
    assert.deepEqual(actions(), [false, false, false], 'compte');

    api.contexte.config = { modeBorne: true };
    api.auth.joueurCourant = null;
    api.auth.notifier(null);
    assert.deepEqual(actions(), [false, false, false], 'appareil partagé');
    await bandeau.compte('connexion');
    assert.equal(visites.length, 2);
    bandeau.masquer();
});

test('memoire : l’interactif du lancement passe avant celui du manifeste', async () => {
    const api = makeApi({
        'POST /api/visiteur/invite': { status: 201, body: { visiteur: { id: 'v1', pseudo: 'Léa', anonyme: true }, token: 'nvv2.lea' } },
        'GET /api/visiteur/moi/memoire/lance': { status: 200, body: { etat: { niveau: 5 }, modifieeLe: null } },
    });
    await api.auth.connecter({ pseudo: 'Léa' });
    api.configuration.manifest = { id: 'manifeste' };
    api.contexte = { interactif: { id: 'lance' } };
    assert.deepEqual(await api.memoire.lire(), { niveau: 5 });
});

// --- Lancement ---------------------------------------------------------------------------------

test('launch : contexte, identify et configuration à chaud', async () => {
    const token = 'a'.repeat(48);
    const api = makeApi({
        [`GET /api/launch/${token}`]: { status: 200, body: { interactif: { id: 'i' }, exposition: { id: 'e', libelle: 'Expo', mode: 'sur_place' }, config: { duree: 20 }, visiteur: null, mercure: { hub: 'http://navinum.test/.well-known/mercure', jeton: 'jwt-config', topics: { config: '/navinum/parcours-interactif/p/config' } } } },
        [`POST /api/launch/${token}/visiteur`]: { status: 200, body: { visiteur: { id: 'v1', pseudo: 'Léa', anonyme: true } } },
    });
    const ctx = await api.launch(token);
    assert.equal(ctx.config.duree, 20);
    assert.equal(ctx.exposition.mode, 'sur_place', 'mode de visite de l’exposition (#313)');

    assert.equal((await ctx.identify('nvv1.v1.sig')).pseudo, 'Léa');
    assert.equal(ctx.visiteur.id, 'v1');
    assert.equal(fetch.calls.at(-1).headers.Authorization, 'Bearer nvv1.v1.sig');

    const configs = [];
    const stop = ctx.onConfigChange((c) => configs.push(c.duree));
    await flush();
    const es = FakeHub.instances[0];
    assert.deepEqual(es.topics, ['/navinum/parcours-interactif/p/config']);
    assert.equal(es.headers.Authorization, 'Bearer jwt-config', 'canal privé de la configuration');
    es.emit(env('config', { config: { duree: 45 } }));
    es.emit({ config: { duree: 99 } });
    await flush();
    assert.deepEqual(configs, [45]);
    stop();
    assert.equal(es.closed, true);
});

test('launch : sur un poste du musée, le contexte le dit et l’écran signale qu’il est là (#128)', async (t) => {
    const token = 'b'.repeat(48);
    const contexte = (poste) => ({ status: 200, body: { interactif: { id: 'i' }, config: {}, ...poste } });
    const signes = () => fetch.calls.filter((c) => c.path.endsWith('/poste') || c.path.endsWith('/poste/contact')).length;
    const tic = async () => { t.mock.timers.tick(5 * 60 * 1000); await new Promise((r) => { setImmediate(r); }); };
    t.mock.timers.enable({ apis: ['setInterval'] });

    assert.equal((await makeApi({ [`GET /api/launch/${token}`]: contexte({}) }).launch(token)).poste, null);
    await tic();
    assert.equal(signes(), 0, 'rien sur l’appareil d’un visiteur');

    let reponse = { status: 204, body: null };
    const api = makeApi({
        [`GET /api/launch/${token}`]: contexte({ poste: { id: 'p', nom: 'Entrée' } }),
        [`POST /api/launch/${token}/poste`]: () => reponse,
        'POST /api/portail/poste/contact': { status: 204, body: null },
    });
    assert.deepEqual((await api.launch(token)).poste, { id: 'p', nom: 'Entrée' });
    await tic();
    reponse = { status: 503, body: { error: 'Indisponible' } };
    await tic();
    assert.equal(signes(), 2, 'une panne n’arrête pas');
    reponse = { status: 410, body: { error: 'Jeton de lancement expiré', code: 'LIEN_EXPIRE' } };
    await tic();
    await tic();
    assert.equal(signes(), 3, 'arrêté : le lancement ne vaut plus');
    await api.portails.contactDuPoste();
    assert.equal(signes(), 4, 'page du portail');
});

test('launch sans jeton : null (mode autonome)', async () => {
    const api = makeApi({});
    assert.equal(await api.launches.resolve(null), null);
});

// --- Manifeste ---------------------------------------------------------------------------------

test('interactifs.chargerManifeste : valeurs par défaut du configSchema', async () => {
    const api = makeApi({
        'GET /quiz/navinum.json': { status: 200, body: { libelle: 'Quiz', configSchema: { type: 'object', properties: {
            duree: { type: 'integer', default: 20 },
            options: { type: 'object', properties: { son: { type: 'boolean', default: true } } },
            sansDefaut: { type: 'string' },
        } } } },
    });
    const { manifest, defaults } = await api.interactifs.chargerManifeste('/quiz/navinum.json');
    assert.equal(manifest.libelle, 'Quiz');
    assert.deepEqual(defaults, { duree: 20, options: { son: true } });
});

// --- Messages d'erreur ---------------------------------------------------------------------------

test('le message d’erreur du serveur est transmis (et non remplacé par « Données invalides »)', async () => {
    const api = makeApi({
        'POST /api/session/G/join': { status: 409, body: { error: 'Une partie est en cours dans ce groupe : attends la fin ou choisis un autre groupe.' } },
        'POST /api/session/H/join': { status: 400, body: { error: 'Nom du joueur manquant' } },
        'POST /api/essai': { status: 422, contentType: 'application/problem+json', body: { detail: 'nom: Un élément avec ce nom existe déjà.' } },
    });

    const conflit = await api.sessions.join('G', { playerName: 'Ana' }).catch((e) => e);
    assert.ok(conflit instanceof NavinumAPI.NavinumAPIError);
    assert.equal(conflit.status, 409);
    assert.match(conflit.message, /partie est en cours/);

    const invalide = await api.sessions.join('H', {}).catch((e) => e);
    assert.ok(invalide instanceof NavinumAPI.ValidationError);
    assert.equal(invalide.message, 'Nom du joueur manquant');

    const doublon = await api.client.post('/api/essai', { nom: 'Classe' }).catch((e) => e);
    assert.ok(doublon instanceof NavinumAPI.ValidationError);
    assert.match(doublon.message, /existe déjà/);
});

// --- Module d'erreurs --------------------------------------------------------------------------

test('erreurs.decrire : un code stable par cas (réseau, 401, 404, 409, 410, 422, 500, inconnu)', async () => {
    const api = makeApi({
        'GET /api/r401': { status: 401, body: { error: 'Jeton visiteur absent ou invalide' } },
        'GET /api/r404': { status: 404, body: 'introuvable', contentType: 'text/html' },
        'GET /api/r409': { status: 409, body: { error: 'Conflit quelconque' } },
        'GET /api/r410': { status: 410, body: { error: 'Jeton de lancement expiré' } },
        'GET /api/r422': { status: 422, contentType: 'application/problem+json', body: { detail: 'nom: obligatoire', violations: [{ propertyPath: 'nom' }] } },
        'GET /api/r500': { status: 500, body: '' , contentType: 'text/plain' },
        'GET /api/reseau': { throw: new TypeError('Failed to fetch') },
    });
    const decrire = async (p) => NavinumAPI.erreurs.decrire(await api.client.get(p).catch((e) => e));

    const reseau = await decrire('/api/reseau');
    assert.equal(reseau.code, 'RESEAU');
    assert.equal(reseau.reessayable, true);
    assert.equal(reseau.action, 'REESSAYER');
    assert.match(reseau.message, /ne répond pas/);

    assert.equal((await decrire('/api/r401')).code, 'NON_IDENTIFIE');
    assert.equal((await decrire('/api/r401')).action, 'SE_RECONNECTER');
    const introuvable = await decrire('/api/r404');
    assert.equal(introuvable.code, 'INTROUVABLE');
    assert.equal(introuvable.status, 404);
    assert.equal(introuvable.message, 'introuvable', 'texte court du serveur conservé');
    assert.equal((await decrire('/api/r409')).code, 'CONFLIT');
    assert.equal((await decrire('/api/r409')).message, 'Conflit quelconque');
    const expire = await decrire('/api/r410');
    assert.equal(expire.code, 'LIEN_EXPIRE');
    assert.equal(expire.action, 'RELANCER');
    const invalide = await decrire('/api/r422');
    assert.equal(invalide.code, 'VALIDATION');
    assert.equal(invalide.status, 422);
    assert.equal(invalide.message, 'nom: obligatoire');
    assert.deepEqual(invalide.details, [{ propertyPath: 'nom' }]);
    const serveur = await decrire('/api/r500');
    assert.equal(serveur.code, 'SERVEUR');
    assert.match(serveur.message, /problème/);

    const inconnu = NavinumAPI.erreurs.decrire(new Error('boum'));
    assert.equal(inconnu.code, 'INCONNU');
    assert.equal(NavinumAPI.erreurs.decrire('texte').code, 'INCONNU');
});

test('erreurs : le code métier du serveur est prioritaire ; creer() et est()', async () => {
    const api = makeApi({
        'POST /api/session/G/join': { status: 409, body: { error: 'Une partie est en cours dans ce groupe.', code: 'PARTIE_EN_COURS' } },
        'GET /api/launch/x': { status: 404, body: { error: 'Jeton de lancement inconnu', code: 'LIEN_INVALIDE' } },
    });
    const err = await api.sessions.join('G', { playerName: 'Ana' }).catch((e) => e);
    assert.equal(err.code, 'PARTIE_EN_COURS');
    const info = NavinumAPI.erreurs.decrire(err);
    assert.equal(info.titre, 'Partie en cours');
    assert.equal(info.action, 'CHOISIR_AUTRE_GROUPE');
    assert.equal(NavinumAPI.erreurs.decrire(await api.launches.get('x').catch((e) => e)).code, 'LIEN_INVALIDE');

    const complet = NavinumAPI.erreurs.creer('GROUPE_COMPLET', 'Ce groupe est complet (8 joueurs maximum).');
    assert.ok(NavinumAPI.erreurs.est(complet, 'GROUPE_COMPLET', 'PARTIE_EN_COURS'));
    assert.equal(NavinumAPI.erreurs.decrire(complet).message, 'Ce groupe est complet (8 joueurs maximum).');
    assert.equal(NavinumAPI.erreurs.decrire(NavinumAPI.erreurs.creer('GROUPE_COMPLET')).message, NavinumAPI.erreurs.codes.GROUPE_COMPLET.message);
    assert.equal(NavinumAPI.erreurs.decrire({ code: 'PAS_UNE_ERREUR' }).code, 'INCONNU');
});

test('api.onError : appelé une fois par erreur (après les tentatives), jamais bloquant', async () => {
    const api = makeApi({ 'GET /api/x': { status: 500, body: { error: 'oups' } } }, { retryAttempts: 2, retryDelay: 1 });
    const vus = [];
    const stop = api.onError((info) => vus.push(info.code));
    api.onError(() => { throw new Error('écouteur cassé'); });
    await assert.rejects(() => api.client.get('/api/x'), NavinumAPI.ServerError);
    assert.deepEqual(vus, ['SERVEUR']);
    stop();
    await api.client.get('/api/x').catch(() => {});
    assert.deepEqual(vus, ['SERVEUR']);
});

// --- Sessions : identifiants encodés -------------------------------------------------------------

test('sessions : le nom du groupe est encodé dans l’URL (?, #, /)', async () => {
    const api = makeApi({ 'POST /api/session/Salle ?#1/join': { status: 200, body: { session: { players: [] } } } });
    await api.sessions.join('Salle ?#1', { playerName: 'Ana' });
    assert.equal(fetch.calls[0].path, '/api/session/Salle ?#1/join');
    assert.equal(fetch.calls[0].search, '');
});

// --- Module d'authentification -----------------------------------------------------------------

test('auth.connecter (invité) : jeton visiteur, rattachement au lancement, onChange, oublier', async () => {
    const token = 'b'.repeat(48);
    const api = makeApi({
        [`GET /api/launch/${token}`]: { status: 200, body: { interactif: { id: 'i' }, config: {}, visiteur: null, mercure: null } },
        [`POST /api/launch/${token}/visiteur`]: { status: 200, body: { visiteur: { id: 'v1', pseudo: 'Léa', anonyme: true } } },
        'POST /api/visiteur/invite': (call) => ({ status: 201, body: { visiteur: { id: 'v1', pseudo: call.body.pseudo, anonyme: true }, token: 'nvv1.v1.sig' } }),
    });
    assert.deepEqual(api.auth.modes(), ['invite', 'compte', 'oauth']);
    const ctx = await api.launch(token);
    const changements = [];
    api.auth.onChange((j) => changements.push(j && j.pseudo));

    const joueur = await api.auth.connecter({ pseudo: 'Léa' });
    assert.equal(joueur.token, 'nvv1.v1.sig');
    assert.equal(joueur.mode, 'invite');
    assert.equal(joueur.rattache, true);
    assert.equal(ctx.visiteur.id, 'v1', 'partie rattachée au joueur');
    assert.equal(fetch.calls.at(-1).headers.Authorization, 'Bearer nvv1.v1.sig');
    assert.equal(api.auth.joueur().pseudo, 'Léa');

    api.auth.oublier();
    assert.equal(api.auth.joueur(), null);
    assert.deepEqual(changements, ['Léa', null]);
});

test('auth : rattachement refusé non bloquant ; modes à venir et personnalisés', async () => {
    const api = makeApi({
        'POST /api/visiteur/invite': { status: 201, body: { visiteur: { id: 'v1', pseudo: 'Tom' }, token: 't' } },
    });
    const lancement = { identify: async () => { throw new Error('409'); } };
    const joueur = await api.auth.connecter({ pseudo: 'Tom', lancement });
    assert.equal(joueur.rattache, false);

    const rfid = await api.auth.connecter({ mode: 'rfid' }).catch((e) => e);
    assert.equal(NavinumAPI.erreurs.decrire(rfid).code, 'MODE_INDISPONIBLE');
    assert.match(rfid.message, /que sur un écran du musée/);

    api.auth.ajouterMode('borne', async () => ({ id: 'b', pseudo: 'Borne', anonyme: true, token: 'tb' }));
    assert.equal((await api.auth.connecter({ mode: 'borne' })).pseudo, 'Borne');
    api.auth.ajouterMode('casse', async () => ({ id: 'c', pseudo: 'C' }));
    await assert.rejects(() => api.auth.connecter({ mode: 'casse' }), NavinumAPI.ValidationError);
});

// --- Médaille demandée par l'interactif ----------------------------------------------------------

test('ctx.demanderMedaille : POST /medailles, refus décrits par le module d’erreurs', async () => {
    const token = 'c'.repeat(48);
    const api = makeApi({
        [`GET /api/launch/${token}`]: { status: 200, body: { interactif: { id: 'i' }, config: {}, visiteur: { id: 'v1' }, mercure: null } },
        [`POST /api/launch/${token}/medailles`]: (call) => (call.body.medaille === 'Explorateur'
            ? { status: 200, body: { medaille: { libelle: 'Explorateur' }, nouvelle: true, totalXp: 10 } }
            : { status: 403, body: { error: 'La médaille « Or » ne peut pas être attribuée par cet interactif.', code: 'MEDAILLE_NON_ATTRIBUABLE' } }),
    });
    const ctx = await api.launch(token);
    const ok = await ctx.demanderMedaille(' Explorateur ');
    assert.equal(ok.nouvelle, true);
    assert.deepEqual(fetch.calls.at(-1).body, { medaille: 'Explorateur' });

    const refus = await ctx.demanderMedaille('Or').catch((e) => e);
    const info = NavinumAPI.erreurs.decrire(refus);
    assert.equal(info.code, 'MEDAILLE_NON_ATTRIBUABLE');
    assert.match(info.message, /Or/);
    await assert.rejects(() => ctx.demanderMedaille(''), NavinumAPI.ValidationError);
    assert.equal(NavinumAPI.erreurs.decrire(NavinumAPI.erreurs.creer('SCORE_REFUSE')).titre, 'Score refusé');
});

// --- Module gamification -----------------------------------------------------------------------

test('gamification : événements → gains notifiés et cumulés ; mode autonome sans effet', async () => {
    const token = 'e'.repeat(48);
    const api = makeApi({
        [`GET /api/launch/${token}`]: { status: 200, body: { interactif: { id: 'i' }, config: {}, visiteur: null, mercure: null } },
        [`POST /api/launch/${token}/events`]: (call) => ({ status: 202, body: { accepted: true, gamification: call.body.type === 'quiz.completed'
            ? { xp: [{ typologie: 'Joueur', points: 80 }, { typologie: 'Général', points: 20 }], medailles: [{ libelle: 'Sans faute' }], totalXp: 300 }
            : { xp: [], medailles: [], totalXp: 200 } } }),
        [`POST /api/launch/${token}/medailles`]: { status: 200, body: { medaille: { libelle: 'Explorateur' }, nouvelle: true, totalXp: 300 } },
        [`POST /api/launch/${token}/visiteur`]: { status: 200, body: {} },
    });
    assert.equal(await api.gamification.evenement('quiz.started'), null, 'mode autonome : rien');

    await api.launch(token);
    const notifies = [];
    api.gamification.onGains((g) => notifies.push(g.medailles.map((m) => m.libelle).join(',') || g.xp.length));

    assert.deepEqual((await api.gamification.evenement('quiz.started', {})).xp, []);
    const gains = await api.gamification.evenement('quiz.completed', { score: 8 });
    assert.equal(gains.totalXp, 300);
    await api.gamification.demanderMedaille('Explorateur');
    assert.deepEqual(notifies, ['Sans faute', 'Explorateur'], 'événement sans gain : pas de notification');
    assert.deepEqual(api.gamification.bilan(), { xp: 100, medailles: [{ libelle: 'Sans faute' }, { libelle: 'Explorateur' }], totalXp: 300 });

    // Jamais bloquant : une erreur réseau rend null
    fetch.calls.length = 0;
    global.fetch = fakeFetch({ [`POST /api/launch/${token}/events`]: { throw: new TypeError('Failed to fetch') } });
    assert.equal(await api.gamification.evenement('quiz.answered', {}), null);
});

test('gamification : un même résultat renvoyé (réseau, double appui) est cumulé et annoncé une seule fois (#563)', async () => {
    const token = 'f'.repeat(48);
    const url = `POST /api/launch/${token}/events`;
    let coupures = 1;
    const reponse = (rang) => ({ accepted: true, resultat: `r${rang}`, gamification: { xp: [{ typologie: 'Joueur', points: 30 * rang }], medailles: [], totalXp: 30 * rang } });
    const api = makeApi({
        [`GET /api/launch/${token}`]: { status: 200, body: { interactif: { id: 'i' }, config: {}, visiteur: null, mercure: null } },
        // Première réponse perdue en route : la librairie renvoie la même requête, le serveur rend la même réponse
        [url]: (call) => (coupures-- > 0 ? { throw: new TypeError('Failed to fetch') } : { status: 202, body: reponse(call.body.payload.epreuveRang) }),
    });
    api.config.retryAttempts = 2;
    api.config.retryDelay = 1;
    await api.launch(token);
    const annonces = [];
    api.gamification.onGains((g) => annonces.push(g.xp[0].points));

    const premier = await api.gamification.evenement('epreuve.terminee', { groupe: 'G', epreuveRang: 1 });
    const envois = fetch.calls.filter((c) => `${c.method} ${c.path}` === url);
    assert.equal(envois.length, 2, 'renvoyé après la coupure');
    assert.deepEqual(envois[0].body, envois[1].body, 'même résultat');
    assert.deepEqual(await api.gamification.evenement('epreuve.terminee', { groupe: 'G', epreuveRang: 1 }), premier, 'double appui : mêmes gains');
    assert.deepEqual(annonces, [30]);
    assert.equal(api.gamification.bilan().xp, 30);

    await api.gamification.evenement('epreuve.terminee', { groupe: 'G', epreuveRang: 2 });
    assert.deepEqual([annonces, api.gamification.bilan().xp], [[30, 60], 90], 'épreuve suivante : un autre résultat');
});

/** Partie dont Alice a fini sa part, Bob non ; le serveur garde son résultat jusqu'à la fin de l'épreuve (#609). */
async function partieFinieAvantLesAutres(groupe) {
    const token = 'a'.repeat(48);
    const { etat, routes } = serveurPartie(groupe);
    const envois = [];
    const juge = { fini: false };
    const gains = { xp: [{ typologie: 'Joueur', points: 40 }], medailles: [], totalXp: 40 };
    routes[`GET /api/launch/${token}`] = { status: 200, body: { interactif: { id: 'i' }, config: {}, visiteur: null, mercure: null } };
    routes[`POST /api/launch/${token}/visiteur`] = { status: 200, body: {} };
    routes[`POST /api/launch/${token}/events`] = (call) => {
        envois.push(call.body);
        return { status: 202, body: juge.fini ? { accepted: true, resultat: 'r1', gamification: gains }
            : { accepted: true, enAttente: true, gamification: { xp: [], medailles: [], totalXp: 0 } } };
    };
    const api = connecter(makeApi(routes), 'Alice');
    await api.launch(token);
    const partie = api.multijoueur.partie();
    await partie.rejoindre(groupe, 'Alice');
    await flush();
    const epreuve = (fin) => ({ cle: '/questions', total: 2, mode: 'course', partage: false, resolus: {}, fin, resultat: fin ? 'termine' : null, gagnant: fin ? 'Alice' : null });
    const session = (fin) => ({ ...etat.session, status: fin ? 'finished' : 'playing', epreuve: epreuve(fin) });
    partie.recevoir(session(null));
    await partie.terminer();
    return { api, partie, envois, gains, finir: () => { juge.fini = true; partie.recevoir(session(9000)); } };
}

test('gamification (#609) : fini avant les autres, resultat() attend la fin de l’épreuve et rend les vrais gains', async () => {
    const { api, partie, envois, gains, finir } = await partieFinieAvantLesAutres('Attente');
    const annonces = [];
    const attentes = [];
    api.gamification.onGains((g) => annonces.push(g.totalXp));
    let rendu = null;
    const promesse = api.gamification.resultat(partie, 'quiz.completed', (e) => ({ gagnant: e.gagnant }), { surAttente: (g) => attentes.push(g.enAttente) }).then((g) => { rendu = g; });
    await flush();
    assert.deepEqual([attentes, rendu, annonces, envois], [[true], null, [], [{ type: 'quiz.completed', payload: { gagnant: null, groupe: 'Attente' } }]]);

    finir();
    await promesse;
    assert.deepEqual(rendu, gains);
    assert.deepEqual(envois[1], { type: 'quiz.completed', payload: { gagnant: 'Alice', groupe: 'Attente' } }, 'données relues à la fin');
    assert.deepEqual([annonces, api.gamification.bilan().xp, envois.length], [[40], 40, 2], 'annoncé une fois');
    assert.deepEqual(await api.gamification.resultat(partie, 'quiz.completed'), gains, 'partie finie : tout de suite');
});

test('gamification (#609) : resultat() ne renvoie rien quand le joueur sort avant la fin, le serveur le crédite', async () => {
    const { api, partie, envois } = await partieFinieAvantLesAutres('Sortie');
    const promesse = api.gamification.resultat(partie, 'quiz.completed');
    await flush();
    await partie.quitter();
    assert.equal((await promesse).enAttente, true);
    assert.equal(envois.length, 1);
    assert.equal(partie.ecouteurs.length, 0, 'plus d’écoute');
});

test('auth : la logique de session est dans le module, pas dans api.visiteurs', async () => {
    const api = makeApi({ 'POST /api/visiteur/invite': (call) => ({ status: 201, body: { visiteur: { id: 'v1', pseudo: call.body.pseudo }, token: 't', expiresAt: new Date(Date.now() + 1800e3).toISOString(), appareil: 'nva1.x' } }) });
    const joueur = await api.auth.connecter({ pseudo: 'Ana' });
    assert.equal(api.auth.stockage.lire().appareil, 'nva1.x');
    assert.equal(api.auth.joueur(), joueur);
    assert.equal(typeof api.visiteurs.entretenir, 'undefined', 'plus de logique de session dans la ressource');
});

test('points d’entrée par module (package.json exports) : chargeables seuls', async () => {
    const pkg = require(path.join(__dirname, '..', 'package.json'));
    for (const [nom, cible] of Object.entries(pkg.exports)) {
        if (nom.includes('*') || nom === './package.json' || typeof cible !== 'string') continue;
        const mod = await import(path.join(__dirname, '..', cible));
        assert.ok(mod.default, `${nom} exporte un défaut`);
    }
    const { erreurs } = await import(path.join(__dirname, '..', pkg.exports['./erreurs']));
    assert.equal(erreurs.decrire(new TypeError('Failed to fetch')).code, 'RESEAU');
});

// --- Module multijoueur ------------------------------------------------------------------------

/** Joueur connecté (#58) : la partie joint son jeton visiteur (`nvv2.<nom>`) à chaque appel de session. */
function connecter(api, nom) {
    api.auth.joueurCourant = { id: `v-${nom}`, pseudo: nom, anonyme: true, token: `nvv2.${nom}`, expiresAt: new Date(Date.now() + 3600e3).toISOString() };
    return api;
}

/** Joueur désigné par le jeton visiteur d'une requête simulée. */
const qui = (call) => String(call.headers.Authorization || '').replace(/^Bearer nvv2\./, '') || null;

/** Serveur de sessions simulé (un groupe), qui publie chaque changement sur Mercure. */
function serveurPartie(groupe) {
    const etat = { session: null, departs: [], refuserDemarrage: false, signaux: [], partage: { etat: null, version: 0 } };
    const topic = `/navinum/parties/${groupe}`;
    const mercure = (joueur) => ({ hub: 'http://navinum.test/.well-known/mercure', jeton: `jwt-${joueur}`, expire: '', topics: { partie: topic } });
    const publier = () => FakeHub.ouvertes(topic)
        .forEach((es) => es.emit(env('partie.etat', { session: JSON.parse(JSON.stringify(etat.session)) })));
    const p = `/api/session/${groupe}`;
    const routes = {
        'POST /api/session/create': (call) => {
            etat.session = { id: groupe, interactif: call.body.interactif || null, status: 'lobby', variante: null, maxPlayers: 8, signaux: { intervalle: 40 }, players: [{ name: call.body.playerName, score: 0, isLeader: true }] };
            publier();
            return { status: 200, body: { session: etat.session, mercure: mercure(call.body.playerName) } };
        },
        [`POST ${p}/join`]: (call) => {
            if (!etat.session) return { status: 404, body: { error: 'Session non trouvée', code: 'SESSION_INTROUVABLE' } };
            etat.session.players.push({ name: call.body.playerName, score: 0, isLeader: false });
            publier();
            return { status: 200, body: { session: etat.session, mercure: mercure(call.body.playerName) } };
        },
        [`GET ${p}`]: () => (etat.session ? { status: 200, body: { session: etat.session } } : { status: 404, body: {} }),
        [`POST ${p}/start`]: (call) => {
            if (etat.refuserDemarrage) return { status: 403, body: { error: 'Seul le leader du groupe peut démarrer la partie.', code: 'NON_LEADER' } };
            Object.assign(etat.session, { status: 'playing', variante: call.body.variante, debut: 1_700_000_000_000 });
            publier();
            return { status: 200, body: { status: 'ok' } };
        },
        [`POST ${p}/score`]: (call) => {
            etat.session.players.find((j) => j.name === qui(call)).score = call.body.score;
            publier();
            return { status: 200, body: { status: 'ok' } };
        },
        [`POST ${p}/abonnement`]: (call) => ({ status: 200, body: { mercure: mercure(qui(call)) } }),
        [`POST ${p}/leave`]: (call) => { etat.departs.push(qui(call)); return { status: 200, body: { status: 'ok' } }; },
        [`GET ${p}/etat`]: () => ({ status: 200, body: etat.partage }),
        [`PUT ${p}/etat`]: (call) => {
            if (call.body.version !== etat.partage.version) return { status: 409, body: { error: 'L’état partagé a changé', code: 'CONFLIT' } };
            etat.partage = { etat: call.body.etat, version: etat.partage.version + 1 };
            FakeHub.ouvertes(topic).forEach((es) => es.emit(env('partie.etat-partage', { ...etat.partage, joueur: qui(call) })));
            return { status: 200, body: etat.partage };
        },
        [`POST ${p}/signal`]: (call) => {
            if (etat.refuserSignaux) return { status: 429, body: { error: 'Signaux trop rapprochés', code: 'TROP_DE_REQUETES' } };
            etat.signaux.push({ ...call.body, joueur: qui(call), t: Date.now() });
            FakeHub.ouvertes(topic).forEach((es) => es.emit(env('partie.signal', { joueur: qui(call), type: call.body.type, donnees: call.body.donnees })));
            return { status: 202, body: { status: 'ok' } };
        },
    };
    return { etat, routes, topic };
}

test('multijoueur : lobby, démarrage synchronisé, premier à l’objectif gagne pour tout le groupe', async () => {
    const { etat, routes, topic } = serveurPartie('Salle');
    const apiA = connecter(makeApi(routes), 'Alice');
    const apiB = connecter(new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null }), 'Bob');
    const objectif = (theme) => (theme === 'histoire' ? 3 : 10);
    const alice = apiA.multijoueur.partie({ objectif });
    const bob = apiB.multijoueur.partie({ objectif });
    const etapesAlice = [];
    alice.onChange((e, avant) => { if (e.etape !== avant.etape) etapesAlice.push(e.etape); });

    await alice.rejoindre(' Salle ', 'Alice');
    await bob.rejoindre('Salle', 'Bob');
    await flush(); await flush();
    const connexionAlice = FakeHub.instances.find((c) => c.headers.Authorization === 'Bearer jwt-Alice');
    assert.ok(connexionAlice, 'Alice suit le canal privé de sa partie avec son jeton');
    assert.deepEqual(connexionAlice.topics.slice(0, 2), [topic, `/.well-known/mercure/subscriptions/${encodeURIComponent(topic)}{/subscriber}`]);
    connexionAlice.emit({ type: 'Subscription', subscriber: 'b1', topic, active: true, payload: { joueur: 'Bob' } });
    connexionAlice.emit({ type: 'Subscription', subscriber: 'b2', topic, active: true, payload: { joueur: 'Bob' } });
    await flush();
    assert.deepEqual(alice.etat().presents, ['Bob'], 'présence sans doublon (deux onglets)');
    assert.equal(fetch.calls.filter((c) => c.path.startsWith('/api/rfid_groupes')).length, 0, 'entrée par nom sans catalogue des groupes (#476)');
    assert.deepEqual(alice.etat().joueurs.map((j) => `${j.nom}${j.leader ? '*' : ''}`), ['Alice*', 'Bob'], 'Alice voit Bob arriver');
    assert.equal(alice.etat().leader, true);
    assert.equal(bob.etat().leader, false);
    assert.equal(alice.etat().joueursMax, 8);

    await assert.rejects(() => bob.demarrer('histoire'), (e) => NavinumAPI.erreurs.est(e, 'NON_LEADER'));
    await alice.demarrer('histoire');
    await flush();
    assert.equal(bob.etat().etape, 'en_cours', 'Bob démarre avec Alice');
    assert.equal(bob.etat().debut, 1_700_000_000_000, 'début absolu publié par le serveur');
    assert.equal(bob.etat().variante, 'histoire');
    assert.equal(bob.etat().objectif, 3);

    await alice.marquerPoint();
    for (let i = 0; i < 3; i++) await bob.marquerPoint();
    await flush();
    assert.equal(bob.etat().victoire, true);
    assert.equal(alice.etat().etape, 'terminee', 'la partie se termine pour Alice');
    assert.equal(alice.etat().gagnant, 'Bob');
    assert.equal(alice.etat().victoire, false);
    assert.deepEqual(alice.etat().joueurs.map((j) => j.score), [1, 3]);
    assert.deepEqual(etapesAlice, ['lobby', 'en_cours', 'terminee']);

    await alice.quitter();
    assert.equal(alice.etat().etape, 'hors');
    assert.deepEqual(etat.departs, ['Alice']);
    assert.ok(FakeHub.instances.filter((es) => es.closed).length >= 1, 'abonnement fermé');
});

test('multijoueur (#357) : un joueur parti n’est plus dans presents, même encore dans la présence ; il y revient avec elle', async () => {
    const { etat, routes, topic } = serveurPartie('Partis');
    const apiA = connecter(makeApi(routes), 'Alice');
    const apiB = connecter(new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null }), 'Bob');
    const alice = apiA.multijoueur.partie();
    const bob = apiB.multijoueur.partie();
    await alice.rejoindre('Partis', 'Alice');
    await bob.rejoindre('Partis', 'Bob');
    await alice.demarrer('niveau-1');
    await flush(); await flush();
    let absences = 0;
    alice.surveillerAbsence = () => { absences += 1; };
    const hub = FakeHub.instances.find((c) => !c.closed && c.headers.Authorization === 'Bearer jwt-Alice');
    const presence = (actif, sub = 'b1') => hub.emit({ type: 'Subscription', subscriber: sub, topic, active: actif, payload: { joueur: 'Bob' } });
    const publier = () => FakeHub.ouvertes(topic).forEach((es) => es.emit(env('partie.etat', { session: JSON.parse(JSON.stringify(etat.session)) })));
    const changements = [];
    alice.onChange((e, avant) => { if (e.presents.join() !== avant.presents.join()) changements.push(e.presents.join()); });

    presence(true);
    await flush();
    assert.deepEqual(alice.etat().presents, ['Bob']);

    // Bob ferme sa page : le serveur le marque parti tout de suite, la présence le garde encore
    etat.session.players.find((j) => j.name === 'Bob').parti = true;
    publier();
    await flush();
    assert.equal(alice.etat().joueurs.find((j) => j.nom === 'Bob').parti, true);
    assert.deepEqual(alice.etat().presents, [], 'parti : plus présent, sans attendre la présence');

    // La présence le retire ensuite : la surveillance d'absence (parts réparties) est relancée comme avant
    presence(false);
    await flush();
    assert.deepEqual(alice.etat().presents, []);
    assert.equal(absences, 1, 'départ de la présence toujours suivi');

    // Il revient : présent dès que la session et la présence le montrent de nouveau, pas avant
    etat.session.players.find((j) => j.name === 'Bob').parti = false;
    publier();
    await flush();
    assert.deepEqual(alice.etat().presents, [], 'plus parti, mais pas encore dans la présence');
    presence(true, 'b2');
    await flush();
    assert.deepEqual(alice.etat().presents, ['Bob'], 'revenu');
    assert.deepEqual(changements, ['Bob', '', 'Bob'], 'onChange prévenu à chaque changement de presents');

    // Présence revenue avant la session : toujours parti tant que le serveur le dit
    etat.session.players.find((j) => j.name === 'Bob').parti = true;
    publier();
    await flush();
    presence(true, 'b3');
    await flush();
    assert.deepEqual(alice.etat().presents, []);
    await alice.quitter();
    assert.deepEqual(alice.etat().presents, [], 'hors du groupe : rien');
    await bob.quitter();
});

test('multijoueur (#58) : chaque appel de session porte le jeton visiteur du joueur ; sans joueur connecté, refus', async () => {
    const { etat, routes } = serveurPartie('Jeton');
    const api = makeApi(routes);
    const partie = api.multijoueur.partie({ objectif: 2 });
    await assert.rejects(() => partie.rejoindre('Jeton', 'Léa'), (e) => NavinumAPI.erreurs.est(e, 'NON_IDENTIFIE'));
    assert.equal(fetch.calls.filter((c) => c.path.startsWith('/api/session')).length, 0, 'rien envoyé sans joueur');

    connecter(api, 'Léa');
    await partie.rejoindre('Jeton', 'Léa');
    await partie.demarrer('histoire');
    api.auth.joueurCourant.token = 'nvv2.Léa'; // jeton relu à chaque appel (prolongé entre-temps)
    await partie.marquerPoint();
    await flush();
    await partie.quitter();
    const appels = fetch.calls.filter((c) => c.path.startsWith('/api/session'));
    assert.ok(appels.length >= 4);
    for (const c of appels) assert.equal(c.headers.Authorization, 'Bearer nvv2.Léa', `${c.method} ${c.path}`);
    assert.equal(fetch.calls.find((c) => c.path.endsWith('/score')).body.playerName, undefined, 'le nom ne désigne plus le joueur');
    assert.deepEqual(etat.departs, ['Léa']);
    assert.equal(NavinumAPI.erreurs.decrire(NavinumAPI.erreurs.creer('NOM_DEJA_PRIS')).action, 'CORRIGER');
});

test('multijoueur (#146) : la partie est celle de l’interactif + groupe ; l’interactif est repassé à chaque appel', async () => {
    const { routes } = serveurPartie('Mixte');
    const api = connecter(makeApi(routes), 'Léa');
    const partie = api.multijoueur.partie({ objectif: 2, interactif: 'i-7' });
    await partie.rejoindre('Mixte', 'Léa');
    await partie.demarrer('histoire');
    await partie.marquerPoint();
    await flush();
    await partie.quitter();
    const creation = fetch.calls.find((c) => c.path === '/api/session/create');
    assert.equal(creation.body.interactif, 'i-7', 'désigné à l’entrée (corps)');
    const suivants = fetch.calls.filter((c) => c.path.startsWith('/api/session/Mixte') && !c.path.endsWith('/join'));
    assert.ok(suivants.length >= 3);
    for (const c of suivants) assert.equal(new URLSearchParams(c.search).get('interactif'), 'i-7', `${c.method} ${c.path}`);
});

/** Serveur simulé d'un groupe privé (#105) : créé par l'hôte, rejoint par code, réglé, joueur exclu. */
function serveurInvitation() {
    const code = 'K7P2';
    const id = `#${code}`;
    const etat = { session: null, appels: [] };
    const topic = `/navinum/parties/${code}`;
    const mercure = (joueur) => ({ hub: 'http://navinum.test/.well-known/mercure', jeton: `jwt-${joueur}`, expire: '', topics: { partie: topic } });
    const publier = () => FakeHub.ouvertes(topic)
        .forEach((es) => es.emit(env('partie.etat', { session: JSON.parse(JSON.stringify(etat.session)) })));
    const reponse = (status, body) => ({ status, body });
    const p = `/api/session/${id}`;
    const routes = {
        'POST /api/session/create': (call) => {
            etat.session = {
                id: call.body.prive ? id : (call.body.sessionId || call.body.nom), nom: call.body.nom || 'Les Castors curieux', prive: call.body.prive, code,
                interactif: 'i-9', status: 'lobby', maxPlayers: 4, options: null, exclusions: [],
                players: [{ name: call.body.playerName, score: 0, isLeader: true }],
            };
            publier();
            return reponse(200, { sessionId: etat.session.id, session: etat.session, mercure: mercure(call.body.playerName) });
        },
        [`POST /api/session/code/${code}/join`]: (call) => {
            if (etat.session.exclusions.includes(qui(call))) return reponse(403, { error: 'L’hôte t’a retiré de ce groupe.', code: 'EXCLU' });
            etat.session.players.push({ name: call.body.playerName, score: 0, isLeader: false });
            publier();
            return reponse(200, { sessionId: id, session: etat.session, mercure: mercure(call.body.playerName) });
        },
        [`GET ${p}`]: () => reponse(200, { session: etat.session }),
        [`POST ${p}/reglages`]: (call) => {
            if (qui(call) !== 'Hôte') return reponse(403, { error: 'Seul l’hôte…', code: 'NON_LEADER' });
            if ('nom' in call.body) etat.session.nom = call.body.nom;
            if ('options' in call.body) etat.session.options = call.body.options;
            publier();
            return reponse(200, { session: etat.session });
        },
        [`POST ${p}/exclure`]: (call) => {
            etat.session.players = etat.session.players.filter((j) => j.name !== call.body.joueur);
            etat.session.exclusions.push(call.body.joueur);
            publier();
            return reponse(200, { session: etat.session });
        },
        [`POST ${p}/abonnement`]: (call) => reponse(200, { mercure: mercure(qui(call)) }),
        [`POST ${p}/leave`]: () => reponse(200, { status: 'ok' }),
    };
    return { etat, routes, code, id };
}

test('multijoueur (#105) : l’hôte crée un groupe privé, partage code et lien ; les invités entrent par le code', async () => {
    const { etat, routes, code, id } = serveurInvitation();
    const apiH = connecter(makeApi(routes), 'Hôte');
    const hote = apiH.multijoueur.partie({ interactif: 'i-9' });
    await hote.creer('Hôte');
    const creation = fetch.calls.find((c) => c.path === '/api/session/create');
    assert.equal(creation.body.prive, true, 'privé par défaut');
    assert.equal(creation.body.nom, undefined, 'nom généré par le serveur');
    assert.equal(creation.body.sessionId, undefined);
    assert.equal(fetch.calls.filter((c) => c.path.startsWith('/api/rfid_groupes')).length, 0, 'aucun catalogue des groupes');
    const e = hote.etat();
    assert.deepEqual([e.etape, e.groupe, e.nomGroupe, e.code, e.prive, e.leader, e.places, e.exclu], ['lobby', id, 'Les Castors curieux', code, true, true, 3, false]);
    assert.deepEqual(e.options, {});

    const lien = hote.lienInvitation('https://jeux.test/i/?nv=jeton-perso&mode=1#ecran');
    assert.equal(lien, `https://jeux.test/i/?mode=1&nvgroupe=${code}`, 'sans le jeton de lancement, propre à l’hôte');
    const apiL = connecter(new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null }), 'Léa');
    assert.equal(apiL.multijoueur.codeInvitation(lien.replace(code, code.toLowerCase())), code);
    assert.equal(apiL.multijoueur.codeInvitation('https://jeux.test/i/'), null);
    assert.equal(apiL.multijoueur.codeInvitation('pas une adresse'), null);

    const lea = apiL.multijoueur.partie();
    await lea.rejoindreParCode(apiL.multijoueur.codeInvitation(lien), 'Léa');
    await flush(); await flush();
    assert.deepEqual([lea.etat().groupe, lea.etat().nomGroupe, lea.etat().leader], [id, 'Les Castors curieux', false]);
    assert.deepEqual(hote.etat().joueurs.map((j) => j.nom), ['Hôte', 'Léa'], 'salle d’attente vivante');
    assert.equal(hote.etat().places, 2);

    await assert.rejects(() => lea.regler({ options: { niveau: 2 } }), (err) => NavinumAPI.erreurs.est(err, 'NON_LEADER'));
    await hote.regler({ nomGroupe: 'Les Archivistes', options: { niveau: 2 } });
    await flush();
    assert.deepEqual([lea.etat().nomGroupe, lea.etat().options], ['Les Archivistes', { niveau: 2 }], 'réglages publiés au groupe');
    const reglage = fetch.calls.find((c) => c.path === `${`/api/session/${id}`}/reglages`);
    assert.deepEqual(reglage.body, { nom: 'Les Archivistes', options: { niveau: 2 } });
    assert.equal(new URLSearchParams(reglage.search).get('interactif'), 'i-9', 'partie = interactif + identifiant');

    const etapesLea = [];
    lea.onChange((n) => etapesLea.push(n.etape));
    await hote.exclure('Léa');
    await flush();
    assert.deepEqual(hote.etat().joueurs.map((j) => j.nom), ['Hôte']);
    assert.deepEqual([lea.etat().etape, lea.etat().exclu, lea.etat().groupe], ['hors', true, null], 'Léa sait qu’elle a été exclue');
    assert.deepEqual(etapesLea, ['hors']);
    await assert.rejects(() => lea.rejoindreParCode(code, 'Léa'), (err) => NavinumAPI.erreurs.decrire(err).action === 'CHOISIR_AUTRE_GROUPE' && NavinumAPI.erreurs.est(err, 'EXCLU'));
    assert.equal(etat.session.players.length, 1);
    await assert.rejects(() => lea.rejoindreParCode(' ', 'Léa'), (err) => NavinumAPI.erreurs.est(err, 'VALIDATION'));
});

test('multijoueur (#105) : groupe public nommé, sans catalogue des groupes (#476) ; options réglées dès la création', async () => {
    const { routes } = serveurInvitation();
    routes['POST /api/session/Classe 4B/reglages'] = (call) => ({ status: 200, body: { session: { id: 'Classe 4B', nom: 'Classe 4B', prive: false, code: 'K7P2', maxPlayers: 4, options: call.body.options, players: [{ name: 'Hôte', isLeader: true }] } } });
    const api = connecter(makeApi(routes), 'Hôte');
    const partie = api.multijoueur.partie();
    await partie.creer('Hôte', { prive: false, nomGroupe: ' Classe 4B ', options: { duree: 5 } });
    const creation = fetch.calls.find((c) => c.path === '/api/session/create');
    assert.deepEqual([creation.body.prive, creation.body.nom, creation.body.rfidGroupeName], [false, 'Classe 4B', 'Classe 4B']);
    assert.equal(fetch.calls.filter((c) => c.path.startsWith('/api/rfid_groupes')).length, 0, 'aucun appel au catalogue des groupes');
    assert.deepEqual([partie.etat().groupe, partie.etat().prive, partie.etat().options], ['Classe 4B', false, { duree: 5 }]);
});

test('multijoueur : démarrage refusé → retour au lobby ; notre score jamais écrasé par un état plus ancien', async () => {
    const { etat, routes } = serveurPartie('Duo');
    const api = connecter(makeApi(routes), 'Léa');
    const partie = api.multijoueur.partie({ objectif: 5 });
    await partie.rejoindre('Duo', 'Léa');

    etat.refuserDemarrage = true;
    await assert.rejects(() => partie.demarrer('sciences'), (e) => NavinumAPI.erreurs.est(e, 'NON_LEADER'));
    assert.equal(partie.etat().etape, 'lobby');

    etat.refuserDemarrage = false;
    await partie.demarrer('sciences');
    await partie.marquerPoint();
    await partie.marquerPoint();
    // État relu, antérieur au dernier point
    partie.recevoir({ status: 'playing', players: [{ name: 'Léa', score: 1, isLeader: true }] });
    assert.equal(partie.etat().joueurs[0].score, 2);

    partie.terminer();
    assert.equal(partie.etat().etape, 'terminee');
    assert.equal(partie.etat().gagnant, null);
    await assert.rejects(() => partie.rejoindre('', 'Léa'), (e) => NavinumAPI.erreurs.est(e, 'VALIDATION'));
});

/** Score tenu comme le vrai serveur (#628) : le même ou le suivant, rien d'autre ; `pannes` : prochains envois perdus. */
function scoreStrict(groupe) {
    const serveur = serveurPartie(groupe);
    const { etat, routes } = serveur;
    etat.pannes = 0;
    etat.recus = [];
    routes[`POST /api/session/${groupe}/score`] = async (call) => {
        if (etat.pannes > 0) { etat.pannes--; return { throw: new TypeError('Failed to fetch') }; }
        const joueur = call.body.bot ? etat.session.bots.find((b) => b.id === call.body.bot) : etat.session.players.find((j) => j.name === qui(call));
        etat.recus.push(call.body.score);
        if (etat.plafond === joueur.score || call.body.score < joueur.score || call.body.score > joueur.score + 1) {
            return { status: 409, body: { error: 'Score refusé', code: 'SCORE_REFUSE' } };
        }
        joueur.score = call.body.score;
        return { status: 200, body: { status: 'ok' } };
    };
    return serveur;
}

test('multijoueur (#628) : envoi d’un point perdu → les points suivants passent, le score du serveur rattrape', async () => {
    const { etat, routes } = scoreStrict('Perdu');
    const api = connecter(makeApi(routes), 'Léa');
    const partie = api.multijoueur.partie({ objectif: 9 });
    await partie.rejoindre('Perdu', 'Léa');
    await partie.demarrer('a');
    await partie.marquerPoint();
    await flush();

    etat.pannes = 1;
    await partie.marquerPoint();
    await flush();
    assert.equal(etat.session.players[0].score, 1, 'point 2 perdu');
    await partie.marquerPoint();
    await attendre(10);
    assert.deepEqual(etat.recus, [1, 3, 2, 3], 'le 3 est refusé, puis 2 et 3 passent un par un');
    assert.equal(etat.session.players[0].score, 3);
    assert.equal(partie.etat().score, 3);

    // Plusieurs points d'affilée après une perte : un seul recalage, tout arrive
    etat.pannes = 1;
    for (let i = 0; i < 4; i++) await partie.marquerPoint();
    await attendre(30);
    assert.equal(etat.session.players[0].score, 7);
    assert.equal(partie.etat().score, 7);
    await partie.marquerPoint();
    await flush();
    assert.equal(etat.session.players[0].score, 8, 'la suite est normale');
    await partie.quitter();
});

test('multijoueur (#628) : le serveur reste juge : point refusé pour de bon → son score, sans boucle', async () => {
    const { etat, routes } = scoreStrict('Juge');
    const api = connecter(makeApi(routes), 'Léa');
    const partie = api.multijoueur.partie({ objectif: 9 });
    await partie.rejoindre('Juge', 'Léa');
    await partie.demarrer('a');
    await partie.marquerPoint();
    await flush();
    etat.plafond = 1; // n'accepte plus rien au-delà de 1
    await partie.marquerPoint();
    await partie.marquerPoint();
    await attendre(30);
    assert.equal(partie.etat().score, 1);
    assert.equal(partie.etat().joueurs[0].score, 1);
    assert.ok(etat.recus.length <= 5, `sans boucle (${etat.recus.length} envois)`);
    etat.plafond = undefined;
    await partie.marquerPoint();
    await flush();
    assert.deepEqual([etat.session.players[0].score, partie.etat().score], [2, 2], 'les points suivants passent');

    // Partie quittée ou finie côté serveur : rien n'est renvoyé
    etat.session.status = 'finished';
    etat.session.players[0].score = 0;
    const avant = etat.recus.length;
    await partie.marquerPoint();
    await attendre(10);
    assert.equal(etat.recus.length, avant + 1);
    await partie.quitter();
});

test('multijoueur (#628) : point d’un bot perdu → recalé comme celui du joueur', async () => {
    const { etat, routes } = scoreStrict('BotPerdu');
    const demarrer = routes['POST /api/session/BotPerdu/start'];
    routes['POST /api/session/BotPerdu/start'] = (call) => {
        etat.session.bots = [{ id: 'bot-1', name: 'Pinceau', bot: true, niveau: 'moyen', score: 0, pilotePar: 'Léa' }];
        return demarrer(call);
    };
    const api = connecter(makeApi(routes), 'Léa');
    const partie = api.multijoueur.partie({ objectif: 9 });
    await partie.rejoindre('BotPerdu', 'Léa');
    await partie.demarrer('a');
    await flush();
    etat.pannes = 1;
    await partie.marquerPoint({ bot: 'bot-1' });
    await flush();
    await partie.marquerPoint({ bot: 'bot-1' });
    await attendre(10);
    assert.equal(etat.session.bots[0].score, 2);
    assert.equal(partie.bots()[0].score, 2);
    assert.equal(partie.etat().score, 0, 'le joueur n’a rien gagné');
    await partie.quitter();
});

test('react : usePartie suit les changements d’état (React simulé)', async () => {
    const { routes } = serveurPartie('R');
    const api = connecter(makeApi(routes), 'Zoé');
    const partie = api.multijoueur.partie();
    let valeur;
    const nettoyages = [];
    const ReactSimule = {
        useState: (init) => { valeur = typeof init === 'function' ? init() : init; return [valeur, (v) => { valeur = v; }]; },
        useEffect: (fn) => { const n = fn(); if (n) nettoyages.push(n); },
    };
    const { usePartie } = NavinumAPI.creerHooksReact(ReactSimule);
    usePartie(partie);
    assert.equal(valeur.etape, 'hors');
    await partie.rejoindre('R', 'Zoé');
    assert.equal(valeur.etape, 'lobby');
    nettoyages.forEach((n) => n());
    await partie.quitter();
    assert.equal(valeur.etape, 'lobby', 'désabonné après nettoyage');
});

// Bug : un lien réutilisé par un autre joueur encore actif créditait le joueur précédent.
test('gains : les événements portent le jeton du joueur ; lancement rattaché à un autre → rien de crédité', async () => {
    const token = 'f'.repeat(48);
    const api = makeApi({
        [`GET /api/launch/${token}`]: { status: 200, body: { interactif: { id: 'i' }, config: {}, visiteur: { id: 'autre' }, mercure: null } },
        [`POST /api/launch/${token}/visiteur`]: { status: 409, body: { error: 'Ce lancement est déjà rattaché à un autre visiteur', code: 'DEJA_RATTACHE' } },
        [`POST /api/launch/${token}/events`]: (call) => (call.headers.Authorization === 'Bearer nvv2.bob'
            ? { status: 202, body: { accepted: true, gamification: null, rattache: false } }
            : { status: 202, body: { accepted: true, gamification: { xp: [{ points: 5 }], medailles: [], totalXp: 5 }, rattache: true } }),
        'POST /api/visiteur/invite': { status: 201, body: { visiteur: { id: 'bob', pseudo: 'Bob' }, token: 'nvv2.bob', expiresAt: new Date(Date.now() + 1800e3).toISOString(), appareil: 'nva1.bob' } },
    });
    await api.launch(token);
    assert.ok(await api.gamification.evenement('quiz.started', {}), 'sans joueur connecté : comportement inchangé');
    assert.equal(fetch.calls.at(-1).headers.Authorization, undefined);

    const bob = await api.auth.connecter({ pseudo: 'Bob' });
    assert.equal(bob.rattache, false);
    assert.equal(bob.motif, 'DEJA_RATTACHE', 'l’interactif peut prévenir le joueur');

    assert.equal(await api.gamification.evenement('quiz.completed', { score: 3 }), null, 'gains non comptés');
    assert.equal(fetch.calls.at(-1).headers.Authorization, 'Bearer nvv2.bob');
    assert.equal(api.gamification.bilan().xp, 5, 'seuls les gains réels sont cumulés');
});

// --- #3 : modes de connexion branchables ---------------------------------------------------------

test('auth : un mode branché fournit connecter, entretenir et deconnecter (contrat des futurs modes)', async () => {
    const token = '9'.repeat(48);
    const api = makeApi({
        [`GET /api/launch/${token}`]: { status: 200, body: { interactif: { id: 'i' }, config: {}, visiteur: null, mercure: null } },
        [`POST /api/launch/${token}/visiteur`]: { status: 200, body: { visiteur: { id: 'b' } } },
        [`POST /api/launch/${token}/events`]: { status: 202, body: { accepted: true, gamification: null, rattache: true } },
    });
    const appels = [];
    api.auth.ajouterMode('rfid', {
        connecter: async ({ badge }) => { appels.push(`connecter:${badge}`); return { id: 'b', pseudo: 'Badge 42', anonyme: false, token: 'nvv2.badge' }; },
        entretenir: async (joueur, { memoriser }) => { appels.push(`entretenir:${memoriser}`); return { ...joueur, token: 'nvv2.badge2' }; },
        deconnecter: async (joueur) => { appels.push(`deconnecter:${joueur.token}`); },
    });
    assert.deepEqual(api.auth.modes(), ['invite', 'compte', 'oauth', 'rfid']);

    const ctx = await api.launch(token);
    const joueur = await api.auth.connecter({ mode: 'rfid', badge: '042' });
    assert.equal(joueur.mode, 'rfid');
    assert.equal(joueur.rattache, true, 'même jeton visiteur : partie rattachée comme pour un invité');

    await ctx.track('jeu.etape', {});
    await flush();
    assert.equal(api.auth.joueur().token, 'nvv2.badge2', 'prolongée par le mode rfid, pas par le mode invité');
    await api.auth.deconnecter();
    assert.deepEqual(appels, ['connecter:042', 'entretenir:true', 'deconnecter:nvv2.badge2']);

    // Rétrocompatible : une simple fonction reste un mode valide (sans prolongation)
    api.auth.ajouterMode('simple', async () => ({ id: 's', pseudo: 'S', token: 't' }));
    assert.equal((await api.auth.connecter({ mode: 'simple', lancement: null })).pseudo, 'S');
    assert.equal((await api.auth.entretenir()).token, 't');
    assert.throws(() => api.auth.ajouterMode('casse', {}), NavinumAPI.ValidationError);
});

// Bug : une vérification locale de la librairie (avant tout appel) était décrite par le message générique
// du catalogue (« Certaines informations sont invalides ») au lieu de son message précis.
test('erreurs : le message d’une erreur levée par la librairie elle-même est conservé', async () => {
    const api = makeApi({});
    const err = await api.auth.connecter({ pseudo: 'A' }).catch((e) => e);
    const info = NavinumAPI.erreurs.decrire(err);
    assert.equal(info.code, 'VALIDATION');
    assert.equal(info.message, 'Le pseudo doit faire entre 2 et 40 caractères');
    assert.match(NavinumAPI.erreurs.decrire(new NavinumAPI.NetworkError('Timeout après 5000ms')).message, /ne répond pas/, 'réseau : message du catalogue');
});

// --- #4 : comptes (e-mail + mot de passe) ---------------------------------------------------------

test('auth : créer un compte depuis un invité (même visiteur), se connecter, reprendre la session du compte', async () => {
    const dans30 = () => new Date(Date.now() + 1800e3).toISOString();
    const api = makeApi({
        'POST /api/visiteur/invite': { status: 201, body: { visiteur: { id: 'v1', pseudo: 'Tom', anonyme: true }, token: 'nvv2.invite', expiresAt: dans30(), appareil: 'nva1.tom' } },
        'POST /api/visiteur/inscription': (call) => ({ status: 201, body: { visiteur: { id: call.headers.Authorization ? 'v1' : 'v9', pseudo: 'Tom', anonyme: false }, token: 'nvv2.compte', expiresAt: dans30() } }),
        'POST /api/visiteur/connexion': (call) => (call.body.motDePasse === 'secret-123'
            ? { status: 200, body: { visiteur: { id: 'v1', pseudo: 'Tom', anonyme: false }, token: 'nvv2.connexion', expiresAt: dans30(), appareil: 'nva1.autre' } }
            : { status: 401, body: { error: 'Adresse e-mail ou mot de passe incorrect.', code: 'IDENTIFIANTS_INVALIDES' } }),
        'POST /api/visiteur/reprendre': (call) => ({ status: 200, body: { visiteur: { id: 'v1', pseudo: call.body.pseudo, anonyme: false }, token: 'nvv2.repris', expiresAt: dans30() } }),
    });
    assert.deepEqual(api.auth.modes(), ['invite', 'compte', 'oauth']);

    await api.auth.connecter({ pseudo: 'Tom' });
    const compte = await api.auth.creerCompte({ email: 'tom@exemple.test', motDePasse: 'secret-123', newsletter: true, conditions: true });
    const inscription = fetch.calls.find((c) => c.path === '/api/visiteur/inscription');
    assert.equal(inscription.headers.Authorization, 'Bearer nvv2.invite', 'l’invité est transmis : il devient le compte');
    assert.deepEqual(inscription.body, { email: 'tom@exemple.test', motDePasse: 'secret-123', newsletter: true, conditionsAcceptees: true });
    assert.equal(compte.id, 'v1');
    assert.equal(compte.mode, 'compte');
    assert.equal(compte.appareil, 'nva1.tom', 'même appareil conservé');

    const refus = await api.auth.connecter({ mode: 'compte', email: 'tom@exemple.test', motDePasse: 'faux' }).catch((e) => e);
    assert.equal(NavinumAPI.erreurs.decrire(refus).code, 'IDENTIFIANTS_INVALIDES');
    assert.equal((await api.auth.connecter({ mode: 'compte', email: 'tom@exemple.test', motDePasse: 'secret-123' })).token, 'nvv2.connexion');

    // Plus tard, sans mot de passe : session du compte reprise sur l'appareil
    api.client.config.storage.setItem('navinum.visiteur', JSON.stringify({ ...api.auth.joueur(), expiresAt: new Date(Date.now() - 60e3).toISOString() }));
    api.auth.joueurCourant = null;
    const repris = await api.auth.connecter({ mode: 'compte' });
    assert.equal(repris.token, 'nvv2.repris');
    assert.equal(api.auth.joueur().mode, 'compte');

    api.auth.oublier();
    const sansCompte = await api.auth.connecter({ mode: 'compte' }).catch((e) => e);
    assert.equal(NavinumAPI.erreurs.decrire(sansCompte).code, 'NON_IDENTIFIE');
    assert.equal(NavinumAPI.erreurs.decrire(new NavinumAPI.NavinumAPIError('x', 429)).code, 'TROP_DE_TENTATIVES');
});

// --- #71 : e-mails de compte -------------------------------------------------------------------

test('auth : mot de passe oublié, réinitialisation, renvoi de la vérification', async () => {
    const dans30 = () => new Date(Date.now() + 1800e3).toISOString();
    const api = makeApi({
        'POST /api/visiteur/mot-de-passe/oublie': { status: 202, body: { message: 'Si un compte existe avec cette adresse, un e-mail vient de lui être envoyé.' } },
        'POST /api/visiteur/mot-de-passe/reinitialiser': (call) => (call.body.jeton === 'bon'
            ? { status: 200, body: { message: 'ok' } }
            : { status: 400, body: { error: 'Ce lien n’est plus valable', code: 'LIEN_COMPTE_INVALIDE' } }),
        'POST /api/visiteur/connexion': { status: 200, body: { visiteur: { id: 'v1', pseudo: 'Tom', anonyme: false }, token: 'nvv2.compte', expiresAt: dans30(), appareil: 'nva1.x' } },
        'POST /api/visiteur/email/renvoyer': { status: 202, body: { emailVerifie: false, envoye: true } },
    });

    const { message } = await api.auth.motDePasseOublie('  tom@exemple.test ');
    assert.match(message, /Si un compte existe/);
    assert.deepEqual(fetch.calls.find((c) => c.path === '/api/visiteur/mot-de-passe/oublie').body, { email: 'tom@exemple.test' });
    await api.auth.motDePasseOublie('tom@exemple.test', { retour: '/quiz/index.html' });
    assert.deepEqual(fetch.calls.filter((c) => c.path === '/api/visiteur/mot-de-passe/oublie')[1].body, { email: 'tom@exemple.test', retour: '/quiz/index.html' });

    assert.equal((await api.auth.reinitialiserMotDePasse('bon', 'nouveau-456')).message, 'ok');
    const refus = await api.auth.reinitialiserMotDePasse('vieux', 'nouveau-456').catch((e) => e);
    const info = NavinumAPI.erreurs.decrire(refus);
    assert.equal(info.code, 'LIEN_COMPTE_INVALIDE');
    assert.equal(info.titre, 'Lien plus valable');

    const sansCompte = await api.auth.renvoyerVerification().catch((e) => e);
    assert.equal(NavinumAPI.erreurs.decrire(sansCompte).code, 'NON_IDENTIFIE');
    await api.auth.connecter({ mode: 'compte', email: 'tom@exemple.test', motDePasse: 'secret-123' });
    assert.deepEqual(await api.auth.renvoyerVerification(), { emailVerifie: false, envoye: true });
    assert.equal(fetch.calls.find((c) => c.path === '/api/visiteur/email/renvoyer').headers.Authorization, 'Bearer nvv2.compte');
});

// --- #4 : OAuth multi-fournisseurs ----------------------------------------------------------------

test('auth oauth : départ vers le fournisseur (joueur connecté transmis), retour, échange, rattachement', async () => {
    const token = '7'.repeat(48);
    const lieu = { href: 'http://navinum.test/jeu/index.html?nv=' + token, hash: '', assign(url) { this.parti = url; } };
    const api = makeApi({
        'GET /api/visiteur/oauth/fournisseurs': { status: 200, body: { fournisseurs: [{ nom: 'google', libelle: 'Google' }, { nom: 'microsoft', libelle: 'Microsoft' }] } },
        'POST /api/visiteur/invite': { status: 201, body: { visiteur: { id: 'v1', pseudo: 'Tom', anonyme: true }, token: 'nvv2.invite', expiresAt: new Date(Date.now() + 1800e3).toISOString(), appareil: 'nva1.tom' } },
        'POST /api/visiteur/oauth/google/demarrer': { status: 200, body: { url: 'https://accounts.google.com/o/oauth2/v2/auth?state=x' } },
        'POST /api/visiteur/oauth/echange': (call) => (call.body.code === 'abc'
            ? { status: 200, body: { visiteur: { id: 'v1', pseudo: 'Tom', anonyme: false }, token: 'nvv2.oauth', expiresAt: new Date(Date.now() + 1800e3).toISOString(), appareil: 'nva1.g', fournisseur: 'google', memoriser: true } }
            : { status: 401, body: { error: 'Connexion expirée : recommence.', code: 'NON_IDENTIFIE' } }),
        [`GET /api/launch/${token}`]: { status: 200, body: { interactif: { id: 'i' }, config: {}, visiteur: null, mercure: null } },
        [`POST /api/launch/${token}/visiteur`]: { status: 200, body: { visiteur: { id: 'v1' } } },
    });
    api.auth.modeOAuth.lieu = () => lieu;
    assert.deepEqual((await api.auth.fournisseursOAuth()).map((f) => f.nom), ['google', 'microsoft']);
    assert.deepEqual(api.auth.modes(), ['invite', 'compte', 'oauth']);

    // Départ : invité connecté transmis (il deviendra le compte), retour sur la même page
    await api.auth.connecter({ pseudo: 'Tom' });
    api.auth.connecter({ mode: 'oauth', fournisseur: 'google' });
    await flush(); await flush();
    const depart = fetch.calls.find((c) => c.path === '/api/visiteur/oauth/google/demarrer');
    assert.deepEqual(depart.body, { retour: lieu.href, memoriser: true });
    assert.equal(depart.headers.Authorization, 'Bearer nvv2.invite');
    assert.equal(lieu.parti, 'https://accounts.google.com/o/oauth2/v2/auth?state=x');

    // Retour du fournisseur sur la page (nouveau chargement)
    assert.equal(await api.auth.retourConnexion(), null, 'pas de fragment : rien à faire');
    lieu.hash = '#navinum-oauth=abc';
    await api.launch(token);
    const joueur = await api.auth.retourConnexion();
    assert.equal(joueur.mode, 'oauth');
    assert.equal(joueur.fournisseur, 'google');
    assert.equal(joueur.rattache, true, 'partie lancée rattachée');
    assert.equal(api.auth.stockage.lire().appareil, 'nva1.g');

    lieu.hash = '#navinum-oauth-erreur=CONNEXION_ANNULEE';
    const annule = await api.auth.retourConnexion().catch((e) => e);
    assert.equal(NavinumAPI.erreurs.decrire(annule).code, 'CONNEXION_ANNULEE');
    lieu.hash = '#navinum-oauth-erreur=CONNEXION_INTERROMPUE';
    const interrompue = NavinumAPI.erreurs.decrire(await api.auth.retourConnexion().catch((e) => e));
    assert.deepEqual([interrompue.code, interrompue.titre, interrompue.reessayable], ['CONNEXION_INTERROMPUE', 'Connexion interrompue', true], 'connexion refusée au retour (#478)');
    lieu.hash = '#navinum-oauth=perime';
    assert.equal(NavinumAPI.erreurs.decrire(await api.auth.retourConnexion().catch((e) => e)).code, 'NON_IDENTIFIE');
});

test('gamification.medailles : catalogue de l’interactif, obtenues pour le joueur connecté ; null en mode autonome', async () => {
    const token = '5'.repeat(48);
    const api = makeApi({
        [`GET /api/launch/${token}`]: { status: 200, body: { interactif: { id: 'i' }, config: {}, visiteur: null, mercure: null } },
        [`POST /api/launch/${token}/visiteur`]: { status: 200, body: { visiteur: { id: 'v1' } } },
        [`GET /api/launch/${token}/medailles`]: (call) => ({ status: 200, body: { medailles: [
            { libelle: 'Explorateur', attribuable: true, obtenue: call.headers.Authorization ? false : null },
            { libelle: 'Sans faute', attribuable: false, obtenue: call.headers.Authorization ? true : null },
        ] } }),
        'POST /api/visiteur/invite': { status: 201, body: { visiteur: { id: 'v1', pseudo: 'Léa', anonyme: true }, token: 'nvv2.lea', expiresAt: new Date(Date.now() + 1800e3).toISOString(), appareil: 'nva1.lea' } },
    });
    assert.equal(await api.gamification.medailles(), null, 'mode autonome');

    await api.launch(token);
    assert.deepEqual((await api.gamification.medailles()).map((m) => m.obtenue), [null, null], 'sans joueur : inconnu');
    await api.auth.connecter({ pseudo: 'Léa' });
    const medailles = await api.gamification.medailles();
    assert.equal(fetch.calls.at(-1).headers.Authorization, 'Bearer nvv2.lea');
    assert.deepEqual(medailles.filter((m) => !m.obtenue).map((m) => m.libelle), ['Explorateur']);
});

// --- #82 : thème graphique ----------------------------------------------------------------------

test('theme : charge la feuille de styles une seule fois, active le thème et change de variante', async () => {
    const api = makeApi({}, { baseURL: 'https://navinum.exemple/' });
    const ajoutes = [];
    const attributs = {};
    const lienFactice = () => {
        const ecouteurs = {};
        const attrs = {};
        return {
            ecouteurs, attrs,
            setAttribute: (k, v) => { attrs[k] = v; },
            addEventListener: (type, cb) => { ecouteurs[type] = cb; },
        };
    };
    const doc = {
        documentElement: {
            setAttribute: (k, v) => { attributs[k] = v; },
            removeAttribute: (k) => { delete attributs[k]; },
        },
        body: { classes: new Set(), classList: { add(c) { doc.body.classes.add(c); } } },
        head: { appendChild: (el) => { ajoutes.push(el); } },
        createElement: () => lienFactice(),
        querySelector: () => ajoutes[0] || null,
    };

    const chargement = api.theme.appliquer({ variante: 'sable', document: doc });
    assert.equal(ajoutes.length, 1);
    assert.equal(ajoutes[0].href, 'https://navinum.exemple/theme/navinum.css');
    assert.equal(ajoutes[0].rel, 'stylesheet');
    assert.ok(doc.body.classes.has('nv'), 'classe nv sur le body');
    assert.equal(attributs['data-nv-theme'], 'sable');
    ajoutes[0].ecouteurs.load();
    await chargement;

    await api.theme.appliquer({ document: doc });
    assert.equal(ajoutes.length, 1, 'feuille de styles chargée une seule fois');
    assert.equal(attributs['data-nv-theme'], undefined, 'retour à la variante nuit');

    // Thème indisponible (hors ligne…) : jamais bloquant
    const autre = makeApi({});
    const doc2 = { ...doc, head: { appendChild: (el) => { setTimeout(() => el.ecouteurs.error(), 0); } }, querySelector: () => null };
    await autre.theme.appliquer({ document: doc2 });
    assert.deepEqual(autre.theme.variables(undefined), {});
});

test('theme (#332) : variables() expose les couleurs des joueurs joueur1 à joueur6', () => {
    const api = makeApi({});
    const valeurs = { '--nv-accent': ' #e76f51', '--nv-texte-doux': '#a9b4c9', '--nv-joueur-1': '#c1968b', '--nv-joueur-6': '#88783a' };
    const avant = globalThis.getComputedStyle;
    globalThis.getComputedStyle = () => ({ getPropertyValue: (nom) => valeurs[nom] || '' });
    try {
        const v = api.theme.variables({ body: {}, documentElement: {} });
        assert.deepEqual(v, { accent: '#e76f51', texteDoux: '#a9b4c9', joueur1: '#c1968b', joueur6: '#88783a' }, 'valeurs nettoyées, noms en camelCase, absentes omises');
    } finally {
        globalThis.getComputedStyle = avant;
    }
});

// --- #88 : portail visiteur ---------------------------------------------------------------------

test('portail : catalogue, lancement avec le joueur connecté, progression', async () => {
    const dans30 = () => new Date(Date.now() + 1800e3).toISOString();
    const api = makeApi({
        'GET /api/portail/catalogue': { status: 200, body: { expositions: [{ id: 'e1', libelle: 'Impressionnistes', parcours: [] }] } },
        'POST /api/portail/etapes/p1/lancer': (call) => ({ status: 201, body: { url: 'https://musee.test/quiz/?nv=' + (call.headers.Authorization ? 'avecjoueur' : 'sansjoueur'), expiresAt: dans30() } }),
        'POST /api/visiteur/invite': { status: 201, body: { visiteur: { id: 'v1', pseudo: 'Léa', anonyme: true }, token: 'nvv2.lea', expiresAt: dans30(), appareil: 'nva1.x' } },
        'GET /api/visiteur/moi/progression': { status: 200, body: { totalXp: 240, niveau: { numero: 3, xpNiveau: 150, xpSuivant: 300, pourcentage: 60 }, medailles: 2, etapesJouees: 3, etapes: {}, reprendre: null } },
    });

    assert.equal((await api.portail.catalogue())[0].libelle, 'Impressionnistes');
    assert.equal(await api.portail.progression(), null, 'sans joueur : pas de progression');
    assert.equal(await api.portail.lancer('p1'), 'https://musee.test/quiz/?nv=sansjoueur');

    await api.auth.connecter({ pseudo: 'Léa' });
    assert.equal(await api.portail.lancer('p1'), 'https://musee.test/quiz/?nv=avecjoueur', 'partie rattachée au joueur');
    // Exposition affichée (#611) : dans le corps, avec le joueur ou sans ; rien sans elle
    await api.portail.lancer('p1', { exposition: 'e1' });
    assert.deepEqual(fetch.calls.filter((c) => c.path.endsWith('/lancer')).map((c) => c.body), [{}, {}, { exposition: 'e1' }]);
    const p = await api.portail.progression();
    assert.equal(p.niveau.numero, 3);
    assert.equal(fetch.calls.find((c) => c.path === '/api/visiteur/moi/progression').headers.Authorization, 'Bearer nvv2.lea');
});

test('portail : progression au retour d’une partie, avec ses gains (#602)', async () => {
    const gains = { xp: 60, medailles: [{ libelle: 'Sans faute', description: null, image: null }] };
    const api = makeApi({
        'GET /api/visiteur/moi/progression': (call) => ({ status: 200, body: { totalXp: 240, ...(call.search === '?lancement=abc' && { gains }) } }),
    });
    api.auth.joueurCourant = { id: 'v1', pseudo: 'Léa', token: 'nvv2.lea', expiresAt: new Date(Date.now() + 1800e3).toISOString() };
    assert.deepEqual((await api.portail.progression({ lancement: 'abc' })).gains, gains);
    assert.equal((await api.portail.progression()).gains, undefined);
    assert.equal(fetch.calls.at(-1).search, '');
});

test('portail : médailles du joueur, obtenues et à gagner (#603)', async () => {
    const medailles = [{ libelle: 'Sans faute', obtenue: true }, { libelle: 'Éclair', obtenue: false }];
    const api = makeApi({ 'GET /api/visiteur/moi/medailles': { status: 200, body: { medailles } } });
    assert.equal(await api.portail.medailles(), null, 'sans joueur');
    assert.equal(fetch.calls.length, 0);
    api.auth.joueurCourant = { id: 'v1', pseudo: 'Léa', token: 'nvv2.lea', expiresAt: new Date(Date.now() + 1800e3).toISOString() };
    assert.deepEqual(await api.portail.medailles(), medailles);
    assert.equal(fetch.calls.at(-1).headers.Authorization, 'Bearer nvv2.lea');
});

test('portail : jeton conservé expiré, pas d’appel de progression (401) avant le renouvellement de la session', async () => {
    const api = makeApi({
        'GET /api/visiteur/moi/progression': { status: 401, body: { error: 'Session expirée', code: 'NON_IDENTIFIE' } },
    });
    // Joueur conservé sur l'appareil dont le jeton a expiré : l'interactif va reprendre la session (même profil)
    api.auth.joueurCourant = { id: 'v1', pseudo: 'Léa', anonyme: true, token: 'nvv2.vieux', expiresAt: new Date(Date.now() - 60e3).toISOString() };
    assert.equal(await api.portail.progression(), null);
    assert.equal(fetch.calls.filter((c) => c.path === '/api/visiteur/moi/progression').length, 0, 'aucune requête vouée au 401');
});

// --- #89 : joueur exigé par un interactif, reprise quel que soit le mode --------------------------

test('auth : reprendre le joueur de l’appareil (tous modes) et exiger un joueur', async () => {
    const dans30 = () => new Date(Date.now() + 1800e3).toISOString();
    let revoque = false;
    const api = makeApi({
        'POST /api/visiteur/reprendre': (call) => (revoque
            ? { status: 401, body: { error: 'Appareil révoqué', code: 'NON_IDENTIFIE' } }
            : { status: 200, body: { visiteur: { id: 'v1', pseudo: call.body.pseudo, anonyme: false }, token: 'nvv2.repris', expiresAt: dans30() } }),
    }, { baseURL: 'https://musee.test/' });

    assert.equal(await api.auth.reprendre(), null, 'personne sur l’appareil');

    // Compte connecté par OAuth, session encore valide : repris tel quel, sans appel
    api.client.config.storage.setItem('navinum.visiteur', JSON.stringify({ id: 'v1', pseudo: 'Léa', anonyme: false, token: 'nvv2.lea', expiresAt: dans30(), appareil: 'nva1.x', mode: 'oauth' }));
    const lea = await api.auth.reprendre();
    assert.equal(lea.token, 'nvv2.lea');
    assert.equal(lea.mode, 'oauth');
    assert.equal(api.auth.joueur().pseudo, 'Léa');

    // Session expirée : reprise par le secret d'appareil
    api.client.config.storage.setItem('navinum.visiteur', JSON.stringify({ id: 'v1', pseudo: 'Léa', token: 'nvv2.vieux', expiresAt: new Date(Date.now() - 60e3).toISOString(), appareil: 'nva1.x', mode: 'compte' }));
    assert.equal((await api.auth.reprendre()).token, 'nvv2.repris');

    // Appareil révoqué (déconnecté ailleurs) : plus de joueur, rien ne reste
    revoque = true;
    api.client.config.storage.setItem('navinum.visiteur', JSON.stringify({ id: 'v1', pseudo: 'Léa', token: 'nvv2.vieux', expiresAt: new Date(Date.now() - 60e3).toISOString(), appareil: 'nva1.x', mode: 'compte' }));
    assert.equal(await api.auth.reprendre(), null);
    assert.equal(api.client.config.storage.getItem('navinum.visiteur'), null);

    // Sans joueur : direction l'écran de connexion du portail, avec retour à la page de l'interactif
    const visites = [];
    global.window = { location: { href: 'https://musee.test/quiz/index.html?nv=abc', assign: (u) => visites.push(u) } };
    try {
        api.auth.exigerJoueur();
        await new Promise((r) => setTimeout(r, 0));
        assert.deepEqual(visites, ['https://musee.test/connexion?retour=' + encodeURIComponent('https://musee.test/quiz/index.html?nv=abc')]);

        // Changement de joueur annoncé (« Ce n'est pas moi ») : le portail oubliera aussi le sien, une seule fois
        const session = new Map();
        global.sessionStorage = { getItem: (k) => session.get(k) ?? null, setItem: (k, v) => session.set(k, v), removeItem: (k) => session.delete(k) };
        api.auth.changerJoueur();
        api.auth.exigerJoueur();
        await new Promise((r) => setTimeout(r, 0));
        assert.ok(visites[1].endsWith('&changer=1'), 'changement de joueur demandé au portail');
        session.delete('navinum.connexionDemandee'); // visite ultérieure (sinon : garde-fou anti-boucle, #173)
        api.auth.exigerJoueur();
        await new Promise((r) => setTimeout(r, 0));
        assert.ok(!visites[2].includes('changer'), 'demande consommée');
        // Tant que la demande est en cours, le joueur remis par le lancement n'est pas repris
        api.auth.changerJoueur();
        let remis = 0;
        assert.equal(await api.auth.reprendre({ lancement: { visiteur: { id: 'v1' }, recupererJoueur: async () => { remis += 1; return {}; } } }), null);
        assert.equal(remis, 0, 'joueur du lancement ignoré');
        session.clear();
    } finally {
        delete global.window;
        delete global.sessionStorage;
    }
});

// #173 : interactif ouvert sans ?nv= ; si le portail n'a pas pu remettre le joueur, un seul aller-retour
test('auth : exigerJoueur ne boucle jamais vers la connexion du portail', async () => {
    const api = makeApi({}, { baseURL: 'https://musee.test/' });
    const visites = [];
    const session = new Map();
    global.window = { location: { href: 'https://jeux.test/interactifs/x/index.html', assign: (u) => visites.push(u) } };
    global.sessionStorage = { getItem: (k) => session.get(k) ?? null, setItem: (k, v) => session.set(k, v), removeItem: (k) => session.delete(k) };
    try {
        api.auth.exigerJoueur();
        await new Promise((r) => setTimeout(r, 0));
        assert.equal(visites.length, 1, 'premier passage : vers la connexion');

        // Retour du portail sans joueur : arrêt avec une erreur claire, sans nouvel envoi
        await assert.rejects(() => api.auth.exigerJoueur(), (e) => NavinumAPI.erreurs.decrire(e).code === 'NON_IDENTIFIE');
        assert.equal(visites.length, 1, 'pas de boucle');

        // Rechargement suivant (ou demande ancienne) : un nouvel aller-retour est permis
        api.auth.exigerJoueur();
        await new Promise((r) => setTimeout(r, 0));
        assert.equal(visites.length, 2);
        session.set('navinum.connexionDemandee', String(Date.now() - 10 * 60e3));
        api.auth.exigerJoueur();
        await new Promise((r) => setTimeout(r, 0));
        assert.equal(visites.length, 3, 'demande trop ancienne : nouvel aller-retour');

        // Joueur remis : rendu normalement, la demande est effacée
        api.client.config.storage.setItem('navinum.visiteur', JSON.stringify({ id: 'v1', pseudo: 'Léa', token: 'nvv2.l', expiresAt: new Date(Date.now() + 1800e3).toISOString() }));
        assert.equal((await api.auth.exigerJoueur()).pseudo, 'Léa');
        assert.equal(session.get('navinum.connexionDemandee'), undefined);
    } finally {
        delete global.window;
        delete global.sessionStorage;
    }
});

test('portail : lancerInteractif remet le joueur à un interactif ouvert directement (#173)', async () => {
    const api = makeApi({
        'POST /api/portail/interactifs/abc/lancer': (call) => (call.headers.Authorization === 'Bearer nvv2.l'
            ? { status: 201, body: { url: 'https://jeux.test/interactifs/abc/index.html?nv=x', expiresAt: 'z' } }
            : { status: 401, body: { error: 'Connecte-toi', code: 'NON_IDENTIFIE' } }),
        'POST /api/portail/interactifs/inconnu/lancer': { status: 404, body: { error: 'Introuvable', code: 'INTROUVABLE' } },
    });
    assert.equal(await api.portail.lancerInteractif('abc'), null, 'sans joueur : rien');
    assert.equal(fetch.calls.length, 0, 'aucun appel sans joueur');
    api.client.config.storage.setItem('navinum.visiteur', JSON.stringify({ id: 'v1', pseudo: 'Léa', token: 'nvv2.l', expiresAt: new Date(Date.now() + 1800e3).toISOString() }));
    await api.auth.reprendre();
    assert.equal(await api.portail.lancerInteractif('abc'), 'https://jeux.test/interactifs/abc/index.html?nv=x');
    assert.equal(await api.portail.lancerInteractif('inconnu'), null, 'interactif non hébergé : null');
    // Lien d'invitation ou de partie ouverte (#503) : la demande survit à la connexion, le jeton de lancement est le nouveau
    assert.deepEqual(fetch.calls.at(-1).body, {}, 'sans lancement d’origine');
    assert.equal(await api.portail.lancerInteractif('abc', { depuis: 'https://jeux.test/interactifs/abc/?nvouverte=0a1b&nvgroupe=K7P2&nv=vieux#salle' }),
        'https://jeux.test/interactifs/abc/index.html?nv=x&nvouverte=0a1b&nvgroupe=K7P2#salle');
    assert.deepEqual(fetch.calls.at(-1).body, { lancement: 'vieux' }, 'l’étape et l’exposition viennent du lancement d’origine (#681)');
    assert.deepEqual(await api.portail.relancerInteractif('abc', { depuis: 'https://jeux.test/interactifs/abc/', lancement: 'autre' }),
        { url: 'https://jeux.test/interactifs/abc/index.html?nv=x', etape: null });
    assert.deepEqual(fetch.calls.at(-1).body, { lancement: 'autre' });
});

// --- #91 : « Mon profil » -------------------------------------------------------------------------

test('auth : lire et modifier son profil, pseudo et avatar mis à jour sur l\u2019appareil', async () => {
    const dans30 = () => new Date(Date.now() + 1800e3).toISOString();
    const api = makeApi({
        'GET /api/visiteur/moi/profil': { status: 200, body: { pseudo: 'Léa', avatar: null, compte: true, newsletter: false } },
        'PATCH /api/visiteur/moi/profil': (call) => ({ status: 200, body: { pseudo: call.body.pseudo || 'Léa', avatar: call.body.avatar ?? null, compte: true, newsletter: call.body.newsletter === true } }),
    });
    assert.equal(await api.auth.profil(), null, 'sans joueur');
    await assert.rejects(api.auth.modifierProfil({ avatar: 'etoile' }), (e) => NavinumAPI.erreurs.decrire(e).code === 'NON_IDENTIFIE');

    api.client.config.storage.setItem('navinum.visiteur', JSON.stringify({ id: 'v1', pseudo: 'Léa', token: 'nvv2.lea', expiresAt: dans30(), appareil: 'nva1.x', mode: 'compte' }));
    assert.equal((await api.auth.profil()).compte, true);
    const profil = await api.auth.modifierProfil({ pseudo: 'Léa M.', avatar: 'etoile', newsletter: true });
    assert.equal(profil.newsletter, true);
    const appel = fetch.calls.find((c) => c.method === 'PATCH');
    assert.equal(appel.headers.Authorization, 'Bearer nvv2.lea');
    assert.deepEqual([api.auth.joueur().pseudo, api.auth.joueur().avatar], ['Léa M.', 'etoile']);
    assert.equal(JSON.parse(api.client.config.storage.getItem('navinum.visiteur')).pseudo, 'Léa M.', 'conservé sur l\u2019appareil');
});

test('auth : genre du joueur, null dès qu\u2019il n\u2019est pas renseigné ou pas lisible (#669)', async () => {
    let profil = { status: 200, body: { pseudo: 'Léa', compte: true, genre: 'femme' } };
    const api = makeApi({ 'GET /api/visiteur/moi/profil': () => profil });
    const lectures = () => fetch.calls.filter((c) => c.url.endsWith('/moi/profil')).length;
    assert.equal(await api.auth.genre(), null, 'sans joueur');
    const joueur = { id: 'v1', pseudo: 'Léa', token: 'nvv2.lea', expiresAt: new Date(Date.now() + 1800e3).toISOString(), appareil: 'nva1.x', mode: 'compte' };
    const poser = (j) => api.client.config.storage.setItem('navinum.visiteur', JSON.stringify(j));

    poser({ ...joueur, portee: 'jeu' });
    assert.equal(await api.auth.genre(), null, 'session par badge');
    assert.equal(lectures(), 0, 'sans appel, que le serveur refuserait');

    poser(joueur);
    assert.equal(await api.auth.genre(), 'femme');
    assert.ok(!api.client.config.storage.getItem('navinum.visiteur').includes('femme'), 'jamais gardé sur l\u2019appareil');
    profil = { status: 200, body: { pseudo: 'Léa', compte: true, genre: 'homme' } };
    assert.equal(await api.auth.genre(), 'homme', 'relu à chaque appel');
    for (const genre of [null, undefined, 'autre']) {
        profil = { status: 200, body: { pseudo: 'Léa', compte: true, genre } };
        assert.equal(await api.auth.genre(), null, String(genre));
    }
    profil = { status: 403, body: { error: 'Refusé' } };
    assert.equal(await api.auth.genre(), null, 'profil refusé : ne rejette pas');
});

// --- #92 : RGPD ------------------------------------------------------------------------------------

test('auth : exporter ses données et supprimer son compte', async () => {
    const dans30 = () => new Date(Date.now() + 1800e3).toISOString();
    const api = makeApi({
        'GET /api/visiteur/moi/export': { status: 200, body: { profil: { pseudo: 'Léa' }, xp: [], medailles: [], parties: [] } },
        'DELETE /api/visiteur/moi': (call) => (call.body && call.body.confirmation === 'SUPPRIMER' ? { status: 204, body: '' } : { status: 400, body: { code: 'VALIDATION' } }),
    });
    await assert.rejects(api.auth.exporterDonnees(), (e) => NavinumAPI.erreurs.decrire(e).code === 'NON_IDENTIFIE');
    api.client.config.storage.setItem('navinum.visiteur', JSON.stringify({ id: 'v1', pseudo: 'Léa', token: 'nvv2.lea', expiresAt: dans30(), appareil: 'nva1.x', mode: 'compte' }));
    assert.equal((await api.auth.exporterDonnees()).profil.pseudo, 'Léa');
    await api.auth.supprimerCompte();
    assert.equal(api.auth.joueur(), null, 'oublié sur l\u2019appareil');
    assert.equal(fetch.calls.find((c) => c.method === 'DELETE').headers.Authorization, 'Bearer nvv2.lea');
});

// --- #118 : interactif servi sur le sous-domaine des interactifs --------------------------------------

test('config : l’API est celle de window.APP_CONFIG.API_URL (sous-domaine des interactifs), sinon l’origine', () => {
    global.window = { location: { origin: 'https://interactif.musee.test' }, APP_CONFIG: { API_URL: 'https://musee.test' } };
    try {
        assert.equal(new NavinumAPI({ storage: null }).config.baseURL, 'https://musee.test');
        delete global.window.APP_CONFIG;
        assert.equal(new NavinumAPI({ storage: null }).config.baseURL, 'https://interactif.musee.test');
        assert.equal(new NavinumAPI({ storage: null, baseURL: 'https://autre.test' }).config.baseURL, 'https://autre.test');
    } finally {
        delete global.window;
    }
});

test('auth.reprendre : sans joueur sur l’appareil, le joueur du lancement est remis une fois puis conservé', async () => {
    const dans30 = () => new Date(Date.now() + 1800e3).toISOString();
    let remis = false;
    const api = makeApi({
        'GET /api/launch/abc': { status: 200, body: { interactif: { id: 'q' }, config: {}, visiteur: { id: 'v1', pseudo: 'Léa', anonyme: false } } },
        'POST /api/launch/abc/joueur': () => (remis
            ? { status: 401, body: { error: 'Aucun joueur à remettre', code: 'NON_IDENTIFIE' } }
            : (remis = true, { status: 200, body: { visiteur: { id: 'v1', pseudo: 'Léa', anonyme: false }, token: 'nvv2.remis', expiresAt: dans30(), appareil: 'nva1.sous-domaine' } })),
        'POST /api/launch/abc/visiteur': { status: 200, body: { interactif: { id: 'q' }, config: {}, visiteur: { id: 'v1', pseudo: 'Léa' } } },
    });
    await api.launch('abc');
    const joueur = await api.auth.reprendre();
    assert.equal(joueur.token, 'nvv2.remis');
    assert.equal(joueur.mode, 'compte');
    assert.equal(api.auth.stockage.lire().appareil, 'nva1.sous-domaine', 'conservé sur l’appareil (sous-domaine)');
    assert.equal(fetch.calls.filter((c) => c.path === '/api/launch/abc/joueur').length, 1);

    // Ensuite : le joueur de l'appareil, sans nouvelle remise ; s'il est oublié, la remise refusée ne bloque pas
    assert.equal((await api.auth.reprendre()).token, 'nvv2.remis');
    api.auth.stockage.effacer();
    assert.equal(await api.auth.reprendre(), null);

    // Lancement sans joueur (anonyme) : aucun appel de remise
    const anonyme = makeApi({ 'GET /api/launch/xyz': { status: 200, body: { interactif: { id: 'q' }, config: {}, visiteur: null } } });
    await anonyme.launch('xyz');
    assert.equal(await anonyme.auth.reprendre(), null);
    assert.equal(fetch.calls.some((c) => c.path.endsWith('/joueur')), false);
});

// --- #97 : configuration de l'interactif (lancé ou autonome) -----------------------------------------

test('configuration.charger : le libellé de l’interactif vient de l’admin, aussi sans lancement (#182)', async () => {
    const manifeste = { id: 'q1', libelle: 'Nom du manifeste', configSchema: { type: 'object', properties: {} } };
    const routes = {
        'GET /interactifs/q1/navinum.json': { status: 200, body: manifeste },
        'GET /api/interactifs/q1/configuration': { status: 200, body: { interactif: { id: 'q1', libelle: 'Nom choisi dans l’admin' }, config: {} } },
        'GET /api/launch/abc': { status: 200, body: { interactif: { id: 'q1', libelle: 'Nom du lancement' }, config: {}, visiteur: null } },
    };
    const url = 'http://navinum.test/interactifs/q1/navinum.json';
    assert.deepEqual((await makeApi(routes).configuration.charger({ manifeste: url, jeton: 'abc' })).interactif, { id: 'q1', libelle: 'Nom du lancement' });
    assert.deepEqual((await makeApi(routes).configuration.charger({ manifeste: url, jeton: null })).interactif, { id: 'q1', libelle: 'Nom choisi dans l’admin' }, 'mode autonome : libellé de l’admin');
    const horsLigne = makeApi({ 'GET /interactifs/q1/navinum.json': routes['GET /interactifs/q1/navinum.json'] });
    assert.deepEqual((await horsLigne.configuration.charger({ manifeste: url, jeton: null })).interactif, { id: 'q1', libelle: 'Nom du manifeste' }, 'Navinum injoignable : manifeste');
    const sansLibelle = makeApi({ ...routes, 'GET /api/interactifs/q1/configuration': { status: 200, body: { interactif: { id: 'q1', libelle: '  ' }, config: {} } } });
    assert.equal((await sansLibelle.configuration.charger({ manifeste: url, jeton: null })).interactif.libelle, 'Nom du manifeste', 'libellé vide : manifeste');
});

test('configuration.charger : lancement, sinon configuration de Navinum, sinon défauts du manifeste', async () => {
    const manifeste = { id: 'q1', configSchema: { type: 'object', properties: { duree: { default: 20 }, theme: { default: 'art' } } } };
    const routes = {
        'GET /interactifs/q1/navinum.json': { status: 200, body: manifeste },
        'GET /api/interactifs/q1/configuration': { status: 200, body: { interactif: { id: 'q1' }, config: { duree: 30, theme: 'art' } } },
        'GET /api/launch/abc': { status: 200, body: { interactif: { id: 'q1' }, config: { duree: 45, theme: 'mer' }, visiteur: null } },
    };
    const url = 'http://navinum.test/interactifs/q1/navinum.json';

    const lance = makeApi(routes);
    const parLancement = await lance.configuration.charger({ manifeste: url, jeton: 'abc' });
    assert.equal(parLancement.source, 'lancement');
    assert.deepEqual(parLancement.config, { duree: 45, theme: 'mer' });
    assert.equal(parLancement.ctx.token, 'abc');
    assert.deepEqual(parLancement.defaults, { duree: 20, theme: 'art' });

    const autonome = makeApi(routes);
    const parNavinum = await autonome.configuration.charger({ manifeste: url, jeton: null });
    assert.equal(parNavinum.source, 'navinum');
    assert.deepEqual(parNavinum.config, { duree: 30, theme: 'art' });
    assert.equal(parNavinum.ctx, null);

    // Navinum injoignable (ou interactif inconnu) : valeurs du manifeste
    const horsLigne = makeApi({ 'GET /interactifs/q1/navinum.json': routes['GET /interactifs/q1/navinum.json'] });
    const parManifeste = await horsLigne.configuration.charger({ manifeste: url, jeton: null });
    assert.equal(parManifeste.source, 'manifeste');
    assert.deepEqual(parManifeste.config, { duree: 20, theme: 'art' });

    // Ni manifeste ni lancement : erreur
    await assert.rejects(makeApi({}).configuration.charger({ manifeste: url, jeton: null }));
});

test('configuration.charger : manifeste et lancement demandés ensemble, sans attendre l’un pour l’autre (#450)', async () => {
    const manifeste = { id: 'q1', configSchema: { type: 'object', properties: { duree: { default: 20 } } } };
    const url = 'http://navinum.test/interactifs/q1/navinum.json';
    // Chaque réponse attend que l'autre requête soit partie : en série, charger() ne finirait jamais
    const parties = new Set();
    let tousPartis;
    const ensemble = new Promise((r) => { tousPartis = r; });
    const attendreLAutre = async (nom, reponse) => {
        parties.add(nom);
        if (parties.size === 2) tousPartis();
        await Promise.race([ensemble, new Promise((_, ko) => setTimeout(() => ko(new Error(`${nom} attendu seul`)), 500))]);
        return reponse;
    };
    const api = makeApi({
        'GET /interactifs/q1/navinum.json': () => attendreLAutre('manifeste', { status: 200, body: manifeste }),
        'GET /api/launch/abc': () => attendreLAutre('lancement', { status: 200, body: { interactif: { id: 'q1' }, config: { duree: 45 }, visiteur: null } }),
    });
    const resultat = await api.configuration.charger({ manifeste: url, jeton: 'abc' });
    assert.equal(resultat.source, 'lancement');
    assert.deepEqual(resultat.config, { duree: 45 });
    assert.deepEqual(resultat.defaults, { duree: 20 });

    // Lancement refusé, manifeste lu : l'erreur du lancement remonte (jamais de rejet non traité)
    const refuse = makeApi({
        'GET /interactifs/q1/navinum.json': { status: 200, body: manifeste },
        'GET /api/launch/abc': { status: 410, body: { error: 'Lancement expiré', code: 'LANCEMENT_EXPIRE' } },
    });
    await assert.rejects(refuse.configuration.charger({ manifeste: url, jeton: 'abc' }), (e) => e.status === 410);

    // Manifeste introuvable, lancement valide : configuration du lancement, sans défauts
    const sansManifeste = makeApi({ 'GET /api/launch/abc': { status: 200, body: { interactif: { id: 'q1' }, config: { duree: 45 }, visiteur: null } } });
    const r = await sansManifeste.configuration.charger({ manifeste: url, jeton: 'abc' });
    assert.equal(r.source, 'lancement');
    assert.deepEqual(r.config, { duree: 45 });
    assert.equal(r.manifest, null);
});

// --- Épreuve partagée (ex. zones à trouver ensemble, #100) -----------------------------------

test('multijoueur, épreuve partagée : le serveur décide, l’échéance est demandée automatiquement', async () => {
    const topic = '/navinum/parties/sept';
    const mercure = (j) => ({ hub: 'http://navinum.test/.well-known/mercure', jeton: `jwt-${j}`, expire: '', topics: { partie: topic } });
    const joueurs = [{ name: 'Léa', score: 0, isLeader: true }, { name: 'Tom', score: 0, isLeader: false }];
    const epreuve = (extra) => ({ cle: '/scenes/0/zones', total: 2, mode: 'course', partage: true, essais: null, echeance: Date.now() + 60, resolus: {}, fin: null, resultat: null, gagnant: null, ...extra });
    let session = { id: 'Sept', status: 'lobby', players: joueurs, maxPlayers: 6 };
    const appels = [];
    const api = makeApi({
        'POST /api/session/Sept/join': (call) => { appels.push(['join', call.body.interactif]); return { status: 200, body: { session, mercure: mercure('Léa') } }; },
        'GET /api/session/Sept': () => ({ status: 200, body: { session } }),
        'POST /api/session/Sept/start': (call) => {
            appels.push(['start', call.body.epreuve, call.body.variante]);
            session = { ...session, status: 'playing', variante: 'cabinet', debut: 1_700_000_000_000, epreuve: epreuve() };
            return { status: 200, body: { status: 'ok', session } };
        },
        'POST /api/session/Sept/verifier': (call) => {
            const juste = call.body.reponse.x === 100;
            session = { ...session, players: [{ ...joueurs[0], score: juste ? 1 : 0, erreurs: juste ? 0 : 1 }, joueurs[1]],
                epreuve: { ...session.epreuve, resolus: juste ? { 0: { joueur: 'Léa', a: 5, revele: { libelle: 'Globe', anecdote: 'Les globes…' } } } : {} } };
            return { status: 200, body: { juste, deja: false, index: juste ? 0 : null, revele: juste ? { libelle: 'Globe' } : null, session } };
        },
        'POST /api/session/Sept/indice': () => ({ status: 200, body: { indice: { x: 1, y: 2, r: 90, index: 1 }, session } }),
        'POST /api/session/Sept/fin': () => {
            appels.push(['fin']);
            session = { ...session, status: 'finished', epreuve: { ...session.epreuve, fin: Date.now(), resultat: 'termine', gagnant: 'Léa' } };
            return { status: 200, body: { session } };
        },
    });
    connecter(api, 'Léa');
    const partie = api.multijoueur.partie({ interactif: 'id-interactif' });
    await partie.rejoindre('Sept', 'Léa');
    assert.deepEqual(appels[0], ['join', 'id-interactif'], 'mode autonome : l’interactif est désigné');

    await partie.demarrer('cabinet', { epreuve: '/scenes/0/zones' });
    assert.deepEqual(appels[1], ['start', '/scenes/0/zones', 'cabinet']);
    let e = partie.etat();
    assert.equal(e.etape, 'en_cours');
    assert.equal(e.epreuve.total, 2);
    assert.equal(e.variante, 'cabinet');
    assert.equal(e.objectif, null, 'pas d’objectif : le serveur décide de la fin');
    assert.equal(e.debut, 1_700_000_000_000);

    assert.deepEqual(await partie.verifier({ x: 5, y: 5 }), { juste: false, deja: false, index: null, revele: null, debloques: [], attente: null });
    assert.equal(partie.etat().joueurs[0].erreurs, 1);
    const ok = await partie.verifier({ x: 100, y: 100 });
    assert.equal(ok.juste, true);
    e = partie.etat();
    assert.equal(e.score, 1);
    assert.deepEqual(e.epreuve.resolus.map((t) => [t.index, t.joueur, t.revele.anecdote]), [[0, 'Léa', 'Les globes…']]);
    assert.deepEqual(await partie.indice(), { x: 1, y: 2, r: 90, index: 1 });

    await attendre(450); // échéance + marge : la librairie demande la fin au serveur
    assert.ok(appels.some((a) => a[0] === 'fin'));
    e = partie.etat();
    assert.equal(e.etape, 'terminee');
    assert.equal(e.gagnant, 'Léa');
    assert.equal(e.victoire, true);
    await partie.quitter();
});

test('erreurs : PARTIE_TERMINEE est au catalogue', () => {
    const info = NavinumAPI.erreurs.decrire(NavinumAPI.erreurs.creer('PARTIE_TERMINEE'));
    assert.equal(info.code, 'PARTIE_TERMINEE');
    assert.equal(info.reessayable, false);
});

// --- Épreuve individuelle (ex. suite de questions, #149) ---------------------------------------

test('multijoueur, épreuve individuelle : réponse vérifiée par élément visé, score et fin tenus par le serveur', async () => {
    const { etat, routes } = serveurPartie('Suite');
    const bonnes = [2, 0];
    const recus = [];
    routes['POST /api/session/Suite/start'] = (call) => {
        Object.assign(etat.session, { status: 'playing', variante: call.body.variante, debut: 1_700_000_000_000,
            epreuve: { cle: call.body.epreuve, total: 2, mode: 'course', partage: false, essais: 1, echeance: null, resolus: [], fin: null, resultat: null, gagnant: null } });
        return { status: 200, body: { status: 'ok', session: etat.session } };
    };
    routes['POST /api/session/Suite/verifier'] = (call) => {
        recus.push(call.body);
        const moi = etat.session.players.find((j) => j.name === qui(call));
        const juste = call.body.reponse === bonnes[call.body.element];
        if (juste) moi.score += 1;
        if (call.body.element === 1) Object.assign(etat.session, { status: 'finished', epreuve: { ...etat.session.epreuve, fin: 5, resultat: 'termine', gagnant: 'Léa' } });
        return { status: 200, body: { juste, deja: false, index: juste ? call.body.element : null, revele: { bonne: bonnes[call.body.element] }, session: etat.session } };
    };
    const api = connecter(makeApi(routes), 'Léa');
    const partie = api.multijoueur.partie({ interactif: () => 'i-suite' });
    await partie.rejoindre('Suite', 'Léa');
    assert.equal(fetch.calls.find((c) => c.path === '/api/session/create').body.interactif, 'i-suite', 'interactif donné par une fonction');
    await partie.demarrer('histoire', { epreuve: '/themes/0/questions' });
    assert.equal(fetch.calls.find((c) => c.path.endsWith('/start')).body.epreuve, '/themes/0/questions');
    assert.equal(partie.etat().epreuve.partage, false);

    assert.deepEqual(await partie.verifier(1, { element: 0 }), { juste: false, deja: false, index: null, revele: { bonne: 2 }, debloques: [], attente: null });
    assert.equal(partie.etat().score, 0);
    await partie.verifier(null, { element: 1 });
    assert.deepEqual(recus[1], { reponse: null, element: 1 }, 'pas de réponse (temps écoulé) : réponse nulle');
    assert.equal(partie.etat().etape, 'terminee', 'fin décidée par le serveur');
    assert.equal(partie.etat().victoire, true);
    await assert.rejects(() => partie.verifier(0, { element: 1 }), (e) => NavinumAPI.erreurs.est(e, 'PARTIE_TERMINEE'));
    assert.equal(fetch.calls.filter((c) => c.path.endsWith('/score')).length, 0, 'aucun score déclaré par le navigateur');
});

// --- Coins Navinum (#427, autrefois bandeau #150) ------------------------------------------------

/** Rendu simulé des coins : garde chaque état rendu. */
function vueSimulee() {
    const vue = { rendus: [], detruit: false, panneau: null };
    const fabrique = (opts) => {
        vue.panneau = opts.panneau;
        vue.pasMoi = opts.pasMoi;
        vue.indicePortail = opts.indicePortail;
        return { rendre: (etat) => vue.rendus.push(etat), detruire: () => { vue.detruit = true; } };
    };
    vue.dernier = () => vue.rendus[vue.rendus.length - 1];
    return { vue, fabrique };
}

test('coins : joueur, avatar, progression, gains en direct ; notifications gardées pour le panneau, pastille dorée', async () => {
    const routes = {
        'GET /api/visiteur/moi/progression': { status: 200, body: { totalXp: 50, medailles: 2, niveau: { numero: 3, xpNiveau: 40, xpSuivant: 80, pourcentage: 25 }, xpParTypologie: [{ typologie: 'Art', points: 30 }, { typologie: 'Science', points: 20 }] } },
    };
    const api = connecter(makeApi(routes), 'Léa');
    const { vue, fabrique } = vueSimulee();
    const bandeau = new NavinumAPI.Bandeau(api, { vue: fabrique });
    assert.equal(bandeau.actif(), false);
    bandeau.afficher({ document: null });
    bandeau.afficher({ document: null }); // idempotent
    await flush(); await flush();
    let e = vue.dernier();
    assert.equal(e.pseudo, 'Léa');
    assert.deepEqual([e.totalXp, e.medailles, e.niveau, e.score, e.nouveau, e.panneauOuvert], [50, 2, 3, null, false, false]);
    assert.equal(e.urlProfil, 'http://navinum.test/profil', 'lien du panneau vers le profil du portail');
    assert.equal(e.avatar, null, 'sans avatar dessiné : l’initiale');

    api.gamification.enregistrer({ xp: [{ typologie: 'Science', points: 15 }, { typologie: 'Histoire', points: 5 }], medailles: [{ libelle: 'Lynx' }], totalXp: 70 });
    e = vue.dernier();
    assert.deepEqual(e.xp, [{ typologie: 'Science', points: 35 }, { typologie: 'Art', points: 30 }, { typologie: 'Histoire', points: 5 }], 'trié, cumulé');
    assert.deepEqual([e.totalXp, e.medailles], [70, 3]);
    assert.deepEqual(e.notifications.map(n => n.texte), ['Nouvelle médaille : Lynx', '+20 XP'], 'la plus récente d’abord');
    assert.equal(e.nouveau, true, 'pastille dorée : du nouveau');
    assert.ok(vue.rendus.some(r => r.annonce && r.annonce.texte === '+20 XP'), 'annoncé aux lecteurs d’écran');
    assert.ok(vue.rendus.some(r => r.animer.includes('xp') && r.animer.includes('medailles')), 'valeurs animées');

    vue.panneau();
    assert.deepEqual([vue.dernier().panneauOuvert, vue.dernier().nouveau], [true, false], 'ouvrir le panneau éteint la pastille');
    bandeau.notifier({ texte: 'Vu tout de suite' });
    assert.equal(vue.dernier().nouveau, false, 'panneau ouvert : pas de pastille');
    vue.panneau(false);
    assert.equal(vue.dernier().panneauOuvert, false, 'Échap ou toucher ailleurs : fermé');
    for (let i = 1; i <= 6; i += 1) bandeau.notifier({ texte: `Message ${i}` });
    assert.equal(vue.dernier().notifications.length, NavinumAPI.Bandeau.NOTIFICATIONS_MAX ?? 5, 'cinq au plus');
    assert.equal(vue.dernier().notifications[0].texte, 'Message 6');
    assert.equal(vue.dernier().annonce.texte, 'Message 6');
    bandeau.score(3);
    assert.equal(vue.dernier().annonce, null, 'une annonce ne se rejoue pas au rendu suivant');

    const avant = vue.dernier().notifications.length;
    vue.indicePortail();
    assert.equal(vue.dernier().annonce.texte, 'Maintiens pour revenir à l’accueil', 'indice annoncé');
    assert.equal(vue.dernier().notifications[0].texte, 'Message 6', 'un indice ne s’ajoute pas au panneau');
    assert.equal(vue.dernier().notifications.length, avant);
    bandeau.notifier({ texte: '' });
    assert.equal(vue.dernier().notifications[0].texte, 'Message 6', 'notification vide ignorée');

    bandeau.masquer();
    assert.equal(vue.detruit, true);
    const n = vue.rendus.length;
    api.gamification.enregistrer({ xp: [{ typologie: 'Art', points: 1 }], medailles: [] });
    assert.equal(vue.rendus.length, n, 'plus aucun suivi une fois masqué');
});

test('coins : l’avatar dessiné du joueur ; le score d’un jeu solo est retenu sans être affiché, l’XP s’envole', async () => {
    const reglages = { v: 1, visage: 'rond', peau: 'brune', coupe: 'boucles', cheveux: 'roux', yeux: 'rieurs', bouche: 'rire', accessoire: 'lunettes', tenue: 'vert', fond: 'menthe' };
    const api = connecter(makeApi({ 'GET /api/visiteur/moi/progression': { status: 200, body: { totalXp: 50, medailles: 0, xpParTypologie: [] } } }), 'Léa');
    api.auth.joueurCourant = { ...api.auth.joueur(), avatarReglages: reglages };
    const { vue, fabrique } = vueSimulee();
    const bandeau = new NavinumAPI.Bandeau(api, { vue: fabrique });
    bandeau.afficher({ document: null });
    await flush(); await flush();
    assert.deepEqual(vue.dernier().avatar, reglages, 'l’avatar du joueur dans le coin droit');
    bandeau.score(100);
    assert.equal(vue.dernier().score, 100);
    bandeau.score(null);
    assert.equal(vue.dernier().score, null, 'hors partie');
    assert.equal('actions' in bandeau, false, 'les actions du jeu (pause, son) sont dans le jeu (#427)');
    const n = vue.rendus.length;
    api.gamification.enregistrer({ xp: [{ typologie: 'Art', points: 12 }], medailles: [] });
    assert.ok(vue.rendus.slice(n).some(r => r.gains.xp === 12 && r.animer.includes('xp')), '+12 XP envolé de l’avatar');
    bandeau.score(10);
    assert.equal(vue.dernier().gains.xp, 0, 'un envol ne se rejoue pas au rendu suivant');
    bandeau.masquer();
});

test('coins : « Mon profil » ouvre une popin au-dessus du jeu, qui reçoit le joueur et renvoie le profil modifié (#542)', async () => {
    const api = connecter(makeApi({ 'GET /api/visiteur/moi/progression': { status: 200, body: { totalXp: 0, medailles: 0, xpParTypologie: [] } } }), 'Léa');
    api.auth.joueurCourant.appareil = 'secret-appareil';
    api.auth.joueurCourant.rattache = true; // champ de la page du jeu : pas envoyé
    // Fenêtre du jeu (reçoit les messages) et fenêtre de la page du profil chargée dans la popin
    const ecouteurs = [];
    const fenetre = {
        addEventListener: (type, f) => { if (type === 'message') ecouteurs.push(f); },
        removeEventListener: (type, f) => { const i = ecouteurs.indexOf(f); if (i >= 0) ecouteurs.splice(i, 1); },
    };
    const envoyes = [];
    const cadre = { postMessage: (message, origine) => envoyes.push({ message, origine }) };
    const message = (data, { source = cadre, origin = 'http://navinum.test' } = {}) => ecouteurs.forEach(f => f({ data, source, origin }));
    const rendus = [];
    let commandes;
    const fabrique = (opts) => {
        commandes = opts;
        return {
            rendre: (etat) => rendus.push(etat),
            detruire: () => {},
            fenetreProfil: () => (rendus[rendus.length - 1]?.profilOuvert ? cadre : null),
        };
    };
    const dernier = () => rendus[rendus.length - 1];
    const bandeau = new NavinumAPI.Bandeau(api, { vue: fabrique, fenetre });
    bandeau.afficher({ document: null });
    await flush(); await flush();
    assert.equal(dernier().urlProfilJeu, 'http://navinum.test/profil/jeu', 'la page du profil faite pour un jeu');
    assert.equal(dernier().profilOuvert, false);

    message({ type: 'navinum:profil-pret' });
    assert.equal(envoyes.length, 0, 'popin fermée : aucun joueur envoyé');

    commandes.panneau(true);
    commandes.profil(true);
    assert.deepEqual([dernier().profilOuvert, dernier().panneauOuvert], [true, false], 'popin ouverte, panneau refermé');

    message({ type: 'navinum:profil-pret' }, { origin: 'http://interactif.navinum.test' });
    message({ type: 'navinum:profil-pret' }, { source: {} });
    assert.equal(envoyes.length, 0, 'autre origine ou autre fenêtre : ignorés');

    message({ type: 'navinum:profil-pret' });
    assert.equal(envoyes.length, 1);
    assert.equal(envoyes[0].origine, 'http://navinum.test', 'envoyé pour l’origine du site Navinum seulement');
    assert.equal(envoyes[0].message.type, 'navinum:profil-joueur');
    assert.deepEqual(Object.keys(envoyes[0].message.joueur).sort(), ['anonyme', 'appareil', 'expiresAt', 'id', 'pseudo', 'token']);
    assert.equal(envoyes[0].message.joueur.token, 'nvv2.Léa');

    const reglages = { v: 1, visage: 'rond', peau: 'brune', coupe: 'boucles', cheveux: 'roux', yeux: 'rieurs', bouche: 'rire', accessoire: 'lunettes', tenue: 'vert', fond: 'menthe' };
    message({ type: 'navinum:profil-modifie', profil: { pseudo: 'Lou', avatar: null, avatarReglages: reglages } }, { origin: 'http://ailleurs.test' });
    assert.equal(api.auth.joueur().pseudo, 'Léa', 'profil d’une autre origine ignoré');
    message({ type: 'navinum:profil-modifie', profil: { pseudo: 42 } });
    assert.equal(api.auth.joueur().pseudo, 'Léa', 'profil mal formé ignoré');
    message({ type: 'navinum:profil-modifie', profil: { pseudo: 'Lou', avatar: null, avatarReglages: reglages } });
    assert.equal(api.auth.joueur().pseudo, 'Lou', 'profil reporté sur le joueur du jeu');
    assert.equal(api.auth.joueur().token, 'nvv2.Léa', 'même session');
    assert.deepEqual([dernier().pseudo, dernier().avatar], ['Lou', reglages], 'coins redessinés');
    assert.equal(dernier().profilOuvert, true, 'la popin reste ouverte');

    commandes.profil(false);
    assert.equal(dernier().profilOuvert, false, 'bouton Fermer ou Échap : le jeu reprend');
    message({ type: 'navinum:profil-pret' });
    assert.equal(envoyes.length, 1, 'popin fermée : plus rien envoyé');

    commandes.profil(true);
    const demandes = [];
    bandeau.compte = async (action) => demandes.push(action);
    message({ type: 'navinum:profil-compte', action: 'creer' }, { origin: 'http://ailleurs.test' });
    message({ type: 'navinum:profil-compte', action: 'creer' });
    assert.deepEqual(demandes, ['creer'], '« Créer un compte » de la popin : fait par le jeu (#677)');
    api.auth.joueurCourant = null;
    api.auth.notifier(null);
    assert.equal(dernier().profilOuvert, false, 'plus de joueur : popin fermée');
    commandes.profil(true);
    assert.equal(dernier().profilOuvert, false, 'sans joueur, elle ne s’ouvre pas');

    bandeau.masquer();
    assert.equal(ecouteurs.length, 0, 'plus aucune écoute une fois masqué');
});

test('auth : appliquerProfil reporte un profil déjà enregistré, sans appel réseau, et prévient les écouteurs', async () => {
    const api = connecter(makeApi({}), 'Léa');
    const vus = [];
    api.auth.onChange(j => vus.push(j && j.pseudo));
    assert.equal(api.auth.appliquerProfil({ pseudo: 'Léa' }), null, 'rien de changé');
    assert.equal(api.auth.appliquerProfil({ pseudo: '  ' }), null, 'pseudo vide refusé');
    assert.equal(api.auth.appliquerProfil({ pseudo: 'Lou', avatarReglages: [1] }), null, 'réglages mal formés refusés');
    assert.equal(api.auth.appliquerProfil({ pseudo: 'Lou', avatar: 3 }), null, 'avatar mal formé refusé');
    const joueur = api.auth.appliquerProfil({ pseudo: 'Lou', avatar: 'etoile' });
    assert.deepEqual([joueur.pseudo, joueur.avatar, joueur.token], ['Lou', 'etoile', 'nvv2.Léa']);
    assert.deepEqual(vus, ['Lou']);
    assert.equal(JSON.parse(api.config.storage.getItem('navinum.visiteur')).pseudo, 'Lou', 'conservé sur l’appareil');
    assert.equal(global.fetch.calls.length, 0, 'aucun appel réseau');
    api.auth.joueurCourant = null;
    api.config.storage.removeItem('navinum.visiteur');
    assert.equal(api.auth.appliquerProfil({ pseudo: 'Lou' }), null, 'sans joueur : ignoré');
});

test('bandeau : chaque nouvelle médaille est célébrée, une à la fois, illustration en adresse absolue', async () => {
    const api = connecter(makeApi({ 'GET /api/visiteur/moi/progression': { status: 200, body: { totalXp: 0, medailles: 0, xpParTypologie: [] } } }), 'Léa');
    const { vue, fabrique } = vueSimulee();
    const bandeau = new NavinumAPI.Bandeau(api, { vue: fabrique });
    bandeau.afficher({ document: null });
    await flush(); await flush();
    api.gamification.enregistrer({ xp: [], medailles: [
        { libelle: 'Globe-trotteur', description: 'Toutes les villes', image: '/medias/globe.png' },
        { libelle: 'Lynx', image: 'javascript:alert(1)' },
    ] });
    assert.deepEqual(vue.dernier().celebration, { libelle: 'Globe-trotteur', description: 'Toutes les villes', image: 'http://navinum.test/medias/globe.png' });
    assert.equal(vue.dernier().medailles, 2);
    assert.equal(bandeau.celebrations.length, 1, 'la seconde attend son tour');
    clearTimeout(bandeau.minuteurCelebration); bandeau.celebrationSuivante();
    assert.deepEqual(vue.dernier().celebration, { libelle: 'Lynx', description: null, image: null }, 'adresse non http : icône par défaut');
    clearTimeout(bandeau.minuteurCelebration); bandeau.celebrationSuivante();
    assert.equal(vue.dernier().celebration, null);
    assert.equal(NavinumAPI.Bandeau.DUREE_CELEBRATION ?? 3600, 3600);
    bandeau.masquer();
});

test('bandeau : retour au portail (exposition du lancement), le jeu est prévenu avant le départ', async () => {
    const api = connecter(makeApi({ 'GET /api/visiteur/moi/progression': { status: 200, body: { totalXp: 0, medailles: 0, xpParTypologie: [] } } }), 'Léa');
    const { vue, fabrique } = vueSimulee();
    const visites = [];
    const bandeau = new NavinumAPI.Bandeau(api, { vue: fabrique, naviguer: (url) => visites.push(url) });
    const ordre = [];
    bandeau.afficher({ document: null, avantPortail: async () => { ordre.push('memoire'); } });
    await flush();
    assert.equal(vue.dernier().portail, true, 'bouton affiché par défaut');
    assert.equal(bandeau.urlPortail(), 'http://navinum.test/', 'sans lancement : accueil du portail');
    assert.equal(bandeau.libelleRetour(), 'Retour à l’accueil');
    api.contexte = { exposition: { id: '01a22db2-88a3-70be-88c2-ac12b46156cf', libelle: 'Monuments' } };
    assert.equal(bandeau.urlPortail(), 'http://navinum.test/expositions/01a22db2-88a3-70be-88c2-ac12b46156cf');
    assert.equal(bandeau.libelleRetour(), 'Autres jeux');
    api.contexte = { exposition: { id: '../admin', libelle: 'piège' } };
    assert.equal(bandeau.urlPortail(), 'http://navinum.test/', 'identifiant douteux : accueil');
    api.contexte = { exposition: { id: '01a22db2-88a3-70be-88c2-ac12b46156cf' } };
    const depart = bandeau.retourPortail();
    bandeau.retourPortail(); // double déclenchement : ignoré
    await depart;
    assert.deepEqual(ordre, ['memoire'], 'avantPortail appelé une fois, avant de partir');
    assert.deepEqual(visites, ['http://navinum.test/expositions/01a22db2-88a3-70be-88c2-ac12b46156cf']);
    assert.equal(vue.dernier().depart, true, 'bouton désactivé pendant le départ');
    bandeau.masquer();
});

test('bandeau : sans bouton portail sur demande, et un avantPortail qui échoue ou traîne ne bloque pas', async () => {
    const api = connecter(makeApi({ 'GET /api/visiteur/moi/progression': { status: 200, body: { totalXp: 0, medailles: 0, xpParTypologie: [] } } }), 'Léa');
    const { vue, fabrique } = vueSimulee();
    const visites = [];
    const bandeau = new NavinumAPI.Bandeau(api, { vue: fabrique, naviguer: (url) => visites.push(url) });
    bandeau.afficher({ document: null, portail: false, avantPortail: () => { throw new Error('mémoire indisponible'); } });
    assert.equal(vue.dernier().portail, false);
    await bandeau.retourPortail();
    assert.equal(visites.length, 1, 'on part quand même');
    bandeau.masquer();
});

// --- Plein écran (#197) -------------------------------------------------------------------------

/** Document simulé pour l'API Fullscreen. */
function docPleinEcran({ possible = true, refuse = false } = {}) {
    const ecouteurs = {};
    const d = {
        fullscreenEnabled: possible,
        fullscreenElement: null,
        addEventListener: (t, f) => { (ecouteurs[t] = ecouteurs[t] || []).push(f); },
        removeEventListener: (t, f) => { ecouteurs[t] = (ecouteurs[t] || []).filter(g => g !== f); },
        emettre: (t) => (ecouteurs[t] || []).forEach(f => f()),
        ecouteurs,
        exitFullscreen: async () => { d.fullscreenElement = null; d.emettre('fullscreenchange'); },
    };
    d.documentElement = { requestFullscreen: async () => { if (refuse) throw new Error('refusé'); d.fullscreenElement = d.documentElement; d.emettre('fullscreenchange'); } };
    return d;
}

test('pleinEcran : possible, entrer, sortir, suivre les changements ; refus ou appareil incompatible sans erreur', async () => {
    const d = docPleinEcran();
    const pe = new NavinumAPI.PleinEcran(d);
    assert.equal(pe.possible(), true);
    const vus = [];
    const arret = pe.onChange(a => vus.push(a));
    assert.equal(await pe.basculer(), true, 'entrée');
    assert.equal(pe.actif(), true);
    assert.equal(await pe.basculer(), false, 'sortie');
    assert.deepEqual(vus, [true, false]);
    arret();
    assert.equal((d.ecouteurs.fullscreenchange || []).length, 0, 'désabonné');

    assert.equal(new NavinumAPI.PleinEcran(docPleinEcran({ possible: false })).possible(), false, 'iPhone : impossible');
    assert.equal(await new NavinumAPI.PleinEcran(docPleinEcran({ possible: false })).basculer(), false);
    assert.equal(await new NavinumAPI.PleinEcran(docPleinEcran({ refuse: true })).basculer(), false, 'refus du navigateur : pas d’erreur');
});

test('pleinEcran : verrouiller l’orientation seulement en plein écran, sans erreur si l’appareil refuse (#321)', async () => {
    const appels = [];
    const orientation = { lock: async (o) => { appels.push(`lock ${o}`); }, unlock: () => appels.push('unlock') };
    const d = docPleinEcran();
    d.defaultView = { screen: { orientation } };
    const pe = new NavinumAPI.PleinEcran(d);
    assert.equal(await pe.verrouillerOrientation(), false, 'hors plein écran : rien');
    assert.deepEqual(appels, []);
    await pe.basculer();
    assert.equal(await pe.verrouillerOrientation(), true, 'paysage par défaut');
    assert.equal(await pe.verrouillerOrientation('portrait'), true);
    pe.deverrouillerOrientation();
    assert.deepEqual(appels, ['lock landscape', 'lock portrait', 'unlock']);

    // iPhone ou ordinateur : pas de lock(), ou lock() refusé
    const refus = docPleinEcran();
    refus.defaultView = { screen: { orientation: { lock: async () => { throw new Error('NotSupportedError'); } } } };
    const peRefus = new NavinumAPI.PleinEcran(refus);
    await peRefus.basculer();
    assert.equal(await peRefus.verrouillerOrientation(), false, 'refus : false, pas d’erreur');
    const sans = docPleinEcran();
    sans.defaultView = { screen: {} };
    const peSans = new NavinumAPI.PleinEcran(sans);
    await peSans.basculer();
    assert.equal(await peSans.verrouillerOrientation(), false, 'pas d’API : false');
    assert.doesNotThrow(() => peSans.deverrouillerOrientation());
});

test('bandeau : bouton plein écran affiché seulement si possible, état suivi', async () => {
    const api = connecter(makeApi({ 'GET /api/visiteur/moi/progression': { status: 200, body: { totalXp: 0, medailles: 0, xpParTypologie: [] } } }), 'Léa');
    const d = docPleinEcran();
    api.pleinEcran = new NavinumAPI.PleinEcran(d);
    const { vue, fabrique } = vueSimulee();
    const bandeau = new NavinumAPI.Bandeau(api, { vue: fabrique });
    bandeau.afficher({ document: null });
    assert.deepEqual([vue.dernier().pleinEcranPossible, vue.dernier().pleinEcranActif], [true, false]);
    await bandeau.basculerPleinEcran();
    assert.equal(vue.dernier().pleinEcranActif, true);
    await d.exitFullscreen(); // sortie par Échap ou par le système
    assert.equal(vue.dernier().pleinEcranActif, false, 'suivi même hors du bouton');
    bandeau.masquer();

    const sans = new NavinumAPI.Bandeau(api, { vue: vueSimulee().fabrique });
    api.pleinEcran = new NavinumAPI.PleinEcran(docPleinEcran({ possible: false }));
    sans.afficher({ document: null });
    assert.equal(sans.etat().pleinEcranPossible, false, 'masqué si l’appareil ne le permet pas');
    sans.masquer();
});

test('bandeau : les parties sont suivies automatiquement (score, arrivées, points des autres, fin)', async () => {
    const { etat, routes, topic } = serveurPartie('Bandeau');
    const api = connecter(makeApi(routes), 'Léa');
    const { vue, fabrique } = vueSimulee();
    api.bandeau = new NavinumAPI.Bandeau(api, { vue: fabrique });
    const partie = api.multijoueur.partie({ objectif: 2 }); // suivie dès sa création
    api.bandeau.afficher({ document: null });
    const textes = () => vue.dernier().notifications.map(n => n.texte);

    await partie.rejoindre('Bandeau', 'Léa');
    assert.equal(vue.dernier().score, 0);
    partie.recevoir({ ...etat.session, players: [...etat.session.players, { name: 'Tom', score: 0 }] });
    assert.deepEqual(textes(), ['Tom a rejoint le groupe']);

    await partie.demarrer('histoire');
    partie.recevoir({ ...etat.session, status: 'playing', players: [{ name: 'Léa', score: 0, isLeader: true }, { name: 'Tom', score: 1 }] });
    assert.ok(textes().includes('Tom marque un point'));
    partie.recevoir({ ...etat.session, status: 'playing', players: [{ name: 'Léa', score: 0, isLeader: true }, { name: 'Tom', score: 2 }] });
    assert.ok(textes().includes('Tom gagne la partie'), 'fin de partie annoncée');
    await partie.quitter();
    assert.equal(vue.dernier().score, null, 'hors partie : pas de score');
    api.bandeau.masquer();
});

test('bandeau : « Ce n’est pas moi » quitte la partie, déconnecte le joueur, puis rend la main à l’interactif', async () => {
    const { etat, routes } = serveurPartie('Borne');
    routes['POST /api/visiteur/deconnexion'] = { status: 204, body: null };
    const api = connecter(makeApi(routes), 'Léa');
    const { vue, fabrique } = vueSimulee();
    api.bandeau = new NavinumAPI.Bandeau(api, { vue: fabrique });
    const partie = api.multijoueur.partie();
    let rendue = 0;
    api.bandeau.afficher({ document: null, apresPasMoi: () => { rendue += 1; } });
    assert.equal(vue.dernier().pseudo, 'Léa', 'bouton visible : un joueur est connecté');
    await partie.rejoindre('Borne', 'Léa');

    await vue.pasMoi();
    assert.equal(partie.etat().etape, 'hors', 'partie quittée');
    assert.deepEqual(etat.departs, ['Léa'], 'départ envoyé au serveur');
    assert.equal(api.auth.joueur(), null, 'joueur déconnecté');
    assert.ok(fetch.calls.some((c) => c.path === '/api/visiteur/deconnexion'), 'session révoquée côté serveur');
    assert.equal(vue.dernier().pseudo, null, 'bouton masqué : plus de joueur');
    assert.equal(vue.dernier().deconnexion, false);
    assert.equal(rendue, 1, 'main rendue à l’interactif (par défaut : rechargement)');
    api.bandeau.masquer();
});

test('bandeau : épreuve partagée, les éléments trouvés par les autres sont annoncés', async () => {
    const { etat, routes } = serveurPartie('Epreuve');
    const api = connecter(makeApi(routes), 'Léa');
    const { vue, fabrique } = vueSimulee();
    api.bandeau = new NavinumAPI.Bandeau(api, { vue: fabrique });
    const partie = api.multijoueur.partie();
    api.bandeau.afficher({ document: null });
    const textes = () => vue.dernier().notifications.map(n => n.texte);
    await partie.rejoindre('Epreuve', 'Léa');
    const epreuve = (resolus) => ({ cle: '/zones', total: 3, mode: 'course', partage: true, essais: null, echeance: null, resolus, fin: null, resultat: null, gagnant: null });
    const joueurs = [{ name: 'Léa', score: 0, isLeader: true }, { name: 'Tom', score: 1 }];
    partie.recevoir({ ...etat.session, status: 'playing', players: joueurs, epreuve: epreuve({}) });
    partie.recevoir({ ...etat.session, status: 'playing', players: joueurs, epreuve: epreuve({ 0: { joueur: 'Tom', a: 1, revele: { libelle: 'Globe' } }, 1: { joueur: 'Léa', a: 2, revele: {} } }) });
    assert.ok(textes().includes('Tom a trouvé : Globe'));
    assert.ok(!textes().some(t => t.startsWith('Léa')), 'pas d’annonce pour soi-même');
    await partie.quitter();
    api.bandeau.masquer();
});

// --- Commandes communes : clavier et joystick (#427) -------------------------------------------

/** Faux événement clavier ou pointeur. */
const evenement = (props) => ({ preventDefault() { this.empeche = true; }, ...props });

/** Fausse cible d'événements (fenêtre, joystick) : garde les écouteurs pour les déclencher à la main. */
function cibleSimulee(extra = {}) {
    const ecouteurs = {};
    return {
        ecouteurs,
        addEventListener(type, fn) { (ecouteurs[type] ||= []).push(fn); },
        removeEventListener(type, fn) { ecouteurs[type] = (ecouteurs[type] || []).filter((f) => f !== fn); },
        emettre(type, e) { (ecouteurs[type] || []).forEach((fn) => fn(e)); return e; },
        ...extra,
    };
}

test('commandes (#427) : calculs du clavier et du joystick (fonctions pures)', () => {
    const C = NavinumAPI.commandes;
    assert.deepEqual(C.directionClavier(['ArrowUp']), { x: 0, y: -1 });
    assert.deepEqual(C.directionClavier(['z', 'd']), { x: 1, y: -1 }, 'ZQSD, en diagonale');
    assert.deepEqual(C.directionClavier(['W', 'a']), { x: -1, y: -1 }, 'WASD, majuscules comprises');
    assert.deepEqual(C.directionClavier(['ArrowLeft', 'ArrowRight']), { x: 0, y: 0 }, 'opposées : s’annulent');
    assert.deepEqual(C.directionClavier(['Enter', 'x']), { x: 0, y: 0 });
    assert.equal(C.estToucheDeplacement('ArrowDown'), true);
    assert.equal(C.estToucheDeplacement('toString'), false, 'pas de propriété héritée');

    assert.deepEqual(C.directionJoystick(5, 0, 50), { x: 0, y: 0, intensite: 0 }, 'zone morte');
    const d = C.directionJoystick(30, 40, 50);
    assert.ok(Math.abs(d.x - 0.6) < 1e-9 && Math.abs(d.y - 0.8) < 1e-9, 'direction de longueur 1');
    assert.equal(d.intensite, 1, 'au bord : intensité 1');
    assert.ok(Math.abs(C.directionJoystick(0, 30, 50).intensite - 0.5) < 1e-9, 'à mi-course : 0,5');
    assert.equal(C.directionJoystick(200, 0, 50).intensite, 1, 'au-delà : plafonnée');
    assert.deepEqual(C.directionJoystick(3, 4, 0), { x: 0, y: 0, intensite: 0 }, 'rayon nul : rien');
    assert.deepEqual(C.borneJoystick(10, 0, 30), { x: 10, y: 0 });
    assert.deepEqual(C.borneJoystick(0, -60, 30), { x: 0, y: -30 }, 'ramené dans le cercle');

    assert.equal(C.directionCardinale({ x: 0.9, y: 0.4, intensite: 1 }), 'droite');
    assert.equal(C.directionCardinale({ x: -0.2, y: -0.9, intensite: 0.5 }), 'haut');
    assert.equal(C.directionCardinale({ x: 0, y: 1, intensite: 1 }), 'bas');
    assert.equal(C.directionCardinale({ x: -1, y: 0, intensite: 1 }), 'gauche');
    assert.equal(C.directionCardinale({ x: 1, y: 0, intensite: 0 }), null, 'sans intensité : immobile');
    assert.equal(C.directionCardinale(null), null);
});

test('commandes (#427) : clavier, touche d’action, saisies respectées, joystick tenu puis relâché, arrêt', () => {
    const fenetre = cibleSimulee();
    const bouton = { style: { transform: '' } };
    const classes = new Set();
    const joystick = cibleSimulee({
        querySelector: (sel) => (sel === '.nv-joystick__bouton' ? bouton : null),
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
        setPointerCapture() {},
        classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
    });
    let actif = true;
    let actions = 0;
    const commandes = new NavinumAPI.Commandes({ document: { defaultView: fenetre }, joystick, actif: () => actif, onAction: () => { actions += 1; } });
    const changements = [];
    commandes.onChange((d) => changements.push(d));

    const appui = fenetre.emettre('keydown', evenement({ key: 'ArrowRight', target: null }));
    assert.equal(appui.empeche, true, 'pas de défilement de la page');
    assert.deepEqual(commandes.direction(), { x: 1, y: 0, intensite: 1 });
    assert.equal(changements.length, 1, 'changement signalé');
    fenetre.emettre('keydown', evenement({ key: 'ArrowRight', target: null, repeat: true }));
    assert.equal(changements.length, 1, 'répétition : rien de neuf');
    fenetre.emettre('keyup', evenement({ key: 'ArrowRight' }));
    assert.deepEqual(commandes.direction(), { x: 0, y: 0, intensite: 0 });

    const saisie = { closest: (sel) => (sel.includes('input') ? {} : null) };
    fenetre.emettre('keydown', evenement({ key: 'q', target: saisie }));
    assert.equal(commandes.direction().intensite, 0, 'une saisie garde ses touches');
    fenetre.emettre('keydown', evenement({ key: 'Enter', target: null }));
    assert.equal(actions, 1, 'Entrée : action du jeu');
    const surBouton = { closest: (sel) => (sel.includes('button') ? {} : null) };
    fenetre.emettre('keydown', evenement({ key: 'Enter', target: surBouton }));
    assert.equal(actions, 1, 'Entrée sur un bouton : le bouton, pas le jeu');
    fenetre.emettre('keydown', evenement({ key: 'ArrowUp', target: null, ctrlKey: true }));
    assert.equal(commandes.direction().intensite, 0, 'raccourci du navigateur : ignoré');
    fenetre.emettre('keydown', evenement({ key: 'ArrowUp', target: null }));
    fenetre.emettre('keydown', evenement({ key: 'd', target: null }));
    const diag = commandes.direction();
    assert.ok(Math.abs(Math.hypot(diag.x, diag.y) - 1) < 1e-9 && diag.x > 0 && diag.y < 0, 'diagonale de longueur 1');
    assert.equal(commandes.directionCardinale(), 'droite', 'grille : la dernière touche enfoncée l’emporte');
    fenetre.emettre('keydown', evenement({ key: 'ArrowUp', target: null, repeat: true }));
    assert.equal(commandes.directionCardinale(), 'droite', 'répétition : l’ordre ne change pas');
    fenetre.emettre('keyup', evenement({ key: 'd' }));
    fenetre.emettre('keydown', evenement({ key: 'ArrowLeft', target: null }));
    fenetre.emettre('keydown', evenement({ key: 'ArrowUp', target: null }));
    assert.equal(commandes.directionCardinale(), 'haut', 'une touche reprise passe en dernier');
    fenetre.emettre('keyup', evenement({ key: 'ArrowUp' }));
    assert.equal(commandes.directionCardinale(), 'gauche', 'lâchée : la précédente reprend');
    fenetre.emettre('keyup', evenement({ key: 'ArrowLeft' }));
    assert.equal(commandes.directionCardinale(), null, 'rien de tenu');

    joystick.emettre('pointerdown', evenement({ pointerId: 7, clientX: 90, clientY: 50 }));
    let d = commandes.direction();
    assert.deepEqual([d.x, d.y, d.intensite], [1, 0, 1], 'doigt à droite du centre');
    assert.equal(bouton.style.transform, 'translate(30px, 0px)', 'bouton ramené dans son cercle');
    assert.ok(classes.has('nv-joystick--tenu'));
    fenetre.emettre('keydown', evenement({ key: 'ArrowLeft', target: null }));
    assert.equal(commandes.direction().x, 1, 'le joystick tenu l’emporte sur le clavier');
    assert.equal(commandes.directionCardinale(), 'droite', 'grille : le joystick aussi');
    joystick.emettre('pointermove', evenement({ pointerId: 8, clientX: 50, clientY: 0 }));
    assert.equal(commandes.direction().x, 1, 'un autre doigt ne compte pas');
    joystick.emettre('pointerup', evenement({ pointerId: 7 }));
    assert.equal(bouton.style.transform, '');
    assert.ok(!classes.has('nv-joystick--tenu'));
    assert.equal(commandes.direction().x, -1, 'relâché : le clavier reprend');
    fenetre.emettre('blur', {});
    assert.equal(commandes.direction().intensite, 0, 'fenêtre quittée : tout relâché');

    fenetre.emettre('keydown', evenement({ key: 's', target: null }));
    actif = false;
    assert.equal(commandes.direction().intensite, 0, 'panneau ouvert : immobile');
    assert.equal(commandes.directionCardinale(), null, 'panneau ouvert : aucune direction');
    fenetre.emettre('keydown', evenement({ key: 'Enter', target: null }));
    assert.equal(actions, 1, 'ni action');

    commandes.arreter();
    assert.equal((fenetre.ecouteurs.keydown || []).length, 0, 'écouteurs retirés');
    assert.equal((joystick.ecouteurs.pointerdown || []).length, 0);
    assert.equal(api_sansJoystick().joystick, null, 'joystick: false : clavier seulement');
});

function api_sansJoystick() {
    return new NavinumAPI.Commandes({ document: { defaultView: cibleSimulee() }, joystick: false });
}

// --- Score arcade (#427) -------------------------------------------------------------------------

test('arcade (#427) : score en chiffres à largeur fixe, vies en cœurs', () => {
    const A = NavinumAPI.arcade;
    assert.equal(A.formaterScore(480), '000480');
    assert.equal(A.formaterScore(12480, 4), '12480', 'plus long : en entier');
    assert.equal(A.formaterScore(-5), '000000', 'négatif : 0');
    assert.equal(A.formaterScore(Number.NaN), '000000');
    assert.equal(A.formaterScore(7.9, 3), '007', 'arrondi vers le bas');
    assert.equal(A.formaterScore(1, 0), '000001', 'largeur invalide : 6');
    assert.deepEqual(A.vies(2, 3), [true, true, false]);
    assert.deepEqual(A.vies(5, 3), [true, true, true], 'plafonné au total');
    assert.deepEqual(A.vies(-1, 2), [false, false]);
    assert.deepEqual(A.vies(1, 0), [], 'pas de vies');
    assert.equal(typeof makeApi({}).arcade.creer, 'function', 'api.arcade');
    assert.equal(typeof makeApi({}).commandes.ecouter, 'function', 'api.commandes');
});

// --- Signaux éphémères (#255) ------------------------------------------------------------------

test('multijoueur (#255) : signaler regroupe les envois trop rapprochés, onSignal reçoit ceux du groupe', async () => {
    const { etat, routes } = serveurPartie('Signaux');
    const apiA = connecter(makeApi(routes), 'Alice');
    const apiB = connecter(new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null }), 'Bob');
    const alice = apiA.multijoueur.partie();
    const bob = apiB.multijoueur.partie();
    assert.equal(alice.signaler('position', { x: 0 }), false, 'hors d’un groupe : rien n’est envoyé');
    await alice.rejoindre('Signaux', 'Alice');
    await bob.rejoindre('Signaux', 'Bob');
    await flush(); await flush();
    const recus = [];
    const arret = bob.onSignal((s) => recus.push(s));

    // Un signal part tout de suite ; les suivants attendent l'intervalle (40 ms, donné par le serveur)
    assert.equal(alice.signaler('position', { x: 1 }), true);
    for (let x = 2; x <= 6; x++) alice.signaler('position', { x });   // 60 images : seul le dernier part
    alice.signaler('viens-ici', { x: 9, y: 9 });
    alice.signaler('position', { x: 7 });                              // remplace, garde son tour
    await flush();
    assert.deepEqual(etat.signaux.map((s) => s.donnees.x), [1], 'un seul envoi immédiat');
    await attendre(130);
    assert.deepEqual(etat.signaux.map((s) => `${s.type}:${s.donnees.x}`), ['position:1', 'position:7', 'viens-ici:9']);
    assert.ok(etat.signaux.every((s) => s.joueur === 'Alice'), 'jeton visiteur du joueur');
    for (let i = 1; i < etat.signaux.length; i++) {
        assert.ok(etat.signaux[i].t - etat.signaux[i - 1].t >= 35, 'intervalle respecté entre deux envois');
    }
    await flush();
    assert.deepEqual(recus.map((s) => `${s.joueur}:${s.type}:${s.donnees.x}:${s.moi}`), ['Alice:position:1:false', 'Alice:position:7:false', 'Alice:viens-ici:9:false']);
    assert.equal(typeof recus[0].a, 'number', 'heure du serveur');

    // Nos propres signaux reviennent aussi (moi: true) ; désabonnement
    const miens = [];
    alice.onSignal((s) => miens.push(s));
    bob.signaler('reaction.bravo');
    await flush(); await flush();
    assert.deepEqual(miens.map((s) => [s.joueur, s.type, s.donnees, s.moi]), [['Bob', 'reaction.bravo', null, false]]);
    assert.equal(recus.at(-1).moi, true, 'Bob reçoit son propre signal, marqué moi');
    arret();
    alice.signaler('ping');
    await attendre(50);
    assert.equal(recus.at(-1).type, 'reaction.bravo', 'plus rien après le désabonnement');

    // Validation locale, comme le serveur
    for (const type of ['', 'Position', 'a b', 'x'.repeat(33), 42]) {
        assert.throws(() => alice.signaler(type), (e) => NavinumAPI.erreurs.est(e, 'VALIDATION'), String(type));
    }
    assert.throws(() => alice.signaler('note', 'é'.repeat(300)), (e) => NavinumAPI.erreurs.est(e, 'VALIDATION'), 'octets, pas caractères');
    assert.doesNotThrow(() => alice.signaler('note', 'a'.repeat(510)));

    // Refus du serveur (débit) : journalisé, jamais levé
    etat.refuserSignaux = true;
    await attendre(50);
    alice.signaler('position', { x: 8 });
    await attendre(50);
    assert.equal(NavinumAPI.erreurs.decrire(NavinumAPI.erreurs.creer('TROP_DE_REQUETES')).action, 'ATTENDRE');

    // En quittant le groupe, ce qui attend est abandonné
    etat.refuserSignaux = false;
    const avant = etat.signaux.length;
    alice.signaler('position', { x: 10 });
    alice.signaler('position', { x: 11 });
    await alice.quitter();
    await bob.quitter();
    await attendre(60);
    assert.ok(etat.signaux.length <= avant + 1, 'rien ne part après le départ');
    assert.ok(!etat.signaux.some((s) => s.donnees && s.donnees.x === 11));
});

/** Groupe d'Alice seule, dont les signaux passent par `repondre(call, n)` (n : 1 pour le premier) ; rend les envois reçus. */
async function signauxDe(groupe, repondre, extra = {}) {
    const { etat, routes } = serveurPartie(groupe);
    const route = `POST /api/session/${groupe}/signal`;
    const accepter = routes[route];
    const envois = [];
    let enCours = 0;
    routes[route] = async (call) => {
        const envoi = { x: call.body.donnees?.x, type: call.body.type, bot: call.body.bot, t: Date.now(), ensemble: ++enCours };
        envois.push(envoi);
        try {
            return (await repondre(call, envois.length)) || accepter(call);
        } finally {
            enCours -= 1;
        }
    };
    const api = connecter(makeApi(routes, extra), 'Alice');
    const partie = api.multijoueur.partie();
    await partie.rejoindre(groupe, 'Alice');
    await flush();
    return { api, partie, envois, etat };
}

test('multijoueur (#609) : un seul signal en cours par joueur, la dernière position remplace celles qui attendent', async () => {
    // Le serveur met 150 ms à répondre, bien plus que l'intervalle du groupe (40 ms)
    const { partie, envois } = await signauxDe('Lent', async () => { await attendre(150); });
    const marche = (async () => { for (let x = 1; x <= 20; x++) { partie.signaler('position', { x }); await attendre(20); } })();
    await marche;
    await attendre(350);
    assert.ok(envois.every((e) => e.ensemble === 1), `jamais deux envois ensemble (${envois.map((e) => e.ensemble)})`);
    assert.ok(envois.length >= 3 && envois.length <= 5, `au rythme des réponses : ${envois.length} envois`);
    assert.equal(envois.at(-1).x, 20, 'la dernière position arrive toujours');
    assert.ok(envois.every((e, i) => i === 0 || e.x > envois[i - 1].x), 'jamais une position plus ancienne');
    await partie.quitter();
});

test('multijoueur (#609) : après une coupure, seule la position actuelle part, jamais les anciennes', async () => {
    let coupe = true;
    const { api, partie, envois, etat } = await signauxDe('Coupure', () => (coupe ? { throw: new TypeError('fetch failed') } : null), { retryAttempts: 3, retryDelay: 60 });
    partie.pauseSignaux = 80;
    const erreurs = [];
    api.onError((e) => erreurs.push(e));
    for (let x = 1; x <= 10; x++) { partie.signaler('position', { x }); await attendre(25); }
    const pendant = envois.length;
    assert.ok(pendant <= 5, `une pause après chaque échec, pas de rafale : ${pendant} envois en 250 ms`);
    coupe = false;
    await attendre(300);
    assert.deepEqual(etat.signaux.map((s) => s.donnees.x), [10], 'le serveur ne reçoit que la dernière');
    assert.ok(envois.every((e, i) => i === 0 || e.x >= envois[i - 1].x), `jamais une position plus ancienne : ${envois.map((e) => e.x)}`);
    assert.ok(erreurs.length >= 1 && erreurs.every((e) => e.code === 'RESEAU'), 'échecs signalés à api.onError()');
    await partie.quitter();
});

test('multijoueur (#609) : un signal unique perdu repart, puis est abandonné s’il est trop vieux', async () => {
    const { partie, envois, etat } = await signauxDe('Unique', (call, n) => (n === 1 || call.body.type === 'perdu' ? { throw: new TypeError('fetch failed') } : null));
    partie.pauseSignaux = 50;
    partie.peremptionSignal = 180;
    partie.signaler('viens-ici', { x: 1 });
    await attendre(120);
    assert.deepEqual(etat.signaux.map((s) => s.type), ['viens-ici'], 'rien de plus récent : le même repart, une fois reçu il s’arrête');
    partie.signaler('perdu', { x: 2 });
    await attendre(450);
    const essais = envois.filter((e) => e.type === 'perdu').length;
    assert.ok(essais >= 2 && essais <= 5, `abandonné après sa péremption : ${essais} essais`);
    assert.equal(partie.signalEnCours('perdu'), false);
    partie.signaler('viens-ici', { x: 3 });
    await flush(); await flush();
    assert.equal(etat.signaux.at(-1).donnees.x, 3, 'les suivants passent');
    // Refus définitif (ex. joueur retiré) : jamais renvoyé
    await partie.quitter();
});

test('multijoueur (#609) : un refus pour débit impose une pause, puis la position actuelle part', async () => {
    const { partie, envois, etat } = await signauxDe('Debit', (call, n) => (n === 1 ? { status: 429, body: { error: 'Signaux trop rapprochés', code: 'TROP_DE_REQUETES' } } : null));
    for (let x = 1; x <= 30; x++) { partie.signaler('position', { x }); await attendre(20); }
    assert.equal(envois.length, 1, 'rien pendant la pause (1 s)');
    await attendre(600);
    assert.deepEqual(etat.signaux.map((s) => s.donnees.x), [30]);
    assert.ok(envois[1].t - envois[0].t >= 990, 'une seconde de pause');
    await partie.quitter();
});

test('multijoueur (#609) : un refus définitif ne repart jamais', async () => {
    const { partie, envois } = await signauxDe('Refus', () => ({ status: 403, body: { error: 'Seuls les joueurs du groupe…', code: 'NON_AUTORISE' } }));
    partie.pauseSignaux = 40;
    partie.signaler('viens-ici');
    await attendre(200);
    assert.equal(envois.length, 1);
    await partie.quitter();
});

test('multijoueur (#609) : un envoi sans réponse ne bloque pas les suivants', async () => {
    const { partie, envois, etat } = await signauxDe('Muet', (call, n) => (n === 1 ? new Promise(() => {}) : null));
    partie.pauseSignaux = 40;
    partie.delaiSignal = 150;
    partie.signaler('position', { x: 1 });
    await flush();
    partie.signaler('position', { x: 2 });
    await attendre(80);
    assert.equal(envois.length, 1, 'le premier attend encore sa réponse');
    await attendre(250);
    assert.deepEqual(etat.signaux.map((s) => s.donnees.x), [2], 'abandonné à son délai ; la position actuelle part');
    await partie.quitter();
});

test('multijoueur (#609) : signalEnCours, pour un jeu qui ne doit rien perdre', async () => {
    let liberer = null;
    const { partie, etat } = await signauxDe('Cumul', (call, n) => (n === 1 ? new Promise((r) => { liberer = r; }) : null));
    assert.equal(partie.signalEnCours('chemin'), false);
    partie.signaler('chemin', { x: 1 });
    assert.equal(partie.signalEnCours('chemin'), true, 'parti, pas encore reçu');
    assert.equal(partie.signalEnCours('autre'), false);
    partie.signaler('autre', { x: 9 });
    assert.equal(partie.signalEnCours('autre'), true, 'attend son tour');
    await flush();
    liberer(null);
    await attendre(80);
    assert.equal(partie.signalEnCours('chemin'), false);
    assert.equal(partie.signalEnCours('autre'), false);
    assert.deepEqual(etat.signaux.map((s) => s.type), ['chemin', 'autre']);

    // Quitter pendant un envoi : la réponse tardive ne relance rien
    partie.signaler('chemin', { x: 2 });
    partie.signaler('chemin', { x: 3 });
    await partie.quitter();
    assert.equal(partie.signalEnCours('chemin'), false);
    await attendre(80);
    assert.ok(!etat.signaux.some((s) => s.donnees.x === 3));
});

test('multijoueur (#332) : un bot joue avec le joueur seul, animé par son appareil (score, signaux)', async () => {
    const { etat, routes } = serveurPartie('Bot');
    // Le serveur ajoute le bot au départ d'une partie d'un seul joueur ; score et signal au nom du bot
    routes['POST /api/session/Bot/start'] = (call) => {
        Object.assign(etat.session, { status: 'playing', variante: call.body.variante, debut: 1_700_000_000_000 });
        if (etat.session.players.length === 1) etat.session.bots = [{ id: 'bot-1', name: 'Pinceau', bot: true, niveau: 'moyen', score: 0, pilotePar: 'Alice' }];
        return { status: 200, body: { status: 'ok', session: JSON.parse(JSON.stringify(etat.session)) } };
    };
    routes['POST /api/session/Bot/score'] = (call) => {
        const liste = call.body.bot ? etat.session.bots : etat.session.players;
        liste.find((j) => (call.body.bot ? j.id === call.body.bot : j.name === qui(call))).score = call.body.score;
        etat.scores = [...(etat.scores || []), call.body];
        return { status: 200, body: { status: 'ok' } };
    };
    routes['POST /api/session/Bot/signal'] = (call) => {
        etat.signaux.push({ ...call.body, t: Date.now() });
        FakeHub.ouvertes('/navinum/parties/Bot').forEach((es) => es.emit(env('partie.signal', { joueur: call.body.bot ? 'Pinceau' : qui(call), type: call.body.type, donnees: call.body.donnees, ...(call.body.bot ? { bot: call.body.bot } : {}) })));
        return { status: 202, body: { status: 'ok' } };
    };
    const api = connecter(makeApi(routes), 'Alice');
    const alice = api.multijoueur.partie({ objectif: 2 });
    await alice.rejoindre('Bot', 'Alice');
    await flush();
    assert.deepEqual(alice.bots(), [], 'pas de bot dans le lobby');
    await alice.demarrer('salle-1');
    await flush();

    assert.deepEqual(alice.bots(), [{ id: 'bot-1', nom: 'Pinceau', niveau: 'moyen', score: 0 }], 'bot à animer par cette page');
    const e = alice.etat();
    assert.deepEqual(e.joueurs.map((j) => [j.nom, j.bot, j.moi]), [['Alice', false, true], ['Pinceau', true, false]], 'le bot suit les joueurs');
    assert.equal(e.places, 7, 'le bot ne prend pas de place');

    // Point au nom du bot : son score, pas celui d'Alice ; l'état reçu ensuite ne le fait pas redescendre
    await alice.marquerPoint({ bot: 'bot-1' });
    assert.equal(alice.etat().score, 0);
    assert.equal(alice.bots()[0].score, 1);
    assert.deepEqual(etat.scores.at(-1), { score: 1, bot: 'bot-1' });
    alice.recevoir(JSON.parse(JSON.stringify({ ...etat.session, bots: [{ ...etat.session.bots[0], score: 0 }] })));
    assert.equal(alice.bots()[0].score, 1, 'score local gardé tant que le serveur est en retard');
    await assert.rejects(() => alice.marquerPoint({ bot: 'bot-9' }), (err) => NavinumAPI.erreurs.est(err, 'NON_AUTORISE'));

    // Signaux : chaque émetteur a son intervalle ; le signal du bot revient marqué `bot` et `pilote`
    const recus = [];
    alice.onSignal((sg) => recus.push(sg));
    alice.signaler('position', { x: 1 });
    alice.signaler('position', { x: 2 }, { bot: 'bot-1' });
    await flush(); await flush();
    assert.deepEqual(etat.signaux.map((sg) => [sg.type, sg.donnees.x, sg.bot ?? null]), [['position', 1, null], ['position', 2, 'bot-1']], 'deux envois immédiats');
    assert.deepEqual(recus.map((sg) => [sg.joueur, sg.moi, sg.bot, sg.pilote]), [['Alice', true, null, false], ['Pinceau', false, 'bot-1', true]]);
    assert.throws(() => alice.signaler('position', null, { bot: 'bot-9' }), (err) => NavinumAPI.erreurs.est(err, 'NON_AUTORISE'));

    // Le bot atteint l'objectif : il gagne, Alice perd
    await alice.marquerPoint({ bot: 'bot-1' });
    assert.equal(alice.etat().etape, 'terminee');
    assert.equal(alice.etat().gagnant, 'Pinceau');
    assert.equal(alice.etat().victoire, false);
    await alice.quitter();
});

test('bandeau (#332) : le bot porte la marque « bot » (arrivée au départ, points, victoire)', async () => {
    const { etat, routes } = serveurPartie('BotBandeau');
    routes['POST /api/session/BotBandeau/start'] = () => {
        Object.assign(etat.session, { status: 'playing', debut: 1_700_000_000_000 });
        etat.session.bots = [{ id: 'bot-1', name: 'Pinceau', bot: true, niveau: 'facile', score: 0, pilotePar: 'Léa' }];
        return { status: 200, body: { status: 'ok', session: JSON.parse(JSON.stringify(etat.session)) } };
    };
    const api = connecter(makeApi(routes), 'Léa');
    const { vue, fabrique } = vueSimulee();
    api.bandeau = new NavinumAPI.Bandeau(api, { vue: fabrique });
    const partie = api.multijoueur.partie({ objectif: 2 });
    api.bandeau.afficher({ document: null });
    const textes = () => vue.dernier().notifications.map(n => n.texte);

    await partie.rejoindre('BotBandeau', 'Léa');
    await partie.demarrer('salle-1');
    await flush();
    assert.deepEqual(textes(), ['Pinceau (robot) joue avec toi'], 'le bot est annoncé une fois, marqué « robot »');
    const avecBot = (score) => partie.recevoir({ ...etat.session, bots: [{ ...etat.session.bots[0], score }] });
    avecBot(1);
    assert.ok(textes().includes('Pinceau (robot) marque un point'));
    avecBot(2);
    assert.ok(textes().includes('Pinceau (robot) gagne la partie'), 'victoire du bot, marquée « robot »');
    assert.equal(textes().filter(t => t.includes('joue avec toi')).length, 1, 'pas annoncé deux fois');
    await partie.quitter();
    api.bandeau.masquer();
});

// --- Dépendances et état partagé (#256) ----------------------------------------------------------

test('multijoueur (#256) : état partagé versionné, publié au groupe, relu à la reconnexion, modifier() recommence sur CONFLIT', async () => {
    const { etat, routes, topic } = serveurPartie('Archives');
    const apiA = connecter(makeApi(routes), 'Alice');
    const apiB = connecter(new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null }), 'Bob');
    const alice = apiA.multijoueur.partie();
    const bob = apiB.multijoueur.partie();
    await assert.rejects(alice.etatPartage.lire(), (e) => NavinumAPI.erreurs.est(e, 'CONFLIT'), 'hors d’un groupe');
    await alice.rejoindre('Archives', 'Alice');
    await bob.rejoindre('Archives', 'Bob');
    await flush(); await flush();
    const recus = [];
    bob.onEtatPartage((e) => recus.push(e));

    assert.deepEqual(await alice.etatPartage.lire(), { etat: null, version: 0 });
    assert.deepEqual(await alice.etatPartage.ecrire({ objets: { 'cle-bronze': 'Alice' } }, 0), { etat: { objets: { 'cle-bronze': 'Alice' } }, version: 1 });
    await flush();
    assert.deepEqual(recus, [{ etat: { objets: { 'cle-bronze': 'Alice' } }, version: 1, joueur: 'Alice', moi: false }]);
    assert.deepEqual(bob.etatPartage.actuel(), { etat: { objets: { 'cle-bronze': 'Alice' } }, version: 1 });

    // Version périmée : CONFLIT ; modifier() relit et recommence sans écraser l'écriture de l'autre
    await assert.rejects(bob.etatPartage.ecrire({ objets: {} }, 0), (e) => NavinumAPI.erreurs.est(e, 'CONFLIT'));
    let course = true;
    const res = await bob.etatPartage.modifier((e) => {
        if (course) { course = false; etat.partage = { etat: { ...etat.partage.etat, levier: 'bas' }, version: etat.partage.version + 1 }; }   // Alice écrit entre-temps
        return { ...e, objets: { ...e.objets, parchemin: 'Bob' } };
    });
    assert.deepEqual(res, { etat: { objets: { 'cle-bronze': 'Alice', parchemin: 'Bob' }, levier: 'bas' }, version: 3 });

    // Contrôles locaux, comme le serveur
    await assert.rejects(bob.etatPartage.ecrire({}), (e) => NavinumAPI.erreurs.est(e, 'VALIDATION'), 'version obligatoire');
    await assert.rejects(bob.etatPartage.ecrire('é'.repeat(9000), 3), (e) => NavinumAPI.erreurs.est(e, 'VALIDATION'), 'octets, pas caractères');
    assert.equal(NavinumAPI.erreurs.decrire(NavinumAPI.erreurs.creer('VERROUILLE')).reessayable, false);

    // Reconnexion : l'état est relu (un changement manqué arrive) ; une version plus ancienne est ignorée
    etat.partage = { etat: { salle: 'observatoire' }, version: 7 };
    const avant = recus.length;
    FakeHub.ouvertes(topic).forEach((es) => { es.ecrire('retry: 5\n\n'); });
    await flush();
    FakeHub.ouvertes(topic).forEach((es) => es.couper());
    await attendre(60);
    assert.deepEqual(recus.slice(avant).map((e) => [e.version, e.joueur]), [[7, null]], 'relu à la reconnexion, sans auteur');
    FakeHub.ouvertes(topic).forEach((es) => es.emit(env('partie.etat-partage', { etat: {}, version: 5, joueur: 'Alice' })));
    await flush();
    assert.equal(bob.etatPartage.actuel().version, 7, 'version plus ancienne ignorée');

    await bob.quitter();
    assert.equal(bob.etatPartage.actuel(), null, 'oublié en quittant le groupe');
    await alice.quitter();
});

test('multijoueur (#698) : huit joueurs écrivent l’état partagé au même instant, aucune écriture ne se perd', async () => {
    const { etat, routes } = serveurPartie('Photo');
    const partie = connecter(makeApi(routes), 'Alice').multijoueur.partie();
    await partie.rejoindre('Photo', 'Alice');
    await flush(); await flush();
    const noms = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const ecrits = await Promise.allSettled(noms.map((nom) => partie.etatPartage.modifier((e) => ({ ...e, prets: [...(e?.prets ?? []), nom] }))));
    assert.deepEqual(ecrits.filter((r) => r.status === 'rejected').map((r) => r.reason.code), []);
    assert.deepEqual([...etat.partage.etat.prets].sort(), noms);
    await partie.quitter();
});

test('multijoueur (#256) : éléments verrouillés de l’épreuve et déblocages', async () => {
    const { etat, routes } = serveurPartie('Salles');
    const session = (verrouilles) => ({ ...etat.session, status: 'playing', epreuve: { cle: '/mission/etapes', total: 3, mode: 'cooperatif', partage: true, essais: null, echeance: null, resolus: {}, fin: null, resultat: null, gagnant: null, requiert: { 1: [0], 2: [0, 1] } }, players: etat.session.players.map((p) => ({ ...p, verrouilles })) });
    routes['POST /api/session/Salles/verifier'] = (call) => (call.body.element === 2
        ? { status: 409, body: { error: 'Cet élément est encore verrouillé', code: 'VERROUILLE' } }
        : { status: 200, body: { juste: true, deja: false, index: 0, revele: {}, debloques: [1], session: session([2]) } });
    const api = connecter(makeApi(routes), 'Alice');
    const alice = api.multijoueur.partie();
    await alice.rejoindre('Salles', 'Alice');
    await flush();
    const deblocages = [];
    alice.onChange((e, avant) => {
        if (avant.epreuve && e.epreuve) deblocages.push(...avant.epreuve.verrouilles.filter((i) => !e.epreuve.verrouilles.includes(i)));
    });
    alice.recevoir(session([1, 2]));
    assert.deepEqual(alice.etat().epreuve.verrouilles, [1, 2]);
    assert.deepEqual(alice.etat().epreuve.requiert, { 1: [0], 2: [0, 1] });

    await assert.rejects(alice.verifier('ALEXANDRIE', { element: 2 }), (e) => NavinumAPI.erreurs.est(e, 'VERROUILLE'));
    const r = await alice.verifier('GUTENBERG', { element: 0 });
    assert.deepEqual(r.debloques, [1]);
    assert.deepEqual(alice.etat().epreuve.verrouilles, [2]);
    assert.deepEqual(deblocages, [1], 'déblocage visible dans onChange');
    assert.deepEqual(alice.etat().joueurs[0].verrouilles, [2]);
    await alice.quitter();
});

/** Fenêtre simulée : écouteurs `pagehide` / `pageshow` déclenchables par le test. */
function fenetreSimulee() {
    const ecouteurs = {};
    return {
        location: { href: 'https://jeux.test/i/' },
        addEventListener: (type, fn) => { (ecouteurs[type] ||= []).push(fn); },
        removeEventListener: (type, fn) => { ecouteurs[type] = (ecouteurs[type] || []).filter((f) => f !== fn); },
        declencher: (type, ev = {}) => (ecouteurs[type] || []).forEach((fn) => fn(ev)),
        nombre: (type) => (ecouteurs[type] || []).length,
    };
}

/** Serveur simulé d'une partie en cours (#276) : départ « pour revenir », retour par le code avec `reprendre`. */
function serveurRetour() {
    const code = 'R7T4UV';
    const id = `#${code}`;
    const topic = `/navinum/parties/${code}`;
    const etat = { session: null, departs: [], retours: [], refus: null };
    const mercure = (joueur) => ({ hub: 'http://navinum.test/.well-known/mercure', jeton: `jwt-${joueur}`, expire: '', topics: { partie: topic } });
    const routes = {
        'POST /api/session/create': (call) => {
            etat.session = {
                id, nom: 'Les Castors', prive: true, code, interactif: 'i-7', status: 'lobby', maxPlayers: 4, retour: { delai: 90 },
                players: [{ name: call.body.playerName, score: 0, isLeader: true }, { name: 'Bob', score: 2, isLeader: false }],
            };
            return { status: 200, body: { sessionId: id, session: etat.session, mercure: mercure(call.body.playerName) } };
        },
        [`POST /api/session/code/${code}/join`]: (call) => {
            etat.retours.push(call.body);
            if (etat.refus) return { status: 409, body: { error: 'Partie en cours', code: etat.refus } };
            etat.session.players.forEach((j) => { if (j.name === call.body.playerName) delete j.parti; });
            return { status: 200, body: { sessionId: id, session: etat.session, mercure: mercure(call.body.playerName) } };
        },
        [`GET /api/session/${id}`]: () => ({ status: 200, body: { session: etat.session } }),
        [`POST /api/session/${id}/abonnement`]: (call) => ({ status: 200, body: { mercure: mercure(qui(call)) } }),
        [`POST /api/session/${id}/leave`]: (call) => { etat.departs.push(call.body); return { status: 200, body: { status: 'ok', session: etat.session } }; },
    };
    return { etat, routes, code, id };
}

test('entrée en partie (#480) : le créateur qui recharge sa page retrouve sa salle d’attente par entree.demarrer()', async () => {
    const fenetre = fenetreSimulee();
    global.window = fenetre;
    try {
        const { etat, routes, code } = serveurRetour();
        const stockage = memoryStorage();
        const api = connecter(makeApi(routes, { storage: stockage }), 'Léa');
        const entree = api.multijoueur.entree(api.multijoueur.partie({ interactif: 'i-7' }), { adresse: 'https://jeux.test/i/' });
        await entree.creer();
        assert.equal(entree.modele().ecran, 'salle');
        fenetre.declencher('pagehide'); // rechargement : départ « pour revenir », salle gardée sur l'appareil
        await flush();
        entree.detruire();

        // Nouvelle page, sans lien partagé : retour dans la salle d'attente, même code, toujours créatrice
        global.window = fenetreSimulee();
        const api2 = connecter(makeApi(routes, { storage: stockage }), 'Léa');
        const entree2 = api2.multijoueur.entree(api2.multijoueur.partie({ interactif: 'i-7' }), { adresse: 'https://jeux.test/i/' });
        assert.equal(await entree2.demarrer(), true);
        assert.deepEqual(etat.retours.at(-1), { playerName: 'Léa', interactif: 'i-7', reprendre: true });
        const m = entree2.modele();
        assert.deepEqual([m.ecran, m.code, m.createur], ['salle', code, true]);
        entree2.detruire();

        // Salle disparue entre-temps : rien à reprendre, l'accueil reste proposé (et la reprise est effacée)
        etat.refus = 'SESSION_INTROUVABLE';
        const api3 = connecter(makeApi(routes, { storage: stockage }), 'Léa');
        const entree3 = api3.multijoueur.entree(api3.multijoueur.partie({ interactif: 'i-7' }), { adresse: 'https://jeux.test/i/' });
        assert.equal(await entree3.demarrer(), false);
        assert.equal(entree3.modele().ecran, 'choix');
        entree3.detruire();
    } finally {
        delete global.window;
    }
});

test('multijoueur (#276) : page rechargée en pleine partie, le joueur reprend sa place (rang, libellé) ; quitter() efface tout', async () => {
    const fenetre = fenetreSimulee();
    global.window = fenetre;
    try {
        const { etat, routes, code, id } = serveurRetour();
        const stockage = memoryStorage();
        const api = connecter(makeApi(routes, { storage: stockage }), 'Léa');
        const partie = api.multijoueur.partie({ interactif: 'i-7' });
        await partie.creer('Léa');
        etat.session.status = 'playing';
        etat.session.debut = 1_700_000_000_000;
        await flush();

        // Rechargement : départ « pour revenir », heure du départ gardée sur l'appareil
        fenetre.declencher('pagehide');
        await flush();
        assert.deepEqual(etat.departs.at(-1), { playerName: 'Léa', revenir: true });
        const garde = JSON.parse(stockage.getItem('navinum.partie'));
        assert.deepEqual([garde.code, garde.nom, garde.interactif, garde.delai], [code, 'Léa', 'i-7', 90]);
        assert.ok(Number.isFinite(garde.parti));

        // Nouvelle page (même appareil, même visiteur) : reprendre() revient par le code, sans ouvrir de lobby
        etat.session.players[0].parti = true;
        const fenetre2 = fenetreSimulee();
        global.window = fenetre2;
        const api2 = connecter(makeApi(routes, { storage: stockage }), 'Léa');
        const vue = api2.multijoueur.partie({ interactif: 'i-7' });
        const etapes = [];
        vue.onChange((n) => etapes.push(n.etape));
        const repris = await vue.reprendre();
        assert.equal(repris.groupe, id);
        assert.deepEqual(etat.retours.at(-1), { playerName: 'Léa', interactif: 'i-7', reprendre: true });
        assert.equal(repris.etape, 'en_cours', 'en cours dès le retour, sans attendre la relecture');
        assert.deepEqual([etapes[0], etapes.at(-1)], ['lobby', 'en_cours']);
        await flush(); await flush();
        assert.equal(vue.etat().etape, 'en_cours');
        assert.deepEqual(vue.etat().joueurs.map((j) => [j.nom, j.moi, j.parti]), [['Léa', true, false], ['Bob', false, false]], 'même rang, même libellé');

        // Un autre joueur ferme sa page : les autres le voient « parti »
        etat.session.players[1].parti = true;
        FakeHub.ouvertes().forEach((es) => es.emit(env('partie.etat', { session: JSON.parse(JSON.stringify(etat.session)) })));
        await flush();
        assert.equal(vue.etat().joueurs[1].parti, true);

        // Page restaurée par le navigateur (retour arrière) : retour seul, sans repasser par l'accueil
        const avant = etat.retours.length;
        fenetre2.declencher('pageshow', { persisted: false });
        fenetre2.declencher('pageshow', { persisted: true });
        await flush();
        assert.equal(etat.retours.length, avant + 1);

        // Départ voulu : définitif, plus rien à reprendre, écouteurs retirés
        await vue.quitter();
        assert.deepEqual(etat.departs.at(-1), { playerName: 'Léa' });
        assert.equal(stockage.getItem('navinum.partie'), null);
        assert.deepEqual([fenetre2.nombre('pagehide'), fenetre2.nombre('pageshow')], [1, 1], 'reste celui des incidents, gardé toute la page (#628)');
        assert.equal(await api2.multijoueur.partie({ interactif: 'i-7' }).reprendre(), null);
    } finally {
        delete global.window;
    }
});

test('multijoueur (#276) : rien à reprendre → null (délai passé, refus du serveur, autre interactif, mode borne)', async () => {
    const { etat, routes, code } = serveurRetour();
    const stockage = memoryStorage();
    const api = connecter(makeApi(routes, { storage: stockage }), 'Léa');
    etat.session = { id: `#${code}`, code, interactif: 'i-7', status: 'playing', players: [{ name: 'Léa', score: 0 }] };
    const garder = (extra = {}) => stockage.setItem('navinum.partie', JSON.stringify({ code, nom: 'Léa', interactif: 'i-7', visiteur: 'v-Léa', delai: 90, vu: Date.now(), ...extra }));

    assert.equal(await api.multijoueur.partie({ interactif: 'i-7' }).reprendre(), null, 'aucune partie gardée');

    garder({ parti: Date.now() - 91_000 });
    assert.equal(await api.multijoueur.partie({ interactif: 'i-7' }).reprendre(), null, 'délai passé : pas d’appel');
    assert.equal(etat.retours.length, 0);
    assert.equal(stockage.getItem('navinum.partie'), null);

    garder();
    assert.equal(await api.multijoueur.partie({ interactif: 'autre' }).reprendre(), null, 'autre interactif');
    assert.equal(etat.retours.length, 0);
    assert.notEqual(stockage.getItem('navinum.partie'), null, 'gardée pour son interactif');

    etat.refus = 'PARTIE_EN_COURS';
    assert.equal(await api.multijoueur.partie({ interactif: 'i-7' }).reprendre(), null, 'refus du serveur (délai passé)');
    assert.equal(stockage.getItem('navinum.partie'), null);

    etat.refus = null;
    garder();
    const sansJoueur = makeApi(routes, { storage: stockage });
    assert.equal(await sansJoueur.multijoueur.partie({ interactif: 'i-7' }).reprendre(), null, 'joueur pas connecté');

    // Mode borne : la partie n'est jamais gardée sur l'appareil
    stockage.removeItem('navinum.partie');
    const borne = connecter(makeApi(routes, { storage: stockage }), 'Léa');
    borne.auth.memoriser = false;
    await borne.multijoueur.partie({ interactif: 'i-7' }).creer('Léa');
    assert.equal(stockage.getItem('navinum.partie'), null);
});

test('multijoueur (#506) : même joueur dans un second onglet : JEU_OUVERT_AILLEURS, sans appel ; libre après la sortie', async () => {
    const { etat, routes, code } = serveurRetour();
    const stockage = memoryStorage(); // même navigateur : même stockage, mêmes verrous
    const verrous = fauxVerrous();
    const tenus = async () => (await verrous.query()).held.filter((v) => v.name.startsWith('navinum:partie:')).map((v) => v.name);
    const onglet = () => connecter(makeApi(routes, { storage: stockage, verrous }), 'Léa').multijoueur.partie({ interactif: 'i-7' });

    // Premier onglet : dans la partie, il tient le verrou de ce jeu et de ce joueur
    const premier = onglet();
    // Deux entrées en même temps dans la même page (double appui) : pas de JEU_OUVERT_AILLEURS contre elle-même
    await Promise.all([premier.creer('Léa'), premier.creer('Léa')]);
    assert.equal(premier.etat().etape, 'lobby');
    assert.deepEqual(await tenus(), ['navinum:partie:i-7:v-Léa']);

    // Second onglet, même joueur : ni reprise, ni entrée par le code, ni création ; aucun appel au serveur
    const second = onglet();
    const ouvert = (e) => e.code === 'JEU_OUVERT_AILLEURS' && /autre onglet/.test(e.message);
    assert.equal(await second.reprendre(), null, 'reprise : null, et l’état le dit (#540)');
    assert.equal(second.etat().ailleurs, true);
    await assert.rejects(second.rejoindreParCode(code, 'Léa'), ouvert);
    await assert.rejects(second.creer('Léa'), ouvert);
    assert.equal(etat.retours.length, 0, 'aucun join envoyé');
    assert.equal(second.etat().etape, 'hors');
    assert.notEqual(stockage.getItem('navinum.partie'), null, 'la reprise reste au premier onglet');

    // Un autre joueur du même navigateur n'est pas gêné (verrou propre au visiteur)
    const tom = connecter(makeApi(routes, { storage: memoryStorage(), verrous }), 'Tom').multijoueur.partie({ interactif: 'i-7' });
    await tom.rejoindreParCode(code, 'Tom');
    assert.equal(tom.etat().etape, 'lobby');
    await tom.quitter();

    // Le premier onglet quitte : le second peut entrer à son tour
    await premier.quitter();
    assert.deepEqual(await tenus(), []);
    await second.rejoindreParCode(code, 'Léa');
    assert.equal(second.etat().etape, 'lobby');
    assert.deepEqual(await tenus(), ['navinum:partie:i-7:v-Léa']);
    await second.quitter();

    // Entrée refusée par le serveur : le verrou est rendu tout de suite
    etat.refus = 'PARTIE_EN_COURS';
    await assert.rejects(onglet().rejoindreParCode(code, 'Léa'), (e) => e.code === 'PARTIE_EN_COURS');
    assert.deepEqual(await tenus(), []);
    etat.refus = null;

    // Sans Web Locks, ou Web Locks refusés (cadre isolé) : rien n'est vérifié, l'entrée se fait comme avant
    const refuses = { request: () => Promise.reject(Object.assign(new Error('refusé'), { name: 'SecurityError' })) };
    for (const v of [null, refuses]) {
        const p = connecter(makeApi(routes, { storage: memoryStorage(), verrous: v }), 'Léa').multijoueur.partie({ interactif: 'i-7' });
        await p.rejoindreParCode(code, 'Léa');
        assert.equal(p.etat().etape, 'lobby');
        await p.quitter();
    }
});

test('multijoueur (#540) : un seul onglet actif ; écran « ailleurs », « Jouer dans cet onglet » prend la main, l’autre se retire', async () => {
    const { etat, routes, code } = serveurRetour();
    const stockage = memoryStorage(); // même navigateur : même stockage, mêmes verrous
    const verrous = fauxVerrous();
    const tenus = async () => (await verrous.query()).held.filter((v) => v.name.startsWith('navinum:partie:')).map((v) => v.name);
    const onglet = () => {
        const api = connecter(makeApi(routes, { storage: stockage, verrous }), 'Léa');
        return { api, partie: api.multijoueur.partie({ interactif: 'i-7' }) };
    };

    // Premier onglet en pleine partie
    const a = onglet();
    await a.partie.creer('Léa');
    etat.session.status = 'playing';
    await a.partie.reprendre();
    const etapesA = [];
    a.partie.onChange((e) => etapesA.push([e.etape, e.ailleurs]));

    // Second onglet, ouvert plus de 15 s après la dernière activité notée : il n'affiche pas « Une partie t'attend »
    // (dont « Nouvelle partie » quitterait la partie jouée dans le premier) mais l'écran « ailleurs »
    const garde = JSON.parse(stockage.getItem('navinum.partie'));
    stockage.setItem('navinum.partie', JSON.stringify({ ...garde, vu: Date.now() - 25_000 }));
    const b = onglet();
    const entreeB = b.api.multijoueur.entree(b.partie, { jeu: 'Jeu test' });
    assert.equal(await b.partie.reprendre(), null);
    assert.equal(etat.retours.length, 0, 'aucun appel du second onglet');
    assert.equal(b.partie.ouverteAilleurs(), true);
    assert.equal(b.partie.etat().ailleurs, true);
    assert.equal(b.partie.repriseEnAttente(), null);
    assert.deepEqual([entreeB.modele().ecran, entreeB.modele().erreur], ['ailleurs', null]);
    // Créer depuis cet onglet : refusé, l'écran reste « ailleurs », sans message en double
    await entreeB.creer();
    assert.deepEqual([entreeB.modele().ecran, entreeB.modele().erreur], ['ailleurs', null]);
    // « Nouvelle partie » demandée par le portail (?nvnouvelle=1) : la partie du premier onglet n'est pas quittée
    await assert.rejects(b.partie.abandonnerReprise(), (e) => e.code === 'JEU_OUVERT_AILLEURS');
    b.api.multijoueur.nouvellePartieDemandee = () => true;
    assert.equal(await b.partie.reprendre(), null, '?nvnouvelle=1 : pas d’erreur bloquante');
    assert.equal(b.partie.ouverteAilleurs(), true);
    assert.equal(etat.departs.length, 0, 'aucun départ envoyé');
    assert.notEqual(stockage.getItem('navinum.partie'), null);

    // « Jouer dans cet onglet » : le second prend la main et revient à sa place ; le premier se retire, sans départ
    const retours = etat.retours.length;
    await entreeB.jouerIci();
    assert.equal(b.partie.etat().etape, 'en_cours');
    assert.equal(b.partie.ouverteAilleurs(), false);
    assert.equal(entreeB.modele().ecran, null, 'le jeu affiche la partie');
    assert.deepEqual(etat.retours.slice(retours), [{ playerName: 'Léa', interactif: 'i-7', reprendre: true }]);
    await flush();
    assert.deepEqual(etapesA.at(-1), ['hors', true], 'le premier onglet se retire');
    assert.equal(a.partie.ouverteAilleurs(), true);
    assert.equal(etat.departs.length, 0, 'le joueur reste dans la partie (il y joue dans le second onglet)');
    assert.notEqual(stockage.getItem('navinum.partie'), null, 'reprise gardée');
    assert.deepEqual(await tenus(), ['navinum:partie:i-7:v-Léa']);
    const entreeA = a.api.multijoueur.entree(a.partie, { jeu: 'Jeu test' });
    assert.equal(entreeA.modele().ecran, 'ailleurs');

    // Et inversement : le premier reprend la main, le second se retire et sa page est rechargée (option par défaut)
    const fenetre = fenetreSimulee();
    let recharges = 0;
    fenetre.location.reload = () => { recharges += 1; };
    global.window = fenetre;
    try {
        await entreeA.jouerIci();
        await flush();
    } finally {
        delete global.window;
    }
    assert.equal(recharges, 1, 'page du second onglet rechargée');
    assert.equal(a.partie.etat().etape, 'en_cours');
    assert.deepEqual([b.partie.etat().etape, b.partie.ouverteAilleurs(), entreeB.modele().ecran], ['hors', true, 'ailleurs']);
    assert.deepEqual(await tenus(), ['navinum:partie:i-7:v-Léa']);

    // Le premier quitte vraiment : « Jouer dans cet onglet » sans partie à reprendre mène au choix
    await a.partie.quitter();
    assert.equal(etat.departs.length, 1);
    await entreeB.jouerIci();
    assert.deepEqual([b.partie.etat().etape, b.partie.ouverteAilleurs(), entreeB.modele().ecran], ['hors', false, 'choix']);
    assert.deepEqual(await tenus(), []);
    entreeA.detruire();
    entreeB.detruire();
});

test('multijoueur (#532) : reprise liée au visiteur, expirée sans pagehide (dernière activité), effacée à la déconnexion', async () => {
    const { etat, routes, code } = serveurRetour();
    const stockage = memoryStorage();
    etat.session = { id: `#${code}`, code, interactif: 'i-7', status: 'playing', players: [{ name: 'Léa', score: 0 }] };
    const garder = (extra = {}) => stockage.setItem('navinum.partie', JSON.stringify({ code, nom: 'Léa', interactif: 'i-7', visiteur: 'v-Léa', delai: 90, vu: Date.now(), ...extra }));
    const reprendre = (api) => api.multijoueur.partie({ interactif: 'i-7' }).reprendre();

    // La partie gardée porte le visiteur et la dernière activité, sans attendre pagehide
    const lea = connecter(makeApi(routes, { storage: stockage }), 'Léa');
    etat.session = null;
    await lea.multijoueur.partie({ interactif: 'i-7' }).creer('Léa');
    const garde = JSON.parse(stockage.getItem('navinum.partie'));
    assert.equal(garde.visiteur, 'v-Léa');
    assert.ok(Number.isFinite(garde.vu) && !('parti' in garde), 'dernière activité notée dès l’entrée');
    etat.session = { id: `#${code}`, code, interactif: 'i-7', status: 'playing', players: [{ name: 'Léa', score: 0 }] };

    // Autre visiteur sur le même appareil : ignorée et effacée, aucun appel
    garder();
    assert.equal(await reprendre(connecter(makeApi(routes, { storage: stockage }), 'Tom')), null, 'reprise d’un autre visiteur');
    assert.equal(etat.retours.length, 0);
    assert.equal(stockage.getItem('navinum.partie'), null);

    // Page tuée sans pagehide (téléphone) : expirée d'après la dernière activité
    garder({ vu: Date.now() - 91_000 });
    assert.equal(await reprendre(connecter(makeApi(routes, { storage: stockage }), 'Léa')), null, 'dernière activité trop ancienne');
    assert.equal(stockage.getItem('navinum.partie'), null);
    garder({ vu: undefined });
    assert.equal(await reprendre(connecter(makeApi(routes, { storage: stockage }), 'Léa')), null, 'reprise sans date (avant #532)');
    assert.equal(etat.retours.length, 0);

    // Activité récente : reprise (au-delà du délai d'inactivité de #540, sur le choix du joueur)
    garder({ vu: Date.now() - 30_000 });
    assert.ok(await connecter(makeApi(routes, { storage: stockage }), 'Léa').multijoueur.partie({ interactif: 'i-7' }).reprendre({ forcer: true }));

    // Déconnexion et « ce n'est pas moi » : la partie est oubliée avec le joueur
    for (const sortie of ['deconnecter', 'oublier']) {
        garder();
        const api = connecter(makeApi({ ...routes, 'POST /api/visiteur/deconnexion': () => ({ status: 204, body: null }) }, { storage: stockage }), 'Léa');
        await api.auth[sortie]();
        assert.equal(stockage.getItem('navinum.partie'), null, sortie);
    }
});

// --- Reprendre ou Nouvelle partie, délai d'inactivité (#540) -------------------------------------

/** Partie en cours gardée sur l'appareil, quittée il y a `il` ms (départ noté par pagehide). */
function partieGardee(stockage, code, il, extra = {}) {
    stockage.setItem('navinum.partie', JSON.stringify({ code, nom: 'Léa', interactif: 'i-7', visiteur: 'v-Léa', delai: 90, vu: Date.now() - il, parti: Date.now() - il, ...extra }));
}

test('multijoueur (#540) : au-delà du délai d’inactivité, pas de reprise silencieuse ; l’entrée propose Reprendre', async () => {
    const { etat, routes, code, id } = serveurRetour();
    const stockage = memoryStorage();
    etat.session = { id, code, interactif: 'i-7', status: 'playing', retour: { delai: 90 }, players: [{ name: 'Léa', score: 3, parti: true }, { name: 'Bob', score: 2 }] };

    // Rechargement (quitté il y a 3 s) : retour silencieux, comme avant
    partieGardee(stockage, code, 3_000);
    const recharge = connecter(makeApi(routes, { storage: stockage }), 'Léa').multijoueur.partie({ interactif: 'i-7' });
    assert.equal((await recharge.reprendre()).etape, 'en_cours');
    assert.equal(recharge.repriseEnAttente(), null, 'rien à proposer : déjà dans la partie');
    await recharge.quitter();

    // Retour au bout d'une minute : null, aucun appel, la partie reste gardée et l'entrée propose le choix
    etat.retours.length = 0;
    partieGardee(stockage, code, 60_000);
    const api = connecter(makeApi(routes, { storage: stockage }), 'Léa');
    const partie = api.multijoueur.partie({ interactif: 'i-7' });
    const changements = [];
    partie.onChange((e) => changements.push(e.etape));
    assert.equal(await partie.reprendre(), null, 'pas de reprise en silence');
    assert.equal(etat.retours.length, 0);
    assert.notEqual(stockage.getItem('navinum.partie'), null, 'gardée pour « Reprendre »');
    const attente = partie.repriseEnAttente();
    assert.equal(attente.code, code);
    assert.ok(attente.depuis >= 60_000);
    assert.equal(changements.length, 0);

    const entree = api.multijoueur.entree(partie, { jeu: 'Jeu test' });
    const m = entree.modele();
    assert.deepEqual([m.ecran, m.code, m.depuis], ['reprise', code, 'il y a 1 min']);

    // « Reprendre » : retour à sa place, même après le délai d'inactivité
    await entree.reprendre();
    assert.deepEqual(etat.retours.at(-1), { playerName: 'Léa', interactif: 'i-7', reprendre: true });
    assert.equal(partie.etat().etape, 'en_cours');
    assert.equal(entree.modele().ecran, null, 'le jeu affiche la partie');
    entree.detruire();
    await partie.quitter();
});

test('multijoueur (#809) : partie lancée seul, gardée des heures ; repriseEnAttente().seul, puis retour où il en était', async () => {
    const fenetre = fenetreSimulee();
    global.window = fenetre;
    try {
        const { etat, routes, id } = serveurRetour();
        routes[`POST /api/session/${id}/start`] = () => {
            Object.assign(etat.session, { status: 'playing', debut: Date.now(), retour: { delai: 100_000, seul: true } });
            return { status: 200, body: { session: etat.session } };
        };
        const stockage = memoryStorage();
        const garde = () => JSON.parse(stockage.getItem('navinum.partie'));
        const partie = connecter(makeApi(routes, { storage: stockage }), 'Léa').multijoueur.partie({ interactif: 'i-7' });
        await partie.creer('Léa');
        assert.deepEqual([garde().delai, 'seul' in garde()], [90, false], 'dans la salle d’attente : le délai habituel');
        await partie.demarrer('m-1');
        assert.deepEqual([garde().delai, garde().seul], [100_000, true], 'noté dès le lancement : la page peut être tuée sans prévenir');

        // Huit heures plus tard, page tuée par le téléphone puis rouverte
        const plusTard = { ...garde(), vu: Date.now() - 8 * 3600_000 };
        stockage.setItem('navinum.partie', JSON.stringify(plusTard));
        global.window = fenetreSimulee();
        const revenue = connecter(makeApi(routes, { storage: stockage }), 'Léa').multijoueur.partie({ interactif: 'i-7' });
        assert.equal(await revenue.reprendre(), null, 'jamais en silence : au jeu d’en décider');
        assert.equal(revenue.repriseEnAttente().seul, true);
        assert.equal((await revenue.reprendre({ forcer: true })).etape, 'en_cours');
        assert.equal(garde().seul, true, 'toujours gardée au retour');
        await revenue.quitter();

        // Partie à plusieurs : rien de tel
        etat.session.retour = { delai: 90 };
        partieGardee(stockage, 'R7T4UV', 60_000);
        const groupe = connecter(makeApi(routes, { storage: stockage }), 'Léa').multijoueur.partie({ interactif: 'i-7' });
        assert.equal(await groupe.reprendre(), null);
        assert.equal(groupe.repriseEnAttente().seul, false);
    } finally {
        delete global.window;
    }
});

test('multijoueur (#540) : « Nouvelle partie » quitte proprement l’ancienne et mène au choix ; reprise refusée → choix et message', async () => {
    const { etat, routes, code, id } = serveurRetour();
    const stockage = memoryStorage();
    etat.session = { id, code, interactif: 'i-7', status: 'playing', retour: { delai: 90 }, players: [{ name: 'Léa', score: 3, parti: true }, { name: 'Bob', score: 2 }] };
    partieGardee(stockage, code, 60_000);
    const api = connecter(makeApi(routes, { storage: stockage }), 'Léa');
    const partie = api.multijoueur.partie({ interactif: 'i-7' });
    const changements = [];
    partie.onChange((e) => changements.push(e.etape));
    await partie.reprendre();
    const entree = api.multijoueur.entree(partie, { seul: true, seulChoisi: () => null });
    assert.equal(entree.modele().ecran, 'reprise');

    await entree.nouvellePartie();
    assert.deepEqual(etat.retours.at(-1), { playerName: 'Léa', interactif: 'i-7', reprendre: true }, 'place reprise côté serveur…');
    assert.deepEqual(etat.departs.at(-1), { playerName: 'Léa' }, '…puis départ définitif');
    assert.equal(stockage.getItem('navinum.partie'), null);
    assert.deepEqual(changements, [], 'la page n’entre pas dans l’ancienne partie');
    const m = entree.modele();
    assert.deepEqual([m.ecran, m.seul, m.erreur], ['choix', true, null]);
    assert.equal(partie.repriseEnAttente(), null);

    // Ancienne partie finie entre-temps : « Reprendre » revient au choix avec un message
    partieGardee(stockage, code, 60_000);
    const autre = api.multijoueur.partie({ interactif: 'i-7' });
    await autre.reprendre();
    const entree2 = api.multijoueur.entree(autre);
    etat.refus = 'SESSION_INTROUVABLE';
    await entree2.reprendre();
    const m2 = entree2.modele();
    assert.equal(m2.ecran, 'choix');
    assert.match(m2.erreur, /plus disponible/);
    assert.equal(stockage.getItem('navinum.partie'), null);

    // Ancienne partie introuvable pendant « Nouvelle partie » : oubliée sans erreur
    partieGardee(stockage, code, 60_000);
    const troisieme = api.multijoueur.partie({ interactif: 'i-7' });
    await troisieme.reprendre();
    await troisieme.abandonnerReprise();
    assert.equal(stockage.getItem('navinum.partie'), null);
    entree.detruire();
    entree2.detruire();
});

/** Partie à plusieurs dont la place est gardée 2 h tant qu'un coéquipier est là (#842), quittée il y a `il` ms. */
function partieEnEquipe(il, { bobParti = false, delai = 900 } = {}) {
    const serveur = serveurRetour();
    const { etat, routes, code, id } = serveur;
    const stockage = memoryStorage();
    const lus = [];
    routes[`GET /api/session/${id}`] = () => {
        lus.push(id);
        return etat.session ? { status: 200, body: { session: etat.session } } : { status: 404, body: { error: 'Groupe introuvable', code: 'SESSION_INTROUVABLE' } };
    };
    etat.session = {
        id, code, interactif: 'i-7', status: 'playing', retour: { delai, equipe: 7200 },
        players: [{ name: 'Léa', score: 3, parti: true }, { name: 'Bob', score: 2, ...(bobParti ? { parti: true } : {}) }],
    };
    partieGardee(stockage, code, il, { groupe: id, delai, equipe: 7200 });
    const page = () => connecter(makeApi(routes, { storage: stockage }), 'Léa').multijoueur.partie({ interactif: 'i-7' });
    return { ...serveur, stockage, lus, page, garde: () => JSON.parse(stockage.getItem('navinum.partie')) };
}

test('multijoueur (#842) : place gardée par l’équipe, notée au lancement ; proposée une heure après, puis oubliée après 2 h', async () => {
    const fenetre = fenetreSimulee();
    global.window = fenetre;
    try {
        const { etat, routes, id } = serveurRetour();
        const stockage = memoryStorage();
        const garde = () => JSON.parse(stockage.getItem('navinum.partie'));
        const partie = connecter(makeApi(routes, { storage: stockage }), 'Léa').multijoueur.partie({ interactif: 'i-7' });
        routes[`POST /api/session/${id}/start`] = () => {
            Object.assign(etat.session, { status: 'playing', debut: Date.now() });
            return { status: 200, body: { session: etat.session } };
        };
        const creer = routes['POST /api/session/create'];
        routes['POST /api/session/create'] = (call) => {
            const r = creer(call);
            etat.session.retour = { delai: 90, equipe: 7200 };
            return r;
        };
        await partie.creer('Léa');
        assert.deepEqual([garde().delai, 'equipe' in garde(), garde().groupe], [90, false, id], 'salle d’attente : le délai habituel');
        await partie.demarrer('m-1');
        assert.deepEqual([garde().delai, garde().equipe], [90, 7200]);
        await partie.quitter();
    } finally {
        delete global.window;
    }

    const apres = partieEnEquipe(3600_000);
    const revenue = apres.page();
    assert.equal(await revenue.reprendre(), null, 'une heure après : pas en silence');
    assert.equal(revenue.repriseEnAttente().code, apres.code);
    assert.equal(revenue.repriseEnAttente().coequipier, null);
    assert.equal(apres.etat.retours.length, 0, 'vérifiée sans y entrer');
    assert.equal((await revenue.reprendre({ forcer: true })).etape, 'en_cours');
    assert.equal(apres.garde().equipe, 7200);
    await revenue.quitter();

    const tard = partieEnEquipe(7201_000);
    const oubliee = tard.page();
    assert.equal(await oubliee.reprendre(), null);
    assert.equal(oubliee.repriseEnAttente(), null);
    assert.equal(tard.stockage.getItem('navinum.partie'), null);
    assert.equal(oubliee.etat().fermee, true, 'le joueur sait que sa partie est perdue');
});

test('multijoueur (#842) : partie fermée pendant l’absence, dite sur l’écran du choix ; hors ligne, elle reste proposée', async () => {
    const { etat, stockage, page, routes, id } = partieEnEquipe(3600_000);
    etat.session = null;
    const partie = page();
    const entree = partie.api.multijoueur.entree(partie);
    assert.equal(await entree.demarrer(), false);
    assert.equal(entree.modele().ecran, 'choix');
    assert.match(entree.modele().erreur, /s'est arrêtée pendant ton absence/);
    assert.equal(stockage.getItem('navinum.partie'), null);
    entree.detruire();

    // Moins que le délai de retour, donc en silence : le serveur la refuse, c'est dit aussi
    const refusee = partieEnEquipe(3_000);
    refusee.etat.refus = 'SESSION_INTROUVABLE';
    const p2 = refusee.page();
    assert.equal(await p2.reprendre(), null);
    assert.equal(p2.etat().fermee, true);

    // Serveur injoignable : on ne sait pas, la partie n'est pas oubliée
    const coupee = partieEnEquipe(3600_000);
    coupee.routes[`GET /api/session/${id}`] = () => ({ status: 503, body: { error: 'Indisponible' } });
    const p3 = coupee.page();
    assert.equal(await p3.reprendre(), null);
    assert.ok(p3.repriseEnAttente());
    assert.ok(routes);
});

test('entrée en partie (#842) : « Nouvelle partie » prévient d’abord si un coéquipier joue encore ; sinon rien de plus', async () => {
    const { etat, code, page, garde } = partieEnEquipe(60_000);
    const partie = page();
    await partie.reprendre();
    const entree = partie.api.multijoueur.entree(partie);
    assert.deepEqual([entree.modele().ecran, entree.modele().coequipier], ['reprise', null]);
    await entree.nouvellePartie();
    assert.deepEqual([entree.modele().ecran, entree.modele().coequipier, entree.modele().code], ['reprise', 'Bob', code]);
    assert.deepEqual([etat.retours.length, etat.departs.length], [0, 0], 'rien n’est quitté');
    assert.ok(garde());
    // « Reprendre » ramène dans la partie
    await entree.reprendre();
    assert.equal(partie.etat().etape, 'en_cours');
    entree.detruire();
    await partie.quitter();

    // Confirmé : l'équipe est quittée
    const b = partieEnEquipe(60_000);
    const partieB = b.page();
    await partieB.reprendre();
    const entreeB = partieB.api.multijoueur.entree(partieB);
    await entreeB.nouvellePartie();
    await entreeB.nouvellePartie();
    assert.equal(entreeB.modele().ecran, 'choix');
    assert.equal(b.etat.departs.length, 1);
    assert.equal(b.stockage.getItem('navinum.partie'), null);
    entreeB.detruire();

    // Plus de coéquipier : quittée tout de suite
    const c = partieEnEquipe(60_000, { bobParti: true });
    const partieC = c.page();
    await partieC.reprendre();
    const entreeC = partieC.api.multijoueur.entree(partieC);
    await entreeC.nouvellePartie();
    assert.deepEqual([entreeC.modele().ecran, c.etat.departs.length], ['choix', 1]);
    entreeC.detruire();
});

test('multijoueur (#842) : ?nvnouvelle=1 (portail) avec un coéquipier en jeu : prévenu, pas quittée ni reprise en silence', async () => {
    const fenetre = fenetreSimulee();
    fenetre.location.href = 'https://jeux.test/i/?nvnouvelle=1';
    global.window = fenetre;
    global.history = { state: null, replaceState: (_e, _t, url) => { fenetre.location.href = url; } };
    try {
        const { etat, page } = partieEnEquipe(2_000);
        const partie = page();
        assert.equal(await partie.reprendre(), null);
        assert.equal(etat.departs.length, 0);
        // Le jeu a appelé reprendre(), puis affiche l'entrée commune, qui l'appelle aussi
        const entree = partie.api.multijoueur.entree(partie);
        assert.equal(await entree.demarrer(), false);
        assert.equal(entree.modele().coequipier, 'Bob');
        assert.equal(etat.retours.length, 0);
        await entree.nouvellePartie();
        assert.deepEqual([entree.modele().ecran, etat.departs.length], ['choix', 1]);
        entree.detruire();
    } finally {
        delete global.window;
        delete global.history;
    }
});

test('multijoueur (#540) : délai d’inactivité réglable (manifeste, option) ; reprise d’un autre interactif jamais proposée', async () => {
    const { etat, routes, code, id } = serveurRetour();
    const stockage = memoryStorage();
    etat.session = { id, code, interactif: 'i-7', status: 'playing', retour: { delai: 900 }, players: [{ name: 'Léa', score: 3, parti: true }] };
    const api = () => connecter(makeApi(routes, { storage: stockage }), 'Léa');

    // x-navinum.retour.inactivite = 900 : silencieux pendant tout le délai de retour (missions solo)
    partieGardee(stockage, code, 300_000, { delai: 900 });
    const longue = api();
    longue.configuration.manifest = { id: 'i-7', configSchema: { 'x-navinum': { retour: { delai: 900, inactivite: 900 } } } };
    assert.ok(await longue.multijoueur.partie({ interactif: 'i-7' }).reprendre(), 'reprise silencieuse');

    // Option inactivite: 0 : jamais en silence
    partieGardee(stockage, code, 1_000);
    const jamais = api().multijoueur.partie({ interactif: 'i-7', inactivite: 0 });
    assert.equal(await jamais.reprendre(), null);
    assert.ok(jamais.repriseEnAttente());

    // Valeur invalide : 15 s par défaut
    partieGardee(stockage, code, 20_000);
    const invalide = api();
    invalide.configuration.manifest = { id: 'i-7', configSchema: { 'x-navinum': { retour: { inactivite: 'beaucoup' } } } };
    assert.equal(await invalide.multijoueur.partie({ interactif: 'i-7' }).reprendre(), null);

    // Partie d'un autre interactif : ni reprise ni proposition
    partieGardee(stockage, code, 60_000);
    const ailleurs = api().multijoueur.partie({ interactif: 'autre' });
    assert.equal(await ailleurs.reprendre(), null);
    assert.equal(ailleurs.repriseEnAttente(), null);
    await ailleurs.abandonnerReprise();
    assert.notEqual(stockage.getItem('navinum.partie'), null, 'la partie d’un autre interactif reste gardée pour lui');
    assert.equal(api().multijoueur.entree(ailleurs).modele().ecran, 'choix');

    // Sans appel à reprendre() (jeu qui ne reprend jamais) : rien n'est proposé
    assert.equal(api().multijoueur.entree(api().multijoueur.partie({ interactif: 'i-7' })).modele().ecran, 'choix');
});

/**
 * Serveur simulé où la partie K7P2 (#591) se joue dans l'étape du lancement `bon` : toute entrée depuis une autre page
 * reçoit `AUTRE_ETAPE` et un lancement pour elle, comme SessionController.
 */
function serveurAutreEtape() {
    const base = serveurInvitation();
    const { routes, code, id } = base;
    const etat = Object.assign(base.etat, { entrees: [], refus: null, departs: [] });
    etat.session = { id, nom: 'Les Castors', prive: true, code, interactif: 'i-9', status: 'lobby', maxPlayers: 4, players: [{ name: 'Hôte', score: 0, isLeader: true }] };
    const entrer = (chemin) => (call) => {
        etat.entrees.push([chemin, call.body.launchToken ?? null]);
        if (etat.refus) return { status: 409, body: etat.refus };
        if (call.body.launchToken !== 'bon') {
            return { status: 409, body: { error: 'Cette partie se joue dans « Ville A ».', code: 'AUTRE_ETAPE', etape: 'Ville A', lancement: { url: 'https://jeux.test/i/index.html?nv=bon', expiresAt: '' }, ...(call.body.reprendre ? { sessionId: id } : {}) } };
        }
        if (!etat.session.players.some((j) => j.name === call.body.playerName)) etat.session.players.push({ name: call.body.playerName, score: 0, isLeader: false });
        return { status: 200, body: { sessionId: id, session: etat.session, mercure: { hub: 'http://navinum.test/.well-known/mercure', jeton: 'jwt', expire: '', topics: { partie: `/navinum/parties/${code}` } } } };
    };
    routes[`POST /api/session/code/${code}/join`] = entrer('code');
    routes['POST /api/invitations/inv-1/accepter'] = entrer('invitation');
    routes['POST /api/session/Classe 4B/join'] = entrer('groupe');
    routes['POST /api/session/create'] = entrer('création');
    routes[`POST /api/session/${id}/leave`] = (call) => { etat.departs.push([call.search, call.body]); return { status: 200, body: { status: 'ok' } }; };
    return base;
}

/** Page du jeu ouverte à `adresse` (#591) : fenêtre, historique et navigation simulés, lancement lu dans `?nv=`. */
function ouvrirPage(routes, adresse, options = {}) {
    const fenetre = fenetreSimulee();
    fenetre.location.href = adresse;
    fenetre.allees = [];
    fenetre.location.replace = (url) => fenetre.allees.push(url);
    global.window = fenetre;
    global.history = { state: null, replaceState: (_, __, url) => { fenetre.location.href = url; } };
    const api = connecter(makeApi(routes, options), 'Léa');
    const nv = new URL(adresse).searchParams.get('nv');
    api.contexte = nv ? { token: nv, interactif: { id: 'i-9' } } : null;
    return { fenetre, api, partie: api.multijoueur.partie({ interactif: 'i-9' }) };
}

test('autre étape (#591) : par chaque chemin, la page va dans l’étape de la partie, puis y entre une seule fois', async () => {
    const chemins = {
        code: (p) => p.rejoindreParCode('K7P2', 'Léa'),
        invitation: (p) => p.accepterInvitation('inv-1', 'Léa'),
        groupe: (p) => p.rejoindre('Classe 4B', 'Léa'),
        création: (p) => p.creer('Léa', { prive: false, nomGroupe: 'Classe 4B' }),
        reprise: (p) => p.reprendre({ forcer: true }),
    };
    try {
        for (const [chemin, entrer] of Object.entries(chemins)) {
            for (const depart of ['https://jeux.test/i/?nv=autre', 'https://jeux.test/i/?nvgroupe=K7P2']) {
                const { etat, routes, code } = serveurAutreEtape();
                const verrous = fauxVerrous();
                const storage = memoryStorage();
                if (chemin === 'reprise') partieGardee(storage, code, 1_000, { interactif: 'i-9' });
                const a = ouvrirPage(routes, depart, { verrous, storage });
                let fini = false;
                entrer(a.partie).then(() => { fini = true; }, () => { fini = true; });
                for (let i = 0; i < 6; i++) await flush();
                assert.equal(a.fenetre.allees.length, 1, `${chemin} : page conduite`);
                const cible = new URL(a.fenetre.allees[0]);
                assert.deepEqual([cible.pathname, cible.searchParams.get('nv')], ['/i/index.html', 'bon']);
                assert.ok(cible.searchParams.get('nventree'));
                assert.equal(fini, false, `${chemin} : aucun écran entre les deux pages`);
                assert.equal(a.partie.etat().etape, 'hors');
                assert.equal(etat.session.players.length, 1, 'pas encore entré');

                // Page de l'étape de la partie : reprendre(), appelé par tous les jeux au démarrage, termine l'entrée,
                // même si le navigateur n'a pas encore rendu le verrou de la page d'avant
                const b = ouvrirPage(routes, cible.href, { verrous, storage });
                const repris = await b.partie.reprendre();
                assert.equal(repris && repris.etape, 'lobby', chemin);
                assert.deepEqual(etat.session.players.map((j) => j.name), ['Hôte', 'Léa']);
                assert.equal(etat.entrees.length, 2);
                assert.deepEqual(b.fenetre.allees, [], 'pas de second chargement');
                assert.equal(b.fenetre.location.href, 'https://jeux.test/i/index.html?nv=bon', 'l’adresse ne garde pas l’entrée');
                assert.equal(b.partie.lienInvitation(), `https://jeux.test/i/index.html?nvgroupe=${code}`, 'lien partagé sans lancement ni entrée');
                assert.equal(b.partie.refusEntree(), null);
                await b.partie.quitter();
            }
        }
    } finally {
        delete global.window;
        delete global.history;
    }
});

test('partie gardée dans une autre étape : la page reste à l’étape ouverte, et le retour est proposé', async () => {
    const ouvertures = {
        silencieuse: [1_000, (p) => p.reprendre()],
        'jouer ici': [1_000, (p) => p.jouerIci()],
        'forcée par le jeu': [60_000, async (p) => (await p.reprendre()) ?? p.reprendre({ forcer: true, conduire: false })],
    };
    try {
        for (const [nom, [depuis, ouvrir]] of Object.entries(ouvertures)) {
            const { etat, routes, code } = serveurAutreEtape();
            const storage = memoryStorage();
            partieGardee(storage, code, depuis, { interactif: 'i-9' });
            const { fenetre, api, partie } = ouvrirPage(routes, 'https://jeux.test/i/?nv=autre', { storage });
            assert.equal(await Promise.race([ouvrir(partie), new Promise((fini) => { setTimeout(fini, 50, 'page conduite ailleurs'); })]), null, nom);
            assert.deepEqual([fenetre.allees, partie.etat().etape, etat.session.players.length], [[], 'hors', 1], nom);
            assert.notEqual(storage.getItem('navinum.partie'), null, `${nom} : la partie reste gardée`);

            const entree = api.multijoueur.entree(partie, { jeu: 'Jeu test' });
            await entree.demarrer();
            assert.deepEqual([entree.modele().ecran, entree.modele().revenir, entree.modele().erreur], ['choix', true, null], nom);
            assert.deepEqual([fenetre.allees.length, etat.entrees.length], [0, 1], `${nom} : le serveur n'est pas redemandé`);
            entree.reprendre(); // « Revenir à ta partie » : là, la page y va
            for (let i = 0; i < 6; i++) await flush();
            assert.equal(new URL(fenetre.allees[0]).searchParams.get('nventree'), 'reprise', nom);
            entree.detruire();
        }
    } finally {
        delete global.window;
        delete global.history;
    }
});

test('autre étape (#591) : même étape, aucune page rechargée', async () => {
    try {
        const { etat, routes } = serveurAutreEtape();
        const { fenetre, partie } = ouvrirPage(routes, 'https://jeux.test/i/?nv=bon');
        assert.equal(await partie.reprendre(), null);
        await partie.rejoindreParCode('K7P2', 'Léa');
        assert.deepEqual([partie.etat().etape, fenetre.allees.length, etat.entrees.length], ['lobby', 0, 1]);
        await partie.quitter();
    } finally {
        delete global.window;
        delete global.history;
    }
});

test('autre étape (#591) : jamais deux chargements de suite, refus entre-temps affiché par les écrans communs', async () => {
    try {
        const { etat, routes } = serveurAutreEtape();
        // Conduite, mais le serveur désigne encore une autre étape : message, pas de boucle
        const boucle = ouvrirPage(routes, 'https://jeux.test/i/?nv=autre&nventree=code%3AK7P2');
        const entree = boucle.api.multijoueur.entree(boucle.partie, { jeu: 'Jeu test' });
        assert.equal(await entree.demarrer(), false);
        assert.deepEqual([boucle.fenetre.allees, entree.modele().ecran, entree.modele().erreur], [[], 'choix', 'Cette partie se joue dans « Ville A ».']);
        entree.choisirRejoindre();
        assert.equal(entree.modele().erreur, null);
        entree.detruire();

        // Groupe complet entre-temps : le jeu a appelé reprendre() lui-même, puis affiche les écrans communs
        etat.refus = { error: 'Ce groupe est complet.', code: 'GROUPE_COMPLET' };
        const complet = ouvrirPage(routes, 'https://jeux.test/i/?nv=bon&nventree=invitation%3Ainv-1');
        assert.equal(await complet.partie.reprendre(), null);
        const entree2 = complet.api.multijoueur.entree(complet.partie, { jeu: 'Jeu test' });
        await entree2.demarrer();
        assert.deepEqual([entree2.modele().ecran, entree2.modele().erreur], ['choix', 'Ce groupe est complet.']);
        assert.equal(complet.partie.refusEntree(), null, 'donné une seule fois');
        entree2.detruire();

        // Demande inconnue dans l'adresse : ignorée
        const inconnue = ouvrirPage(routes, 'https://jeux.test/i/?nv=bon&nventree=autre%3Achose');
        assert.equal(await inconnue.partie.reprendre(), null);
        assert.equal(inconnue.fenetre.location.href, 'https://jeux.test/i/?nv=bon');
    } finally {
        delete global.window;
        delete global.history;
    }
});

test('autre étape (#591) : étape inaccessible, message clair sans entrer ; partie gardée non reprise, mais quittée si demandé', async () => {
    try {
        const { etat, routes, code, id } = serveurAutreEtape();
        etat.refus = { error: 'Cette partie se joue dans « Ville A » : cette étape n’est pas accessible depuis cet appareil.', code: 'ETAPE_INACCESSIBLE', sessionId: id };
        const storage = memoryStorage();
        const { fenetre, api, partie } = ouvrirPage(routes, 'https://jeux.test/i/?nvgroupe=K7P2', { storage });
        const entree = api.multijoueur.entree(partie, { jeu: 'Jeu test' });
        assert.equal(await entree.demarrer(), false);
        assert.deepEqual([entree.modele().ecran, fenetre.allees.length], ['rejoindre', 0]);
        assert.match(entree.modele().erreur, /« Ville A ».*pas accessible/);
        assert.equal(NavinumAPI.erreurs.decrire(NavinumAPI.erreurs.creer('ETAPE_INACCESSIBLE')).action, 'CHOISIR_AUTRE_GROUPE');

        partieGardee(storage, code, 60_000, { interactif: 'i-9' });
        entree.retour();
        assert.equal(await partie.reprendre(), null);
        assert.equal(entree.modele().ecran, 'reprise');
        await entree.reprendre();
        assert.match(entree.modele().erreur, /pas accessible/);
        assert.notEqual(storage.getItem('navinum.partie'), null, 'elle se reprend depuis son étape');
        for (const refus of [etat.refus, null]) { // inaccessible, puis simplement une autre étape : on n'y va pas pour la quitter
            etat.refus = refus;
            partieGardee(storage, code, 60_000, { interactif: 'i-9' });
            await partie.abandonnerReprise();
            assert.deepEqual(etat.departs.pop(), ['?interactif=i-9', { playerName: 'Léa' }]);
            assert.deepEqual([storage.getItem('navinum.partie'), fenetre.allees.length], [null, 0]);
        }
        entree.detruire();
    } finally {
        delete global.window;
        delete global.history;
    }
});

test('autre étape (#591) : page qui ne s’ouvre pas, le joueur reprend la main ; origine toujours envoyée', async () => {
    try {
        const { etat, routes } = serveurAutreEtape();
        const { api, partie } = ouvrirPage(routes, 'https://jeux.test/i/');
        const delai = partie.constructor.DELAI_CONDUITE;
        partie.constructor.DELAI_CONDUITE = 5;
        const attente = setTimeout(() => {}, 1000); // le délai de la librairie ne retient pas Node
        await assert.rejects(partie.rejoindreParCode('K7P2', 'Léa'), (e) => e.code === 'RESEAU');
        clearTimeout(attente);
        partie.constructor.DELAI_CONDUITE = delai;
        // Sans option `interactif` ni lancement : celui du manifeste
        api.configuration.manifest = { id: 'i-9' };
        const sans = api.multijoueur.partie();
        assert.deepEqual([sans.entree('Léa').interactif, etat.entrees.length], ['i-9', 1]);
        // Sans navigateur (aucune page à conduire) : l'erreur du catalogue
        delete global.window;
        await assert.rejects(sans.rejoindreParCode('K7P2', 'Léa'), (e) => e.code === 'AUTRE_ETAPE');
    } finally {
        delete global.window;
        delete global.history;
    }
});

/**
 * Partie gardée M2SS dans l'étape `depart`, partie rejointe K7P2 dans l'étape `bon` (#790) : le joueur quitte la première page
 * pour la seconde, où l'entrée est refusée. `etat.gardee` : réponse forcée du serveur au retour, null s'il rend la place.
 */
function serveurDeuxEtapes() {
    const base = serveurAutreEtape();
    const { etat, routes } = base;
    Object.assign(etat, { gardee: null, retours: [] });
    const mission = { id: '#M2SS', code: 'M2SS', nom: 'Seule', prive: true, interactif: 'i-9', status: 'playing', retour: { delai: 900 }, players: [{ name: 'Léa', score: 0, isLeader: true, parti: true }] };
    routes['POST /api/session/code/M2SS/join'] = (call) => {
        etat.retours.push(call.body.launchToken ?? null);
        if (etat.gardee) return etat.gardee;
        if (call.body.launchToken !== 'depart') return { status: 409, body: { error: 'Autre étape', code: 'AUTRE_ETAPE', lancement: { url: 'https://jeux.test/i/index.html?nv=depart', expiresAt: '' }, sessionId: '#M2SS' } };
        return { status: 200, body: { sessionId: '#M2SS', session: mission, mercure: null } };
    };
    routes['POST /api/session/#M2SS/leave'] = (call) => { etat.departs.push(call.body); return { status: 200, body: { status: 'ok' } }; };
    return base;
}

/** Joueur parti de sa partie, mise en réserve (#786), vers celle d'une autre étape : adresse où la page est conduite. */
async function partirAilleurs(routes, storage) {
    partieGardee(storage, 'M2SS', 1_000, { interactif: 'i-9', delai: 900 });
    const a = ouvrirPage(routes, 'https://jeux.test/i/?nv=depart', { storage });
    assert.equal((await a.partie.reprendre()).etape, 'en_cours');
    a.partie.mettreEnReserve();
    a.partie.rejoindreParCode('K7P2', 'Léa').catch(() => {}); // en attente : la page s'en va
    for (let i = 0; i < 6; i++) await flush();
    a.fenetre.declencher('pagehide');
    a.partie.sortir(); // la page n'existe plus
    return new URL(a.fenetre.allees[0]).href;
}

/** Page d'arrivée : le jeu appelle reprendre() lui-même, puis affiche les écrans communs, qui l'appellent aussi. */
async function arriver(routes, adresse, storage) {
    const b = ouvrirPage(routes, adresse, { storage });
    const repris = await b.partie.reprendre();
    const entree = b.api.multijoueur.entree(b.partie, { jeu: 'Jeu test' });
    const dom = new JSDOM('<div id="e"></div>');
    const element = dom.window.document.querySelector('#e');
    const retirer = entree.afficher(element);
    // Conduite ailleurs, la page n'a plus rien à dire : la promesse reste en attente
    let fini = repris !== null;
    if (!fini) entree.demarrer().then(() => { fini = true; });
    for (let i = 0; i < 8; i++) await flush();
    return { ...b, entree, element, fini, bouton: () => element.querySelector('[data-cle="revenir"]'), fermer: () => { retirer(); entree.detruire(); if (b.partie.etat().etape !== 'hors') b.partie.sortir(); } };
}

const COMPLET = { error: 'Ce groupe est complet.', code: 'GROUPE_COMPLET' };

test('entrée refusée dans une autre étape (#790) : le refus se lit, et « Revenir à ta partie » y ramène, dans son étape', async () => {
    try {
        const { etat, routes } = serveurDeuxEtapes();
        const storage = memoryStorage();
        const adresse = await partirAilleurs(routes, storage);
        etat.refus = COMPLET; // complète le temps de changer de page
        const b = await arriver(routes, adresse, storage);
        assert.deepEqual([b.fenetre.allees, b.fini], [[], true], 'la page ne repart pas d’elle-même sans rien dire');
        assert.deepEqual([b.entree.modele().ecran, b.entree.modele().erreur], ['choix', 'Ce groupe est complet.']);
        assert.equal(b.bouton().textContent, 'Revenir à ta partie');
        assert.equal(b.partie.partieGardee().code, 'M2SS');
        assert.deepEqual([JSON.parse(storage.getItem('navinum.partie')).code, etat.departs], ['M2SS', [{ playerName: 'Léa', revenir: true }]], 'page fermée « pour revenir » : la place est gardée');

        b.bouton().click();
        for (let i = 0; i < 6; i++) await flush();
        assert.equal(b.fenetre.allees.length, 1);
        const retour = new URL(b.fenetre.allees[0]);
        assert.deepEqual([retour.searchParams.get('nv'), retour.searchParams.get('nventree')], ['depart', 'reprise']);
        b.fermer();

        const c = await arriver(routes, retour.href, storage);
        assert.deepEqual([c.partie.etat().etape, c.partie.etat().groupe, c.fenetre.allees], ['en_cours', '#M2SS', []]);
        assert.deepEqual([c.partie.partieGardee(), c.bouton()], [null, null]);
        c.fermer();
    } finally {
        delete global.window;
        delete global.history;
    }
});

test('entrée refusée dans une autre étape (#790) : rien à proposer sans partie gardée, passé son délai, ou une fois entré ailleurs', async () => {
    try {
        const { etat, routes } = serveurDeuxEtapes();
        const adresse = 'https://jeux.test/i/?nv=bon&nventree=code%3AK7P2';
        etat.refus = COMPLET;
        for (const il of [null, 899_000, 901_000]) {
            const storage = memoryStorage();
            if (il) partieGardee(storage, 'M2SS', il, { interactif: 'i-9', delai: 900 });
            const b = await arriver(routes, adresse, storage);
            assert.equal(b.entree.modele().erreur, 'Ce groupe est complet.');
            assert.equal(b.bouton() !== null, il === 899_000, `quittée il y a ${il} ms`);
            b.fermer();
        }

        // Finie entre-temps, seul le serveur le sait : dit au joueur, et le bouton s'en va
        const storage = memoryStorage();
        partieGardee(storage, 'M2SS', 5_000, { interactif: 'i-9', delai: 900 });
        const b = await arriver(routes, adresse, storage);
        etat.gardee = { status: 404, body: { error: 'Inconnue', code: 'SESSION_INTROUVABLE' } };
        b.bouton().click();
        for (let i = 0; i < 6; i++) await flush();
        assert.match(b.entree.modele().erreur, /n'est plus disponible/);
        assert.deepEqual([b.bouton(), storage.getItem('navinum.partie'), b.fenetre.allees], [null, null, []]);

        // Entré dans une autre partie, puis ressorti : la première n'est plus proposée
        etat.gardee = null;
        partieGardee(storage, 'M2SS', 5_000, { interactif: 'i-9', delai: 900 });
        assert.notEqual(b.partie.partieGardee(), null);
        etat.refus = null;
        await b.partie.rejoindreParCode('K7P2', 'Léa');
        await b.partie.quitter();
        assert.equal(b.partie.partieGardee(), null);
        b.fermer();
    } finally {
        delete global.window;
        delete global.history;
    }
});

test('retour dans la partie gardée (#790) : refusé à son tour, jamais de va-et-vient entre les deux pages', async () => {
    try {
        const { etat, routes } = serveurDeuxEtapes();
        const refus = {
            AUTRE_ETAPE: [{ status: 409, body: { error: 'Autre étape', code: 'AUTRE_ETAPE', lancement: { url: 'https://jeux.test/i/index.html?nv=bon', expiresAt: '' } } }, /Autre étape/, false],
            ETAPE_INACCESSIBLE: [{ status: 409, body: { error: 'Pas accessible', code: 'ETAPE_INACCESSIBLE' } }, /Pas accessible/, false],
            SESSION_INTROUVABLE: [{ status: 404, body: { error: 'Inconnue', code: 'SESSION_INTROUVABLE' } }, /n'est plus disponible/, false],
            RESEAU: [{ status: 503, body: { error: 'Indisponible' } }, /./, true], // passager : le joueur peut réessayer
        };
        for (const [code, [reponse, message, propose]] of Object.entries(refus)) {
            const storage = memoryStorage();
            partieGardee(storage, 'M2SS', 5_000, { interactif: 'i-9', delai: 900 });
            Object.assign(etat, { gardee: reponse, retours: [] });
            const c = await arriver(routes, 'https://jeux.test/i/?nv=depart&nventree=reprise', storage);
            assert.deepEqual([c.fenetre.allees, c.fini, etat.retours.length], [[], true, 1], code);
            assert.match(c.entree.modele().erreur, message, code);
            assert.equal(c.bouton() !== null, propose, code);
            if (propose) {
                etat.gardee = null;
                c.bouton().click();
                for (let i = 0; i < 6; i++) await flush();
                assert.deepEqual([c.partie.etat().groupe, c.fenetre.allees], ['#M2SS', []]);
            }
            c.fermer();
        }
        // Étape devenue inaccessible au moment du clic : dit, sans changer de page ni reproposer
        const storage = memoryStorage();
        partieGardee(storage, 'M2SS', 5_000, { interactif: 'i-9', delai: 900 });
        Object.assign(etat, { refus: COMPLET, gardee: refus.ETAPE_INACCESSIBLE[0] });
        const b = await arriver(routes, 'https://jeux.test/i/?nv=bon&nventree=code%3AK7P2', storage);
        b.bouton().click();
        for (let i = 0; i < 6; i++) await flush();
        assert.deepEqual([b.bouton(), b.entree.modele().erreur, b.fenetre.allees], [null, 'Pas accessible', []]);
        assert.notEqual(storage.getItem('navinum.partie'), null, 'elle se reprend depuis son étape');
        b.fermer();
    } finally {
        delete global.window;
        delete global.history;
    }
});

test('multijoueur (#540) : ?nvnouvelle=1 (portail) quitte la partie gardée, une seule fois, et sort de l’adresse', async () => {
    const fenetre = fenetreSimulee();
    fenetre.location.href = 'https://jeux.test/i/?nv=jeton&nvnouvelle=1';
    const remplacees = [];
    global.window = fenetre;
    global.history = { state: null, replaceState: (_e, _t, url) => { remplacees.push(url); fenetre.location.href = url; } };
    try {
        const { etat, routes, code, id } = serveurRetour();
        const stockage = memoryStorage();
        etat.session = { id, code, interactif: 'i-7', status: 'playing', retour: { delai: 90 }, players: [{ name: 'Léa', score: 3, parti: true }, { name: 'Bob', score: 2 }] };
        partieGardee(stockage, code, 2_000); // même récente
        const api = connecter(makeApi(routes, { storage: stockage }), 'Léa');
        const partie = api.multijoueur.partie({ interactif: 'i-7' });
        assert.equal(await partie.reprendre(), null);
        assert.deepEqual(etat.departs.at(-1), { playerName: 'Léa' }, 'ancienne partie quittée');
        assert.equal(stockage.getItem('navinum.partie'), null);
        assert.deepEqual(remplacees, ['https://jeux.test/i/?nv=jeton']);
        assert.equal(api.multijoueur.nouvellePartieDemandee(), true, 'le jeu peut encore le lire');
        assert.equal(api.multijoueur.nouvellePartieDemandee('https://jeux.test/i/?nvnouvelle=0'), false);

        // Une autre partie de la page ne quitte pas celle qu'on vient de retrouver
        partieGardee(stockage, code, 2_000);
        const departs = etat.departs.length;
        assert.ok(await api.multijoueur.partie({ interactif: 'i-7' }).reprendre(), 'prise en compte une seule fois');
        assert.equal(etat.departs.length, departs);
    } finally {
        delete global.window;
        delete global.history;
    }
});

// --- Éléments conjoints (#258) ---------------------------------------------------------------------

test('multijoueur (#258) : verifier rend l’attente d’un élément conjoint, onAttente reçoit les activations du groupe', async () => {
    const { etat, routes, topic } = serveurPartie('Leviers');
    let appels = 0;
    routes['POST /api/session/Leviers/verifier'] = (call) => {
        appels++;
        const attente = { index: 1, joueur: qui(call), prets: appels, requis: 2, joueurs: appels === 1 ? [qui(call)] : ['Bob', qui(call)], compte: true, expire: appels === 1 ? 13000 : null };
        return { status: 200, body: { juste: true, deja: false, index: 1, revele: appels === 1 ? null : { explication: 'La crypte s’ouvre.' }, debloques: [], attente } };
    };
    const api = connecter(makeApi(routes), 'Alice');
    const alice = api.multijoueur.partie();
    await alice.rejoindre('Leviers', 'Alice');
    await flush();
    alice.recevoir({ ...etat.session, status: 'playing' });
    const recues = [];
    const arret = alice.onAttente((a) => recues.push(a));

    const r = await alice.verifier('TIRER', { element: 1 });
    assert.equal(r.juste, true);
    assert.equal(r.revele, null, 'pas encore trouvé');
    assert.deepEqual(r.attente, { index: 1, joueur: 'Alice', prets: 1, requis: 2, joueurs: ['Alice'], compte: true, expire: 13000, moi: true });

    // Publication au groupe : l'activation de Bob, puis une donnée mal formée ignorée
    FakeHub.ouvertes(topic).forEach((es) => es.emit(env('epreuve.attente', { index: 1, joueur: 'Bob', prets: 1, requis: 2, joueurs: ['Bob'], compte: true, expire: 15000 })));
    FakeHub.ouvertes(topic).forEach((es) => es.emit(env('epreuve.attente', { index: 'x' })));
    await flush();
    assert.deepEqual(recues.map((a) => [a.joueur, a.prets, a.moi, a.expire]), [['Bob', 1, false, 15000]]);

    const fin = await alice.verifier('TIRER', { element: 1 });
    assert.equal(fin.attente.prets, 2);
    assert.equal(fin.attente.expire, null);
    assert.deepEqual(fin.revele, { explication: 'La crypte s’ouvre.' });
    arret();
    FakeHub.ouvertes(topic).forEach((es) => es.emit(env('epreuve.attente', { index: 1, joueur: 'Bob', prets: 1, requis: 2, joueurs: ['Bob'] })));
    await flush();
    assert.equal(recues.length, 1, 'plus rien après le désabonnement');
    await alice.quitter();
});

test('multijoueur (#258) : un élément ordinaire n’a pas d’attente', async () => {
    const { etat, routes } = serveurPartie('Ordinaire');
    routes['POST /api/session/Ordinaire/verifier'] = () => ({ status: 200, body: { juste: true, deja: false, index: 0, revele: {}, debloques: [] } });
    const api = connecter(makeApi(routes), 'Alice');
    const alice = api.multijoueur.partie();
    await alice.rejoindre('Ordinaire', 'Alice');
    await flush();
    alice.recevoir({ ...etat.session, status: 'playing' });
    assert.equal((await alice.verifier('X', { element: 0 })).attente, null);
    await alice.quitter();
});

// --- Épreuves enchaînées dans une même partie (#467) -----------------------------------------------

test('multijoueur (#467) : épreuves enchaînées, la fin d’une épreuve garde la partie, epreuveSuivante() et onEpreuve', async () => {
    const { etat, routes } = serveurPartie('Manches');
    const manche = (cle, rang, fin = null) => ({ cle, total: 2, mode: 'course', partage: false, resolus: {}, fin, resultat: fin ? 'termine' : null, gagnant: fin ? 'Alice' : null, rang, debut: 1000 * rang });
    const corps = [];
    routes['POST /api/session/Manches/epreuve'] = (call) => {
        corps.push(call.body);
        etat.session = { ...etat.session, status: 'playing', variante: call.body.variante, epreuve: manche(call.body.epreuve, 2),
            epreuves: [{ rang: 1, cle: '/themes/0/questions', resultat: 'termine', gagnant: 'Alice', fin: 5000, scores: { Alice: 2, Bob: 'x' } }, 'mal formé'] };
        return { status: 200, body: { status: 'ok', session: etat.session } };
    };
    routes['POST /api/session/Manches/terminer'] = () => {
        etat.session = { ...etat.session, status: 'finished', epreuve: manche('/themes/1/questions', 2, 9000) };
        return { status: 200, body: { status: 'ok', session: etat.session } };
    };
    const api = connecter(makeApi(routes), 'Alice');
    const alice = api.multijoueur.partie();
    await alice.rejoindre('Manches', 'Alice');
    await flush();
    const nouvelles = [];
    alice.onEpreuve((e) => nouvelles.push([e.epreuve.rang, e.epreuve.cle, e.variante]));

    alice.recevoir({ ...etat.session, enchainement: true, status: 'playing', variante: 'm1', epreuve: manche('/themes/0/questions', 1) });
    assert.equal(alice.etat().enchainement, true);
    assert.deepEqual(alice.etat().epreuves, []);
    assert.deepEqual([alice.etat().epreuve.rang, alice.etat().epreuve.debut], [1, 1000]);
    // Fin de la manche 1 : l'épreuve est figée, la partie continue
    alice.recevoir({ ...etat.session, enchainement: true, status: 'playing', variante: 'm1', epreuve: manche('/themes/0/questions', 1, 5000) });
    assert.equal(alice.etat().etape, 'en_cours', 'la partie ne se termine pas');
    assert.equal(alice.etat().epreuve.fin, 5000);
    assert.equal(alice.etat().victoire, true);

    etat.session = { ...etat.session, enchainement: true };
    const apres = await alice.epreuveSuivante('/themes/1/questions', { variante: 'm2' });
    assert.deepEqual(corps, [{ epreuve: '/themes/1/questions', variante: 'm2' }]);
    assert.deepEqual([apres.etape, apres.epreuve.rang, apres.epreuve.fin, apres.variante], ['en_cours', 2, null, 'm2']);
    assert.deepEqual(apres.epreuves, [{ rang: 1, cle: '/themes/0/questions', resultat: 'termine', gagnant: 'Alice', fin: 5000, scores: { Alice: 2 } }]);
    apres.epreuves[0].scores.Alice = 99;
    assert.equal(alice.etat().epreuves[0].scores.Alice, 2, 'etat() rend une copie');
    assert.deepEqual(nouvelles, [[1, '/themes/0/questions', 'm1'], [2, '/themes/1/questions', 'm2']], 'une fois par épreuve, pas à la fin d’une épreuve');

    // Fin de la partie par le leader
    await alice.terminer();
    assert.equal(alice.etat().etape, 'terminee');
    assert.equal(nouvelles.length, 2);
    await assert.rejects(alice.epreuveSuivante('/themes/0/questions'), (err) => NavinumAPI.erreurs.est(err, 'PARTIE_TERMINEE'));
    await alice.quitter();
});

test('multijoueur (#467) : epreuveSuivante() refusée sans appel au serveur (non-leader, sans enchaînement, pointeur vide)', async () => {
    const { etat, routes } = serveurPartie('Seule');
    let appels = 0;
    routes['POST /api/session/Seule/epreuve'] = () => { appels++; return { status: 200, body: {} }; };
    routes['POST /api/session/Seule/terminer'] = () => { appels++; return { status: 200, body: {} }; };
    const api = connecter(makeApi(routes), 'Alice');
    const alice = api.multijoueur.partie();
    await alice.rejoindre('Seule', 'Alice');
    await flush();
    const epreuve = { cle: '/q', total: 1, mode: 'course', partage: false, resolus: {}, fin: 10 };
    alice.recevoir({ ...etat.session, status: 'playing', epreuve });
    await assert.rejects(alice.epreuveSuivante('/q'), (err) => NavinumAPI.erreurs.est(err, 'ENCHAINEMENT_NON_DECLARE'));
    assert.equal(alice.etat().etape, 'terminee', 'sans enchaînement, la fin de l’épreuve termine la partie');
    assert.equal(alice.etat().epreuve.rang, 1, 'rang 1 par défaut');

    alice.recevoir({ ...etat.session, enchainement: true, status: 'playing', epreuve: { ...epreuve, fin: null }, players: [{ name: 'Alice', score: 0, isLeader: false }] });
    assert.equal(alice.etat().etape, 'en_cours', 'épreuves enchaînées : l’état du serveur fait foi');
    await assert.rejects(alice.epreuveSuivante(''), (err) => NavinumAPI.erreurs.est(err, 'VALIDATION'));
    await assert.rejects(alice.epreuveSuivante('/q'), (err) => NavinumAPI.erreurs.est(err, 'NON_LEADER'));
    await assert.rejects(alice.terminer(), (err) => NavinumAPI.erreurs.est(err, 'NON_LEADER'));
    assert.equal(appels, 0);
    const inconnu = NavinumAPI.erreurs.decrire(NavinumAPI.erreurs.creer('INCONNU')).titre;
    for (const code of ['EPREUVE_EN_COURS', 'ENCHAINEMENT_NON_DECLARE', 'DIFFICULTE_INVALIDE', 'DIFFICULTE_FIGEE']) assert.notEqual(NavinumAPI.erreurs.decrire(NavinumAPI.erreurs.creer(code)).titre, inconnu, `${code} au catalogue`);
    await alice.quitter();
});

// --- Début d'un élément (#566) ----------------------------------------------------------------------

test('multijoueur (#566) : commencerElement() rend le temps déjà passé mesuré par le serveur, aussi après une reprise', async () => {
    const { etat, routes } = serveurPartie('Minuteur');
    const corps = [];
    let ecoule = 0;
    routes['POST /api/session/Minuteur/commencer'] = (call) => {
        corps.push(call.body);
        return { status: 200, body: { element: call.body.element, debut: 5000, ecoule } };
    };
    const api = connecter(makeApi(routes), 'Alice');
    const alice = api.multijoueur.partie();
    await alice.rejoindre('Minuteur', 'Alice');
    await flush();
    await assert.rejects(alice.commencerElement(0), (err) => NavinumAPI.erreurs.est(err, 'PARTIE_TERMINEE'), 'partie pas commencée');
    alice.recevoir({ ...etat.session, status: 'playing', epreuve: { cle: '/suite', total: 2, mode: 'course', partage: false, resolus: {}, fin: null } });
    for (const rang of [undefined, '0', 1.5]) await assert.rejects(alice.commencerElement(rang), (err) => NavinumAPI.erreurs.est(err, 'VALIDATION'));
    assert.deepEqual(corps, [], 'aucun appel pour un rang mal formé ou hors partie');

    assert.deepEqual(await alice.commencerElement(1), { element: 1, debut: 5000, ecoule: 0 });
    ecoule = 10000;
    assert.deepEqual(await alice.commencerElement(1), { element: 1, debut: 5000, ecoule: 10000 });
    assert.deepEqual(corps, [{ element: 1 }, { element: 1 }]);
    await alice.quitter();
});

test('multijoueur (#850) : reussirActivite() attend le temps qui manque, puis renvoie la réussite', async () => {
    const { etat, routes } = serveurPartie('Activite');
    const appels = [];
    const reponses = [];
    routes['POST /api/session/Activite/commencer'] = (call) => {
        appels.push('commencer');
        return { status: 200, body: { element: call.body.element, debut: 5000, ecoule: 0 } };
    };
    routes['POST /api/session/Activite/verifier'] = (call) => {
        appels.push(call.body);
        return reponses.shift();
    };
    const api = connecter(makeApi(routes), 'Alice');
    const alice = api.multijoueur.partie();
    await alice.rejoindre('Activite', 'Alice');
    await flush();
    const epreuve = { cle: '/suite', total: 2, mode: 'course', partage: true, resolus: {}, fin: null };
    alice.recevoir({ ...etat.session, status: 'playing', epreuve });
    assert.deepEqual(alice.etat().epreuve.activites, [], 'sans activité déclarée');
    alice.recevoir({ ...etat.session, status: 'playing', epreuve: { ...epreuve, activites: { 1: 15000 } } });
    assert.deepEqual(alice.etat().epreuve.activites, [1]);

    const tropTot = { status: 409, body: { error: 'Trop rapide.', code: 'TROP_TOT', attendre: 20 } };
    const juste = { status: 200, body: { juste: true, deja: false, index: 1, revele: { mot: 'oui' }, debloques: [] } };
    // Début perdu en route : l'essai commence, le temps manque, puis la réussite passe ; le jeu ne voit rien
    reponses.push({ status: 409, body: { error: 'Pas commencé.', code: 'ELEMENT_NON_COMMENCE' } }, tropTot, juste);
    const debut = Date.now();
    assert.deepEqual((await alice.reussirActivite(1)).revele, { mot: 'oui' });
    assert.ok(Date.now() - debut >= 20, 'le temps qui manque est attendu');
    const envoi = { reponse: true, element: 1 };
    for (const corps of appels.filter((a) => a !== 'commencer')) assert.deepEqual({ reponse: corps.reponse, element: corps.element }, envoi);
    assert.equal(appels.splice(0).length, 4);

    // Jamais sans fin, et une autre erreur est rendue tout de suite
    reponses.push(tropTot, tropTot, tropTot);
    await assert.rejects(alice.reussirActivite(1), (err) => NavinumAPI.erreurs.decrire(err).titre === 'Trop rapide');
    assert.equal(appels.splice(0).length, 3);
    reponses.push({ status: 409, body: { error: 'Verrouillé.', code: 'VERROUILLE' } });
    await assert.rejects(alice.reussirActivite(1), (err) => NavinumAPI.erreurs.est(err, 'VERROUILLE'));
    assert.equal(appels.splice(0).length, 1);
    await assert.rejects(alice.reussirActivite('1'), (err) => NavinumAPI.erreurs.est(err, 'VALIDATION'));
    assert.equal(appels.length, 0);
    await alice.quitter();
});

test('multijoueur (#586) : temps limité par élément, limite publiée, réponse trop tardive, élément pas encore commencé', async () => {
    const { etat, routes } = serveurPartie('Limite');
    const appels = [];
    const reponses = [];
    routes['POST /api/session/Limite/commencer'] = (call) => {
        appels.push(['commencer', call.body.element]);
        return { status: 200, body: { element: call.body.element, debut: 5000, ecoule: 0 } };
    };
    routes['POST /api/session/Limite/verifier'] = (call) => {
        appels.push(['verifier', call.body.element]);
        return reponses.shift();
    };
    const api = connecter(makeApi(routes), 'Alice');
    const alice = api.multijoueur.partie();
    await alice.rejoindre('Limite', 'Alice');
    await flush();
    const epreuve = { cle: '/suite', total: 2, mode: 'course', partage: false, resolus: {}, fin: null };
    alice.recevoir({ ...etat.session, status: 'playing', epreuve });
    assert.equal(alice.etat().epreuve.limite, null, 'sans limite déclarée');
    alice.recevoir({ ...etat.session, status: 'playing', epreuve: { ...epreuve, limite: 20 } });
    assert.equal(alice.etat().epreuve.limite, 20);

    // Début inconnu du serveur : la librairie commence l'élément et renvoie la réponse, le jeu ne voit rien
    const nonCommence = { status: 409, body: { error: 'Pas commencé.', code: 'ELEMENT_NON_COMMENCE' } };
    reponses.push(nonCommence, { status: 200, body: { juste: true, deja: false, index: 0, revele: {}, debloques: [] } });
    assert.equal((await alice.verifier(1, { element: 0 })).juste, true);
    assert.deepEqual(appels.splice(0), [['verifier', 0], ['commencer', 0], ['verifier', 0]]);
    // Une seule nouvelle tentative
    reponses.push(nonCommence, nonCommence);
    await assert.rejects(alice.verifier(1, { element: 0 }), (err) => NavinumAPI.erreurs.est(err, 'ELEMENT_NON_COMMENCE'));
    assert.equal(appels.splice(0).length, 3);

    // Trop tard : erreur du catalogue, ce que le verdict révèle, et l'état de la partie suit (ici, elle est finie)
    reponses.push({ status: 409, body: { error: 'Temps écoulé.', code: 'TEMPS_ECOULE', index: 1, revele: { code: 2 }, session: { ...etat.session, status: 'finished', epreuve: { ...epreuve, limite: 20, fin: 9000, resultat: 'termine' } } } });
    await assert.rejects(alice.verifier(2, { element: 1 }), (err) => {
        const { code, titre, details } = NavinumAPI.erreurs.decrire(err);
        assert.deepEqual([code, titre, details.revele], ['TEMPS_ECOULE', 'Temps écoulé', { code: 2 }]);
        return true;
    });
    assert.equal(alice.etat().etape, 'terminee');
    await alice.quitter();
});

test('multijoueur (#566) : etat.reprise vrai en revenant dans une partie lancée, faux au départ ordinaire et après la sortie', async () => {
    const { etat, routes } = serveurPartie('Revenu');
    const api = connecter(makeApi(routes), 'Alice');
    const alice = api.multijoueur.partie();
    assert.equal(alice.etat().reprise, false);
    await alice.rejoindre('Revenu', 'Alice');
    await flush();
    const enJeu = { ...etat.session, status: 'playing', epreuve: { cle: '/suite', total: 2, mode: 'course', partage: false, resolus: {}, fin: null } };
    alice.recevoir(enJeu);
    assert.deepEqual([alice.etat().etape, alice.etat().reprise], ['en_cours', false], 'partie commencée depuis le lobby');
    await alice.quitter();

    // Même joueur, partie déjà lancée : reprise, dès le premier état « en cours » et tant qu'il y reste
    const vus = [];
    alice.onChange((e) => { if (e.etape === 'en_cours') vus.push(e.reprise); });
    alice.entrer({ session: enJeu, sessionId: 'Revenu' }, 'Alice', 'Revenu');
    alice.recevoir(enJeu);
    assert.ok(vus.length >= 2 && vus.every(Boolean));
    await alice.quitter();
    assert.equal(alice.etat().reprise, false);
});

// --- Épreuve tirée par lots, passer (#345) ---------------------------------------------------------

test('multijoueur (#345) : lots tirés lus dans etat().epreuve.lots, [] sans tirage ; passer() envoie les rangs', async () => {
    const { etat, routes } = serveurPartie('Malle');
    const epreuve = { cle: '/objets', total: 3, mode: 'cooperatif', partage: true, resolus: {}, fin: null, passer: true, passes: {},
        lots: [{ elements: [4, 1], propositions: ['inde', 'chine'] }, { elements: [7, 'x'] }, 'mal formé'] };
    const corps = [];
    routes['POST /api/session/Malle/passer'] = (call) => {
        corps.push(call.body);
        return { status: 200, body: { passes: [1], revele: { 1: { fiche: 'Vase' } }, session: { ...etat.session, status: 'playing', epreuve: { ...epreuve, passes: { 1: { joueur: 'Alice', a: 9, revele: { fiche: 'Vase' } } } } } } };
    };
    const api = connecter(makeApi(routes), 'Alice');
    const alice = api.multijoueur.partie();
    await alice.rejoindre('Malle', 'Alice');
    await flush();
    alice.recevoir({ ...etat.session, status: 'playing', epreuve });
    const e = alice.etat().epreuve;
    assert.deepEqual(e.lots, [{ elements: [4, 1], propositions: ['inde', 'chine'] }, { elements: [7], propositions: null }]);
    assert.equal(e.passer, true);
    assert.deepEqual(e.passes, []);
    e.lots[0].elements.push(99);
    assert.deepEqual(alice.etat().epreuve.lots[0].elements, [4, 1], 'etat() rend une copie');

    await assert.rejects(alice.passer([]), (err) => NavinumAPI.erreurs.est(err, 'VALIDATION'));
    await assert.rejects(alice.passer(['1']), (err) => NavinumAPI.erreurs.est(err, 'VALIDATION'));
    assert.deepEqual(await alice.passer([1, 4]), { passes: [1], revele: { 1: { fiche: 'Vase' } } });
    assert.deepEqual(corps, [{ elements: [1, 4] }], 'rien n’est envoyé pour une liste invalide');
    assert.deepEqual(alice.etat().epreuve.passes, [{ index: 1, joueur: 'Alice', a: 9, revele: { fiche: 'Vase' } }]);

    // Sans partage : éléments passés par ce joueur ; sans tirage : pas de lots
    alice.recevoir({ ...etat.session, status: 'playing', epreuve: { cle: '/suite', total: 2, mode: 'course', partage: false, resolus: {}, fin: null }, players: etat.session.players.map((p) => ({ ...p, passes: [0] })) });
    assert.deepEqual(alice.etat().epreuve.lots, []);
    assert.equal(alice.etat().epreuve.passer, false);
    assert.deepEqual(alice.etat().epreuve.passes.map((p) => p.index), [0]);
    await alice.quitter();
});

test('multijoueur (#345) : passer() hors partie en cours est refusé sans appel au serveur', async () => {
    const { routes } = serveurPartie('Fermee');
    let appels = 0;
    routes['POST /api/session/Fermee/passer'] = () => { appels++; return { status: 200, body: {} }; };
    const api = connecter(makeApi(routes), 'Alice');
    const alice = api.multijoueur.partie();
    await alice.rejoindre('Fermee', 'Alice');
    await flush();
    await assert.rejects(alice.passer([0]), (err) => NavinumAPI.erreurs.est(err, 'PARTIE_TERMINEE'));
    assert.equal(appels, 0);
    await alice.quitter();
});

// --- Indices progressifs en texte (#259) -----------------------------------------------------------

test('multijoueur (#259) : indice(element) envoie l’élément visé et rend l’indice texte ; sans élément, corps vide', async () => {
    const { etat, routes } = serveurPartie('Aide');
    const corps = [];
    routes['POST /api/session/Aide/indice'] = (call) => {
        corps.push(call.body);
        if (corps.length === 3) return { status: 409, body: { error: 'Plus d’indice pour cet élément.', code: 'CONFLIT' } };
        return { status: 200, body: { indice: call.body.element === 1 ? { texte: 'Mayence', rang: 1, reste: 1, index: 1 } : { x: 1, y: 2, r: 30, index: 0 }, session: { ...etat.session, status: 'playing' } } };
    };
    const api = connecter(makeApi(routes), 'Alice');
    const alice = api.multijoueur.partie();
    await alice.rejoindre('Aide', 'Alice');
    await flush();
    alice.recevoir({ ...etat.session, status: 'playing' });
    assert.deepEqual(await alice.indice(1), { texte: 'Mayence', rang: 1, reste: 1, index: 1 });
    assert.deepEqual(await alice.indice(), { x: 1, y: 2, r: 30, index: 0 });
    await assert.rejects(alice.indice(1), (e) => NavinumAPI.erreurs.est(e, 'CONFLIT'));
    assert.deepEqual(corps.map((c) => c.element ?? null), [1, null, 1]);
    await alice.quitter();
});

test('multijoueur (#259) : les indices d’équipe révélés sont dans etat().epreuve.indices (rang → textes), {} sinon', async () => {
    const { etat, routes } = serveurPartie('Equipe');
    const api = connecter(makeApi(routes), 'Alice');
    const alice = api.multijoueur.partie();
    await alice.rejoindre('Equipe', 'Alice');
    await flush();
    const epreuve = { cle: '/etapes', total: 2, mode: 'cooperatif', partage: true, resolus: {} };
    alice.recevoir({ ...etat.session, status: 'playing', epreuve });
    assert.deepEqual(alice.etat().epreuve.indices, {}, 'aucun indice révélé');
    alice.recevoir({ ...etat.session, status: 'playing', epreuve: { ...epreuve, indices: { 1: [{ texte: 'Gutenberg', joueur: 'Alice', a: 4 }, { texte: 'Mayence', joueur: 'Bob', a: 5, reste: 0 }, { texte: 42 }], x: 'mal formé' } } });
    assert.deepEqual(alice.etat().epreuve.indices, { 1: [{ texte: 'Gutenberg', joueur: 'Alice', a: 4, reste: null }, { texte: 'Mayence', joueur: 'Bob', a: 5, reste: 0 }] }, 'entrées mal formées ignorées ; reste lu (null si absent)');
    await alice.quitter();
});

test('multijoueur (#257) : l’hôte qui démarre reçoit sa part, lue une fois la partie démarrée par le serveur (pas avant)', async () => {
    const { etat, routes } = serveurPartie('Hote');
    // La part n'existe qu'une fois la partie démarrée par le serveur (répartition au `start`)
    routes['GET /api/session/Hote/part'] = () => ({ status: 200, body: { part: etat.session.status === 'playing' ? [{ element: '/e/0', valeur: 'IND-1' }] : [], partages: [] } });
    const api = connecter(makeApi(routes), 'Alice');
    const alice = api.multijoueur.partie();
    await alice.creer('Alice');
    const recues = [];
    alice.onPart((p) => recues.push(p.map((e) => e.valeur)));
    await alice.demarrer('salle');
    await flush(); await flush();
    assert.equal(etat.session.status, 'playing');
    assert.deepEqual(recues.at(-1), ['IND-1'], 'part de l’hôte lue après la réponse du serveur');
    await alice.quitter();
});

test('multijoueur (#283) : l’indice de coopération de chaque joueur est dans etat().joueurs[].cooperation (0 par défaut)', async () => {
    const { etat, routes } = serveurPartie('Coop');
    const api = connecter(makeApi(routes), 'Alice');
    const alice = api.multijoueur.partie();
    await alice.rejoindre('Coop', 'Alice');
    await flush();
    const epreuve = { cle: '/etapes', total: 2, mode: 'cooperatif', partage: true, resolus: {} };
    alice.recevoir({ ...etat.session, status: 'playing', epreuve, players: [{ name: 'Alice', score: 1, cooperation: 2 }, { name: 'Bob', score: 0 }, { name: 'Chloé', cooperation: 'x' }] });
    assert.deepEqual(alice.etat().joueurs.map((j) => [j.nom, j.cooperation]), [['Alice', 2], ['Bob', 0], ['Chloé', 0]]);
    await alice.quitter();
});

// --- Informations réparties (#257) ----------------------------------------------------------------

test('multijoueur (#257) : part reçue au démarrage, relue quand le serveur la change ou qu’un joueur disparaît, partage public', async () => {
    const { etat, routes, topic } = serveurPartie('Indices');
    const parts = { Alice: [{ element: '/e/0', valeur: 'IND-1' }], Bob: [{ element: '/e/1', valeur: 'IND-2' }] };
    const lectures = [];
    routes['GET /api/session/Indices/part'] = (call) => { lectures.push(qui(call)); return { status: 200, body: { part: parts[qui(call)], partages: [] } }; };
    routes['POST /api/session/Indices/partager'] = (call) => {
        if (!parts[qui(call)].some((e) => e.element === call.body.element)) return { status: 403, body: { error: 'Cet élément ne fait pas partie de ta part.', code: 'NON_AUTORISE' } };
        const partage = { element: call.body.element, joueur: qui(call), valeur: 'IND-1', a: 5 };
        etat.session.repartition = { total: 2, absence: 0, partages: [partage] };
        FakeHub.ouvertes(topic).forEach((es) => es.emit(env('partie.etat', { session: JSON.parse(JSON.stringify(etat.session)) })));
        return { status: 200, body: { partage, session: etat.session } };
    };
    const apiA = connecter(makeApi(routes), 'Alice');
    const apiB = connecter(new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null }), 'Bob');
    const alice = apiA.multijoueur.partie();
    const bob = apiB.multijoueur.partie();
    await alice.rejoindre('Indices', 'Alice');
    await bob.rejoindre('Indices', 'Bob');
    await flush(); await flush();
    const recues = [];
    bob.onPart((p) => recues.push(p.map((e) => e.valeur)));
    assert.deepEqual(lectures, [], 'rien avant le démarrage');

    etat.session.repartition = { total: 2, absence: 0, partages: [] };
    await alice.demarrer('mission');
    await flush(); await flush();
    assert.deepEqual(recues, [['IND-2']], 'part reçue au démarrage');
    assert.ok(!lectures.includes('Alice'), 'Alice ne suit pas sa part : rien n’est lu pour elle');

    // Le serveur prévient (sans contenu) : seuls les joueurs nommés relisent
    parts.Bob = [...parts.Bob, { element: '/e/0', valeur: 'IND-1' }];
    FakeHub.ouvertes(topic).forEach((es) => es.emit(env('partie.part', { joueurs: ['Bob'] })));
    await flush(); await flush();
    assert.deepEqual(recues.at(-1), ['IND-2', 'IND-1']);
    FakeHub.ouvertes(topic).forEach((es) => es.emit(env('partie.part', { joueurs: ['Chloé'] })));
    await flush(); await flush();
    assert.equal(recues.length, 2, 'pas nommé : rien');

    // Un joueur disparaît de la présence : part relue tout de suite puis après le délai (0 s ici)
    const avant = lectures.length;
    bob.surveillerAbsence();   // appelé par onPresence quand un nom quitte la liste des présents
    await attendre(600);
    assert.ok(lectures.length - avant >= 2, 'relue maintenant et après le délai');

    // Partager : public pour tout le groupe ; l'élément d'un autre est refusé
    assert.deepEqual(await alice.partager('/e/0'), { element: '/e/0', joueur: 'Alice', valeur: 'IND-1', a: 5 });
    await flush(); await flush();
    assert.deepEqual(bob.etat().partages.map((p) => p.valeur), ['IND-1']);
    await assert.rejects(alice.partager('/e/1'), (e) => NavinumAPI.erreurs.est(e, 'NON_AUTORISE'));
    await assert.rejects(alice.partager(''), (e) => NavinumAPI.erreurs.est(e, 'VALIDATION'));
    assert.deepEqual(await bob.part(), [{ element: '/e/1', valeur: 'IND-2' }, { element: '/e/0', valeur: 'IND-1' }]);
    await alice.quitter();
    await bob.quitter();
});

// --- Logique sortie des ressources (#217) ------------------------------------------------------

/** Ressource des lancements simulée : chaque appel HTTP est noté. */
function fausseRessourceLancement() {
    const appels = [];
    const note = (nom) => async (...args) => { appels.push([nom, ...args]); return nom === 'identify' ? { visiteur: { id: 'v2', pseudo: 'Max' } } : { ok: nom }; };
    return { appels, sendEvent: note('sendEvent'), demanderMedaille: note('demanderMedaille'), medailles: note('medailles'), recupererJoueur: note('recupererJoueur'), identify: note('identify') };
}

test('Lancement.contexte : données du lancement, valeurs absentes, fonctions liées au jeton et au joueur', async () => {
    const launches = fausseRessourceLancement();
    let joueur = null;
    const ctx = NavinumAPI.Lancement.contexte(launches, 'jeton', { interactif: { id: 'i' }, config: { duree: 5 }, expiresAt: '2030-01-01' }, { jetonJoueur: () => joueur });
    assert.deepEqual([ctx.token, ctx.interactif.id, ctx.config.duree, ctx.parcours, ctx.exposition, ctx.visiteur, ctx.mercure], ['jeton', 'i', 5, null, null, null, null]);

    await ctx.track('jeu.fini', { score: 3 });
    joueur = 'nvv1.joueur';
    await ctx.track('jeu.fini');
    await ctx.demanderMedaille('Explorateur');
    await ctx.medailles();
    await ctx.recupererJoueur();
    assert.deepEqual(launches.appels, [
        ['sendEvent', 'jeton', 'jeu.fini', { score: 3 }, { visiteurToken: null }],
        ['sendEvent', 'jeton', 'jeu.fini', {}, { visiteurToken: 'nvv1.joueur' }], // joueur lu à chaque appel
        ['demanderMedaille', 'jeton', 'Explorateur', { visiteurToken: 'nvv1.joueur' }],
        ['medailles', 'jeton', { visiteurToken: 'nvv1.joueur' }],
        ['recupererJoueur', 'jeton'],
    ]);

    assert.equal((await ctx.identify('nvv1.autre')).pseudo, 'Max');
    assert.equal(ctx.visiteur.id, 'v2', 'identify met à jour le contexte');

    const vide = NavinumAPI.Lancement.contexte(launches, 'j', null);
    assert.deepEqual([vide.config, vide.interactif, vide.expiresAt], [{}, null, null]);
    assert.equal(typeof vide.onConfigChange(() => {}), 'function', 'sans Mercure : désabonnement sans effet');
    await vide.track('x');
    assert.deepEqual(launches.appels.at(-1).at(-1), { visiteurToken: null }, 'sans joueur : aucun jeton');
});

test('Lancement.suivreConfiguration : seules les enveloppes config portant un objet ; rien sans hub, topic ou callback', async () => {
    const mercure = { hub: 'http://navinum.test/.well-known/mercure', jeton: 'jwt', topics: { config: '/cfg' } };
    for (const [m, cb] of [[null, () => {}], [{ ...mercure, hub: '' }, () => {}], [{ ...mercure, topics: {} }, () => {}], [mercure, null]]) {
        const stop = NavinumAPI.Lancement.suivreConfiguration(m, cb, { fetch: fakeFetch({}) });
        assert.equal(typeof stop, 'function');
        stop();
    }
    await flush();
    assert.equal(FakeHub.instances.length, 0, 'aucune connexion ouverte');

    global.fetch = fakeFetch({});
    const recues = [];
    const stop = NavinumAPI.Lancement.suivreConfiguration(mercure, (c) => recues.push(c));
    await flush();
    const es = FakeHub.instances[0];
    es.emit(env('config', { config: 'pas un objet' }));
    es.emit(env('autre', { config: { a: 1 } }));
    es.emit(env('config', {}));
    es.emit(env('config', { config: { a: 2 } }));
    await flush();
    assert.deepEqual(recues, [{ a: 2 }]);
    stop();
});

test('Lancement.medailles : toujours une liste', () => {
    assert.deepEqual(NavinumAPI.Lancement.medailles(null), []);
    assert.deepEqual(NavinumAPI.Lancement.medailles({}), []);
    assert.deepEqual(NavinumAPI.Lancement.medailles({ medailles: 'inattendu' }), []);
    assert.deepEqual(NavinumAPI.Lancement.medailles({ medailles: [{ libelle: 'A' }] }), [{ libelle: 'A' }]);
});

test('Collections.toutesLesPages : suit view.next et hydra:next, garde les en-têtes, s’arrête au maximum', async () => {
    const pages = {
        '/c': { member: [1, 2], view: { next: '/c?page=2' } },
        '/c?page=2': { 'hydra:member': [3], 'hydra:view': { 'hydra:next': '/c?page=3' } },
        '/c?page=3': { member: [4] },
    };
    const lus = [];
    const lire = async (adresse, options) => { lus.push([adresse, options]); return pages[adresse]; };
    const entetes = { Accept: 'application/ld+json' };
    assert.deepEqual(await NavinumAPI.Collections.toutesLesPages(lire, '/c', { params: { nom: 'x' }, headers: entetes }), [1, 2, 3, 4]);
    assert.deepEqual(lus, [['/c', { params: { nom: 'x' }, headers: entetes }], ['/c?page=2', { headers: entetes }], ['/c?page=3', { headers: entetes }]]);

    lus.length = 0;
    assert.deepEqual(await NavinumAPI.Collections.toutesLesPages(lire, '/c', {}, 2), [1, 2, 3], 'deux pages au plus');
    assert.equal(lus.length, 2);
    assert.deepEqual(await NavinumAPI.Collections.toutesLesPages(async () => null, '/vide'), [], 'réponse vide');
    assert.equal(NavinumAPI.Collections.PAGES_MAX, 50);
});

test('Configuration.defauts : valeurs par défaut d’un configSchema (même calcul que interactifs.defaultsFromSchema)', () => {
    const schema = { type: 'object', properties: {
        duree: { type: 'integer', default: 20 },
        options: { type: 'object', properties: { son: { type: 'boolean', default: false }, vide: { type: 'string' } } },
        liste: { type: 'array', default: [1] },
        sansDefaut: { type: 'string' },
    } };
    const attendu = { duree: 20, options: { son: false }, liste: [1] };
    assert.deepEqual(NavinumAPI.Configuration.defauts(schema), attendu);
    assert.deepEqual(new NavinumAPI({ baseURL: 'http://navinum.test' }).interactifs.constructor.defaultsFromSchema(schema), attendu);
    assert.deepEqual(NavinumAPI.Configuration.defauts({ type: 'object', default: { a: 1 }, properties: { b: { default: 2 } } }), { a: 1 }, 'default de la racine');
    for (const rien of [null, undefined, 'texte', { type: 'array', default: [1, 2] }, { type: 'string' }]) {
        assert.deepEqual(NavinumAPI.Configuration.defauts(rien), {}, JSON.stringify(rien));
    }
});

test('configuration.charger : manifeste lu tel quel, défauts calculés par le module', async () => {
    const api = makeApi({
        'GET /jeu/navinum.json': { status: 200, body: { id: 'x', libelle: 'Jeu', configSchema: { type: 'object', properties: { duree: { type: 'integer', default: 30 } } } } },
        'GET /api/interactifs/x/configuration': { status: 200, body: { interactif: { id: 'x', libelle: 'Jeu (admin)' }, config: { niveau: 2 } } },
    });
    const { config, defaults, source, manifest } = await api.configuration.charger({ manifeste: 'http://navinum.test/jeu/navinum.json', jeton: null });
    assert.equal(source, 'navinum');
    assert.equal(manifest.libelle, 'Jeu');
    assert.deepEqual(defaults, { duree: 30 });
    assert.deepEqual(config, { duree: 30, niveau: 2 });
});

// --- Messages vocaux (#265) ----------------------------------------------------------------------

/** Enregistreur simulé (MediaRecorder) : stop() livre un morceau puis « onstop ». */
class FakeRecorder {
    static instances = [];
    static types = ['audio/webm;codecs=opus', 'audio/mp4'];
    static isTypeSupported(type) { return FakeRecorder.types.includes(type); }
    constructor(flux, options) { this.flux = flux; this.options = options; this.mimeType = options.mimeType || ''; this.state = 'inactive'; FakeRecorder.instances.push(this); }
    start() { this.state = 'recording'; }
    stop() {
        this.state = 'inactive';
        setTimeout(() => { if (this.ondataavailable) this.ondataavailable({ data: new Blob(['voix'], { type: this.mimeType }) }); if (this.onstop) this.onstop(); }, 0);
    }
}

/** Lecteur audio simulé : `finir()` joue la fin du message ; `bloquer` imite le refus de lecture automatique. */
class FakeAudio {
    static lectures = [];
    static bloquer = false;
    constructor(src) { this.src = src; this.ecouteurs = {}; FakeAudio.lectures.push(this); }
    addEventListener(type, fn) { (this.ecouteurs[type] ??= []).push(fn); }
    play() {
        if (FakeAudio.bloquer) { const e = new Error('lecture automatique refusée'); e.name = 'NotAllowedError'; return Promise.reject(e); }
        this.joue = true;
        return Promise.resolve();
    }
    pause() { this.coupe = true; }
    finir() { (this.ecouteurs.ended || []).forEach((fn) => fn()); }
}

/** Micro, URL d'objets et lecteur simulés, à passer en `options.media`. */
function fauxMedia() {
    const micro = { demandes: 0, pistes: [], refuser: false, delai: 0 };
    const url = { creees: [], revoquees: [], createObjectURL(b) { this.creees.push(b); return `blob:${this.creees.length}`; }, revokeObjectURL(u) { this.revoquees.push(u); } };
    const getUserMedia = async (contraintes) => {
        micro.demandes++;
        micro.contraintes = contraintes;
        if (micro.delai) await attendre(micro.delai);
        if (micro.refuser) { const e = new Error('refus'); e.name = 'NotAllowedError'; throw e; }
        const piste = { arretee: false, stop() { this.arretee = true; } };
        micro.pistes.push(piste);
        return { getTracks: () => [piste] };
    };
    return { micro, url, media: { getUserMedia, MediaRecorder: FakeRecorder, Audio: FakeAudio, URL: url } };
}

/** Partie de deux joueurs (Alice, Bob) avec les routes vocales simulées ; démarrée si `demarrer`. */
async function partieVocale(groupe, { vocal = { actif: true, duree: 20 }, demarrer = true, seul = false } = {}) {
    FakeRecorder.instances = [];
    FakeAudio.lectures = [];
    FakeAudio.bloquer = false;
    const { etat, routes, topic } = serveurPartie(groupe);
    const p = `/api/session/${groupe}`;
    etat.vocaux = [];
    etat.signalements = [];
    const creer = routes['POST /api/session/create'];
    routes['POST /api/session/create'] = (call) => { const r = creer(call); etat.session.vocal = vocal; return r; };
    routes[`POST ${p}/vocal`] = (call) => {
        if (etat.refuserVocal) return { status: 429, body: { error: 'Messages vocaux trop rapprochés', code: 'TROP_DE_REQUETES' } };
        const fichier = call.body.get('fichier');
        const n = etat.vocaux.length + 1;
        const url = `${p}/vocal/m${n}.webm?interactif=i1`;
        etat.vocaux.push({ joueur: qui(call), fichier, nom: fichier.name, duree: Number(call.body.get('duree')), url, search: call.search });
        routes[`GET ${p}/vocal/m${n}.webm`] = (lecture) => { if (etat.effaces) return { status: 404, body: { error: 'Message vocal introuvable', code: 'INTROUVABLE' } }; etat.vocaux[n - 1].lu = (etat.vocaux[n - 1].lu || []).concat(qui(lecture) + lecture.search); return { status: 200, contentType: 'audio/webm', body: fichier }; };
        FakeHub.ouvertes(topic).forEach((es) => es.emit(env('partie.vocal', { joueur: qui(call), url, duree: Number(call.body.get('duree')) })));
        return { status: 201, body: { url, duree: Number(call.body.get('duree')) } };
    };
    const apiA = connecter(makeApi(routes), 'Alice');
    const apiB = connecter(new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null }), 'Bob');
    const alice = apiA.multijoueur.partie();
    const bob = apiB.multijoueur.partie();
    await alice.rejoindre(groupe, 'Alice');
    if (!seul) await bob.rejoindre(groupe, 'Bob');
    if (demarrer) await alice.demarrer('x');
    await flush(); await flush();
    return { etat, routes, apiA, apiB, alice, bob };
}

test('voix : jamais sur une borne, même dans une partie qui permet les messages (#313)', async () => {
    const { apiA, apiB, alice, bob } = await partieVocale('Voix borne');
    apiA.contexte = { config: { modeBorne: true } };
    apiB.contexte = { config: { modeBorne: false } };
    const borne = apiA.voix.pour(alice, { media: fauxMedia().media });
    const telephone = apiB.voix.pour(bob, { media: fauxMedia().media });
    assert.deepEqual([borne.disponible(), borne.etat().raison], [false, 'desactive']);
    assert.equal(telephone.disponible(), true);
    borne.fermer();
    telephone.fermer();
});

test('voix (#265) : micro demandé seulement à l’appui, enregistrement envoyé au groupe, lu chez les autres, micro rendu', async () => {
    const { etat, apiA, apiB, alice, bob } = await partieVocale('Voix');
    const a = fauxMedia();
    const b = fauxMedia();
    const voixA = apiA.voix.pour(alice, { media: a.media });
    const voixB = apiB.voix.pour(bob, { media: b.media });
    const etatsB = [];
    voixB.onEtat((e) => etatsB.push(e));
    const recusA = [];
    const recusB = [];
    voixA.onMessageVocal((m) => recusA.push(m));
    voixB.onMessageVocal((m) => recusB.push(m));

    assert.equal(voixA.disponible(), true);
    assert.equal(voixA.etat().duree, 20, 'durée maximale donnée par le serveur');
    assert.equal(a.micro.demandes, 0, 'micro coupé par défaut : rien demandé avant l’appui');

    assert.equal(await voixA.commencer(), true);
    assert.equal(a.micro.demandes, 1);
    assert.equal(voixA.etat().enregistre, true);
    assert.ok(voixA.etat().restant <= 20000 && voixA.etat().restant > 19000);
    const enregistreur = FakeRecorder.instances[0];
    assert.equal(enregistreur.options.mimeType, 'audio/webm;codecs=opus', 'format compact (Opus)');
    assert.equal(enregistreur.options.audioBitsPerSecond, 32000);
    assert.equal(await voixA.commencer(), false, 'déjà en cours');
    await attendre(450);
    const envoye = await voixA.arreter();
    assert.equal(a.micro.pistes[0].arretee, true, 'micro rendu dès l’arrêt');
    assert.equal(voixA.etat().micro, false);
    assert.equal(etat.vocaux.length, 1);
    assert.equal(etat.vocaux[0].joueur, 'Alice', 'jeton visiteur du joueur');
    assert.equal(etat.vocaux[0].fichier.type, 'audio/webm');
    assert.equal(etat.vocaux[0].nom, 'message.webm');
    assert.ok(etat.vocaux[0].duree >= 400 && etat.vocaux[0].duree < 2000, 'durée mesurée (ms)');
    assert.equal(envoye.url, etat.vocaux[0].url);
    const post = fetch.calls.find((c) => c.path === '/api/session/Voix/vocal');
    assert.equal(Object.keys(post.headers).some((h) => h.toLowerCase() === 'content-type'), false, 'multipart : Content-Type laissé au navigateur');

    await flush(); await flush(); await flush();
    assert.deepEqual(recusB.map((m) => [m.joueur, m.moi]), [['Alice', false]]);
    assert.deepEqual(recusA.map((m) => [m.joueur, m.moi]), [['Alice', true]], 'son propre message est annoncé…');
    assert.equal(a.url.creees.length, 0, '… mais pas rejoué');
    assert.deepEqual(etat.vocaux[0].lu, ['Bob?interactif=i1'], 'lu par Bob avec son jeton');
    assert.equal(FakeAudio.lectures.length, 1);
    assert.equal(FakeAudio.lectures[0].joue, true);
    assert.equal(voixB.etat().parle, 'Alice', 'indication de qui parle');
    assert.ok(etatsB.some((e) => e.parle === 'Alice'));
    FakeAudio.lectures[0].finir();
    assert.equal(voixB.etat().parle, null);
    assert.deepEqual(b.url.revoquees, ['blob:1'], 'adresse du fichier libérée après lecture');

    // Signaler un message reçu : même adresse, interactif gardé
    let signale = null;
    etat.routes = null;
    const routesB = { [`POST /api/session/Voix/vocal/m1.webm/signaler`]: (call) => { signale = call; return { status: 202, body: { status: 'ok' } }; } };
    const fetchAvant = global.fetch;
    global.fetch = async (u, init) => (new URL(u).pathname.endsWith('/signaler') ? fakeFetch(routesB)(u, init) : fetchAvant(u, init));
    await voixB.signaler(recusB[0]);
    global.fetch = fetchAvant;
    assert.equal(signale.search, '?interactif=i1');
    assert.equal(qui(signale), 'Bob');
    await assert.rejects(() => voixB.signaler('https://ailleurs.test/api/session/Voix/vocal/m1.webm'), (e) => NavinumAPI.erreurs.est(e, 'VALIDATION'), 'jeton jamais envoyé ailleurs');
    for (const piege of ['/api/visiteurs/moi', '/api/session/../vocal/x', '/api/session/Voix/vocal/..', '/api/session/%2E%2E/vocal/x?i=1', '//ailleurs.test/api/session/a/vocal/b']) {
        await assert.rejects(() => apiB.sessions.lireVocal(piege), (e) => NavinumAPI.erreurs.est(e, 'VALIDATION'), piege);
    }
    voixA.fermer(); voixB.fermer();
    await alice.quitter(); await bob.quitter();
});

test('voix (#265) : appui trop court ou relâché avant l’accès au micro → rien n’est envoyé ; micro refusé → MICRO_INDISPONIBLE', async () => {
    const { etat, apiA, alice, bob } = await partieVocale('Court');
    const a = fauxMedia();
    const voix = apiA.voix.pour(alice, { media: a.media });

    await voix.commencer();
    assert.equal(await voix.arreter(), null, 'fausse manœuvre (< 0,4 s)');
    assert.equal(a.micro.pistes[0].arretee, true);

    a.micro.delai = 30;
    const debut = voix.commencer();
    assert.equal(voix.etat().micro, true, 'demande d’accès en cours');
    assert.equal(await voix.arreter(), null);
    assert.equal(await debut, false, 'relâché avant l’accès : pas d’enregistrement');
    assert.equal(a.micro.pistes[1].arretee, true, 'micro rendu tout de suite');
    assert.equal(FakeRecorder.instances.length, 1);
    assert.equal(voix.etat().micro, false);

    a.micro.delai = 0;
    a.micro.refuser = true;
    await assert.rejects(() => voix.commencer(), (e) => NavinumAPI.erreurs.est(e, 'MICRO_INDISPONIBLE'));
    assert.equal(NavinumAPI.erreurs.decrire(NavinumAPI.erreurs.creer('MICRO_INDISPONIBLE')).reessayable, true);
    assert.equal(voix.etat().micro, false);
    assert.equal(etat.vocaux.length, 0);
    voix.fermer();
    await alice.quitter(); await bob.quitter();
});

test('voix (#265) : indisponible hors partie, seul, désactivé par le jeu ou le musée, ou sans enregistreur', async () => {
    const lobby = await partieVocale('Lobby', { demarrer: false });
    const v1 = lobby.apiA.voix.pour(lobby.alice, { media: fauxMedia().media });
    assert.deepEqual([v1.disponible(), v1.etat().raison], [false, 'hors-partie']);
    await assert.rejects(() => v1.commencer(), (e) => NavinumAPI.erreurs.est(e, 'NON_AUTORISE'));
    await lobby.alice.demarrer('x');
    await flush(); await flush();
    assert.deepEqual([v1.disponible(), v1.etat().raison], [true, null], 'disponible une fois la partie lancée');
    const sansMedia = lobby.apiA.voix.pour(lobby.alice, { media: { getUserMedia: null, MediaRecorder: null } });
    if (typeof navigator === 'undefined' || !navigator.mediaDevices) assert.equal(sansMedia.etat().raison, 'navigateur');
    await assert.rejects(() => sansMedia.commencer(), (e) => NavinumAPI.erreurs.est(e, 'MICRO_INDISPONIBLE'));
    await lobby.alice.quitter(); await lobby.bob.quitter();

    const seul = await partieVocale('Seul', { seul: true });
    const v3 = seul.apiA.voix.pour(seul.alice, { media: fauxMedia().media });
    assert.deepEqual([v3.disponible(), v3.etat().raison], [false, 'seul'], 'entraînement seul');
    await seul.alice.quitter();

    const coupee = await partieVocale('Coupee', { vocal: { actif: false, duree: 20 } });
    const v2 = coupee.apiA.voix.pour(coupee.alice, { media: fauxMedia().media });
    assert.deepEqual([v2.disponible(), v2.etat().raison], [false, 'desactive']);
    await assert.rejects(() => v2.commencer(), (e) => NavinumAPI.erreurs.est(e, 'NON_AUTORISE'));
    await coupee.alice.quitter(); await coupee.bob.quitter();
});

test('voix (#265) : arrêt et envoi automatiques à la durée maximale ; refus du serveur vers onErreur', async () => {
    const { etat, apiA, alice, bob } = await partieVocale('Max', { vocal: { actif: true, duree: 1 } });
    const a = fauxMedia();
    const voix = apiA.voix.pour(alice, { media: a.media });
    const erreursRecues = [];
    voix.onErreur((info) => erreursRecues.push(info.code));
    await voix.commencer();
    await attendre(1100);
    assert.equal(etat.vocaux.length, 1, 'envoyé sans relâcher');
    assert.equal(etat.vocaux[0].duree, 1000, 'durée bornée au maximum');
    assert.equal(a.micro.pistes[0].arretee, true);
    assert.equal(await voix.arreter(), null, 'relâcher ensuite n’envoie rien de plus');
    assert.equal(etat.vocaux.length, 1);

    etat.refuserVocal = true;
    await voix.commencer();
    await attendre(1100);
    assert.deepEqual(erreursRecues, ['TROP_DE_REQUETES']);
    voix.fermer();
    await alice.quitter(); await bob.quitter();
});

test('voix (#265) : messages lus à la suite, pas pendant son enregistrement ; lecture bloquée reprise par ecouter()', async () => {
    const { etat, apiA, apiB, alice, bob } = await partieVocale('File');
    const a = fauxMedia();
    const b = fauxMedia();
    const voixA = apiA.voix.pour(alice, { media: a.media });
    const voixB = apiB.voix.pour(bob, { media: b.media });

    // Deux messages d'Alice coup sur coup : le second attend la fin du premier
    for (let i = 0; i < 2; i++) {
        await voixA.commencer();
        await attendre(420);
        await voixA.arreter();
    }
    await flush(); await flush(); await flush();
    assert.equal(FakeAudio.lectures.length, 1, 'un seul message lu à la fois');
    assert.equal(voixB.etat().attente, 1);
    FakeAudio.lectures[0].finir();
    await flush(); await flush(); await flush();
    assert.equal(FakeAudio.lectures.length, 2, 'le suivant enchaîne');
    assert.equal(voixB.etat().attente, 0);

    // Pendant qu'il enregistre, Bob n'entend rien : le message en cours reprend après
    await voixB.commencer();
    assert.equal(FakeAudio.lectures[1].coupe, true, 'lecture coupée à l’appui');
    assert.equal(voixB.etat().parle, null);
    assert.equal(voixB.etat().attente, 1, 'remis en file');
    await voixB.arreter(); // trop court : rien d'envoyé, la lecture reprend
    await flush(); await flush(); await flush();
    assert.equal(FakeAudio.lectures.length, 3);
    FakeAudio.lectures[2].finir();

    // Lecture automatique refusée par le navigateur : le message attend un geste du joueur
    FakeAudio.bloquer = true;
    await voixA.commencer();
    await attendre(420);
    await voixA.arreter();
    await flush(); await flush(); await flush(); await flush();
    assert.equal(voixB.etat().lectureBloquee, true);
    assert.equal(voixB.etat().attente, 1);
    FakeAudio.bloquer = false;
    voixB.ecouter();
    await flush(); await flush(); await flush();
    assert.equal(FakeAudio.lectures.at(-1).joue, true);
    assert.equal(voixB.etat().parle, 'Alice');

    // Message déjà effacé (404) : on passe au suivant sans bloquer
    etat.effaces = true;
    FakeAudio.lectures.at(-1).finir();
    await voixA.commencer();
    await attendre(420);
    await voixA.arreter();
    await flush(); await flush(); await flush();
    assert.ok(fetch.calls.some((c) => c.path === '/api/session/File/vocal/m4.webm' && qui(c) === 'Bob'), 'lecture tentée (404)');
    assert.equal(voixB.etat().parle, null);
    assert.equal(voixB.etat().attente, 0);

    // Son coupé par le joueur : lecture arrêtée, messages annoncés mais pas lus ; rétabli, les suivants sont lus
    etat.effaces = false;
    const annonces = [];
    voixB.onMessageVocal((m) => annonces.push(m.joueur));
    await voixA.commencer();
    await attendre(420);
    await voixA.arreter();
    await flush(); await flush(); await flush();
    const enCours = FakeAudio.lectures.at(-1);
    assert.equal(voixB.etat().parle, 'Alice');
    voixB.couperSon(true);
    assert.equal(enCours.coupe, true, 'message en cours arrêté');
    assert.deepEqual([voixB.etat().sonCoupe, voixB.etat().parle, voixB.etat().attente], [true, null, 0]);
    const lecturesAvant = FakeAudio.lectures.length;
    await voixA.commencer();
    await attendre(420);
    await voixA.arreter();
    await flush(); await flush(); await flush();
    assert.equal(FakeAudio.lectures.length, lecturesAvant, 'rien n’est lu, son coupé');
    assert.deepEqual(annonces, ['Alice', 'Alice'], 'mais toujours annoncé');
    voixB.couperSon(false);
    assert.equal(voixB.etat().sonCoupe, false);
    await voixA.commencer();
    await attendre(420);
    await voixA.arreter();
    await flush(); await flush(); await flush();
    assert.equal(FakeAudio.lectures.length, lecturesAvant + 1, 'son rétabli : lu');
    FakeAudio.lectures.at(-1).finir();

    // Fin de la partie : file vidée, enregistrement abandonné sans envoi
    await voixA.commencer();
    await bob.quitter();
    await alice.quitter();
    await flush();
    assert.equal(voixA.etat().micro, false);
    assert.equal(a.micro.pistes.at(-1).arretee, true);
    voixA.fermer(); voixB.fermer();
});

test('voix (#265) : bouton branché, maintenu à la souris, à Espace ou à la touche dédiée (pas dans un champ)', async () => {
    const { etat, apiA, alice, bob } = await partieVocale('Bouton');
    const a = fauxMedia();
    const voix = apiA.voix.pour(alice, { media: a.media, touche: 'v' });
    const doc = new EventTarget();
    doc.defaultView = new EventTarget();
    const bouton = new EventTarget();
    bouton.ownerDocument = doc;
    bouton.attributs = {};
    bouton.setAttribute = (k, v) => { bouton.attributs[k] = v; };
    const evenement = (type, props = {}, cible = null) => {
        const ev = Object.assign(new Event(type, { cancelable: true }), props);
        if (cible) Object.defineProperty(ev, 'target', { value: cible });
        return ev;
    };
    const detacher = voix.brancher(bouton);
    assert.equal(bouton.attributs['data-nv-voix'], 'pret');
    assert.equal(bouton.attributs['aria-pressed'], 'false');

    // Souris : maintenir puis relâcher
    const appui = evenement('pointerdown', { button: 0 });
    bouton.dispatchEvent(appui);
    assert.equal(appui.defaultPrevented, true);
    await flush(); await flush();
    assert.equal(bouton.attributs['aria-pressed'], 'true');
    assert.equal(bouton.attributs['data-nv-voix'], 'micro');
    await attendre(420);
    bouton.dispatchEvent(evenement('pointerup'));
    bouton.dispatchEvent(evenement('lostpointercapture')); // suit pointerup : pas de second envoi
    await attendre(20);
    assert.equal(etat.vocaux.length, 1);
    assert.equal(bouton.attributs['aria-pressed'], 'false');

    // Espace sur le bouton (répétition de la touche ignorée), sans défilement
    await attendre(10);
    const espace = evenement('keydown', { key: ' ', repeat: false });
    bouton.dispatchEvent(espace);
    assert.equal(espace.defaultPrevented, true);
    await flush(); await flush();
    bouton.dispatchEvent(evenement('keydown', { key: ' ', repeat: true }));
    await attendre(420);
    bouton.dispatchEvent(evenement('keyup', { key: ' ' }));
    await attendre(20);
    assert.equal(etat.vocaux.length, 2);
    assert.equal(FakeRecorder.instances.length, 2, 'la répétition n’ouvre pas un second enregistrement');

    // Touche dédiée n'importe où dans la page, mais pas quand on écrit dans un champ
    doc.dispatchEvent(evenement('keydown', { key: 'v' }, { tagName: 'INPUT' }));
    await flush(); await flush();
    assert.equal(voix.etat().micro, false, 'ignorée dans un champ');
    doc.dispatchEvent(evenement('keydown', { key: 'V' }, { tagName: 'DIV' }));
    await flush(); await flush();
    assert.equal(voix.etat().micro, true);
    await attendre(420);
    doc.dispatchEvent(evenement('keyup', { key: 'v' }, { tagName: 'DIV' }));
    await attendre(20);
    assert.equal(etat.vocaux.length, 3);

    // Page quittée en maintenant la touche : arrêt ; débrancher retire tout
    doc.dispatchEvent(evenement('keydown', { key: 'v' }, { tagName: 'DIV' }));
    await flush(); await flush();
    doc.defaultView.dispatchEvent(evenement('blur'));
    await attendre(20);
    assert.equal(voix.etat().micro, false);
    detacher();
    doc.dispatchEvent(evenement('keydown', { key: 'v' }, { tagName: 'DIV' }));
    bouton.dispatchEvent(evenement('pointerdown', { button: 0 }));
    await flush(); await flush();
    assert.equal(voix.etat().micro, false, 'débranché');
    voix.fermer();
    await alice.quitter(); await bob.quitter();
});

// --- Briques d'équipe (#369) -----------------------------------------------------------------

test('équipe (#369) : écran selon l’étape de la partie, noms d’écran réglables', () => {
    const { ecranDe, ECRANS } = NavinumAPI.equipe;
    assert.deepEqual(['hors', 'lobby', 'en_cours', 'terminee'].map((etape) => ecranDe({ etape })), ['accueil', 'salon', 'jeu', 'fin']);
    assert.equal(ecranDe(null), 'accueil', 'pas encore d’état');
    assert.equal(ecranDe({ etape: 'inconnue' }), 'accueil');
    assert.equal(ecranDe({ etape: 'toString' }), 'accueil', 'pas une propriété héritée');
    assert.equal(ecranDe({ etape: 'lobby' }, { lobby: 'attente' }), 'attente');
    assert.equal(ecranDe({ etape: 'en_cours' }, { lobby: 'attente' }), 'jeu');
    assert.ok(Object.isFrozen(ECRANS));
    assert.equal(apiPartie().multijoueur.equipe, NavinumAPI.equipe, 'aussi sur api.multijoueur');
});

/** API sans serveur, pour les fonctions qui n'appellent rien. */
function apiPartie() {
    return new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null });
}

test('équipe (#369) : arbitre = premier humain présent dans l’ordre de la partie, le même partout', () => {
    const { presentsDe, arbitre } = NavinumAPI.equipe;
    const joueurs = [{ nom: 'Alice' }, { nom: 'Bob' }, { nom: 'Chloé' }, { nom: 'Pinceau', bot: true }];
    assert.deepEqual(presentsDe(joueurs, ['Chloé', 'Bob', 'Pinceau']), ['Bob', 'Chloé'], 'ordre de la partie, sans bot');
    // Chaque appareil compte son joueur présent : tous désignent le même arbitre
    assert.equal(arbitre(joueurs, ['Bob', 'Chloé'], 'Bob'), 'Bob');
    assert.equal(arbitre(joueurs, ['Bob'], 'Chloé'), 'Bob');
    assert.equal(arbitre(joueurs, ['Alice', 'Bob'], 'Chloé'), 'Alice', 'l’hôte présent');
    // Présence pas encore connue : les joueurs pas partis
    assert.deepEqual(presentsDe([{ nom: 'Alice', parti: true }, { nom: 'Bob' }], []), ['Bob']);
    assert.equal(arbitre([{ nom: 'Alice', parti: true }, { nom: 'Bob' }], [], 'Alice'), 'Alice', 'le joueur de la page compte toujours');
    assert.equal(arbitre([{ nom: 'Pinceau', bot: true }], []), null, 'jamais un bot');
    assert.equal(arbitre([], []), null);
    assert.equal(arbitre(undefined), null);
});

test('équipe (#369) : vote d’équipe, unanimité des présents, refus, délai, clôture', () => {
    const { ouvrirVote, voter, issueVote, cloreVote, voteOuvert, DUREE_VOTE_DEFAUT } = NavinumAPI.equipe;
    assert.equal(DUREE_VOTE_DEFAUT, 20000);
    const vote = ouvrirVote(null, { joueur: 'Alice', maintenant: 1000 });
    assert.deepEqual(vote, { par: 'Alice', a: 1000, oui: ['Alice'] }, 'l’auteur vote oui');
    assert.equal(ouvrirVote(vote, { joueur: 'Bob', maintenant: 1100 }), null, 'un seul vote ouvert');
    const presents = ['Alice', 'Bob', 'Pinceau'];
    const opts = (maintenant) => ({ presents, bots: ['Pinceau'], maintenant });
    assert.equal(issueVote(vote, opts(1500)), 'en_cours');
    assert.equal(cloreVote(vote, opts(1500)), null, 'rien à clore pendant le vote');

    const oui = voter(vote, { joueur: 'Bob', oui: true, a: 1000, maintenant: 1200 });
    assert.deepEqual(oui.oui, ['Alice', 'Bob']);
    assert.deepEqual(voter(oui, { joueur: 'Bob', oui: true, a: 1000, maintenant: 1300 }).oui, ['Alice', 'Bob'], 'sans doublon');
    assert.equal(voter(oui, { joueur: 'Bob', oui: true, a: 999, maintenant: 1300 }), null, 'autre vote que celui vu');
    assert.equal(issueVote(oui, opts(1300)), 'accepte', 'les bots disent toujours oui');
    assert.deepEqual(cloreVote(oui, opts(1300)), { vote: { ...oui, issue: 'accepte', fin: 1300 }, issue: 'accepte' });

    const non = voter(vote, { joueur: 'Bob', oui: false, a: 1000, maintenant: 1200 });
    assert.deepEqual(non, { ...vote, issue: 'refuse', non: 'Bob', fin: 1200 }, 'un non refuse tout de suite');
    assert.equal(voteOuvert(non), null);
    assert.equal(issueVote(non, opts(1300)), 'refuse');
    assert.equal(voter(non, { joueur: 'Alice', oui: true, a: 1000, maintenant: 1300 }), null, 'vote clos');
    assert.equal(cloreVote(non, opts(1300)), null);
    assert.deepEqual(ouvrirVote(non, { joueur: 'Bob', maintenant: 2000 }).par, 'Bob', 'un nouveau vote après un vote clos');

    assert.equal(issueVote(vote, opts(1000 + 19999)), 'en_cours');
    assert.equal(cloreVote(vote, opts(1000 + 20000)).issue, 'annule', 'annulé au bout du délai');
    assert.equal(issueVote(vote, { ...opts(5000), duree: 4000 }), 'annule', 'délai réglable');
    assert.equal(issueVote(null, opts(0)), 'aucun');
    assert.equal(issueVote(vote, { presents: ['Alice'], maintenant: 1001 }), 'accepte', 'seul présent');
});

test('équipe (#369) : deux votes ouverts en même temps dans l’état partagé, un seul est écrit', async () => {
    const { routes } = serveurPartie('Vote');
    const apiA = connecter(makeApi(routes), 'Alice');
    const apiB = connecter(new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null }), 'Bob');
    const alice = apiA.multijoueur.partie();
    const bob = apiB.multijoueur.partie();
    await alice.rejoindre('Vote', 'Alice');
    await bob.rejoindre('Vote', 'Bob');
    await flush();
    const { ouvrirVote } = NavinumAPI.equipe;
    const ouvrir = (partie, joueur) => partie.etatPartage.modifier((etat) => {
        const vote = ouvrirVote(etat?.vote ?? null, { joueur, maintenant: 1000 });
        if (!vote) throw new Error('vote déjà ouvert');
        return { ...etat, vote };
    });
    await ouvrir(alice, 'Alice');
    // Bob a vu l'état d'avant (sans vote) : modifier() relit l'état, ouvrirVote refuse, rien n'est écrit
    await assert.rejects(() => ouvrir(bob, 'Bob'), /vote déjà ouvert/);
    assert.equal((await bob.etatPartage.lire()).etat.vote.par, 'Alice');
    await alice.quitter(); await bob.quitter();
});

test('équipe (#369) : partie.arbitre() suit la présence ; l’hôte qui ferme sa page passe la main', async () => {
    const { etat, routes, topic } = serveurPartie('Arbitre');
    const apiA = connecter(makeApi(routes), 'Alice');
    const apiB = connecter(new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null }), 'Bob');
    const alice = apiA.multijoueur.partie();
    const bob = apiB.multijoueur.partie();
    assert.equal(bob.arbitre(), null, 'hors d’un groupe');
    await alice.rejoindre('Arbitre', 'Alice');
    await bob.rejoindre('Arbitre', 'Bob');
    await alice.demarrer('n1');
    await flush(); await flush();
    const hubBob = FakeHub.instances.find((c) => !c.closed && c.headers.Authorization === 'Bearer jwt-Bob');
    hubBob.emit({ type: 'Subscription', subscriber: 'a1', topic, active: true, payload: { joueur: 'Alice' } });
    await flush();
    assert.equal(bob.arbitre(), 'Alice');
    assert.equal(alice.arbitre(), 'Alice', 'le même sur les deux appareils');

    // Alice ferme sa page : le serveur la marque partie, Bob devient l'arbitre sans attendre la présence
    etat.session.players.find((j) => j.name === 'Alice').parti = true;
    FakeHub.ouvertes(topic).forEach((es) => es.emit(env('partie.etat', { session: JSON.parse(JSON.stringify(etat.session)) })));
    await flush();
    assert.equal(bob.arbitre(), 'Bob');
    await bob.quitter();
    assert.equal(bob.arbitre(), null);
    await alice.quitter();
});

test('équipe (#369) : positions envoyées quand elles changent, battement à l’arrêt, renvoi à l’arrivée d’un joueur', async (t) => {
    const { etat, routes, topic } = serveurPartie('Pos');
    const apiA = connecter(makeApi(routes), 'Alice');
    const apiB = connecter(new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null }), 'Bob');
    const alice = apiA.multijoueur.partie();
    const bob = apiB.multijoueur.partie();
    const positions = alice.positions({ type: 'pos', battement: 150 });
    t.after(() => positions.arreter()); // même si une assertion échoue : pas de battement qui retiendrait node
    assert.equal(positions.envoyer({ x: 0 }), false, 'hors d’un groupe : rien ne part');
    await alice.rejoindre('Pos', 'Alice');
    await bob.rejoindre('Pos', 'Bob');
    await alice.demarrer('n1');
    await flush(); await flush();
    const vues = [];
    const chezBob = bob.positions({ type: 'pos' });
    chezBob.onPosition((s) => vues.push(`${s.joueur}:${s.donnees.x}`));
    const miennes = [];
    positions.onPosition((s) => miennes.push(s));
    const envoyees = () => etat.signaux.filter((s) => s.type === 'pos').map((s) => s.donnees.x);

    assert.equal(positions.envoyer({ x: 0 }), true, 'la première position part (même déjà vue hors du groupe)');
    for (let i = 0; i < 5; i++) assert.equal(positions.envoyer({ x: 0 }), false, 'rien de neuf : rien ne part');
    positions.envoyer({ x: 1 });
    positions.envoyer({ x: 2 });
    await attendre(60);
    assert.deepEqual(envoyees(), [0, 2], 'ce qui change part au rythme des signaux, seul le dernier compte');

    // À l'arrêt : battement, compté depuis le dernier envoi
    await attendre(170);
    assert.deepEqual(envoyees(), [0, 2, 2], 'battement');
    assert.equal(positions.envoyer({ x: 2 }, { forcer: true }), true, 'forcer');
    await attendre(60);
    assert.equal(envoyees().length, 4);

    // Un joueur arrive (présence) : tout repart tout de suite
    const hubAlice = FakeHub.instances.find((c) => !c.closed && c.headers.Authorization === 'Bearer jwt-Alice');
    hubAlice.emit({ type: 'Subscription', subscriber: 'b1', topic, active: true, payload: { joueur: 'Bob' } });
    await attendre(60);
    assert.deepEqual(envoyees(), [0, 2, 2, 2, 2], 'renvoi à l’arrivée de Bob');
    hubAlice.emit({ type: 'Subscription', subscriber: 'b2', topic, active: true, payload: { joueur: 'Bob' } });
    await attendre(60);
    assert.equal(envoyees().length, 5, 'un deuxième onglet du même joueur n’est pas une arrivée');

    assert.ok(vues.length >= 5 && vues.every((v) => v === 'Alice:0' || v === 'Alice:2'), 'Bob reçoit les positions d’Alice');
    assert.deepEqual(miennes, [], 'jamais ses propres positions');

    // Arrêt : plus de battement
    positions.arreter();
    const avant = envoyees().length;
    await attendre(200);
    assert.equal(envoyees().length, avant, 'plus rien après arreter()');
    chezBob.arreter();
    await alice.quitter(); await bob.quitter();
});

test('équipe (#369) : positions d’un bot animé par la page, ignorées chez lui, oubliées à la sortie du groupe', async (t) => {
    const { etat, routes } = serveurPartie('PosBot');
    routes['POST /api/session/PosBot/start'] = (call) => {
        Object.assign(etat.session, { status: 'playing', variante: call.body.variante, debut: 1_700_000_000_000 });
        etat.session.bots = [{ id: 'bot-1', name: 'Pinceau', bot: true, niveau: 'moyen', score: 0, pilotePar: 'Alice' }];
        return { status: 200, body: { status: 'ok', session: JSON.parse(JSON.stringify(etat.session)) } };
    };
    routes['POST /api/session/PosBot/signal'] = (call) => {
        etat.signaux.push({ ...call.body, t: Date.now() });
        FakeHub.ouvertes('/navinum/parties/PosBot').forEach((es) => es.emit(env('partie.signal', { joueur: call.body.bot ? 'Pinceau' : qui(call), type: call.body.type, donnees: call.body.donnees, ...(call.body.bot ? { bot: call.body.bot } : {}) })));
        return { status: 202, body: { status: 'ok' } };
    };
    const alice = connecter(makeApi(routes), 'Alice').multijoueur.partie();
    await alice.rejoindre('PosBot', 'Alice');
    await alice.demarrer('n1');
    await flush();
    const positions = alice.positions({ battement: 100 });
    t.after(() => positions.arreter());
    const recues = [];
    positions.onPosition((s) => recues.push(s));
    positions.envoyer({ x: 1 });
    positions.envoyer({ x: 5 }, { bot: 'bot-1' });
    positions.envoyer({ x: 5 }, { bot: 'bot-1' });
    await attendre(30);
    assert.deepEqual(etat.signaux.map((s) => [s.type, s.donnees.x, s.bot ?? null]), [['position', 1, null], ['position', 5, 'bot-1']], 'un envoi par émetteur');
    assert.deepEqual(recues, [], 'ni les siennes, ni celles de son bot');
    assert.throws(() => positions.envoyer({ x: 1 }, { bot: 'bot-9' }), (e) => NavinumAPI.erreurs.est(e, 'NON_AUTORISE'));
    positions.oublier('bot-1');
    await attendre(130);
    assert.deepEqual(etat.signaux.slice(2).map((s) => s.bot ?? null), [null], 'battement du joueur seulement');

    await alice.quitter();
    const avant = etat.signaux.length;
    await attendre(150);
    assert.equal(etat.signaux.length, avant, 'hors du groupe : plus de battement');
    assert.equal(positions.envoyer({ x: 1 }), false);
});

// --- #404 : avatar dessiné ------------------------------------------------------------------------

const AV = NavinumAPI.avatar;
const REGLAGES_LEA = { v: 1, visage: 'rond', peau: 'brune', coupe: 'boucles', cheveux: 'roux', yeux: 'rieurs', bouche: 'rire', accessoire: 'lunettes', tenue: 'vert', fond: 'menthe' };

test('avatar : catalogue (première série), défaut et six modèles de départ valides', () => {
    assert.deepEqual(AV.REGLAGES, ['visage', 'peau', 'coupe', 'cheveux', 'yeux', 'bouche', 'accessoire', 'tenue', 'fond']);
    assert.deepEqual(AV.REGLAGES.map((cle) => AV.valeurs(cle).length), [4, 6, 8, 8, 4, 4, 6, 6, 6]);
    assert.ok(AV.reglagesValides(AV.CATALOGUE.defaut));
    assert.equal(Object.keys(AV.CATALOGUE.modeles).length, 6);
    for (const modele of Object.values(AV.CATALOGUE.modeles)) assert.ok(AV.reglagesValides(modele));
    assert.ok(Object.isFrozen(AV.CATALOGUE.couleurs.peau), 'catalogue gelé');
    assert.equal(new NavinumAPI({ baseURL: 'http://x.test' }).avatar, AV, 'api.avatar');
});

test('avatar : reglagesValides suit la règle du serveur (valeurs connues seulement)', () => {
    assert.ok(AV.reglagesValides(REGLAGES_LEA));
    for (const mauvais of [{ ...REGLAGES_LEA, coupe: 'iroquoise' }, { ...REGLAGES_LEA, peau: '#ff00ff' }, { ...REGLAGES_LEA, v: 2 },
        { ...REGLAGES_LEA, image: 'a.png' }, Object.fromEntries(Object.entries(REGLAGES_LEA).filter(([k]) => k !== 'fond')), null, 'rond', []]) {
        assert.equal(AV.reglagesValides(mauvais), false, JSON.stringify(mauvais));
    }
});

test('avatar : reglagesDepuis valide une proposition et ramène chaque couleur à la plus proche de la palette (#405)', () => {
    assert.deepEqual(AV.reglagesDepuis(REGLAGES_LEA), REGLAGES_LEA, 'déjà valides : inchangés');
    const r = AV.reglagesDepuis({ peau: '#7a4e30', cheveux: 'rgb(30, 25, 20)', tenue: [60, 150, 90], fond: { r: 205, g: 229, b: 245 }, coupe: 'longs', yeux: 'inconnus', image: 'x' });
    assert.deepEqual([r.peau, r.cheveux, r.tenue, r.fond, r.coupe], ['brune', 'noir', 'vert', 'ciel', 'longs']);
    assert.equal(r.yeux, AV.CATALOGUE.defaut.yeux, 'forme inconnue : la valeur par défaut');
    assert.ok(AV.reglagesValides(r));
    assert.equal(AV.couleurProche('cheveux', '#fc0'), 'blond');
    assert.equal(AV.couleurProche('peau', 'pas une couleur'), null);
    for (const n of [null, undefined, 'x', 42, [], { peau: NaN }]) assert.ok(AV.reglagesValides(AV.reglagesDepuis(n)), 'jamais d’erreur');
});

test('avatar : au hasard (tirage injecté) et libellés', () => {
    const premier = AV.auHasard(() => 0);
    const dernier = AV.auHasard(() => 0.9999);
    assert.ok(AV.reglagesValides(premier) && AV.reglagesValides(dernier));
    assert.deepEqual([premier.coupe, dernier.coupe], ['rase', 'chignon']);
    let graine = 7;
    const alea = () => ((graine = (graine * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 50; i += 1) assert.ok(AV.reglagesValides(AV.auHasard(alea)));
    assert.equal(`${AV.libelle('coupe')} : ${AV.libelle('coupe', 'boucles')}`, 'Coupe : bouclés');
    assert.equal(AV.libelle('peau', 'ebene'), 'ébène');
    assert.deepEqual(AV.couleurs(REGLAGES_LEA), { peau: '#7d4f31', cheveux: '#b5532a', tenue: '#3f9a5a', fond: '#cdeedd' });
});

test('avatar : dessin SVG accessible, sans rien d’étranger au catalogue', () => {
    const svg = AV.dessiner(REGLAGES_LEA, { nom: 'Léa', taille: 48 });
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 100 100" width="48" height="48" style="[^"]*" role="img" aria-label="Avatar de Léa"><title>Avatar de Léa<\/title>/);
    for (const hex of Object.values(AV.couleurs(REGLAGES_LEA))) assert.ok(svg.includes(hex), hex);
    // Calques teintés par des variables de couleur posées sur le <svg>
    assert.ok(svg.includes('--avatar-peau:#7d4f31;') && svg.includes('--avatar-cheveux:#b5532a;'));
    assert.ok(svg.includes('style="fill:var(--avatar-peau)"') && svg.includes('style="fill:var(--avatar-cheveux)"'));
    assert.match(AV.dessiner(REGLAGES_LEA), /aria-hidden="true"/, 'sans nom : décoratif');
    assert.equal(AV.dessinerAvatar, AV.dessiner);

    // Nom et réglages hostiles : échappés, ramenés au catalogue
    const piege = AV.dessiner({ ...REGLAGES_LEA, coupe: '"><script>x</script>', peau: 'red" onload="x' }, { nom: '<img src=x onerror=1>' });
    assert.ok(!piege.includes('<script') && !piege.includes('<img') && !piege.includes('onload'), piege.slice(0, 200));
    assert.ok(piege.includes('Avatar de &lt;img src=x onerror=1&gt;'));

    // Chaque valeur de chaque réglage se voit
    for (const cle of AV.REGLAGES) {
        const dessins = new Set(AV.valeurs(cle).map((v) => AV.dessiner({ ...REGLAGES_LEA, [cle]: v })));
        assert.equal(dessins.size, AV.valeurs(cle).length, cle);
    }
    // null : l'avatar par défaut
    assert.equal(AV.dessiner(null), AV.dessiner(AV.CATALOGUE.defaut));
});

test('avatar : élément DOM et composant React du kit', () => {
    const doc = { createElement: (nom) => ({ nom, className: '', innerHTML: '' }) };
    const span = AV.element(REGLAGES_LEA, { nom: 'Léa', taille: 32, document: doc });
    assert.deepEqual([span.nom, span.className], ['span', 'nv-avatar']);
    assert.equal(span.innerHTML, AV.dessiner(REGLAGES_LEA, { nom: 'Léa', taille: 32 }));

    const React = { useState: () => [null, () => {}], useEffect: () => {}, createElement: (type, props) => ({ type, props }) };
    const { Avatar } = NavinumAPI.creerHooksReact(React);
    const rendu = Avatar({ reglages: REGLAGES_LEA, nom: 'Léa', taille: 40 });
    assert.equal(rendu.type, 'span');
    assert.equal(rendu.props.dangerouslySetInnerHTML.__html, AV.dessiner(REGLAGES_LEA, { nom: 'Léa', taille: 40 }));
});

test('avatar : modifierProfil met à jour les réglages du joueur sur l’appareil', async () => {
    const dans30 = () => new Date(Date.now() + 1800e3).toISOString();
    const api = makeApi({
        'PATCH /api/visiteur/moi/profil': (call) => ({ status: 200, body: { pseudo: 'Léa', avatar: null, avatarReglages: call.body.avatarReglages ?? null } }),
    });
    api.client.config.storage.setItem('navinum.visiteur', JSON.stringify({ id: 'v1', pseudo: 'Léa', token: 'nvv2.lea', expiresAt: dans30(), mode: 'invite' }));
    await api.auth.reprendre();
    const vus = [];
    api.auth.onChange((j) => vus.push(j && j.avatarReglages));
    await api.auth.modifierProfil({ avatarReglages: REGLAGES_LEA });
    assert.deepEqual(api.auth.joueur().avatarReglages, REGLAGES_LEA);
    assert.deepEqual(JSON.parse(api.client.config.storage.getItem('navinum.visiteur')).avatarReglages, REGLAGES_LEA);
    assert.deepEqual(vus.at(-1), REGLAGES_LEA, 'abonnés prévenus (en-tête du portail)');
    await api.auth.modifierProfil({ avatarReglages: null });
    assert.equal(api.auth.joueur().avatarReglages, null);
});

test('avatar : constructor, __proto__, toString ne passent jamais pour des valeurs connues (retour de relecture #404)', () => {
    for (const piege of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf']) {
        for (const cle of AV.REGLAGES) {
            const proposition = JSON.parse(JSON.stringify({ ...REGLAGES_LEA, [cle]: piege }));
            const r = AV.reglagesDepuis(proposition);
            assert.equal(r[cle], AV.CATALOGUE.defaut[cle], `${cle} = ${piege}`);
            assert.ok(AV.reglagesValides(r));
            assert.equal(AV.reglagesValides(proposition), false, `${cle} = ${piege} refusé`);
            assert.doesNotThrow(() => AV.dessiner(proposition, { nom: piege }), `${cle} = ${piege}`);
            assert.equal(AV.libelle(cle, piege), piege, 'libellé : la valeur telle quelle');
        }
        if (piege !== '__proto__') assert.equal(AV.couleurProche(piege, '#123456'), null, `réglage ${piege}`);
        assert.equal(AV.couleurProche('peau', piege), null);
        assert.deepEqual(AV.valeurs(piege), []);
        assert.equal(AV.libelle(piege), piege);
    }
});

// --- Avatar d'après une photo (#405, partie 2) -----------------------------------------------------

/** Image carrée RGBA unie, avec des zones du cadrage peintes (zones en fractions, comme CADRAGE). */
function portrait(cote, fond, zones) {
    const pixels = new Uint8ClampedArray(cote * cote * 4);
    for (let i = 0; i < pixels.length; i += 4) pixels.set([...fond, 255], i);
    for (const [[x0, y0, x1, y1], couleur] of zones) {
        for (let y = Math.floor(y0 * cote); y < Math.ceil(y1 * cote); y++) {
            for (let x = Math.floor(x0 * cote); x < Math.ceil(x1 * cote); x++) {
                pixels.set([...(typeof couleur === 'function' ? couleur(x, y) : couleur), 255], (y * cote + x) * 4);
            }
        }
    }
    return pixels;
}

test('avatar : mesurerCouleurs lit la peau sur les joues et les cheveux au-dessus du front, null si la zone est mêlée (#405)', () => {
    const { CADRAGE, mesurerCouleurs, couleurProche } = NavinumAPI.avatar;
    const [joueG, joueD] = CADRAGE.peau;
    const [front] = CADRAGE.cheveux;
    // Les zones de mesure sont dans le cadre, la peau dans l'ovale, les cheveux au-dessus
    const { cx, cy, rx, ry } = CADRAGE.ovale;
    for (const [x0, y0, x1, y1] of [joueG, joueD]) {
        for (const [x, y] of [[x0, y0], [x1, y1], [x0, y1], [x1, y0]]) assert.ok(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1, 'joue dans l’ovale');
    }
    assert.ok(front[3] < cy - ry, 'cheveux au-dessus de l’ovale');

    const peau = [141, 85, 36];
    const cheveux = [180, 80, 40];
    const pixels = portrait(128, [200, 220, 240], [[joueG, peau], [joueD, peau], [front, cheveux]]);
    const mesure = mesurerCouleurs(pixels, 128, 128);
    assert.deepEqual(mesure, { peau: '#8d5524', cheveux: '#b45028' });
    assert.equal(couleurProche('cheveux', mesure.cheveux), 'roux');

    // Un peu de bruit (grain de la photo) : la médiane reste sûre
    const bruit = (base) => (x, y) => base.map((c, i) => c + (((x * 7 + y * 13 + i) % 9) - 4));
    const grain = mesurerCouleurs(portrait(128, [0, 0, 0], [[joueG, bruit(peau)], [joueD, bruit(peau)], [front, bruit(cheveux)]]), 128, 128);
    assert.equal(couleurProche('peau', grain.peau), couleurProche('peau', '#8d5524'));

    // Zone mêlée (mèche sur le front, fond qui dépasse) : mesure pas sûre
    const damier = (x, y) => ((x + y) % 2 ? [20, 20, 20] : [240, 240, 240]);
    assert.equal(mesurerCouleurs(portrait(128, [0, 0, 0], [[joueG, peau], [joueD, peau], [front, damier]]), 128, 128).cheveux, null);

    // Entrées invalides : jamais d'erreur
    for (const [p, l, h] of [[null, 10, 10], [new Uint8ClampedArray(4), 10, 10], [pixels, 0, 128], [pixels, NaN, 128]]) {
        assert.deepEqual(mesurerCouleurs(p, l, h), { peau: null, cheveux: null });
    }
    assert.ok(Object.isFrozen(CADRAGE) && Object.isFrozen(CADRAGE.peau[0]));
});

test('avatar : reglagesDepuisPhoto, couleurs mesurées d’abord, formes du serveur, le reste inchangé (#405)', () => {
    const { reglagesDepuisPhoto, reglagesValides, couleurProche } = NavinumAPI.avatar;
    const actuels = { ...REGLAGES_LEA };
    const proposition = { coupe: 'chignon', accessoire: 'lunettes', peau: 'ebene', cheveux: 'blond', visage: 'iroquois', inconnu: 'x' };

    const r = reglagesDepuisPhoto(actuels, { couleurs: { peau: '#f1d3c0', cheveux: null }, proposition });
    assert.ok(reglagesValides(r));
    assert.equal(r.coupe, 'chignon');
    assert.equal(r.accessoire, 'lunettes');
    assert.equal(r.peau, couleurProche('peau', '#f1d3c0'), 'la mesure l’emporte sur le modèle');
    assert.notEqual(r.peau, 'ebene');
    assert.equal(r.cheveux, 'blond', 'mesure pas sûre : couleur du modèle en secours');
    for (const cle of ['visage', 'yeux', 'bouche', 'tenue', 'fond']) assert.equal(r[cle], actuels[cle], `${cle} inchangé`);
    assert.equal(actuels.coupe, REGLAGES_LEA.coupe, 'réglages en cours non modifiés');

    // Mode « couleurs seulement » : rien du serveur
    const c = reglagesDepuisPhoto(actuels, { couleurs: { peau: '#3b2219', cheveux: '#e0e0e0' } });
    assert.deepEqual({ ...c, peau: undefined, cheveux: undefined }, { ...actuels, peau: undefined, cheveux: undefined });
    assert.equal(c.peau, couleurProche('peau', '#3b2219'));

    // Valeurs hostiles ou inconnues ignorées, jamais d'erreur
    const h = reglagesDepuisPhoto(actuels, { couleurs: JSON.parse('{"__proto__": {"peau": "x"}, "peau": "pas une couleur"}'), proposition: { coupe: 'constructor', accessoire: { toString: 1 } } });
    assert.deepEqual(h, actuels);
    assert.deepEqual(reglagesDepuisPhoto(null), NavinumAPI.avatar.CATALOGUE.defaut);
});

test('portail : analyse d’un portrait, état du service et envoi avec consentement seulement (#405)', async () => {
    const dans30 = () => new Date(Date.now() + 1800e3).toISOString();
    const api = makeApi({
        'GET /api/portail/avatar/analyse': (call) => ({ status: 200, body: { disponible: true, autorise: call.headers.Authorization ? true : null } }),
        'POST /api/portail/avatar/analyse': { status: 200, body: { proposition: { coupe: 'boucles', accessoire: 'aucun' } } },
        'POST /api/visiteur/invite': { status: 201, body: { visiteur: { id: 'v1', pseudo: 'Léa', anonyme: true }, token: 'nvv2.lea', expiresAt: dans30(), appareil: 'nva1.x' } },
    });
    assert.deepEqual(await api.portail.analysePortrait(), { disponible: true, autorise: null }, 'sans joueur');
    await assert.rejects(api.portail.analyserPortrait('data:image/jpeg;base64,AAAA', { consentement: true }), (e) => e.code === 'NON_IDENTIFIE');

    await api.auth.connecter({ pseudo: 'Léa' });
    assert.deepEqual(await api.portail.analysePortrait(), { disponible: true, autorise: true });

    const avant = fetch.calls.length;
    for (const options of [undefined, {}, { consentement: 'oui' }, { consentement: 1 }]) {
        await assert.rejects(api.portail.analyserPortrait('data:image/jpeg;base64,AAAA', options), (e) => e.code === 'VALIDATION');
    }
    assert.equal(fetch.calls.length, avant, 'sans consentement, rien n’est envoyé');

    assert.deepEqual(await api.portail.analyserPortrait('data:image/jpeg;base64,AAAA', { consentement: true }), { coupe: 'boucles', accessoire: 'aucun' });
    const envoi = fetch.calls.at(-1);
    assert.equal(envoi.headers.Authorization, 'Bearer nvv2.lea');
    assert.deepEqual(envoi.body, { image: 'data:image/jpeg;base64,AAAA', consentement: true });
});

test('portail : analyse d’un portrait, refus et service injoignable (#405)', async () => {
    const dans30 = () => new Date(Date.now() + 1800e3).toISOString();
    const api = makeApi({
        'GET /api/portail/avatar/analyse': { status: 500, body: { error: 'panne' } },
        'POST /api/portail/avatar/analyse': { status: 429, body: { error: 'Trop d’analyses', code: 'TROP_DE_TENTATIVES' } },
        'POST /api/visiteur/invite': { status: 201, body: { visiteur: { id: 'v1', pseudo: 'Léa', anonyme: true }, token: 'nvv2.lea', expiresAt: dans30(), appareil: 'nva1.x' } },
    });
    assert.deepEqual(await api.portail.analysePortrait(), { disponible: false, autorise: null }, 'en panne : pas de photo proposée');
    await api.auth.connecter({ pseudo: 'Léa' });
    await assert.rejects(api.portail.analyserPortrait('AAAA', { consentement: true }), (e) => e.code === 'TROP_DE_TENTATIVES');
});

// --- Entrée en partie (#426) ------------------------------------------------------------------------

test('entrée en partie (#426) : code nettoyé, partage et copie du lien, partie lançable', async () => {
    const { nettoyerCode, partagerLien, partageDisponible, copierLien, lancable, ALPHABET_CODE, LONGUEUR_CODE } = NavinumAPI.Entree.outils;
    assert.equal(LONGUEUR_CODE, 4);
    for (const c of '0O1I') assert.ok(!ALPHABET_CODE.includes(c), c);
    assert.equal(nettoyerCode(' k7-qm '), 'K7QM');
    assert.equal(nettoyerCode('K0O1I7QMZZ'), 'K7QM', '0, O, 1 et I ignorés, 4 caractères au plus');
    assert.equal(nettoyerCode(null), '');

    const copies = [];
    const presse = { writeText: async (t) => { copies.push(t); } };
    const partages = [];
    assert.equal(partageDisponible({}), false);
    assert.equal(await partagerLien({ lien: 'L', titre: 'Jeu', texte: 'T' }, { share: async (d) => { partages.push(d); } }), 'partage');
    assert.deepEqual(partages, [{ title: 'Jeu', text: 'T', url: 'L' }]);
    const abandon = Object.assign(new Error('fermé'), { name: 'AbortError' });
    assert.equal(await partagerLien({ lien: 'L' }, { share: async () => { throw abandon; }, clipboard: presse }), 'annule', 'liste fermée : pas de copie');
    assert.equal(await partagerLien({ lien: 'L' }, { share: async () => { throw new Error('refus'); }, clipboard: presse }), 'copie', 'partage refusé : copie');
    assert.equal(await partagerLien({ lien: 'L' }, { clipboard: presse }), 'copie', 'sans Web Share API : copie');
    assert.deepEqual(copies, ['L', 'L']);
    assert.equal(await partagerLien({ lien: 'L' }, {}), 'echec');
    assert.equal(await copierLien('L', { clipboard: { writeText: async () => { throw new Error('refus'); } } }), false);

    assert.equal(lancable({ joueurs: [{}], joueursMin: 2, seul: false }), false);
    assert.equal(lancable({ joueurs: [{}, { bot: true }], joueursMin: 2 }), false, 'les bots ne comptent pas');
    assert.equal(lancable({ joueurs: [{}, {}], joueursMin: 2 }), true);
    assert.equal(lancable({ joueurs: [{}], joueursMin: 2, seul: true }), true, 'seul si le jeu le permet');
    assert.equal(lancable({ joueurs: [{}] }), true, 'minimum 1 par défaut');
});

test('entrée en partie : versPortail quitte la partie, sans attendre plus de 2 s un réseau lent', async (t) => {
    const { routes } = serveurInvitation();
    const api = connecter(makeApi(routes), 'Léa');
    const visites = [];
    api.bandeau.naviguer = (url) => visites.push(url);
    let quittee = 0;
    let etape = 'lobby';
    const partie = { etat: () => ({ etape }), onChange: () => () => {}, quitter: () => { quittee += 1; return new Promise(() => {}); } };
    const entree = new NavinumAPI.Entree(api, partie);
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const depart = entree.versPortail();
    await new Promise(setImmediate); // setTimeout est simulé
    assert.deepEqual([quittee, visites], [1, []], 'la partie est quittée d’abord');
    t.mock.timers.tick(2000);
    await depart;
    assert.equal(visites.length, 1, 'puis le portail, même sans réponse');
    etape = 'hors';
    api.bandeau.courant = { ...api.bandeau.courant, depart: false };
    await entree.versPortail();
    assert.deepEqual([quittee, visites.length], [1, 2], 'hors d’une partie : tout de suite');
    entree.detruire();
});

test('entrée en partie (#649) : QR code du lien à la demande, lu une fois, fermé au lancement ; refus dit avec le code', async () => {
    const { etat, routes, code, id } = serveurInvitation();
    let refus = { status: 409, body: { error: 'Non.', code: 'ETAPE_INACCESSIBLE' } };
    const image = 'data:image/svg+xml;base64,AAAA';
    routes[`GET /api/session/${id}/invitation-qr`] = () => refus || { status: 200, body: { lien: `https://jeux.test/?nvgroupe=${code}`, image } };
    const api = connecter(makeApi(routes), 'Léa');
    const partie = api.multijoueur.partie({ interactif: 'i-9' });
    const entree = api.multijoueur.entree(partie);
    const appels = () => fetch.calls.filter((c) => c.path.endsWith('/invitation-qr')).length;
    await assert.rejects(partie.qrInvitation(), { code: 'PARTIE_DEMARREE' }, 'hors du lobby : pas d’appel');
    await entree.creer();
    assert.deepEqual([entree.modele().qrPropose, entree.modele().qr, appels()], [true, null, 0], 'rien avant la demande');

    await entree.ouvrirQr();
    assert.deepEqual([entree.modele().qr, entree.modele().erreur], [null, `QR code indisponible : donne le code ${code} à voix haute.`]);
    refus = null;
    await entree.ouvrirQr();
    assert.deepEqual([entree.modele().ecran, entree.modele().qr, entree.modele().erreur], ['salle', { image }, null]);
    etat.session.players.push({ name: 'Malo', score: 0, isLeader: false });
    partie.recevoir(JSON.parse(JSON.stringify(etat.session)));
    assert.deepEqual([entree.modele().qr, entree.modele().compte], [{ image }, '2 / 4'], 'reste ouvert quand un joueur arrive');
    entree.fermerQr();
    assert.equal(entree.modele().qr, null);
    const lus = appels();
    await entree.ouvrirQr();
    assert.deepEqual([entree.modele().qr, appels()], [{ image }, lus], 'rouvert sans nouvel appel');

    const contexte = api.contexte;
    api.contexte = { ...contexte, config: { modeBorne: true } };
    assert.equal(entree.modele().qrPropose, false, 'borne : un téléphone n’entrerait pas');
    api.contexte = contexte;

    etat.session.status = 'playing';
    partie.recevoir(JSON.parse(JSON.stringify(etat.session)));
    assert.equal(entree.qr, null, 'oublié au lancement');
    entree.detruire();
});

test('entrée en partie (#426) : créer, salle du créateur, lancer à partir du minimum ; « jouer seul » si déclaré', async () => {
    const { etat, routes, code, id } = serveurInvitation();
    let demarree = null;
    routes[`POST /api/session/${id}/start`] = (call) => {
        demarree = call.body.variante;
        etat.session.status = 'in_progress';
        return { status: 200, body: { session: etat.session } };
    };
    const api = connecter(makeApi(routes), 'Léa');
    api.configuration.manifest = { libelle: 'Jeu test', configSchema: { 'x-navinum': { joueurs: { min: 2, seul: true } } } };
    const partie = api.multijoueur.partie({ interactif: 'i-9' });
    const seul = [];
    const entree = api.multijoueur.entree(partie, { lancer: (p) => p.demarrer('niveau-1'), seulChoisi: () => seul.push(1) });
    const vus = [];
    entree.onChange((m) => vus.push(m.ecran));

    let m = entree.modele();
    assert.deepEqual([m.ecran, m.jeu, m.seul], ['choix', 'Jeu test', true]);
    assert.equal(api.multijoueur.entree(partie).modele().seul, false, 'sans seulChoisi, pas de « Jouer seul »');
    await entree.jouerSeul();
    assert.equal(seul.length, 1);
    assert.equal(m.sortie, 'Retour à l’accueil', 'une sortie vers le portail');
    const enregistrement = api.auth.memoriser;
    api.auth.memoriser = false;
    assert.equal(entree.modele().sortie, null, 'pas sur une borne');
    api.auth.memoriser = enregistrement;

    await entree.creer();
    const creation = fetch.calls.find((c) => c.path === '/api/session/create');
    assert.equal(creation.body.playerName, 'Léa', 'nom : pseudo du joueur connecté');
    etat.session.minPlayers = 2;
    etat.session.seul = false;
    partie.recevoir(JSON.parse(JSON.stringify(etat.session)));
    m = entree.modele();
    assert.deepEqual([m.ecran, m.createur, m.code, m.compte, m.placesLibres], ['salle', true, code, '1 / 4', 3]);
    // Sans applications de partage : un e-mail déjà écrit, sauf sur un appareil que plusieurs personnes utilisent
    const surOrdinateur = api.multijoueur.entree(partie, { adresse: 'https://jeux.test/i/' });
    const courriel = new URL(surOrdinateur.modele().courriel);
    assert.deepEqual([surOrdinateur.modele().partage, courriel.protocol, courriel.pathname], [false, 'mailto:', '']);
    assert.match(courriel.searchParams.get('body'), new RegExp(`Jeu test \\(code ${code}\\)\\r\\n\\r\\nhttps://jeux\\.test/i/\\?.*${code}`));
    const memoriser = api.auth.memoriser;
    api.auth.memoriser = false;
    assert.equal(surOrdinateur.modele().courriel, null, 'borne partagée');
    api.auth.memoriser = memoriser;
    assert.deepEqual(m.joueurs.map((j) => [j.nom, j.etat]), [['Léa (toi)', 'Crée la partie']]);
    assert.deepEqual([m.peutLancer, m.aideLancer], [false, 'Encore 1 joueur pour lancer.']);
    await entree.lancer();
    assert.equal(demarree, null, 'sous le minimum : pas d’appel');

    etat.session.players.push({ name: 'Malo', score: 0, isLeader: false });
    partie.recevoir(JSON.parse(JSON.stringify(etat.session)));
    m = entree.modele();
    assert.deepEqual([m.peutLancer, m.aideLancer, m.compte], [true, '2 joueurs dans la partie.', '2 / 4']);
    assert.ok(vus.includes('salle'));

    await entree.lancer();
    assert.equal(demarree, 'niveau-1', 'le jeu choisit sa variante');
    assert.equal(entree.modele().ecran, null, 'partie commencée : écrans du jeu');
    entree.detruire();
});

test('entrée en partie (#426) : rejoindre par le code saisi ou par le lien, salle d’un invité, erreurs', async () => {
    const { routes, code } = serveurInvitation();
    routes['POST /api/session/code/ZZZZ/join'] = { status: 404, body: { error: 'Aucun groupe avec ce code : vérifie-le auprès de l’hôte.', code: 'SESSION_INTROUVABLE' } };
    const apiH = connecter(makeApi(routes), 'Léa');
    await apiH.multijoueur.partie({ interactif: 'i-9' }).creer('Léa');

    const api = connecter(new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null }), 'Malo');
    const partie = api.multijoueur.partie();
    const entree = api.multijoueur.entree(partie, { jeu: 'Jeu test' });
    entree.choisirRejoindre();
    entree.saisir('k7');
    let m = entree.modele();
    assert.deepEqual([m.ecran, m.code, m.cases, m.reste, m.peutRejoindre], ['rejoindre', 'K7', ['K', '7', '', ''], 'Encore 2 caractères.', false]);
    await entree.rejoindre();
    assert.equal(fetch.calls.filter((c) => c.path.includes('/code/')).length, 0, 'code incomplet : pas d’appel');

    entree.saisir('ZZZZ');
    await entree.rejoindre();
    m = entree.modele();
    assert.deepEqual([m.ecran, m.erreur], ['rejoindre', 'Aucune partie en attente avec ce code. Vérifie-le auprès de son créateur.']);
    entree.saisir('ZZZ');
    assert.equal(entree.modele().erreur, null, 'l’erreur s’efface à la saisie');

    entree.saisir(code.toLowerCase());
    await entree.rejoindre();
    m = entree.modele();
    assert.deepEqual([m.ecran, m.createur, m.hote, m.code], ['salle', false, 'Léa', code]);
    assert.deepEqual(m.joueurs.map((j) => j.nom), ['Léa', 'Malo (toi)']);
    assert.equal(m.partage, undefined, 'seul le créateur partage');

    await entree.quitter();
    assert.equal(entree.modele().ecran, 'choix', 'retour au choix');
    entree.choisirRejoindre();
    assert.equal(entree.modele().code, '', 'saisie remise à zéro');
    entree.retour();

    // Lien partagé : entrée directe, sans saisie
    const apiL = connecter(new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null }), 'Jade');
    const parLien = apiL.multijoueur.entree(apiL.multijoueur.partie(), { adresse: `https://jeux.test/i/?nvgroupe=${code}` });
    assert.equal(await parLien.demarrer(), true);
    assert.equal(parLien.modele().ecran, 'salle');
    const sansCode = apiL.multijoueur.entree(apiL.multijoueur.partie(), { adresse: 'https://jeux.test/i/' });
    assert.equal(await sansCode.demarrer(), false);
    assert.equal(sansCode.modele().ecran, 'choix');
    [entree, parLien, sansCode].forEach((e) => e.detruire()); // salle d'attente : plus d'attente du départ (#428)
});

test('entrée en partie (#426) : le créateur partage le lien, sans le jeton de lancement', async () => {
    const { routes, code } = serveurInvitation();
    const api = connecter(makeApi(routes), 'Léa');
    const partie = api.multijoueur.partie({ interactif: 'i-9' });
    const entree = api.multijoueur.entree(partie, { jeu: 'Jeu test', adresse: 'https://jeux.test/i/?nv=jeton-perso' });
    await entree.creer();
    const copies = [];
    const avant = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (t) => { copies.push(t); } } } });
    try {
        assert.equal(entree.modele().partage, false, 'sans Web Share API : « Partager » masqué');
        await entree.copier();
        assert.deepEqual(copies, [`https://jeux.test/i/?nvgroupe=${code}`]);
        assert.deepEqual([entree.modele().copie, entree.modele().message], [true, 'Lien copié : colle-le dans un message.']);
        const partages = [];
        globalThis.navigator.share = async (d) => { partages.push(d); };
        assert.equal(entree.modele().partage, true);
        await entree.partager();
        assert.deepEqual(partages, [{ title: 'Jeu test', text: `Rejoins ma partie de Jeu test (code ${code})`, url: `https://jeux.test/i/?nvgroupe=${code}` }]);
    } finally {
        if (avant) Object.defineProperty(globalThis, 'navigator', avant); else delete globalThis.navigator;
        entree.detruire();
    }
});

test('partie (#426) : minimum de joueurs et « jouer seul » lus dans l’état du serveur', async () => {
    const { etat, routes } = serveurInvitation();
    const api = connecter(makeApi(routes), 'Léa');
    const partie = api.multijoueur.partie({ interactif: 'i-9' });
    assert.deepEqual([partie.etat().joueursMin, partie.etat().seul], [1, false]);
    await partie.creer('Léa');
    partie.recevoir({ ...JSON.parse(JSON.stringify(etat.session)), minPlayers: 3, seul: true });
    assert.deepEqual([partie.etat().joueursMin, partie.etat().seul], [3, true]);
    assert.equal(NavinumAPI.erreurs.decrire(NavinumAPI.erreurs.creer('JOUEURS_INSUFFISANTS')).action, 'ATTENDRE');
});

// --- Journal temps réel du navigateur (#425) -----------------------------------------------------

/** Partie simulée qui garde les lots du journal reçus. */
function partieJournal(groupe) {
    const { etat, routes, topic } = serveurPartie(groupe);
    etat.journal = [];
    routes[`POST /api/session/${groupe}/journal`] = (call) => {
        etat.journal.push(call);
        return { status: 202, body: { recus: call.body.evenements.length } };
    };
    return { etat, routes, topic };
}

const noms = (lots) => lots.flatMap((c) => c.body.evenements.map((e) => e.evenement));

test('journal (#425) : connexion, présence, événements reçus, relecture et repères du jeu, envoyés à la partie avec l’identifiant de connexion', async () => {
    const { etat, routes, topic } = partieJournal('Journal');
    const api = connecter(makeApi(routes), 'Léa');
    const journal = api.tempsReel.journal;
    assert.match(journal.connexion, /^[a-z0-9]{16}$/);
    assert.equal(journal.noter('manche.depart'), false, 'hors partie : rien n’est gardé');

    const partie = api.multijoueur.partie({ objectif: 3 });
    partie.onEtatPartage(() => {});
    await partie.rejoindre('Journal', 'Léa');
    await flush(); await flush();
    const es = FakeHub.ouvertes(topic)[0];
    assert.equal(es.topics.at(-1), `/navinum/connexions/${journal.connexion}`, 'topic marqueur dans l’abonnement au hub');
    assert.ok(global.fetch.calls.every((c) => c.headers['X-Navinum-Connexion'] === journal.connexion), 'en-tête de connexion sur chaque appel à l’API');

    const idAnnonce = 'urn:uuid:01a2694c-511c-7c2f-8195-6229940964fb'; // id de l'enveloppe = id SSE (serveur)
    es.emit({ ...env('partie.etat-partage', { etat: { manche: 3 }, version: 4, joueur: 'Tom' }), id: idAnnonce }, idAnnonce);
    es.emit(env('partie.signal', { joueur: 'Tom', type: 'position', donnees: {} }));
    await flush();
    assert.equal(journal.noter('manche.depart', { manche: 3 }), true, 'repère du jeu');
    assert.equal(journal.noter('Pas Valable'), false);
    await journal.envoyer();

    assert.equal(etat.journal.length, 1, 'un seul lot');
    const lot = etat.journal[0];
    assert.equal(lot.headers.Authorization, 'Bearer nvv2.Léa', 'au nom du joueur (le serveur en tire le pseudo)');
    assert.equal(lot.headers['X-Navinum-Connexion'], journal.connexion);
    const evenements = lot.body.evenements;
    assert.deepEqual(noms(etat.journal), ['partie.entree', 'presence.lue', 'connexion.ouverte', 'etat.relu', 'etat-partage.relu', 'evenement.recu', 'manche.depart'],
        'les signaux éphémères ne sont pas notés');
    const parNom = Object.fromEntries(evenements.map((e) => [e.evenement, e]));
    assert.deepEqual(parNom['connexion.ouverte'].donnees, { reprise: false, depuis: null, tentative: 0, coupure: null });
    assert.deepEqual(parNom['evenement.recu'].donnees, { type: 'partie.etat-partage', id: '…6229940964fb' });
    assert.deepEqual(parNom['manche.depart'].donnees, { manche: 3 });
    assert.ok(evenements.every((e) => Number.isInteger(e.date) && Math.abs(e.date - Date.now()) < 5000), 'heure commune en millisecondes');
    assert.ok(!JSON.stringify(evenements).includes('Léa'), 'aucun nom dans le journal : le serveur ajoute le pseudo');

    // Coupure : coupée puis rouverte avec Last-Event-ID
    es.couper();
    await attendre(1100);
    await journal.envoyer();
    const suite = etat.journal[1].body.evenements;
    assert.deepEqual(suite.map((e) => e.evenement).slice(0, 2), ['connexion.coupee', 'connexion.ouverte']);
    assert.deepEqual(suite[1].donnees.reprise, true);
    assert.equal(suite[1].donnees.depuis, '…6229940964fb', 'Last-Event-ID envoyé, comme dans la chronologie du serveur');
    // Reconnexion après DELAI_INITIAL (1000 ms, setTimeout) ; la coupure est mesurée avec Date.now(), dont l'horloge
    // peut différer de quelques millisecondes de celle des minuteries (CI vue à 999 ms) : marge de 20 ms
    assert.ok(suite[1].donnees.coupure >= 980, `coupure mesurée : ${suite[1].donnees.coupure} ms`);

    await partie.quitter();
    assert.deepEqual(noms(etat.journal.slice(2)), ['partie.sortie'], 'reste envoyé à la sortie');
    assert.equal(journal.noter('page.visible'), false, 'plus de partie suivie');
});

test('journal (#440) : repère générique partie.etape au départ (retard mesuré) et à la fin, pour tous les jeux', async () => {
    const { etat, routes } = partieJournal('Etapes');
    const api = connecter(makeApi(routes), 'Léa');
    const partie = api.multijoueur.partie({ objectif: 3 });
    await partie.rejoindre('Etapes', 'Léa');
    await flush(); await flush();
    const debut = api.horloge.maintenant() - 1500;
    partie.recevoir({ ...etat.session, status: 'playing', debut, players: [{ name: 'Léa', score: 0, isLeader: true }] });
    partie.changer({ ...partie.etat(), etape: 'terminee' });
    await api.tempsReel.journal.envoyer();
    const etapes = etat.journal.flatMap((c) => c.body.evenements).filter((e) => e.evenement === 'partie.etape').map((e) => e.donnees);
    assert.equal(etapes.length, 2, 'salon rejoint avant le suivi du journal : seuls départ et fin');
    assert.deepEqual([etapes[0].etape, etapes[0].avant], ['en_cours', 'lobby']);
    assert.ok(etapes[0].retard >= 1500 && etapes[0].retard < 3000, `retard par rapport à debut : ${etapes[0].retard}`);
    assert.deepEqual([etapes[1].etape, etapes[1].avant], ['terminee', 'en_cours']);
    assert.ok(etapes[1].duree >= 1500, 'durée de la partie');
    await partie.quitter();
});

test('journal (#425) : tampon borné, perdus comptés, envoi au départ de la page en keepalive', async () => {
    const { etat, routes } = partieJournal('Borne');
    const api = connecter(makeApi(routes), 'Léa');
    const journal = api.tempsReel.journal;
    const arreter = journal.suivrePartie({ groupe: 'Borne', interactif: 'i-1', visiteurToken: () => 'nvv2.Léa' });
    let gardes = 0;
    for (let i = 0; i < 230; i++) if (journal.noter('essai.n', { i })) gardes++;
    assert.equal(gardes, 200, 'au plus 200 en attente');
    await journal.envoyer({ depart: true });
    assert.equal(etat.journal[0].keepalive, true, 'requête qui survit à la page');
    assert.equal(etat.journal[0].search, '?interactif=i-1');
    for (let i = 0; i < 4; i++) await journal.envoyer();
    const lots = etat.journal.map((c) => c.body.evenements.length);
    assert.deepEqual(lots, [50, 50, 50, 50, 1], 'lots de 50 au plus');
    assert.deepEqual(etat.journal.at(-1).body.evenements[0].donnees, { nombre: 30 }, 'événements perdus comptés');
    arreter();
});

test('journal (#425) : envoi refusé abandonné sans gêner le jeu ni api.onError ; désactivable', async () => {
    const { routes } = partieJournal('Refus');
    routes['POST /api/session/Refus/journal'] = { status: 429, body: { error: 'Trop', code: 'TROP_DE_REQUETES' } };
    const api = connecter(makeApi(routes), 'Léa');
    const signalees = [];
    api.onError((e) => signalees.push(e.code));
    const arreter = api.tempsReel.journal.suivrePartie({ groupe: 'Refus', visiteurToken: () => 'nvv2.Léa' });
    api.tempsReel.journal.noter('essai');
    await api.tempsReel.journal.envoyer();
    assert.deepEqual(signalees, []);
    assert.equal(api.tempsReel.journal.tampon.length, 0, 'lot abandonné, pas renvoyé en boucle');
    arreter();

    const sans = connecter(makeApi(partieJournal('Sans').routes, { journalTempsReel: false }), 'Léa');
    const partie = sans.multijoueur.partie({ objectif: 3 });
    await partie.rejoindre('Sans', 'Léa');
    await flush(); await flush();
    assert.equal(sans.tempsReel.journal.noter('essai'), false);
    assert.ok(global.fetch.calls.every((c) => !('X-Navinum-Connexion' in c.headers)), 'ni en-tête');
    assert.ok(FakeHub.instances.every((c) => !c.topics.some((t) => t.startsWith('/navinum/connexions/'))), 'ni topic marqueur');
    await partie.quitter();
    assert.ok(!global.fetch.calls.some((c) => c.path.endsWith('/journal')), 'rien envoyé');
});

test('journal (#425) : jeton renouvelé ou refusé noté par le lecteur du hub', async () => {
    const api = makeApi({});
    const notes = [];
    api.tempsReel.journal.noter = (evenement, donnees) => { notes.push([evenement, donnees]); return true; };
    FakeHub.statuts = [401, 401];
    const stop = api.tempsReel.suivre(ABONNEMENT, { renouveler: async () => ({ jeton: 'jwt-2' }) });
    await attendre(20);
    assert.deepEqual(notes.map(([e]) => e), ['jeton.renouvele', 'jeton.refuse']);
    assert.deepEqual(notes[1][1], { statut: 401 });
    stop();
});

// --- Fausses alertes (#628) ----------------------------------------------------------------------

/** Codes en attente d'envoi dans `api.incidents`. */
const codesIncidents = (api) => [...api.incidents.groupes.values()].map((i) => i.code);

test('incidents (#628) : relancer une partie finie ne remonte rien ; une partie perdue en plein jeu, si', async () => {
    const { etat, routes } = serveurPartie('Relance');
    const perdue = { status: 404, body: { error: 'Session non trouvée', code: 'SESSION_INTROUVABLE' } };
    const api = connecter(makeApi(routes), 'Léa');
    const partie = api.multijoueur.partie({ objectif: 1 });
    await partie.rejoindre('Relance', 'Léa');   // personne n'y joue : 404, puis création
    assert.deepEqual(codesIncidents(api), []);
    await partie.demarrer('a');
    await partie.marquerPoint();
    await flush();
    assert.equal(partie.etat().etape, 'terminee');

    // La partie finie a disparu du serveur : départ refusé, puis nouvelle partie du même groupe
    etat.session = null;
    const depart = routes['POST /api/session/Relance/leave'];
    routes['POST /api/session/Relance/leave'] = perdue;
    await partie.rejoindre('Relance', 'Léa');
    assert.equal(partie.etat().etape, 'lobby');
    assert.deepEqual(codesIncidents(api), [], 'rien d’anormal');

    // La même réponse en plein jeu est une panne
    await partie.demarrer('a');
    routes['POST /api/session/Relance/verifier'] = perdue;
    await assert.rejects(() => partie.verifier('x'), (e) => NavinumAPI.erreurs.est(e, 'SESSION_INTROUVABLE'));
    assert.deepEqual(codesIncidents(api), ['SESSION_INTROUVABLE']);
    routes['POST /api/session/Relance/leave'] = depart;
    await partie.quitter();
});

test('incidents (#628) : reprendre une partie finie entre-temps ne remonte rien', async () => {
    const { routes, code } = serveurRetour();
    routes[`POST /api/session/code/${code}/join`] = { status: 404, body: { error: 'Cette partie est terminée.', code: 'SESSION_INTROUVABLE' } };
    const stockage = memoryStorage();
    stockage.setItem('navinum.partie', JSON.stringify({ code, nom: 'Léa', interactif: 'i-7', visiteur: 'v-Léa', delai: 90, vu: Date.now() }));
    const api = connecter(makeApi(routes, { storage: stockage }), 'Léa');
    assert.equal(await api.multijoueur.partie({ interactif: 'i-7' }).reprendre(), null);
    assert.equal(fetch.calls.length, 1, 'reprise tentée');
    assert.deepEqual(codesIncidents(api), []);
    // Un code inconnu, lui, remonte toujours
    await assert.rejects(() => api.multijoueur.partie({ interactif: 'i-7' }).rejoindreParCode(code, 'Léa'));
    assert.deepEqual(codesIncidents(api), ['SESSION_INTROUVABLE']);
});

// --- Retour de la page : relecture et flux relancé (#428) ---------------------------------------

/** Page simulée : `window` (pageshow, online) et `document` (visibilitychange), déclenchables par le test. */
function pageSimulee() {
    const fenetre = fenetreSimulee();
    const doc = fenetreSimulee();
    doc.visibilityState = 'visible';
    global.window = fenetre;
    global.document = doc;
    return {
        fenetre,
        cacher: () => { doc.visibilityState = 'hidden'; doc.declencher('visibilitychange'); },
        montrer: () => { doc.visibilityState = 'visible'; doc.declencher('visibilitychange'); },
        nettoyer: () => { delete global.window; delete global.document; },
    };
}

/** Partie de Léa sur le serveur simulé, page simulée, délai de vérification du flux réduit pour le test. */
async function partieEnVeille(groupe) {
    const { etat, routes, topic } = partieJournal(groupe);
    const page = pageSimulee();
    const api = connecter(makeApi(routes), 'Léa');
    const partie = api.multijoueur.partie({ objectif: 3 });
    const delai = partie.constructor.VERIFICATION_RETOUR;
    partie.constructor.VERIFICATION_RETOUR = 60;
    const nettoyer = () => { partie.constructor.VERIFICATION_RETOUR = delai; page.nettoyer(); };
    return { etat, routes, topic, page, api, partie, nettoyer };
}

test('retour de la page (#428) : annonce de l’état partagé manquée pendant la veille, relue au retour ; flux muet relancé avec Last-Event-ID', async () => {
    const { etat, topic, page, api, partie, nettoyer } = await partieEnVeille('Veille');
    try {
        const annonces = [];
        partie.onEtatPartage((e) => { if (e.etat) annonces.push(e.etat); });
        await partie.rejoindre('Veille', 'Léa');
        await flush(); await flush();
        const es = FakeHub.ouvertes(topic)[0];
        es.emit(env('partie.etat-partage', { etat: { manche: 2 }, version: 1, joueur: 'Tom' }), 'urn:uuid:avant-veille');
        await flush();
        assert.deepEqual(annonces, [{ manche: 2 }]);

        // Veille : la manche 3 est annoncée, mais le flux est muet (rien ne passe, aucune erreur)
        page.cacher();
        etat.partage = { etat: { manche: 3 }, version: 2 };
        await flush();
        assert.deepEqual(annonces, [{ manche: 2 }], 'annonce manquée');

        page.montrer();
        page.fenetre.declencher('pageshow', { persisted: true });   // souvent en même temps : une seule relecture
        await flush(); await flush();
        assert.deepEqual(annonces, [{ manche: 2 }, { manche: 3 }], 'annonce relue au retour');
        const relectures = () => global.fetch.calls.filter((c) => c.method === 'GET' && c.path === '/api/session/Veille/etat').length;
        assert.equal(relectures(), 2, 'à la connexion, puis une seule fois au retour');

        // Rien reçu depuis le retour : le flux est relancé, avec le dernier identifiant reçu
        await attendre(100);
        await flush(); await flush();
        assert.equal(es.closed, true, 'connexion muette fermée');
        const nouvelle = FakeHub.ouvertes(topic);
        assert.equal(nouvelle.length, 1, 'une seule connexion ouverte');
        assert.equal(nouvelle[0].headers['Last-Event-ID'], 'urn:uuid:avant-veille');

        await api.tempsReel.journal.envoyer();
        const evenements = etat.journal.flatMap((c) => c.body.evenements);
        const relus = evenements.filter((e) => e.evenement === 'etat-partage.relu').map((e) => e.donnees.cause);
        assert.deepEqual(relus.slice(0, 2), ['connexion', 'retour'], 'cause de chaque relecture');
        assert.deepEqual(evenements.find((e) => e.evenement === 'connexion.relancee').donnees, { cause: 'retour' });
        assert.deepEqual(evenements.find((e) => e.evenement === 'connexion.coupee').donnees.relance, true);
        assert.ok(!evenements.some((e) => e.evenement === 'connexion.erreur'), 'relance sans erreur');
        await partie.quitter();
        assert.deepEqual([page.fenetre.nombre('pageshow'), page.fenetre.nombre('online'), global.document.nombre('visibilitychange')], [1, 0, 0],
            'écouteurs retirés en quittant (reste celui des incidents, gardé toute la page, #628)');
    } finally {
        nettoyer();
    }
});

// --- Dernier lot du journal et départ du joueur (#637) -------------------------------------------

/**
 * Partie de Léa finie, dont le départ supprime la partie : un lot du journal traité après lui reçoit 404. `delai` : temps
 * mis par un lot pour arriver au serveur (ms). `serveur` : ce qu'il a traité, dans l'ordre.
 */
async function partieFinie(groupe) {
    const contexte = await partieEnVeille(groupe);
    const { etat, routes, api, partie } = contexte;
    const reglage = { delai: 0 };
    const serveur = [];
    const refus = { status: 404, body: { error: 'Session non trouvée', code: 'SESSION_INTROUVABLE' } };
    let supprimee = false;
    routes[`POST /api/session/${groupe}/journal`] = async (call) => {
        if (reglage.delai) await attendre(reglage.delai);
        serveur.push(supprimee ? 'journal refusé' : `journal ${call.body.evenements.map((e) => e.evenement).at(-1)}`);
        return supprimee ? refus : { status: 202, body: { recus: call.body.evenements.length } };
    };
    routes[`POST /api/session/${groupe}/leave`] = () => { supprimee = true; etat.session = null; serveur.push('départ'); return { status: 200, body: { status: 'ok', session: null } }; };
    await partie.rejoindre(groupe, 'Léa');
    await partie.demarrer('a');
    await partie.terminer();
    await flush(); await flush();
    await api.tempsReel.journal.envoyer();
    serveur.length = 0;
    const appels = (fin) => global.fetch.calls.filter((c) => c.path === `/api/session/${groupe}/${fin}`);
    return { ...contexte, reglage, serveur, appels };
}

test('départ (#637) : le dernier lot du journal, retardé, est traité avant le départ ; l’écran, lui, n’attend pas', async () => {
    const { partie, api, reglage, serveur, nettoyer } = await partieFinie('Ordre637');
    try {
        reglage.delai = 60;
        // Un lot précédent attend encore sa réponse : le dernier part quand même, et les deux sont attendus
        api.tempsReel.journal.noter('manche.fin');
        api.tempsReel.journal.envoyer();
        const depart = partie.quitter();
        assert.equal(partie.etat().etape, 'hors', 'sortie immédiate pour le joueur');
        await depart;
        assert.deepEqual(serveur, ['journal manche.fin', 'journal partie.sortie', 'départ']);
    } finally {
        nettoyer();
    }
});

test('départ (#637) : réseau lent, le lot est abandonné après une attente courte, sans nouvel essai ni incident', async () => {
    const { partie, api, reglage, appels, nettoyer } = await partieFinie('Lent637');
    try {
        const journal = api.tempsReel.journal;
        assert.equal(journal.delaiDepart, 1000, 'attente par défaut');
        journal.delaiDepart = 40;
        reglage.delai = 5000;
        const signalees = [];
        api.onError((e) => signalees.push(e.code));
        const avant = appels('journal').length;
        const debut = Date.now();
        await partie.quitter();
        assert.ok(Date.now() - debut < 1000, 'le joueur ne reste pas bloqué');
        assert.equal(appels('leave').length, 1);
        assert.equal(journal.lots.size, 0, 'requête abandonnée : aucune réponse 404 à venir');
        await attendre(50);
        assert.equal(appels('journal').length, avant + 1, 'pas de nouvel essai');
        assert.deepEqual([signalees, codesIncidents(api)], [[], []]);
    } finally {
        nettoyer();
    }
});

test('départ (#637) : page fermée pendant l’attente du lot, le départ part tout de suite et survit à la page', async () => {
    const { partie, api, page, reglage, appels, nettoyer } = await partieFinie('Ferme637');
    try {
        reglage.delai = 5000;
        const depart = partie.quitter();
        await flush();
        assert.equal(appels('leave').length, 0, 'attend le lot');
        page.fenetre.declencher('pagehide');
        await flush();
        assert.deepEqual(appels('leave').map((c) => c.keepalive), [true]);
        await depart;
        assert.equal(api.tempsReel.journal.lots.size, 0, 'lot abandonné');
    } finally {
        nettoyer();
    }
});

test('départ (#637) : page fermée en partie, le dernier lot précède le départ et rien ne le suit ; page restaurée, le journal reprend', async () => {
    const { partie, api, page, serveur, routes, nettoyer } = await partieFinie('Page637');
    try {
        page.fenetre.declencher('pagehide', { persisted: true });
        page.cacher();   // le navigateur la dit cachée juste après
        await flush();
        assert.deepEqual(serveur, ['journal page.quittee', 'départ']);

        routes['POST /api/session/Page637/journal'] = (call) => { serveur.push(call.body.evenements.map((e) => e.evenement)); return { status: 202, body: {} }; };
        page.fenetre.declencher('pageshow', { persisted: true });
        await api.tempsReel.journal.envoyer();
        assert.deepEqual(serveur.at(-1).slice(0, 2), ['page.cachee', 'page.restauree']);
        await partie.quitter();
    } finally {
        nettoyer();
    }
});

test('départ (#637) : partie déjà fermée par le serveur, le journal s’arrête au premier refus et la sortie n’envoie rien', async () => {
    const { partie, api, appels, serveur, routes, nettoyer } = await partieFinie('Close637');
    try {
        const journal = api.tempsReel.journal;
        fermerPartie(routes, 'Close637');
        routes['POST /api/session/Close637/journal'] = { status: 404, body: { error: 'Session non trouvée', code: 'SESSION_INTROUVABLE' } };
        const avant = appels('journal').length;
        journal.noter('essai');
        await journal.envoyer();
        assert.equal(journal.noter('essai'), false, 'plus rien à noter pour elle');
        await partie.quitter();
        assert.equal(appels('journal').length, avant + 1, 'un seul refus');
    } finally {
        nettoyer();
    }
});

test('départ (#637) : fermeture constatée en pleine partie par une autre lecture, le reste du journal n’est pas envoyé', async () => {
    const { routes, partie, api, nettoyer } = await partieEnVeille('Autre637');
    try {
        await partie.rejoindre('Autre637', 'Léa');
        await partie.demarrer('a');
        await flush(); await flush();
        assert.ok(api.tempsReel.journal.tampon.length > 0, 'des événements attendent');
        fermerPartie(routes, 'Autre637');
        await assert.rejects(partie.etatPartage.lire());
        await attendre(10);
        assert.equal(partie.etat().fermee, true);
        assert.ok(!global.fetch.calls.some((c) => c.path.endsWith('/journal')));
    } finally {
        nettoyer();
    }
});

test('départ (#637) : changement de joueur ou retour dans le même groupe pendant l’attente', async () => {
    const { partie, api, reglage, appels, nettoyer } = await partieFinie('Retour637');
    try {
        reglage.delai = 60;
        partie.quitter();   // sans attendre, comme le font certains jeux
        connecter(api, 'Tom');
        await partie.rejoindre('Retour637', 'Tom');
        const ordre = global.fetch.calls.filter((c) => /\/(leave|join)$/.test(c.path)).map((c) => [c.path.split('/').at(-1), c.headers.Authorization]);
        assert.deepEqual(ordre.slice(-2), [['leave', 'Bearer nvv2.Léa'], ['join', 'Bearer nvv2.Tom']], 'départ de Léa, puis entrée de Tom');
        assert.equal(partie.etat().etape, 'lobby');
        await partie.quitter();
        assert.equal(appels('leave').length, 2);
    } finally {
        nettoyer();
    }
});

/** Le serveur a fermé la partie (#609) : tout appel répond 404 `SESSION_INTROUVABLE`. */
function fermerPartie(routes, groupe) {
    const absente = () => ({ status: 404, body: { error: 'Session non trouvée', code: 'SESSION_INTROUVABLE' } });
    for (const cle of Object.keys(routes)) if (cle.includes(`/api/session/${groupe}`) && !cle.endsWith('/journal')) routes[cle] = absente;
}

test('partie fermée (#609) : au retour de veille, sortie propre et message des écrans communs ; rien à reprendre', async () => {
    const { routes, topic, page, api, partie, nettoyer } = await partieEnVeille('Fermee');
    try {
        const entree = api.multijoueur.entree(partie);
        await partie.creer('Léa', { prive: false, nomGroupe: 'Fermee' });
        await partie.demarrer('niveau-1');
        await flush(); await flush();
        const etapes = [];
        partie.onChange((e, avant) => { if (e.etape !== avant.etape) etapes.push([e.etape, e.fermee]); });

        page.cacher();
        fermerPartie(routes, 'Fermee');
        page.montrer();
        await attendre(20);
        assert.deepEqual(etapes, [['hors', true]], 'une seule sortie, même si plusieurs lectures échouent');
        assert.deepEqual([partie.etat().groupe, partie.etat().exclu], [null, false]);
        assert.equal(FakeHub.ouvertes(topic).length, 0, 'plus abonné');
        assert.equal(partie.reprise.lire(), null, 'rien à reprendre');
        assert.ok(!global.fetch.calls.some((c) => c.path.endsWith('/leave')), 'aucun départ envoyé à une partie disparue');
        assert.equal(entree.modele().ecran, 'choix');
        assert.match(entree.modele().erreur, /s'est arrêtée pendant ton absence/);
        assert.match(api.multijoueur.entree(partie).modele().erreur, /pendant ton absence/, 'écrans créés après la fermeture');

        // Une nouvelle partie repart sans la marque
        Object.assign(routes, serveurPartie('Suite').routes);
        await partie.creer('Léa', { prive: false, nomGroupe: 'Suite' });
        assert.equal(partie.etat().fermee, false);
        assert.equal(entree.modele().erreur, null);
        entree.detruire();
        await partie.quitter();
    } finally {
        nettoyer();
    }
});

test('partie fermée (#609) : constatée aussi par une action, l’appelant reçoit son erreur ; pas par une panne ni après la fin', async () => {
    const { routes, partie, nettoyer } = await partieEnVeille('Action');
    try {
        await partie.rejoindre('Action', 'Léa');
        await partie.demarrer('niveau-1');
        await flush(); await flush();
        const lire = routes['GET /api/session/Action/etat'];
        for (const reponse of [{ status: 404, body: {} }, { status: 403, body: { error: 'Refusé', code: 'NON_AUTORISE' } }]) {
            routes['GET /api/session/Action/etat'] = () => reponse;
            await assert.rejects(partie.etatPartage.lire());
            await attendre(10);
            assert.equal(partie.etat().etape, 'en_cours', 'ni page absente (déploiement), ni action refusée');
        }
        routes['GET /api/session/Action/etat'] = lire;
        await partie.terminer();
        fermerPartie(routes, 'Action');
        await assert.rejects(partie.etatPartage.lire());
        await attendre(10);
        assert.equal(partie.etat().etape, 'terminee', 'l’écran de fin reste');
        await partie.quitter();

        Object.assign(routes, serveurPartie('Action').routes);
        await partie.rejoindre('Action', 'Léa');
        await partie.demarrer('niveau-1');
        await flush();
        fermerPartie(routes, 'Action');
        await assert.rejects(partie.etatPartage.lire(), (e) => NavinumAPI.erreurs.est(e, 'SESSION_INTROUVABLE'));
        await attendre(10);
        assert.deepEqual([partie.etat().etape, partie.etat().fermee], ['hors', true]);
    } finally {
        nettoyer();
    }
});

test('partie fermée (#609) : salle d’attente disparue, « Lancer la partie » ramène au choix avec le message', async () => {
    const { routes, api, partie, nettoyer } = await partieEnVeille('Salle609');
    try {
        const entree = api.multijoueur.entree(partie);
        await partie.creer('Léa', { prive: false, nomGroupe: 'Salle609' });
        await flush();
        fermerPartie(routes, 'Salle609');
        await entree.lancer();
        await attendre(10);
        assert.deepEqual([partie.etat().etape, entree.modele().ecran], ['hors', 'choix']);
        assert.match(entree.modele().erreur, /pendant ton absence/);
        entree.detruire();
    } finally {
        nettoyer();
    }
});

test('retour de la page (#428) : passage au jeu manqué hors ligne, relu quand le réseau revient ; flux vivant gardé', async () => {
    const { etat, topic, page, partie, nettoyer } = await partieEnVeille('Reseau');
    try {
        await partie.rejoindre('Reseau', 'Léa');
        await flush(); await flush();
        assert.equal(partie.etat().etape, 'lobby');
        const es = FakeHub.ouvertes(topic)[0];

        // L'hôte lance la partie pendant que le téléphone est hors ligne : la publication est perdue
        Object.assign(etat.session, { status: 'playing', variante: null, debut: 1_700_000_000_000 });
        page.fenetre.declencher('online');
        await flush(); await flush();
        assert.equal(partie.etat().etape, 'en_cours', 'départ relu au retour du réseau');

        // Le flux reçoit quelque chose après le retour (maintien du hub) : il vit, pas de relance
        es.ecrire(': maintien\n\n');
        await attendre(100);
        assert.equal(es.closed, false, 'connexion gardée');
        assert.equal(FakeHub.ouvertes(topic).length, 1);
        await partie.quitter();
    } finally {
        nettoyer();
    }
});

/** Partie à épreuve partagée de trois éléments, à deux : états numérotés par le serveur, réponses retenues à volonté (#624). */
async function epreuveADeux(groupe) {
    const { etat, routes, topic } = partieJournal(groupe);
    let revision = 1_000;
    const copie = () => JSON.parse(JSON.stringify(etat.session));
    const enregistrer = () => { etat.session.revision = ++revision; };
    const publier = () => FakeHub.ouvertes(topic).forEach((es) => es.emit(env('partie.etat', { session: copie() })));
    const retenues = {};
    /** La réponse (état du serveur à cet instant) attend `retenues[nom].partir()` si le joueur est sur un réseau lent. */
    const repondre = (nom, body) => {
        const reponse = { status: 200, body: { ...body, session: copie() } };
        if (!retenues[nom]) return reponse;
        return new Promise((r) => { retenues[nom].partir = () => r(reponse); });
    };
    routes[`POST /api/session/${groupe}/start`] = (call) => {
        Object.assign(etat.session, { status: 'playing', variante: null, debut: 1_700_000_000_000,
            epreuve: { cle: '/zones', total: 3, mode: 'course', partage: true, essais: null, echeance: null, resolus: {}, fin: null, resultat: null, gagnant: null } });
        enregistrer(); publier();
        return repondre(qui(call), { status: 'ok' });
    };
    routes[`POST /api/session/${groupe}/verifier`] = (call) => {
        const index = call.body.reponse;
        const e = etat.session.epreuve;
        etat.session.players.find((j) => j.name === qui(call)).score++;
        e.resolus[index] = { joueur: qui(call), a: Object.keys(e.resolus).length + 1, revele: {} };
        if (Object.keys(e.resolus).length === e.total) {
            Object.assign(e, { fin: 1_700_000_009_000, resultat: 'termine', gagnant: 'Alice' });
            etat.session.status = 'finished';
        }
        enregistrer(); publier();
        return repondre(qui(call), { juste: true, deja: false, index, revele: {}, debloques: [] });
    };
    const apis = [connecter(makeApi(routes), 'Alice'), connecter(new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null }), 'Bob')];
    const [alice, bob] = apis.map((api) => api.multijoueur.partie());
    await alice.rejoindre(groupe, 'Alice');
    await bob.rejoindre(groupe, 'Bob');
    await flush(); await flush();
    return { etat, alice, bob, retenues, copie, topic };
}

test('réseau lent (#624) : la réponse à une action, revenue après un état plus récent reçu par le flux, ne l’efface pas', async () => {
    const { alice, bob, retenues } = await epreuveADeux('Retard');
    await alice.demarrer(null, { epreuve: '/zones' });
    await alice.verifier(0);
    await flush();
    const vues = [];
    bob.onChange((e) => vues.push(e.epreuve ? e.epreuve.resolus.length : 0));

    // Bob trouve ; pendant que la réponse traîne sur le réseau, Alice trouve le dernier élément : la partie est finie
    retenues.Bob = {};
    const reponse = bob.verifier(1);
    await flush();
    await alice.verifier(2);
    await flush();
    assert.equal(bob.etat().etape, 'terminee', 'fin apprise par le flux');
    assert.equal(bob.etat().epreuve.resolus.length, 3);

    retenues.Bob.partir();
    const verdict = await reponse;
    await flush();
    assert.deepEqual([verdict.juste, verdict.index], [true, 1], 'Bob apprend toujours le verdict de son action');
    const resume = (e) => ({ etape: e.etape, scores: e.joueurs.map((j) => [j.nom, j.score]), resolus: e.epreuve.resolus.map((t) => t.index), resultat: e.epreuve.resultat, gagnant: e.gagnant });
    assert.deepEqual(resume(bob.etat()), resume(alice.etat()), 'même fin chez les deux joueurs');
    assert.deepEqual(resume(bob.etat()).scores, [['Alice', 2], ['Bob', 1]]);
    assert.deepEqual(vues, [...vues].sort((a, b) => a - b), 'le compteur ne recule jamais');
    await alice.quitter(); await bob.quitter();
});

test('états numérotés (#624) : départ en retard, relecture plus récente, événement rejoué, puis nouveau groupe', async () => {
    const { etat, alice, bob, retenues, copie, topic } = await epreuveADeux('Ordre');
    // La réponse au départ de l'hôte revient après la première trouvaille de l'autre
    retenues.Alice = {};
    const depart = alice.demarrer(null, { epreuve: '/zones' });
    await flush();
    const auDepart = copie();
    await bob.verifier(0);
    await flush();
    retenues.Alice.partir();
    await depart;
    await flush();
    assert.equal(alice.etat().epreuve.resolus.length, 1, 'le départ en retard n’efface pas la trouvaille');
    delete retenues.Alice;

    // Événement ancien rejoué par le hub après une reconnexion : ignoré
    FakeHub.ouvertes(topic).forEach((es) => es.emit(env('partie.etat', { session: auDepart })));
    await flush();
    assert.equal(alice.etat().epreuve.resolus.length, 1);

    // Une relecture plus récente que tout ce qui a été reçu s'applique, même si un état ancien arrive pendant qu'elle est en route
    etat.session.players.find((j) => j.name === 'Bob').erreurs = 4; // publication manquée
    etat.session.revision += 10;
    const relecture = alice.relecture('attente');
    FakeHub.ouvertes(topic).forEach((es) => es.emit(env('partie.etat', { session: auDepart })));
    await relecture;
    assert.equal(alice.etat().joueurs.find((j) => j.nom === 'Bob').erreurs, 4);

    // Autre partie ensuite : le numéro repart de celle-ci, même plus petit
    await alice.quitter(); await bob.quitter();
    etat.session = { id: 'Ordre', status: 'lobby', players: [], maxPlayers: 8, revision: 5 };
    await alice.rejoindre('Ordre', 'Alice');
    await flush(); await flush();
    etat.session.players.push({ name: 'Zoé', score: 0, isLeader: false });
    etat.session.revision = 6;
    FakeHub.ouvertes(topic).forEach((es) => es.emit(env('partie.etat', { session: copie() })));
    await flush();
    assert.deepEqual(alice.etat().joueurs.map((j) => j.nom), ['Alice', 'Zoé']);
    await alice.quitter();
});

test('réseau lent (#507) : la relecture de la connexion, revenue après un état plus récent reçu par le flux, ne l’écrase pas', async () => {
    const { etat, routes, topic } = partieJournal('Lente');
    const apiA = connecter(makeApi(routes), 'Alice');
    const apiB = connecter(new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null }), 'Bob');
    const alice = apiA.multijoueur.partie({ objectif: 5 });
    const bob = apiB.multijoueur.partie({ objectif: 5 });
    await alice.rejoindre('Lente', 'Alice');
    await bob.rejoindre('Lente', 'Bob');
    await alice.demarrer('niveau-1');
    await flush(); await flush();
    const scoreDeBob = () => alice.etat().joueurs.find((j) => j.nom === 'Bob').score;
    assert.equal(scoreDeBob(), 0);

    // La relecture d'Alice part (état du serveur à cet instant : Bob à 0) et sa réponse traîne sur le réseau
    const lectureLente = routes['GET /api/session/Lente'];
    let repondre = null;
    routes['GET /api/session/Lente'] = () => {
        const instantane = lectureLente();
        const copie = { ...instantane, body: JSON.parse(JSON.stringify(instantane.body)) };
        return new Promise((r) => { repondre = () => r(copie); });
    };
    const flux = FakeHub.instances.find((c) => !c.closed && c.headers.Authorization === 'Bearer jwt-Alice' && c.topics.includes(topic));
    flux.couper();
    await attendre(1100);
    await flush(); await flush();
    assert.ok(repondre, 'relecture partie à la reconnexion');

    // Pendant ce temps, Bob marque : le flux d'Alice le reçoit
    await bob.marquerPoint();
    await bob.marquerPoint();
    await flush();
    assert.equal(scoreDeBob(), 2);

    // La relecture périmée arrive enfin : ignorée, notée dans le journal
    repondre();
    await flush(); await flush();
    assert.equal(scoreDeBob(), 2, 'l’état plus récent reçu par le flux reste');

    // Une relecture sans état reçu entre-temps s'applique comme avant
    routes['GET /api/session/Lente'] = lectureLente;
    etat.session.players.find((j) => j.name === 'Bob').score = 3;   // publication manquée
    await alice.relecture('attente');
    assert.equal(scoreDeBob(), 3, 'relecture à jour appliquée');

    await apiA.tempsReel.journal.envoyer();
    const relus = etat.journal.filter((c) => c.headers['X-Navinum-Connexion'] === apiA.tempsReel.journal.connexion)
        .flatMap((c) => c.body.evenements).filter((e) => e.evenement === 'etat.relu').map((e) => e.donnees);
    assert.deepEqual(relus.slice(-2), [{ statut: 'playing', cause: 'connexion', perimee: true }, { statut: 'playing', cause: 'attente' }]);
    await alice.quitter();
    await bob.quitter();
});

test('temps réel (#428) : relancer() reconnecte tout de suite, même en attente de reconnexion ; derniereReception()', async () => {
    makeApi({});
    const api = new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null });
    const topic = '/navinum/parties/Relance';
    const stop = api.tempsReel.suivre({ hub: 'http://navinum.test/.well-known/mercure', jeton: 'jwt', topics: { partie: topic } }, {});
    assert.equal(stop.derniereReception(), null, 'rien reçu avant la connexion');
    await flush(); await flush();
    const premiere = FakeHub.ouvertes(topic)[0];
    const ouverte = stop.derniereReception();
    assert.ok(Number.isInteger(ouverte), 'connexion ouverte');
    await attendre(5);
    premiere.emit(env('partie.etat', {}), 'urn:uuid:r1');
    await flush();
    assert.ok(stop.derniereReception() > ouverte, 'données reçues datées');

    premiere.couper();   // reconnexion prévue dans 1 s
    await flush(); await flush();
    assert.equal(FakeHub.ouvertes(topic).length, 0);
    stop.relancer();
    await flush(); await flush();
    const seconde = FakeHub.ouvertes(topic);
    assert.equal(seconde.length, 1, 'reconnecté sans attendre');
    assert.equal(seconde[0].headers['Last-Event-ID'], 'urn:uuid:r1');
    await attendre(1100);
    assert.equal(FakeHub.instances.length, 2, 'la reconnexion prévue a été annulée');
    stop();
    stop.relancer();
    await flush();
    assert.equal(FakeHub.ouvertes(topic).length, 0, 'arrêté : relancer() ne rouvre rien');
});

// --- Arbitre en veille : retrait de la présence, reprise après relecture (#441) -----------------

/**
 * Alice (arbitre, première entrée) et Bob, chacun sur sa page simulée, partie lancée. Pas de présence lue : chaque
 * page compte tous les joueurs non partis, Alice est l'arbitre des deux côtés.
 */
async function arbitreEtSuivant(groupe) {
    const { etat, routes, topic } = partieJournal(groupe);
    const pageA = pageSimulee();
    const apiA = connecter(makeApi(routes), 'Alice');
    const alice = apiA.multijoueur.partie();
    alice.onEtatPartage(() => {});
    await alice.rejoindre(groupe, 'Alice');
    const pageB = pageSimulee();   // document de Bob : cacher Alice ne cache pas Bob
    const apiB = connecter(new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null }), 'Bob');
    const bob = apiB.multijoueur.partie();
    bob.onEtatPartage(() => {});
    await bob.rejoindre(groupe, 'Bob');
    await alice.demarrer('n1');
    await flush(); await flush();
    const hub = (qui) => FakeHub.ouvertes(topic).filter((c) => c.headers.Authorization === `Bearer jwt-${qui}`);
    const nettoyer = async () => {
        await alice.quitter(); await bob.quitter();
        pageA.nettoyer(); pageB.nettoyer();
    };
    return { etat, topic, pageA, apiA, alice, bob, hub, nettoyer };
}

test('arbitre en veille (#441) : la page cachée quitte la présence et cède l’arbitrage ; le suivant prend la main', async () => {
    const { etat, pageA, apiA, alice, bob, hub, nettoyer } = await arbitreEtSuivant('Veille441');
    try {
        assert.equal(alice.arbitre(), 'Alice');
        assert.equal(bob.arbitre(), 'Alice', 'le même sur les deux appareils');
        const [fluxAlice] = hub('Alice');
        fluxAlice.emit(env('partie.etat-partage', { etat: { manche: 1 }, version: 0, joueur: 'Alice' }), 'urn:uuid:avant');
        await flush();
        const vus = [];
        alice.onChange(() => vus.push(alice.arbitre()));

        // Téléphone d'Alice en veille : son flux se ferme tout de suite, elle ne se compte plus comme arbitre
        pageA.cacher();
        assert.equal(fluxAlice.closed, true, 'connexion au hub fermée : le hub la sort de la présence');
        assert.equal(alice.arbitre(), 'Bob');
        assert.deepEqual(vus, ['Bob'], 'onChange prévient le jeu');
        await attendre(1100);
        assert.equal(hub('Alice').length, 0, 'pas de reconnexion pendant la veille');
        pageA.fenetre.declencher('online');   // réseau retrouvé, écran toujours éteint : toujours en retrait
        await flush();
        assert.equal(hub('Alice').length, 0);

        // Le hub publie le départ d'Alice : Bob devient l'arbitre aussitôt
        const [fluxBob] = hub('Bob');
        fluxBob.emit({ type: 'Subscription', subscriber: 'b1', topic: fluxBob.topics[0], active: true, payload: { joueur: 'Bob' } });
        fluxBob.emit({ type: 'Subscription', subscriber: 'a1', topic: fluxBob.topics[0], active: false, payload: { joueur: 'Alice' } });
        await flush();
        assert.equal(bob.arbitre(), 'Bob', 'Bob reprend la tâche commune');

        // Retour d'Alice : flux rouvert avec Last-Event-ID, arbitrage rendu après la relecture seulement
        pageA.montrer();
        assert.equal(alice.arbitre(), 'Bob', 'pas encore relu');
        await flush(); await flush(); await flush();
        assert.equal(hub('Alice').length, 1, 'reconnectée');
        assert.equal(hub('Alice')[0].headers['Last-Event-ID'], 'urn:uuid:avant');
        assert.equal(alice.arbitre(), 'Alice');
        assert.equal(vus.at(-1), 'Alice');

        await apiA.tempsReel.journal.envoyer();
        const evenements = etat.journal.flatMap((c) => c.body.evenements);
        const retrait = evenements.find((e) => e.evenement === 'presence.retrait');
        assert.deepEqual(retrait.donnees, { cause: 'cachee' });
        assert.ok(evenements.find((e) => e.evenement === 'presence.reprise').donnees.duree >= 1000);
        assert.ok(evenements.some((e) => e.evenement === 'connexion.suspendue'));
        assert.ok(!evenements.some((e) => e.evenement === 'connexion.relancee'), 'flux neuf : pas de vérification de flux muet');
    } finally {
        await nettoyer();
    }
});

test('arbitre en veille (#441) : revenu, l’ancien arbitre ne refait pas l’annonce déjà faite par son remplaçant', async () => {
    const { etat, pageA, alice, bob, nettoyer } = await arbitreEtSuivant('Double441');
    try {
        // Tâche d'arbitre d'un jeu : annoncer la manche 2 quand la manche 1 est finie, à partir de l'état connu
        const annonces = [];
        const arbitrer = (partie) => {
            const p = partie.etatPartage.actuel();
            if (partie.arbitre() !== partie.etat().moi || !p || !p.etat || !p.etat.fin1 || p.etat.manche2) return;
            annonces.push(partie.etat().moi);
            partie.etatPartage.ecrire({ ...p.etat, manche2: partie.etat().moi }, p.version).catch(() => {});
        };
        alice.onChange(() => arbitrer(alice));
        await alice.etatPartage.ecrire({ fin1: true }, 0);
        await flush();

        // Alice se met en veille juste avant d'annoncer ; Bob, devenu arbitre, annonce à sa place
        pageA.cacher();
        bob.etatPartage.ecrire({ fin1: true, manche2: 'Bob' }, 1);
        await flush(); await flush();
        assert.equal(etat.partage.etat.manche2, 'Bob');

        // Retour d'Alice : son état connu est d'avant l'annonce, mais elle n'arbitre qu'après l'avoir relu
        pageA.montrer();
        arbitrer(alice);
        await flush(); await flush(); await flush();
        arbitrer(alice);
        assert.equal(alice.arbitre(), 'Alice');
        assert.deepEqual(annonces, [], 'aucune double annonce');
        assert.equal(etat.partage.version, 2);
        assert.equal(alice.etatPartage.actuel().etat.manche2, 'Bob');
    } finally {
        await nettoyer();
    }
});

test('arbitre en veille (#441) : pas de retrait hors partie ; délai réglable ; recaché avant la fin de la relecture', async () => {
    const { etat, routes, topic } = partieJournal('Delai441');
    const page = pageSimulee();
    const api = connecter(makeApi(routes), 'Léa');
    const partie = api.multijoueur.partie();
    const delai = partie.constructor.RETRAIT_CACHEE;
    try {
        await partie.rejoindre('Delai441', 'Léa');
        await flush(); await flush();
        // Salon : la page cachée reste connectée
        page.cacher();
        assert.equal(FakeHub.ouvertes(topic).length, 1, 'pas de retrait au salon');
        page.montrer();
        await partie.demarrer('n1');
        await flush(); await flush();

        // Délai réglé : un coup d'œil ailleurs plus court ne retire pas la page
        partie.constructor.RETRAIT_CACHEE = 40;
        page.cacher();
        await attendre(10);
        page.montrer();
        await attendre(60);
        assert.equal(FakeHub.ouvertes(topic).length, 1, 'retour avant le délai : toujours connectée');
        page.cacher();
        await attendre(60);
        assert.equal(FakeHub.ouvertes(topic).length, 0, 'délai passé : retirée');
        assert.equal(partie.arbitre(), null, 'seule joueuse, en retrait : personne d’autre ne peut arbitrer');

        // Revenue puis recachée avant la fin de la relecture : toujours en retrait, flux de nouveau fermé
        partie.constructor.RETRAIT_CACHEE = 0;
        let relire;
        const lecture = routes['GET /api/session/Delai441'];
        routes['GET /api/session/Delai441'] = () => new Promise((r) => { relire = () => r({ status: 200, body: { session: etat.session } }); });
        page.montrer();
        page.cacher();
        await flush(); await flush();
        assert.equal(FakeHub.ouvertes(topic).length, 0);
        relire();
        await flush(); await flush();
        assert.equal(partie.arbitre(), null, 'relecture d’avant le nouveau retrait : rien rendu');
        routes['GET /api/session/Delai441'] = lecture;
        page.montrer();
        await flush(); await flush(); await flush();
        assert.equal(partie.arbitre(), 'Léa');

        // Gel de la page (Chrome, `freeze`) : retrait aussi
        global.document.declencher('freeze');
        assert.equal(FakeHub.ouvertes(topic).length, 0);
        assert.equal(partie.arbitre(), null);
        await partie.quitter();
        assert.equal(global.document.nombre('freeze'), 0, 'écouteur retiré en quittant');
    } finally {
        partie.constructor.RETRAIT_CACHEE = delai;
        page.nettoyer();
    }
});

// --- Attente garantie : partie.attendre() (#428, partie 2) --------------------------------------

/** Partie de Léa sur le serveur simulé, intervalles de relecture des attentes réduits pour le test. */
function partieQuiAttend(groupe) {
    const { etat, routes, topic } = partieJournal(groupe);
    const api = connecter(makeApi(routes), 'Léa');
    const partie = api.multijoueur.partie({ objectif: 3 });
    const intervalles = partie.constructor.INTERVALLES_ATTENTE;
    partie.constructor.INTERVALLES_ATTENTE = [50, 100, 200];
    const nettoyer = () => { partie.constructor.INTERVALLES_ATTENTE = intervalles; };
    return { etat, topic, api, partie, nettoyer };
}

const lecturesDe = (chemin) => global.fetch.calls.filter((c) => c.method === 'GET' && c.path === chemin).length;

test('attente garantie (#428) : départ publié pendant que le flux est muet, rattrapé par la relecture ; journal', async () => {
    const { etat, api, partie, nettoyer } = partieQuiAttend('Muet');
    try {
        await partie.rejoindre('Muet', 'Léa');
        await flush(); await flush();
        const depart = partie.attendre((e) => e.etape === 'en_cours' && e.debut, { nom: 'depart' });
        // L'hôte lance la partie, mais la publication n'arrive jamais (flux muet, sans erreur ni veille)
        Object.assign(etat.session, { status: 'playing', variante: null, debut: 1_700_000_000_000 });
        await attendre(20);
        assert.equal(partie.etat().etape, 'lobby', 'publication manquée');
        assert.equal(await depart, 1_700_000_000_000, 'la promesse rend la valeur de la condition');
        assert.equal(partie.etat().etape, 'en_cours');

        const lectures = lecturesDe('/api/session/Muet');
        await attendre(150);
        assert.equal(lecturesDe('/api/session/Muet'), lectures, 'plus aucune relecture une fois l’attente finie');

        await api.tempsReel.journal.envoyer();
        const evenements = etat.journal.flatMap((c) => c.body.evenements);
        assert.deepEqual(evenements.find((e) => e.evenement === 'attente.debut').donnees, { nom: 'depart' });
        const fin = evenements.find((e) => e.evenement === 'attente.satisfaite').donnees;
        assert.equal(fin.nom, 'depart');
        assert.equal(fin.relectures, 1);
        assert.ok(fin.duree >= 40, 'durée notée');
        assert.ok(evenements.some((e) => e.evenement === 'etat.relu' && e.donnees.cause === 'attente'), 'relecture notée avec sa cause');
        await partie.quitter();
    } finally {
        nettoyer();
    }
});

test('attente garantie (#428) : annonce de l’état partagé manquée, relue à intervalle croissant ; aussi reçue par onEtatPartage', async () => {
    const { etat, topic, partie, nettoyer } = partieQuiAttend('Annonce');
    try {
        await partie.rejoindre('Annonce', 'Léa');
        await flush(); await flush();
        const recues = [];
        partie.onEtatPartage((e) => { if (e.etat) recues.push(e.etat); });
        const debut = Date.now();
        const manche = partie.attendre((e, partage) => partage && partage.manches && partage.manches[3], { nom: 'manche-3' });
        const lectures = () => lecturesDe('/api/session/Annonce/etat');
        const avant = lectures();
        await attendre(100);
        assert.equal(lectures(), avant + 1, 'première relecture après 50 ms');
        await attendre(150);
        assert.equal(lectures(), avant + 2, 'deuxième après 100 ms de plus');
        // L'hôte annonce la manche 3 ; la publication est perdue
        etat.partage = { etat: { manches: { 3: { depart: 42 } } }, version: 5 };
        assert.deepEqual(await manche, { depart: 42 });
        assert.ok(Date.now() - debut >= 340, 'troisième relecture 200 ms plus tard');
        assert.deepEqual(recues, [{ manches: { 3: { depart: 42 } } }], 'les écouteurs du jeu reçoivent aussi l’annonce relue');

        // Annonce reçue par le flux : l'attente finit tout de suite, sans relecture
        const nombre = lectures();
        const suivante = partie.attendre((e, partage) => partage && partage.manches && partage.manches[4]);
        FakeHub.ouvertes(topic)[0].emit(env('partie.etat-partage', { etat: { manches: { 3: {}, 4: { depart: 7 } } }, version: 6, joueur: 'Tom' }));
        assert.deepEqual(await suivante, { depart: 7 });
        assert.equal(lectures(), nombre);
        await partie.quitter();
    } finally {
        nettoyer();
    }
});

test('attente garantie (#428) : déjà connue, hors partie, délai dépassé, abandon du jeu, partie quittée, condition fautive', async () => {
    const { etat, api, partie, nettoyer } = partieQuiAttend('Abandons');
    try {
        assert.equal(await partie.attendre((e) => e.etape === 'en_cours'), null, 'hors partie : null tout de suite');
        assert.throws(() => partie.attendre('en_cours'), /condition obligatoire/);
        await partie.rejoindre('Abandons', 'Léa');
        await flush(); await flush();
        assert.equal(await partie.attendre((e) => e.etape === 'lobby' && 'salon'), 'salon', 'déjà remplie : tout de suite');
        const ecouteurs = partie.ecouteurs.length;

        const trop = partie.attendre(() => false, { delaiMax: 100, nom: 'trop-long' });
        assert.equal(await trop, null, 'délai dépassé');

        const controleur = new AbortController();
        const abandonnee = partie.attendre(() => false, { signal: controleur.signal });
        controleur.abort();
        assert.equal(await abandonnee, null, 'abandonnée par le jeu');
        assert.equal(await partie.attendre(() => false, { signal: controleur.signal }), null, 'signal déjà abandonné');

        const fautive = partie.attendre((e, partage) => partage !== null && partage.inexistant.cle);
        etat.partage = { etat: { autre: 1 }, version: 3 };
        await assert.rejects(fautive, TypeError, 'l’erreur de la condition est rendue au jeu');

        const quittee = partie.attendre(() => false, { nom: 'jamais' });
        await partie.quitter();
        assert.equal(await quittee, null, 'partie quittée');
        assert.equal(partie.ecouteurs.length, ecouteurs, 'écouteurs retirés');
        assert.equal(partie.ecouteursEtatPartage.length, 0);
        assert.equal(partie.attentes.size, 0);
        const lectures = () => global.fetch.calls.filter((c) => c.method === 'GET').length;
        const avant = lectures();
        await attendre(200);
        assert.equal(lectures(), avant, 'plus aucune relecture');

        await api.tempsReel.journal.envoyer();
        const fins = etat.journal.flatMap((c) => c.body.evenements).filter((e) => e.evenement === 'attente.abandonnee').map((e) => [e.donnees.nom, e.donnees.cause]);
        assert.deepEqual(fins, [['trop-long', 'delai'], [null, 'signal'], [null, 'erreur'], ['jamais', 'sortie']]);
    } finally {
        nettoyer();
    }
});

test('attente garantie (#428, partie 3) : la salle d’attente des écrans communs rattrape un départ manqué', async () => {
    const { etat, api, partie, nettoyer } = partieQuiAttend('Salle');
    try {
        await partie.rejoindre('Salle', 'Léa');
        await flush(); await flush();
        const entree = api.multijoueur.entree(partie, { jeu: 'Jeu test' });
        assert.equal(entree.modele().ecran, 'salle');
        const ecrans = [];
        entree.onChange((m) => ecrans.push(m.ecran));
        // L'hôte lance la partie ; la publication n'arrive jamais (flux muet, ni veille ni erreur)
        Object.assign(etat.session, { status: 'playing', variante: null, debut: 1_700_000_000_000 });
        await attendre(100);
        assert.equal(partie.etat().etape, 'en_cours', 'départ relu sans que le jeu attende lui-même');
        assert.equal(entree.modele().ecran, null, 'les écrans du jeu prennent la main');
        assert.ok(ecrans.includes(null));
        const lectures = lecturesDe('/api/session/Salle');
        await attendre(150);
        assert.equal(lecturesDe('/api/session/Salle'), lectures, 'plus de relecture une fois partie');
        await api.tempsReel.journal.envoyer();
        const evenements = etat.journal.flatMap((c) => c.body.evenements);
        assert.equal(evenements.find((e) => e.evenement === 'attente.satisfaite').donnees.nom, 'depart');
        entree.detruire();
        await partie.quitter();
    } finally {
        nettoyer();
    }
});

test('attente garantie (#428, partie 3) : écrans communs détruits ou partie quittée, plus de relecture du départ', async () => {
    const { api, partie, nettoyer } = partieQuiAttend('Quitte');
    try {
        await partie.rejoindre('Quitte', 'Léa');
        await flush(); await flush();
        const entree = api.multijoueur.entree(partie);
        const autre = api.multijoueur.entree(partie);
        entree.detruire();
        autre.detruire();
        const lectures = lecturesDe('/api/session/Quitte');
        await attendre(150);
        assert.equal(lecturesDe('/api/session/Quitte'), lectures, 'attente abandonnée avec les écrans');

        const encore = api.multijoueur.entree(partie);
        await partie.quitter();
        const apres = lecturesDe('/api/session/Quitte');
        await attendre(150);
        assert.equal(lecturesDe('/api/session/Quitte'), apres, 'partie quittée : attente abandonnée par la librairie');
        assert.equal(encore.modele().ecran, 'choix');
        encore.detruire();
    } finally {
        nettoyer();
    }
});

// --- Présence du portail (#400) ------------------------------------------------------------------

function serveurPresence() {
    return {
        'POST /api/portail/presence/abonnement': () => ({ status: 200, body: { mercure: { hub: 'http://navinum.test/.well-known/mercure', jeton: 'jwt-presence', expire: dans(60), topic: '/navinum/presence' } } }),
        'GET /api/portail/presence': { status: 200, body: { disponible: true, musee: 3, expositions: [], interactifs: { q1: 2 } } },
    };
}

test('présence (#400) : la page s’abonne avec son lieu et le joueur, reçoit les nombres, ne compte plus une fois arrêtée', async () => {
    const api = connecter(makeApi(serveurPresence()), 'lea');
    const recus = [];
    const stop = api.presence.suivre({ exposition: 'e1' }, (n) => recus.push(n));
    await flush(); await flush();
    const abonnement = global.fetch.calls.find((c) => c.path === '/api/portail/presence/abonnement');
    assert.deepEqual(abonnement.body, { exposition: 'e1', interactif: null });
    assert.equal(abonnement.headers.Authorization, 'Bearer nvv2.lea', 'le serveur signe l’identité du joueur dans le jeton');
    const [hub] = FakeHub.ouvertes('/navinum/presence');
    assert.equal(hub.headers.Authorization, 'Bearer jwt-presence');
    await flush(); await flush();
    assert.deepEqual(recus.at(-1), { disponible: true, musee: 3, expositions: {}, interactifs: { q1: 2 }, etapes: {}, parties: 0, partiesParEtape: {} }, 'relu à l’ouverture ; [] vide devient {}');
    hub.emit(env('presence.nombres', { disponible: true, musee: 5, expositions: { e1: 4 }, interactifs: {}, parties: 2 }));
    hub.emit(env('autre.chose', { musee: 99 }));
    await flush();
    assert.equal(recus.at(-1).musee, 5);
    assert.equal(recus.at(-1).parties, 2, 'parties ouvertes (#498)');
    assert.deepEqual(recus.at(-1).expositions, { e1: 4 });
    stop();
    assert.equal(FakeHub.ouvertes('/navinum/presence').length, 0);
});

test('présence (#400) : à la déconnexion, l’abonnement qui portait l’identité est refermé et rouvert sans elle', async () => {
    const api = connecter(makeApi({ ...serveurPresence(), 'POST /api/visiteur/deconnexion': { status: 204, body: null } }), 'lea');
    const stop = api.presence.suivre({ interactif: 'q1' });
    await flush(); await flush();
    const premiere = FakeHub.ouvertes('/navinum/presence')[0];
    await api.auth.deconnecter();
    await flush(); await flush();
    assert.equal(premiere.closed, true, 'l’ancien abonnement est fermé');
    const abonnements = global.fetch.calls.filter((c) => c.path === '/api/portail/presence/abonnement');
    assert.equal(abonnements.length, 2);
    assert.equal(abonnements[1].headers.Authorization, undefined, 'rouvert sans identité');
    assert.equal(FakeHub.ouvertes('/navinum/presence').length, 1);
    stop();
    assert.equal(FakeHub.ouvertes('/navinum/presence').length, 0);
});

test('présence (#537) : nombres relus au retour sur la page puis toutes les minutes tant qu’elle est visible ; rien onglet caché', async () => {
    const page = pageSimulee();
    const Presence = makeApi({}).presence.constructor;
    const [relecture, minimum] = [Presence.RELECTURE, Presence.RELECTURE_MIN];
    Presence.RELECTURE = 60;
    Presence.RELECTURE_MIN = 20;
    try {
        const routes = serveurPresence();
        let musee = 3;
        routes['GET /api/portail/presence'] = () => ({ status: 200, body: { disponible: true, musee, expositions: {}, interactifs: {} } });
        const api = makeApi(routes);
        const lectures = () => global.fetch.calls.filter((c) => c.method === 'GET' && c.path === '/api/portail/presence').length;
        const recus = [];
        const stop = api.presence.suivre({ exposition: 'e1' }, (n) => recus.push(n.musee));
        await flush(); await flush();
        assert.equal(lectures(), 1, 'lu à l’ouverture');

        // Visible : relu toutes les « minutes »
        musee = 4;
        await attendre(90);
        assert.ok(lectures() >= 2, 'relu pendant que la page est visible');
        assert.equal(recus.at(-1), 4);

        // Onglet caché : aucune lecture
        page.cacher();
        const cache = lectures();
        await attendre(150);
        assert.equal(lectures(), cache, 'aucun appel onglet caché');

        // Retour arrière (page gardée par le navigateur) : pageshow et visibilitychange ensemble, une seule relecture
        page.fenetre.declencher('pagehide');
        musee = 7;
        page.fenetre.declencher('pageshow', { persisted: true });
        page.montrer();
        await flush(); await flush();
        assert.equal(lectures(), cache + 1, 'relu une fois au retour');
        assert.equal(recus.at(-1), 7, 'compteur à jour sans rechargement');

        // Retour sur l'onglet (sans pageshow) : relu tout de suite
        page.cacher();
        await attendre(30);
        musee = 8;
        page.montrer();
        await flush(); await flush();
        assert.equal(lectures(), cache + 2);
        assert.equal(recus.at(-1), 8);

        stop();
        const fin = lectures();
        await attendre(150);
        assert.equal(lectures(), fin, 'plus rien une fois arrêté');
        assert.equal(global.document.nombre('visibilitychange'), 0, 'écouteur retiré');
    } finally {
        Presence.RELECTURE = relecture;
        Presence.RELECTURE_MIN = minimum;
        page.nettoyer();
    }
});

test('présence (#537) : sans callback (interactif), jamais de relecture des nombres', async () => {
    const page = pageSimulee();
    const Presence = makeApi({}).presence.constructor;
    const relecture = Presence.RELECTURE;
    Presence.RELECTURE = 30;
    try {
        const api = makeApi(serveurPresence());
        const stop = api.presence.suivre({ interactif: 'q1' });
        await flush(); await flush();
        const lectures = () => global.fetch.calls.filter((c) => c.method === 'GET' && c.path === '/api/portail/presence').length;
        const avant = lectures();
        page.cacher();
        page.montrer();
        await attendre(100);
        assert.equal(lectures(), avant);
        stop();
        assert.equal(global.document.nombre('visibilitychange'), 0, 'écouteur retiré');
    } finally {
        Presence.RELECTURE = relecture;
        page.nettoyer();
    }
});

/** Présence simulée avec des délais courts (#703) ; `routes` : celles du serveur. */
async function avecDelaisDePresence(delais, faire) {
    const page = pageSimulee();
    const Presence = makeApi({}).presence.constructor;
    const avant = Object.fromEntries(Object.keys(delais).map((cle) => [cle, Presence[cle]]));
    Object.assign(Presence, delais);
    try {
        await faire(page);
    } finally {
        Object.assign(Presence, avant);
        page.nettoyer();
    }
}

test('présence (#703) : un interactif caché ne compte plus après le délai, et compte de nouveau visible', () => avecDelaisDePresence({ RETRAIT_CACHE: 60 }, async (page) => {
    const api = connecter(makeApi({ ...serveurPresence(), 'POST /api/visiteur/deconnexion': { status: 204, body: null } }), 'lea');
    const ouvertes = () => FakeHub.ouvertes('/navinum/presence').length;
    const stop = api.presence.suivre({ interactif: 'q1', lancement: 'abc' });
    await flush(); await flush();
    assert.deepEqual(global.fetch.calls.find((c) => c.path === '/api/portail/presence/abonnement').body, { exposition: null, interactif: 'q1', lancement: 'abc' }, 'le serveur tire l’étape du lancement');

    page.cacher();
    await attendre(20);
    page.montrer();
    await attendre(80);
    assert.equal(ouvertes(), 1, 'caché peu de temps : compte toujours');

    page.cacher();
    await attendre(100);
    assert.equal(ouvertes(), 0, 'caché trop longtemps : ne compte plus');
    await api.auth.deconnecter();
    await flush(); await flush();
    assert.equal(ouvertes(), 0, 'déconnexion pendant ce temps : ne compte toujours pas');
    page.montrer();
    await flush(); await flush();
    assert.equal(ouvertes(), 1, 'de nouveau visible : compte');
    const dernier = global.fetch.calls.filter((c) => c.path === '/api/portail/presence/abonnement').at(-1);
    assert.equal(dernier.headers.Authorization, undefined, 'avec l’identité du moment');

    page.cacher();
    global.document.declencher('freeze');
    assert.equal(ouvertes(), 0, 'page gelée par le navigateur : tout de suite');
    page.montrer();
    await flush(); await flush();
    assert.equal(ouvertes(), 1);
    stop();
    assert.equal(ouvertes(), 0);
    page.cacher();
    page.montrer();
    await flush(); await flush();
    assert.equal(ouvertes(), 0, 'arrêté : plus rien');
    assert.equal(global.document.nombre('freeze'), 0);
}));

test('présence (#703) : interactif ouvert dans un onglet déjà caché, puis visible longtemps ; une page du portail cachée compte toujours', () => avecDelaisDePresence({ RETRAIT_CACHE: 40 }, async (page) => {
    page.cacher();
    const api = makeApi(serveurPresence());
    const ouvertes = () => FakeHub.ouvertes('/navinum/presence').length;
    let stop = api.presence.suivre({ interactif: 'q1' });
    await attendre(80);
    assert.equal(ouvertes(), 0, 'jamais vu : ne compte plus');
    page.montrer();
    await attendre(120);
    assert.equal(ouvertes(), 1, 'écran visible sans action (borne) : compte');
    stop();
    stop = api.presence.suivre({ exposition: 'e1' });
    await flush(); await flush();
    page.cacher();
    await attendre(80);
    assert.equal(ouvertes(), 1);
    stop();
}));

test('présence (#703) : joueurs des étapes lus pour ce visiteur, jamais pris dans les nombres publiés pour tous', () => avecDelaisDePresence({ ETALEMENT: 5 }, async (page) => {
    const routes = serveurPresence();
    let etapes = { m: 1 };
    routes['GET /api/portail/presence'] = () => ({ status: 200, body: { disponible: true, musee: 3, expositions: {}, interactifs: {}, etapes } });
    const api = connecter(makeApi(routes), 'lea');
    const lectures = () => global.fetch.calls.filter((c) => c.method === 'GET' && c.path === '/api/portail/presence');
    const recus = [];
    const stop = api.presence.suivre({ exposition: 'e1', lancements: () => ['a1', 'b2'] }, (n) => recus.push(n));
    await flush(); await flush(); await flush();
    assert.equal(lectures()[0].search, '?lancements=a1,b2');
    assert.equal(lectures()[0].headers.Authorization, 'Bearer nvv2.lea', 'le serveur sait qui ne pas compter');
    assert.deepEqual(recus.at(-1).etapes, { m: 1 });

    const publier = (n) => FakeHub.ouvertes('/navinum/presence')[0].emit(env('presence.nombres', { musee: 4, expositions: {}, interactifs: {}, ...n }));
    etapes = { m: 2 };
    publier({ etapes: { m: 3 } });
    await flush();
    assert.equal(recus.at(-1).musee, 4, 'le reste tout de suite');
    assert.deepEqual(recus.at(-1).etapes, { m: 1 }, 'pas le nombre publié, où il se compte');
    await attendre(40);
    assert.deepEqual(recus.at(-1).etapes, { m: 2 }, 'relu au serveur');
    const n = lectures().length;
    publier({ musee: 5, etapes: { m: 3 } });
    await attendre(40);
    assert.equal(lectures().length, n, 'étapes inchangées : pas de relecture');
    publier({ etapes: {} });
    await attendre(40);
    assert.deepEqual(recus.at(-1).etapes, {}, 'plus personne : su sans relire');
    assert.equal(lectures().length, n);
    page.cacher();
    publier({ etapes: { m: 1 } });
    await attendre(40);
    assert.equal(lectures().length, n, 'page cachée : relue à son retour');
    stop();
    assert.equal(api.presence.constructor.repere('0123456789abcdef0123'), '0123456789abcdef');
}));

test('présence (#400) : sans hub, les nombres seuls ; serveur injoignable, disponible: false', async () => {
    const api = makeApi({ 'POST /api/portail/presence/abonnement': { status: 503, body: { error: 'x', code: 'INDISPONIBLE' } }, 'GET /api/portail/presence': { status: 200, body: { disponible: true, musee: 1, expositions: {}, interactifs: {} } } });
    const recus = [];
    const stop = api.presence.suivre({}, (n) => recus.push(n));
    await attendre(20);
    assert.equal(recus.at(-1).musee, 1);
    stop();
    assert.deepEqual(await makeApi({}).presence.nombres(), { disponible: false, musee: 0, expositions: {}, interactifs: {}, etapes: {}, parties: 0, partiesParEtape: {} });
});

test('présence (#400) : la liste des visiteurs qui se montrent demande un joueur connecté', async () => {
    const routes = { 'GET /api/portail/presence/visibles': { status: 200, body: { disponible: true, total: 1, joueurs: [{ pseudo: 'Jade', enPartie: false }] } } };
    await assert.rejects(() => makeApi(routes).presence.visibles(), (e) => e.code === 'NON_IDENTIFIE');
    const api = connecter(makeApi(routes), 'lea');
    const r = await api.presence.visibles({ exposition: 'e1', recherche: 'ja' });
    assert.equal(r.joueurs[0].pseudo, 'Jade');
    const appel = global.fetch.calls.at(-1);
    assert.equal(appel.search, '?exposition=e1&q=ja');
    assert.equal(appel.headers.Authorization, 'Bearer nvv2.lea');
});

test('invitations nominatives (#426) : outils de surlignage et de temps restant', () => {
    const { surligner, tempsRestant, SEUIL_RECHERCHE } = NavinumAPI.Entree.outils;
    assert.equal(SEUIL_RECHERCHE, 20);
    assert.deepEqual(surligner('Léa Martin', 'mar'), { avant: 'Léa ', milieu: 'Mar', apres: 'tin' });
    assert.deepEqual(surligner('Maëlle', 'mae'), { avant: '', milieu: 'Maë', apres: 'lle' }, 'sans accent ni casse');
    assert.deepEqual(surligner('Amaury', 'ma'), { avant: 'Amaury', milieu: '', apres: '' }, 'début d’un mot seulement, comme le serveur');
    assert.deepEqual([tempsRestant(105000), tempsRestant(600000), tempsRestant(42001), tempsRestant(-5)], ['1 min 45', '10 min', '43 s', '0 s']);
});

/** Créateur connecté avec un compte, dans la salle de sa partie (serveur simulé). */
async function createurAvecCompte(routes, visibles) {
    const api = connecter(makeApi(routes), 'Léa');
    api.auth.joueurCourant.anonyme = false;
    api.configuration.manifest = { id: 'i-9', libelle: 'Jeu test' };
    routes['GET /api/portail/presence/visibles'] = (call) => ({ status: 200, body: visibles(new URLSearchParams(call.search)) });
    const partie = api.multijoueur.partie({ interactif: 'i-9' });
    const entree = api.multijoueur.entree(partie);
    await entree.creer();
    return { api, partie, entree };
}

test('invitations nominatives (#426) : le créateur coche des joueurs disponibles et les invite (écran 4)', async () => {
    const { etat, routes, id } = serveurInvitation();
    const joueurs = [
        { cle: 'c-jade', pseudo: 'Jade', enPartie: false },
        { cle: 'c-malo', pseudo: 'Malo', enPartie: false },
        { cle: 'c-sami', pseudo: 'Sami', enPartie: true },
        { cle: 'c-theo', pseudo: 'Théo', enPartie: false },
    ];
    let envoi = null;
    routes[`POST /api/session/${id}/inviter`] = (call) => {
        envoi = call;
        etat.session.invitations = call.body.cles.map((c) => ({ pseudo: joueurs.find((j) => j.cle === c).pseudo, expireDans: 600 }));
        return { status: 200, body: { session: etat.session, invites: call.body.cles.length, indisponibles: 0 } };
    };
    const { partie, entree } = await createurAvecCompte(routes, () => ({ disponible: true, total: joueurs.length, joueurs }));
    etat.session.players.push({ name: 'Malo', score: 0, isLeader: false });
    etat.session.maxPlayers = 4;
    partie.recevoir(JSON.parse(JSON.stringify(etat.session)));
    assert.equal(entree.modele().inviter, true, 'un compte peut inviter des joueurs présents');

    const ouverture = entree.ouvrirInviter();
    assert.deepEqual([entree.modele().ecran, entree.modele().chargement], ['inviter', true]);
    await ouverture;
    const lecture = fetch.calls.find((c) => c.path === '/api/portail/presence/visibles');
    assert.equal(new URLSearchParams(lecture.search).get('interactif'), 'i-9', 'joueurs présents sur cet interactif');
    let m = entree.modele();
    assert.equal(m.mode, 'liste');
    assert.match(m.intro, /^4 joueurs présents ont choisi de se montrer disponibles/);
    assert.deepEqual(m.joueurs.map((j) => [j.pseudo, j.etat, j.coche, j.inactif]), [
        ['Jade', 'Disponible', false, false],
        ['Malo', 'Déjà dans ta partie', true, true],
        ['Sami', 'Joue une autre partie', false, true],
        ['Théo', 'Disponible', false, false],
    ]);
    assert.deepEqual([m.libelle, m.peutInviter, m.compte], ['Choisis des joueurs', false, '0 sélectionné · 2 places libres']);

    entree.basculer('c-jade');
    entree.basculer('c-theo');
    m = entree.modele();
    assert.deepEqual([m.libelle, m.compte], ['Inviter 2 joueurs', '2 sélectionnés · 2 places libres (complet)']);
    entree.basculer('c-theo');
    assert.equal(entree.modele().libelle, 'Inviter 1 joueur');

    await entree.envoyerInvitations();
    assert.deepEqual(envoi.body.cles, ['c-jade']);
    assert.equal(envoi.headers.Authorization, 'Bearer nvv2.Léa');
    m = entree.modele();
    assert.deepEqual([m.ecran, m.message, m.placesLibres], ['salle', 'Invitation envoyée.', 1]);
    assert.deepEqual(m.joueurs.map((j) => [j.nom, j.etat]).slice(-1), [['Jade', 'Invité · attend sa réponse']]);
    assert.equal(m.aideLancer, '2 joueurs dans la partie · l’invitation de Jade sera annulée.'.replace('’', '\''));
    assert.deepEqual(partie.etat().invitations.map((i) => i.pseudo), ['Jade']);

    // Écran rouvert : Jade est déjà invitée
    await entree.ouvrirInviter();
    assert.deepEqual(entree.modele().joueurs[0].etat, 'Invité · attend sa réponse');
    entree.fermerInviter();
    assert.equal(entree.modele().ecran, 'salle');
    entree.detruire();
});

test('invitations nominatives (#426) : au-delà de 20 joueurs, recherche par pseudo avec suggestions (écran 5)', async () => {
    const { routes, id } = serveurInvitation();
    const tous = Array.from({ length: 46 }, (_, i) => ({ cle: `c-${i}`, pseudo: i < 3 ? ['Maëlle', 'Marius', 'Malo'][i] : `Joueur ${i}`, enPartie: false }));
    routes[`POST /api/session/${id}/inviter`] = (call) => ({ status: 200, body: { invites: 1, indisponibles: call.body.cles.length - 1 } });
    const { entree } = await createurAvecCompte(routes, (q) => {
        const r = (q.get('q') || '').toLowerCase();
        const trouves = tous.filter((j) => !r || j.pseudo.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').startsWith(r));
        return { disponible: true, total: trouves.length, joueurs: trouves };
    });
    await entree.ouvrirInviter();
    let m = entree.modele();
    assert.deepEqual([m.mode, m.intro, m.suggestions, m.choisis], ['recherche', '46 joueurs disponibles : cherche-les par leur pseudo.', [], []]);

    entree.chercher('ma');
    entree.chercher('mar');
    await attendre(350);
    const recherches = fetch.calls.filter((c) => c.path === '/api/portail/presence/visibles' && c.search.includes('q='));
    assert.equal(recherches.length, 1, 'une seule recherche, après la frappe');
    m = entree.modele();
    assert.deepEqual(m.suggestions.map((s) => [s.avant, s.milieu, s.apres]), [['', 'Mar', 'ius']]);

    entree.choisir('c-1');
    m = entree.modele();
    assert.deepEqual([m.texte, m.choisis.map((c) => c.pseudo), m.libelle], ['', ['Marius'], 'Inviter 1 joueur']);
    entree.chercher('zz');
    await attendre(350);
    assert.equal(entree.modele().aucune, true, 'aucun joueur avec ce pseudo');
    entree.chercher('ma');
    await attendre(350);
    m = entree.modele();
    assert.deepEqual(m.suggestions.map((s) => [s.pseudo, s.note, s.inactif]), [['Maëlle', '', false], ['Marius', 'Sélectionné', true], ['Malo', '', false]]);
    entree.choisir('c-2');
    entree.retirerChoix('c-1');
    assert.deepEqual(entree.modele().choisis.map((c) => c.pseudo), ['Malo']);
    entree.choisir('c-0');
    assert.deepEqual(entree.modele().choisis.map((c) => c.pseudo), ['Malo'], 'suggestions vidées après un choix');
    entree.chercher('mae');
    await attendre(350);
    entree.choisir('c-0');
    assert.deepEqual(entree.modele().choisis.map((c) => c.pseudo), ['Malo', 'Maëlle']);
    await entree.envoyerInvitations();
    assert.equal(entree.modele().message, 'Invitation envoyée ; 1 joueur n\'était plus disponible.');
    entree.detruire();
});

test('invitations nominatives (#426) : l’invité reçoit, voit, accepte ou refuse (écran 6), en temps réel', async () => {
    FakeHub.reset();
    const { etat, routes, id } = serveurInvitation();
    const topic = '/navinum/invitations/abc';
    const brute = (n, expireDans = 600) => ({ id: `inv-${n}`, de: 'Léa', interactif: 'i-9', etape: 'Ville A', joueurs: ['Léa', 'Malo'], joueursMax: 6, expireDans });
    routes['GET /api/invitations'] = () => ({ status: 200, body: { invitations: [brute(1)], mercure: { hub: 'http://navinum.test/.well-known/mercure', jeton: 'jwt-inv', expire: '', topic } } });
    const refus = [];
    routes['POST /api/invitations/inv-1/refuser'] = (call) => { refus.push(call); return { status: 200, body: { status: 'ok' } }; };
    routes['POST /api/invitations/inv-3/accepter'] = { status: 404, body: { error: 'Plus valable', code: 'INVITATION_INTROUVABLE' } };
    let profil = null;
    routes['PATCH /api/visiteur/moi/profil'] = (call) => { profil = call.body; return { status: 200, body: { montrerAuxAutres: false } }; };
    await connecter(makeApi(routes), 'Léa').multijoueur.partie({ interactif: 'i-9' }).creer('Léa');
    routes['POST /api/invitations/inv-2/accepter'] = (call) => {
        etat.session.players.push({ name: call.body.playerName, score: 0, isLeader: false });
        return { status: 200, body: { sessionId: id, session: etat.session, mercure: { hub: 'http://navinum.test/.well-known/mercure', jeton: 'jwt', topics: { partie: '/navinum/parties/x' } } } };
    };

    const api = connecter(new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null }), 'Jade');
    api.auth.joueurCourant.anonyme = false;
    api.configuration.manifest = { id: 'i-9', libelle: 'Jeu test' };
    const partie = api.multijoueur.partie();
    const entree = api.multijoueur.entree(partie);
    entree.suivreInvitations();
    await attendre(20);
    const lecture = fetch.calls.find((c) => c.path === '/api/invitations');
    assert.equal(new URLSearchParams(lecture.search).get('interactif'), 'i-9');
    let m = entree.modele();
    assert.equal(m.ecran, 'choix', 'les invitations déjà là ne s’ouvrent pas d’elles-mêmes');
    assert.deepEqual(m.invitations.map((i) => [i.de, i.jeu, i.etape, i.expireDans]), [['Léa', 'Jeu test', 'Ville A', '10 min']], 'étape de la partie (#591)');

    // Une invitation arrive en temps réel : elle s'ouvre
    assert.equal(FakeHub.ouvertes(topic).length, 1, 'canal privé des invitations suivi');
    FakeHub.ouvertes(topic)[0].emit(env('invitation.recue', { invitation: brute(2, 105) }));
    await attendre(20);
    m = entree.modele();
    assert.equal(m.ecran, 'invitation');
    assert.deepEqual([m.invitation.id, m.invitation.detail, m.invitation.initiales, m.invitation.restant], ['inv-2', '2 joueurs sur 6 · pas encore lancée', ['L', 'M'], 'L\'invitation expire dans 1 min 45']);
    entree.fermerInvitation();
    assert.equal(entree.modele().ecran, 'choix');
    assert.equal(entree.modele().invitations.length, 2);

    // Refuser
    entree.voirInvitation('inv-1');
    await entree.refuserInvitation('inv-1');
    assert.equal(refus.length, 1);
    assert.deepEqual(entree.modele().invitations.map((i) => i.id), ['inv-2'], 'refusée : retirée de la liste');

    // Annulée au lancement : retirée
    FakeHub.ouvertes(topic)[0].emit(env('invitation.recue', { invitation: brute(3) }));
    await attendre(20);
    assert.equal(entree.modele().invitation.id, 'inv-3');
    await entree.accepterInvitation('inv-3');
    m = entree.modele();
    assert.deepEqual([m.ecran, m.erreur], ['choix', 'Plus valable'], 'plus valable : fermée, avec le message');
    FakeHub.ouvertes(topic)[0].emit(env('invitation.annulee', { id: 'inv-2' }));
    await attendre(20);
    assert.deepEqual(entree.modele().invitations, []);

    // Accepter : le joueur entre dans la partie
    FakeHub.ouvertes(topic)[0].emit(env('invitation.recue', { invitation: brute(2) }));
    await attendre(20);
    await entree.accepterInvitation('inv-2');
    m = entree.modele();
    assert.deepEqual([m.ecran, m.createur, m.hote], ['salle', false, 'Léa']);
    assert.ok(m.joueurs.some((j) => j.nom === 'Jade (toi)'));

    // « Ne plus me montrer disponible »
    await partie.quitter();
    FakeHub.ouvertes(topic)[0].emit(env('invitation.recue', { invitation: brute(4) }));
    await attendre(20);
    routes['POST /api/invitations/inv-4/refuser'] = { status: 200, body: { status: 'ok' } };
    await entree.plusDisponible('inv-4');
    assert.deepEqual(profil, { montrerAuxAutres: false });
    assert.equal(entree.modele().message, 'Tu n\'apparais plus dans la liste des joueurs disponibles.');
    entree.detruire();
    assert.equal(FakeHub.ouvertes(topic).length, 0, 'détruite : canal refermé');
});

test('invitations nominatives (#426) : une invitation expirée disparaît d’elle-même ; sans joueur connecté, rien', async () => {
    FakeHub.reset();
    const routes = {
        'GET /api/invitations': { status: 200, body: { invitations: [{ id: 'x', de: 'Léa', interactif: null, joueurs: ['Léa'], joueursMax: 2, expireDans: 0.08 }], mercure: null } },
    };
    const api = connecter(makeApi(routes), 'Jade');
    const listes = [];
    const arret = api.multijoueur.invitations.suivre({}, (l) => listes.push(l.map((i) => i.id)));
    await attendre(200);
    assert.deepEqual(listes, [['x'], []]);
    arret();

    const sans = new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null });
    const vues = [];
    sans.multijoueur.invitations.suivre({}, (l) => vues.push(l));
    await attendre(10);
    assert.deepEqual(vues, [[]]);
    await assert.rejects(() => sans.multijoueur.invitations.lister(), (e) => e.code === 'NON_IDENTIFIE');
    assert.equal(fetch.calls.filter((c) => c.path === '/api/invitations').length, 1, 'aucun appel sans joueur connecté');
});

test('présence (#400) : un interactif chargé compte parmi les joueurs (une fois), sauf presence: false', async () => {
    const url = 'http://navinum.test/interactifs/q1/navinum.json';
    const routes = {
        ...serveurPresence(),
        'GET /interactifs/q1/navinum.json': { status: 200, body: { id: 'q1', libelle: 'Quiz', configSchema: { type: 'object', properties: {} } } },
        'GET /api/launch/abc': { status: 200, body: { interactif: { id: 'q1', libelle: 'Quiz' }, exposition: { id: 'e1' }, config: {} } },
    };
    global.window = {};
    try {
        const api = makeApi(routes);
        await api.configuration.charger({ manifeste: url, jeton: 'abc' });
        await api.configuration.charger({ manifeste: url, jeton: 'abc' });
        await flush(); await flush();
        const abonnements = global.fetch.calls.filter((c) => c.path === '/api/portail/presence/abonnement');
        assert.equal(abonnements.length, 1);
        assert.deepEqual(abonnements[0].body, { exposition: 'e1', interactif: 'q1', lancement: 'abc' });

        const sans = makeApi(routes, { presence: false });
        await sans.configuration.charger({ manifeste: url, jeton: 'abc' });
        await flush();
        assert.equal(global.fetch.calls.filter((c) => c.path === '/api/portail/presence/abonnement').length, 0);
    } finally {
        delete global.window;
    }
});

test('présence (#400) : les nombres sans attendre le jeton (429), puis relus à chaque reconnexion au hub', async () => {
    const refuse = makeApi({ ...serveurPresence(), 'POST /api/portail/presence/abonnement': { status: 429, body: { error: 'x', code: 'TROP_DE_REQUETES' } } }, { retryAttempts: 1 });
    const vus = [];
    const stopRefuse = refuse.presence.suivre({}, (n) => vus.push(n.musee));
    await attendre(20);
    assert.deepEqual(vus, [3], 'nombres affichés malgré le jeton refusé');
    stopRefuse();

    const api = makeApi(serveurPresence());
    api.presence.suivre({});
    await flush(); await flush(); await flush();
    const lectures = () => global.fetch.calls.filter((c) => c.path === '/api/portail/presence').length;
    assert.equal(lectures(), 1, 'une lecture à l’ouverture de la page');
    FakeHub.ouvertes('/navinum/presence')[0].couper();
    await attendre(1200);
    assert.equal(FakeHub.ouvertes('/navinum/presence').length, 1, 'reconnecté');
    assert.equal(lectures(), 2, 'relus après la coupure');
});

test('présence (#400) : une page quittée ne compte plus, même gardée en mémoire ; elle compte de nouveau au retour', async () => {
    const ecouteurs = {};
    global.window = { addEventListener: (t, f) => { ecouteurs[t] = f; }, removeEventListener: (t) => { delete ecouteurs[t]; } };
    try {
        const api = makeApi(serveurPresence());
        const stop = api.presence.suivre({ exposition: 'e1' });
        await flush(); await flush();
        assert.equal(FakeHub.ouvertes('/navinum/presence').length, 1);
        ecouteurs.pagehide({ persisted: true });
        assert.equal(FakeHub.ouvertes('/navinum/presence').length, 0, 'fermé en quittant la page');
        ecouteurs.pageshow({ persisted: true });
        await flush(); await flush();
        assert.equal(FakeHub.ouvertes('/navinum/presence').length, 1, 'rouvert au retour arrière');
        stop();
        assert.equal(FakeHub.ouvertes('/navinum/presence').length, 0);
        assert.deepEqual(Object.keys(ecouteurs).filter((t) => t.startsWith('page')), [], 'écouteurs retirés');
    } finally {
        delete global.window;
    }
});

// --- Éditeur dédié d'un interactif (#411) ---
function fenetreEditeur(href = 'http://interactif.localhost:8002/interactifs/x/editeur/index.html?admin=http%3A%2F%2Flocalhost%3A8002') {
    const ecouteurs = new Set();
    const envoyes = [];
    const parent = { postMessage: (message, origine) => envoyes.push({ message, origine }) };
    const f = {
        location: { href },
        parent,
        addEventListener: (type, e) => ecouteurs.add(e),
        removeEventListener: (type, e) => ecouteurs.delete(e),
    };
    f.recevoir = (data, { origin = 'http://localhost:8002', source = parent } = {}) => ecouteurs.forEach((e) => e({ data, origin, source }));
    return { f, envoyes, ecouteurs };
}

test('editeur : disponible seulement ouvert par l’admin (origine ?admin= valide, page encadrée)', async () => {
    assert.equal(new NavinumAPI.Editeur({ fenetre: fenetreEditeur().f }).origineAdmin(), 'http://localhost:8002');
    for (const href of ['http://i/e.html', 'http://i/e.html?admin=javascript%3Aalert(1)', 'http://i/e.html?admin=http%3A%2F%2Flocalhost%3A8002%2Fadmin', 'http://i/e.html?admin=*']) {
        const ed = new NavinumAPI.Editeur({ fenetre: fenetreEditeur(href).f });
        assert.equal(ed.disponible(), false, href);
        await assert.rejects(ed.lire(), (e) => e.code === 'EDITEUR_HORS_ADMIN');
    }
    // Page ouverte seule (pas d'iframe) : parent === window
    const { f } = fenetreEditeur();
    f.parent = f;
    assert.equal(new NavinumAPI.Editeur({ fenetre: f }).disponible(), false);
    const api = new NavinumAPI({ baseURL: 'http://localhost' });
    assert.ok(api.editeur instanceof NavinumAPI.Editeur);
});

test('editeur : lire et proposer par postMessage vers l’origine de l’admin, réponses d’une autre origine ignorées', async () => {
    const { f, envoyes } = fenetreEditeur();
    const ed = new NavinumAPI.Editeur({ fenetre: f });
    const lecture = ed.lire();
    assert.equal(envoyes.length, 1);
    assert.equal(envoyes[0].origine, 'http://localhost:8002', 'jamais « * »');
    const { id, type, protocole } = envoyes[0].message;
    assert.equal(type, 'lire');
    assert.equal(protocole, 'navinum-editeur');
    const reponse = { protocole: 'navinum-editeur', type: 'reponse', id, resultat: { config: { a: 1 }, schema: {}, medias: {}, erreurs: [] } };
    f.recevoir({ ...reponse, resultat: { config: { piege: true } } }, { origin: 'http://evil.example' });
    f.recevoir({ ...reponse, resultat: { config: { piege: true } } }, { source: {} }); // autre fenêtre de même origine
    f.recevoir({ ...reponse, protocole: 'autre' });
    f.recevoir(reponse);
    assert.deepEqual((await lecture).config, { a: 1 });

    const proposition = ed.proposer({ a: 2, liste: [1] });
    const envoi = envoyes[1].message;
    assert.equal(envoi.type, 'proposer');
    assert.deepEqual(envoi.config, { a: 2, liste: [1] });
    f.recevoir({ protocole: 'navinum-editeur', type: 'reponse', id: envoi.id, resultat: { erreurs: ['« A » : trop grand'] } });
    assert.deepEqual(await proposition, { erreurs: ['« A » : trop grand'] });
    await assert.rejects(ed.proposer([1]), (e) => e.code === 'VALIDATION');
    await assert.rejects(ed.proposer(null), (e) => e.code === 'VALIDATION');
    ed.arreter();
});

test('editeur : erreurs suivies (valide), refus de l’admin, délai dépassé, médiathèque sans délai', async () => {
    const { f, envoyes } = fenetreEditeur();
    const ed = new NavinumAPI.Editeur({ fenetre: f, delai: 20 });
    const vues = [];
    const retirer = ed.valide((l) => vues.push(l));
    f.recevoir({ protocole: 'navinum-editeur', type: 'erreurs', erreurs: ['x'] }, { origin: 'http://evil.example' });
    f.recevoir({ protocole: 'navinum-editeur', type: 'erreurs', erreurs: ['« Zones » : au moins 1 élément(s)'] });
    assert.deepEqual(vues, [['« Zones » : au moins 1 élément(s)']]);
    retirer();
    f.recevoir({ protocole: 'navinum-editeur', type: 'erreurs', erreurs: ['y'] });
    assert.equal(vues.length, 1);

    const refus = ed.proposer({});
    f.recevoir({ protocole: 'navinum-editeur', type: 'reponse', id: envoyes[0].message.id, erreur: 'Clé inconnue', code: 'VALIDATION' });
    await assert.rejects(refus, (e) => e.code === 'VALIDATION' && e.message === 'Clé inconnue');

    await assert.rejects(ed.lire(), (e) => e.code === 'EDITEUR_HORS_ADMIN', 'admin muet : délai dépassé');

    const choix = ed.choisirMedia({ actuel: '/medias/a.jpg' });
    await new Promise((r) => setTimeout(r, 40)); // pas de délai pour la médiathèque
    const m = envoyes.at(-1).message;
    assert.equal(m.type, 'choisirMedia');
    assert.equal(m.actuel, '/medias/a.jpg');
    f.recevoir({ protocole: 'navinum-editeur', type: 'reponse', id: m.id, resultat: { valeur: '/medias/b.jpg', adresse: 'http://localhost:8002/medias/b.jpg' } });
    assert.deepEqual(await choix, { valeur: '/medias/b.jpg', adresse: 'http://localhost:8002/medias/b.jpg' });
    ed.arreter();
});

// --- Ressources lourdes (#485) ---------------------------------------------------------------------------------------

test('ressources : adresses du contexte de lancement, chemin inconnu refusé (INTROUVABLE)', () => {
    const api = new NavinumAPI({ baseURL: 'http://navinum.test', storage: null });
    api.contexte = { ressources: { 'modeles/port.glb': 'https://ressources.test/abc/port-1a2b3c4d.glb' } };

    assert.equal(api.ressources.url('modeles/port.glb'), 'https://ressources.test/abc/port-1a2b3c4d.glb');
    assert.deepEqual(api.ressources.liste(), { 'modeles/port.glb': 'https://ressources.test/abc/port-1a2b3c4d.glb' });
    assert.throws(() => api.ressources.url('modeles/absent.glb'), (e) => e.code === 'INTROUVABLE');
});

test('ressources : mode autonome, adresses tirées du manifeste sous <base>/<id>/<fichier>', () => {
    const manifeste = {
        id: '0000-uuid',
        configSchema: { 'x-navinum': { ressources: {
            'modeles/port.glb': { fichier: 'port-1a2b3c4d.glb', taille: 10, sha256: 'a'.repeat(64) },
            'piege': { fichier: '../autre/x-1a2b3c4d.glb', taille: 1, sha256: 'b'.repeat(64) },
        } } },
    };
    assert.deepEqual(NavinumAPI.Ressources.depuisManifeste(manifeste, 'http://interactif.localhost:8002/ressources/'),
        { 'modeles/port.glb': 'http://interactif.localhost:8002/ressources/0000-uuid/port-1a2b3c4d.glb' });
    assert.deepEqual(NavinumAPI.Ressources.depuisManifeste({ id: 'x' }, '/r'), {});
    assert.deepEqual(NavinumAPI.Ressources.depuisManifeste(null, '/r'), {});

    const api = new NavinumAPI({ baseURL: 'http://navinum.test', storage: null });
    api.configuration.manifest = manifeste;
    assert.match(api.ressources.url('modeles/port.glb'), /\/ressources\/0000-uuid\/port-1a2b3c4d\.glb$/);
});

test('ressources : le contexte de lancement garde la liste envoyée par le serveur', () => {
    const ctx = NavinumAPI.Lancement.contexte({}, 'jeton', { ressources: { a: 'https://r.test/a-1a2b3c4d.bin' } });
    assert.deepEqual(ctx.ressources, { a: 'https://r.test/a-1a2b3c4d.bin' });
    assert.deepEqual(NavinumAPI.Lancement.contexte({}, 'jeton', {}).ressources, {});

    // Sans ressource, le serveur envoie « [] » (objet vide sérialisé en PHP) : aucune adresse
    const api = new NavinumAPI({ baseURL: 'http://navinum.test', storage: null });
    api.contexte = NavinumAPI.Lancement.contexte({}, 'jeton', { ressources: [] });
    assert.deepEqual(api.ressources.liste(), {});
    assert.throws(() => api.ressources.url('a'), (e) => e.code === 'INTROUVABLE');
});

// --- Accessibilité (#454) ----------------------------------------------------------------------

/** Mini-DOM : éléments avec enfants, attributs, focus ; seules les requêtes utilisées par le module sont simulées. */
function docAccessibilite() {
    const ecouteurs = [];
    const d = {
        activeElement: null,
        addEventListener: (t, f) => ecouteurs.push(f),
        removeEventListener: (t, f) => { const i = ecouteurs.indexOf(f); if (i >= 0) ecouteurs.splice(i, 1); },
        touche: (key, shiftKey = false) => { const ev = { key, shiftKey, empeche: false, preventDefault() { this.empeche = true; } }; ecouteurs.slice().forEach(f => f(ev)); return ev; },
        ecouteurs,
        createElement: (tag) => elementA11y(d, tag),
        getElementById: (id) => tous(d.body).find(e => e.id === id) || null,
        querySelectorAll: (sel) => sel === 'dialog[open]' ? tous(d.body).filter(e => e.tag === 'dialog' && e.open) : [],
    };
    d.body = elementA11y(d, 'body');
    return d;
}
function tous(racine) { return racine.enfants.flatMap(e => [e, ...tous(e)]); }
function elementA11y(d, tag, { modal = false, focusable = false } = {}) {
    const e = {
        tag, enfants: [], attributs: {}, id: '', className: '', textContent: '', hidden: false, open: false, parentNode: null, isConnected: true,
        setAttribute(n, v) { this.attributs[n] = v; }, hasAttribute(n) { return n in this.attributs; },
        appendChild(c) { c.parentNode = this; this.enfants.push(c); return c; },
        matches: (sel) => sel === ':modal' && modal,
        querySelectorAll(sel) { return sel === '[data-nv-annonce]' ? tous(this).filter(c => 'data-nv-annonce' in c.attributs) : tous(this).filter(c => c.focusable); },
        closest: () => null,
        focus() { d.activeElement = this; },
        focusable,
    };
    return e;
}

test('accessibilite.annoncer : zone #annonce vidée puis remplie, la dernière annonce l’emporte, zone créée si absente', async () => {
    const { annoncer } = NavinumAPI.accessibilite;
    assert.equal(annoncer('rien', {}), null, 'sans document : rien, sans erreur');
    const d = docAccessibilite();
    const zone = d.body.appendChild(elementA11y(d, 'p'));
    zone.id = 'annonce';
    zone.textContent = 'Manche 1';
    assert.equal(annoncer('Manche 1', { doc: d, attente: 5 }), zone);
    assert.equal(zone.textContent, '', 'vidée d’abord : le même texte répété est relu');
    annoncer('Manche 2', { doc: d, attente: 5 });
    await attendre(20);
    assert.equal(zone.textContent, 'Manche 2', 'la dernière annonce remplace celle en attente');
    assert.equal(annoncer('', { doc: d }), null, 'texte vide : rien');

    const sansZone = docAccessibilite();
    const creee = annoncer('Fin de la partie', { doc: sansZone, attente: 1 });
    assert.equal(creee.id, 'annonce');
    assert.equal(creee.attributs['aria-live'], 'polite');
    assert.equal(creee.className, 'nv-lecteur');
    await attendre(10);
    assert.equal(creee.textContent, 'Fin de la partie');
    assert.equal(NavinumAPI.accessibilite, new NavinumAPI({ baseUrl: 'http://x' }).accessibilite, 'aussi api.accessibilite');
});

test('accessibilite.annoncer : un <dialog> modal ouvert reçoit l’annonce (la page est inerte), pas un dialog non modal', async () => {
    const { annoncer } = NavinumAPI.accessibilite;
    const d = docAccessibilite();
    const page = d.body.appendChild(elementA11y(d, 'p'));
    page.id = 'annonce';
    const nonModal = d.body.appendChild(elementA11y(d, 'dialog'));
    nonModal.open = true;
    assert.equal(annoncer('Tour de Léa', { doc: d, attente: 1 }), page, 'dialog ouvert par show() : la page n’est pas inerte');
    const modal = d.body.appendChild(elementA11y(d, 'dialog', { modal: true }));
    modal.open = true;
    const zone = annoncer('Indice reçu', { doc: d, attente: 1 });
    assert.equal(zone.parentNode, modal, 'zone créée dans le panneau modal');
    assert.equal(zone.attributs['aria-live'], 'polite');
    assert.equal(annoncer('Indice 2', { doc: d, attente: 1 }), zone, 'réutilisée ensuite');
    await attendre(10);
    assert.equal(zone.textContent, 'Indice 2');
    assert.equal(page.textContent, '', 'la zone de la page, inerte, n’a rien reçu');
    modal.open = false;
    assert.equal(annoncer('Panneau fermé', { doc: d, attente: 1 }), page, 'panneau fermé : retour à la zone de la page');
});

test('accessibilite.pieger : focus donné au panneau, Tab tourne dedans, Échap, focus rendu à la libération', () => {
    const { pieger } = NavinumAPI.accessibilite;
    const d = docAccessibilite();
    const bouton = d.body.appendChild(elementA11y(d, 'button', { focusable: true }));
    bouton.focus();
    const panneau = d.body.appendChild(elementA11y(d, 'div'));
    const a = panneau.appendChild(elementA11y(d, 'button', { focusable: true }));
    const b = panneau.appendChild(elementA11y(d, 'button', { focusable: true }));
    let fermetures = 0;
    const liberer = pieger(panneau, { doc: d, echap: () => { fermetures += 1; } });
    assert.equal(d.activeElement, a, 'premier focusable du panneau');
    assert.equal(d.touche('Tab').empeche, false, 'Tab au milieu : le navigateur avance');
    b.focus();
    assert.ok(d.touche('Tab').empeche);
    assert.equal(d.activeElement, a, 'Tab sur le dernier : retour au premier');
    d.touche('Tab', true);
    assert.equal(d.activeElement, b, 'Maj+Tab sur le premier : au dernier');
    bouton.focus();
    d.touche('Tab');
    assert.equal(d.activeElement, a, 'focus sorti du panneau (clic) : Tab y revient');
    d.touche('Escape');
    assert.equal(fermetures, 1);
    liberer();
    assert.equal(d.activeElement, bouton, 'focus rendu à l’élément d’avant');
    assert.equal(d.ecouteurs.length, 0, 'écouteur retiré');
    liberer();

    const vide = d.body.appendChild(elementA11y(d, 'div'));
    const liberer2 = pieger(vide, { doc: d });
    assert.equal(d.activeElement, vide, 'sans focusable : le panneau lui-même');
    assert.equal(vide.attributs.tabindex, '-1');
    assert.ok(d.touche('Tab').empeche, 'Tab ne sort pas');
    bouton.isConnected = false;
    liberer2();
    assert.equal(d.activeElement, vide, 'élément d’avant retiré de la page : focus laissé où il est');
});

// --- #572 : niveaux de difficulté au choix -----------------------------------------------------------

/** Manifeste d'un jeu fictif à trois niveaux (`difficultes` remplace ou complète la déclaration). */
const manifesteNiveaux = (difficultes = {}) => ({
    id: 'q1', libelle: 'Jeu', configSchema: {
        type: 'object', properties: {},
        'x-navinum': {
            difficultes: {
                niveaux: [
                    { id: 'n1', nom: ' Niveau 1 ', description: 'Pour commencer.', duree: '20 min', details: ['Deux salles', ' '] },
                    { id: 'n2', nom: 'Niveau 2' },
                    { id: 'n3', nom: 'Niveau 3' },
                ],
                defaut: 'n2',
                ...difficultes,
            },
        },
    },
});

/** Librairie dont la configuration est chargée : lancée (`config` du lancement) ou autonome (`navinum`, ou manifeste seul). */
async function apiNiveaux({ manifeste = manifesteNiveaux(), config, navinum, niveaux } = {}) {
    const api = makeApi({
        'GET /interactifs/q1/navinum.json': { status: 200, body: manifeste },
        ...(config ? { 'GET /api/launch/abc': { status: 200, body: { interactif: { id: 'q1' }, config, niveaux, visiteur: null } } } : {}),
        ...(navinum ? { 'GET /api/interactifs/q1/configuration': { status: 200, body: { interactif: { id: 'q1' }, config: navinum } } } : {}),
    });
    await api.configuration.charger({ manifeste: 'http://navinum.test/interactifs/q1/navinum.json', jeton: config ? 'abc' : null });
    return api;
}

/** Exécute `fn` en relevant les avertissements de la console. */
function avecAvertissements(fn) {
    const origine = console.warn;
    const messages = [];
    console.warn = (...args) => messages.push(args.join(' '));
    try { return { resultat: fn(), messages }; } finally { console.warn = origine; }
}

const idsDe = ({ niveaux, defaut, choix }) => [niveaux.map((n) => n.id), defaut, choix];

test('difficultes.declaration : manifeste complété, null sans niveaux, avant le chargement ou si elle est invalide', async () => {
    const api = await apiNiveaux({ config: {} });
    const d = api.difficultes.declaration();
    assert.deepEqual(d.niveaux[0], { id: 'n1', nom: 'Niveau 1', description: 'Pour commencer.', duree: '20 min', details: ['Deux salles'], optionnel: false, image: null });
    assert.deepEqual(d.niveaux[1], { id: 'n2', nom: 'Niveau 2', description: '', duree: '', details: [], optionnel: false, image: null });
    assert.deepEqual([d.defaut, d.champs], ['n2', { proposes: 'niveauxProposes', defaut: 'niveauParDefaut' }]);
    assert.equal((await apiNiveaux({ manifeste: manifesteNiveaux({ defaut: undefined }), config: {} })).difficultes.declaration().defaut, 'n1', 'le premier si absent');

    const sansNiveaux = await apiNiveaux({ manifeste: { id: 'q1', configSchema: { type: 'object' } }, config: {} });
    for (const autre of [sansNiveaux, makeApi({})]) {
        const { resultat, messages } = avecAvertissements(() => [autre.difficultes.declaration(), autre.difficultes.proposes(), autre.difficultes.valide('n1')]);
        assert.deepEqual(resultat, [null, { niveaux: [], defaut: null, choix: false }, false]);
        assert.deepEqual(messages, []);
    }
    const invalides = [{ niveaux: [{ id: 'n1', nom: 'Seul' }] }, { niveaux: 'n1' }, { defaut: 'n9' },
        { niveaux: [{ id: 'n2', nom: 'A' }, { id: 'n2', nom: 'B' }] }, { niveaux: [{ id: 'n2', nom: 'A' }, null] }, { niveaux: [{ id: 'n2', nom: 'A' }, { id: 'n3' }] }];
    for (const invalide of invalides) {
        const casse = await apiNiveaux({ manifeste: manifesteNiveaux(invalide), config: {} });
        const { resultat, messages } = avecAvertissements(() => [casse.difficultes.declaration(), casse.difficultes.proposes().choix]);
        assert.deepEqual(resultat, [null, false], JSON.stringify(invalide));
        assert.equal(messages.length, 1, 'signalée une fois');
    }
});

test('difficultes : phrase et image de l’étape lancée (#706), à la place de la description déclarée', async () => {
    const image = { adresse: 'http://navinum.test/interactifs/q1/fiche/a.webp', texteAlternatif: 'Un quai' };
    const api = await apiNiveaux({ config: {}, niveaux: { n1: { texte: 'Autour du port.', image }, n2: { texte: null, image: null }, inconnu: { texte: 'x' } } });
    const { niveaux } = api.difficultes.proposes();
    assert.deepEqual(niveaux.map((n) => [n.description, n.image]), [['Autour du port.', image], ['', null], ['', null]]);
    assert.equal(api.contexte.niveaux.n1.texte, 'Autour du port.');
    assert.equal(api.configuration.manifest.configSchema['x-navinum'].difficultes.niveaux[0].description, 'Pour commencer.', 'manifeste intact');
});

test('difficultes : nom et durée du contenu joué (#760), à la place de ceux du manifeste', async () => {
    const api = await apiNiveaux({ config: {}, niveaux: { n1: { texte: null, image: null, nom: 'Le port', duree: '15 min' }, n2: { texte: 'x', image: null } } });
    assert.deepEqual(api.difficultes.proposes().niveaux.map((n) => [n.nom, n.duree]).slice(0, 2), [['Le port', '15 min'], ['Niveau 2', '']]);
});

test('difficultes : un niveau optionnel (#760) seulement là où la configuration le nomme, jamais par défaut', async () => {
    const [n1, n2, n3] = manifesteNiveaux().configSchema['x-navinum'].difficultes.niveaux;
    const manifeste = manifesteNiveaux({ niveaux: [n1, n2, { ...n3, optionnel: true }] });
    const proposes = async (config) => idsDe((await apiNiveaux({ config, manifeste })).difficultes.proposes());
    for (const config of [{}, { niveauxProposes: ['retire'] }, { niveauxProposes: ['n1', 'n2'] }]) {
        assert.deepEqual(await proposes(config), [['n1', 'n2'], 'n2', true], JSON.stringify(config));
    }
    assert.deepEqual(await proposes({ niveauxProposes: ['n1', 'n2', 'n3'] }), [['n1', 'n2', 'n3'], 'n2', true]);
    const { difficultes } = await apiNiveaux({ config: {}, manifeste });
    assert.equal(difficultes.valide('n3'), false);
    assert.equal(difficultes.declaration().niveaux[2].optionnel, true, 'toujours déclaré');
    const casse = await apiNiveaux({ config: {}, manifeste: manifesteNiveaux({ niveaux: [n1, { ...n2, optionnel: true }, n3] }) });
    assert.equal(avecAvertissements(() => casse.difficultes.declaration()).resultat, null, 'niveau par défaut optionnel : refusé comme à l’import');
});

test('difficultes.proposes : filtré par la configuration du lancement, défaut du placement, choix', async () => {
    const proposes = async (config, manifeste) => idsDe((await apiNiveaux({ config, manifeste })).difficultes.proposes());
    assert.deepEqual(await proposes({}), [['n1', 'n2', 'n3'], 'n2', true], 'sans réglage : tous, défaut du manifeste');
    assert.deepEqual(await proposes({ niveauxProposes: ['n3', 'n1'], niveauParDefaut: 'n3' }), [['n1', 'n3'], 'n3', true], 'ordre de la déclaration');
    assert.deepEqual(await proposes({ niveauxProposes: ['n3'], niveauParDefaut: 'n3' }), [['n3'], 'n3', false], 'un seul niveau : pas de choix');
    assert.deepEqual(await proposes({ niveauxProposes: ['retire'], niveauParDefaut: 'n1' }), [['n1', 'n2', 'n3'], 'n1', true], 'aucun niveau connu : tous, comme le serveur');
    assert.deepEqual(await proposes({ niveauxProposes: 'n1' }), [['n1', 'n2', 'n3'], 'n2', true], 'réglage mal formé');
    assert.deepEqual(
        await proposes({ mesNiveaux: ['n1', 'n2'], monDefaut: 'n1', niveauxProposes: ['n3'] }, manifesteNiveaux({ champs: { proposes: 'mesNiveaux', defaut: 'monDefaut' } })),
        [['n1', 'n2'], 'n1', true], 'champs renommés par la déclaration',
    );

    const { difficultes } = await apiNiveaux({ config: { niveauxProposes: ['n1', 'n2'] } });
    assert.deepEqual(['n1', 'n3', 'inconnu', null, undefined].map((id) => difficultes.valide(id)), [true, false, false, false, false]);
});

test('difficultes.proposes : mode autonome, tous les niveaux du manifeste ou ceux réglés pour l’interactif', async () => {
    assert.deepEqual(idsDe((await apiNiveaux()).difficultes.proposes()), [['n1', 'n2', 'n3'], 'n2', true], 'Navinum injoignable : manifeste');
    assert.deepEqual(idsDe((await apiNiveaux({ navinum: {} })).difficultes.proposes()), [['n1', 'n2', 'n3'], 'n2', true], 'aucun réglage dans l’admin');
    assert.deepEqual(idsDe((await apiNiveaux({ navinum: { niveauxProposes: ['n1', 'n2'], niveauParDefaut: 'n1' } })).difficultes.proposes()), [['n1', 'n2'], 'n1', true], 'le serveur refuserait n3');
});

test('difficultes.proposes : défaut hors des niveaux proposés → premier proposé, averti une seule fois', async () => {
    for (const config of [{ niveauxProposes: ['n2', 'n3'], niveauParDefaut: 'n1' }, { niveauxProposes: ['n1', 'n3'] }, { niveauParDefaut: 'retire' }]) {
        const { difficultes } = await apiNiveaux({ config });
        const { resultat, messages } = avecAvertissements(() => [difficultes.proposes(), difficultes.proposes()]);
        assert.equal(resultat[0].defaut, resultat[0].niveaux[0].id, JSON.stringify(config));
        assert.deepEqual(resultat[0], resultat[1]);
        assert.equal(messages.length, 1);
        assert.match(messages[0], /non proposé/);
    }
});

/** Serveur simulé d'un groupe privé dont la partie a un niveau (#571) : l'hôte le règle, puis le fige. */
function serveurNiveaux() {
    const serveur = serveurInvitation();
    const { etat, routes, id } = serveur;
    const erreur = (status, code) => ({ status, body: { error: code, code } });
    const publier = () => FakeHub.ouvertes(`/navinum/parties/${serveur.code}`)
        .forEach((es) => es.emit(env('partie.etat', { session: JSON.parse(JSON.stringify(etat.session)) })));
    const creer = routes['POST /api/session/create'];
    routes['POST /api/session/create'] = (call) => {
        const reponse = creer(call);
        etat.session.difficulte = { id: 'n2', figee: false };
        return reponse;
    };
    routes[`POST /api/session/${id}/start`] = () => {
        Object.assign(etat.session, { status: 'playing', variante: null, debut: Date.now() });
        publier();
        return { status: 200, body: { session: etat.session } };
    };
    routes[`POST /api/session/${id}/reglages`] = (call) => {
        if (!etat.session.difficulte) return erreur(400, 'DIFFICULTE_INVALIDE');
        if ('difficulte' in call.body) {
            if (etat.session.difficulte.figee) return erreur(409, 'DIFFICULTE_FIGEE');
            if (!['n1', 'n2'].includes(call.body.difficulte)) return erreur(400, 'DIFFICULTE_INVALIDE');
            etat.session.difficulte.id = call.body.difficulte;
        }
        if (call.body.figer) etat.session.difficulte.figee = true;
        publier();
        return { status: 200, body: { session: etat.session } };
    };
    return { ...serveur, publier };
}

/** L'hôte et Léa dans le même groupe, chacun sur sa page. */
async function groupeNiveaux() {
    const serveur = serveurNiveaux();
    const hote = connecter(makeApi(serveur.routes), 'Hôte').multijoueur.partie();
    assert.equal(hote.etat().difficulte, null, 'hors d’une partie');
    await hote.creer('Hôte');
    const lea = connecter(new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null }), 'Léa').multijoueur.partie();
    await lea.rejoindreParCode(serveur.code, 'Léa');
    await flush(); await flush();
    const reglages = () => fetch.calls.filter((c) => c.path.endsWith('/reglages')).map((c) => c.body);
    return { ...serveur, hote, lea, reglages };
}

const refus = (code) => (err) => NavinumAPI.erreurs.est(err, code);

test('multijoueur (#572) : niveau réglé par l’hôte, dans le lobby puis après le départ, figé, vu par tous', async () => {
    const { hote, lea, reglages } = await groupeNiveaux();
    assert.deepEqual([hote.etat().difficulte, lea.etat().difficulte], [{ id: 'n2', figee: false }, { id: 'n2', figee: false }], 'défaut du placement');

    assert.deepEqual((await hote.regler({ difficulte: 'n1' })).difficulte, { id: 'n1', figee: false });
    await flush();
    assert.deepEqual(lea.etat().difficulte, { id: 'n1', figee: false });
    await assert.rejects(() => lea.regler({ difficulte: 'n2' }), refus('NON_LEADER'));
    await assert.rejects(() => lea.figerDifficulte(), refus('NON_LEADER'));

    await hote.demarrer();
    await flush();
    assert.deepEqual([hote.etat().etape, lea.etat().etape, lea.etat().difficulte], ['en_cours', 'en_cours', { id: 'n1', figee: false }]);
    await assert.rejects(() => hote.regler({ difficulte: 'n3' }), refus('DIFFICULTE_INVALIDE'));
    assert.deepEqual(hote.etat().difficulte, { id: 'n1', figee: false }, 'un refus ne change rien');
    await hote.regler({ difficulte: 'n2' });
    await flush();
    assert.deepEqual(lea.etat().difficulte, { id: 'n2', figee: false }, 'encore réglable après le départ');

    const avant = reglages().length;
    await assert.rejects(() => hote.regler({ options: { duree: 5 } }), refus('PARTIE_DEMARREE'));
    await assert.rejects(() => hote.regler({ difficulte: 'n1', nomGroupe: 'Autre' }), refus('PARTIE_DEMARREE'));
    await assert.rejects(() => hote.regler({}), refus('PARTIE_DEMARREE'));
    assert.equal(reglages().length, avant, 'refusés sans appel');

    const vus = [];
    lea.onChange((e) => vus.push(e.difficulte));
    assert.deepEqual((await hote.figerDifficulte()).difficulte, { id: 'n2', figee: true });
    await flush();
    assert.deepEqual(vus.at(-1), { id: 'n2', figee: true });
    assert.deepEqual(reglages().at(-1), { figer: true });
    await hote.figerDifficulte();
    await assert.rejects(() => hote.regler({ difficulte: 'n1', figer: true }), refus('DIFFICULTE_FIGEE'));
    assert.deepEqual(reglages().at(-1), { difficulte: 'n1', figer: true });

    hote.etat().difficulte.id = 'autre';
    assert.equal(hote.etat().difficulte.id, 'n2', 'etat() rend une copie');
});

test('multijoueur (#572) : l’hôte parti avant d’avoir figé, son relais règle le niveau', async () => {
    const { etat, publier, hote, lea } = await groupeNiveaux();
    await hote.demarrer();
    await flush();
    etat.session.players = [{ name: 'Léa', score: 0, isLeader: true }];
    publier();
    await flush();
    assert.equal(lea.etat().leader, true, 'hôte à jour en cours de partie');
    assert.deepEqual((await lea.regler({ difficulte: 'n1', figer: true })).difficulte, { id: 'n1', figee: true });
});

test('multijoueur (#572) : niveau joué gardé après la fin, joueur qui rejoint une partie au niveau figé, jeu sans niveaux', async () => {
    const { etat, publier, hote, lea, code } = await groupeNiveaux();
    await hote.regler({ difficulte: 'n1', figer: true });
    const tom = connecter(new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: null }), 'Tom').multijoueur.partie();
    await tom.rejoindreParCode(code, 'Tom');
    assert.deepEqual(tom.etat().difficulte, { id: 'n1', figee: true });
    await hote.demarrer();
    await flush();
    await lea.terminer();
    assert.equal(lea.etat().etape, 'terminee');
    Object.assign(etat.session, { status: 'lobby', difficulte: { id: 'n2', figee: false } }); // nouvelle partie du groupe
    publier();
    await flush();
    assert.deepEqual(lea.etat().difficulte, { id: 'n1', figee: true });

    delete etat.session.difficulte;
    publier();
    await flush();
    assert.equal(hote.etat().difficulte, null, 'jeu sans niveaux');
    await assert.rejects(() => hote.figerDifficulte(), refus('DIFFICULTE_INVALIDE'));
    await hote.terminer();
    await assert.rejects(() => hote.figerDifficulte(), refus('PARTIE_TERMINEE'));
});

// --- Même joueur sur deux appareils (#838) ---------------------------------------------------------

/** Léa dans la salle d'attente de `groupe`, écrans communs, délai court ; `presence(abonné, actif, joueur)` : événement du hub. */
async function salleDeLea(groupe, faire) {
    const { routes, topic } = serveurPartie(groupe);
    const api = connecter(makeApi(routes), 'Léa');
    const partie = api.multijoueur.partie();
    const delai = partie.constructor.DELAI_AUTRE_APPAREIL;
    partie.constructor.DELAI_AUTRE_APPAREIL = 40;
    const entree = api.multijoueur.entree(partie);
    const abonne = (subscriber, joueur = 'Léa', active = true) => ({ type: 'Subscription', subscriber, topic, active, payload: { joueur } });
    const presence = async (...args) => { FakeHub.ouvertes(topic)[0].emit(abonne(...args)); await flush(); };
    try {
        await partie.rejoindre(groupe, 'Léa');
        await flush(); await flush();
        await faire({ partie, entree, presence, abonne, topic, message: () => entree.modele().autreAppareil });
    } finally {
        entree.detruire();
        await partie.quitter();
        partie.constructor.DELAI_AUTRE_APPAREIL = delai;
    }
}

test('même joueur sur deux appareils (#838) : prévenu après le délai, plus rien quand l’autre appareil part', async () => {
    await salleDeLea('Deux', async ({ partie, presence, message }) => {
        await presence('a1');
        await presence('a2');
        assert.equal(message(), null, 'pas avant le délai');
        await attendre(25);
        await presence('b1', 'Bob');
        await attendre(30);
        assert.equal(message(), 'Tu es déjà dans cette partie sur un autre appareil. Pour jouer à deux, connecte-toi avec un autre compte ou en invité.',
            'l’arrivée d’un autre joueur ne remet pas le délai à zéro');
        assert.equal(partie.etat().autreAppareil, true);
        assert.deepEqual(partie.etat().presents, ['Léa', 'Bob'], 'presents toujours sans doublon');
        await presence('a2', 'Léa', false);
        assert.equal(message(), null, 'parti : tout de suite');
        assert.equal(partie.etat().autreAppareil, false);
    });
});

test('même joueur sur deux appareils (#838) : ni deux joueurs différents, ni le doublon d’un autre joueur, ni un doublon bref', async () => {
    await salleDeLea('Fausses', async ({ presence, message }) => {
        await presence('a1');
        await presence('b1', 'Bob');
        await presence('b2', 'Bob');
        await attendre(60);
        assert.equal(message(), null, 'Bob est sur deux appareils : Léa n’en sait rien');
        await presence('a0');                       // page rechargée : l'ancien abonné part un instant après
        await attendre(15);
        await presence('a0', 'Léa', false);
        await attendre(60);
        assert.equal(message(), null, 'doublon bref');
    });
});

test('même joueur sur deux appareils (#838) : l’ancienne connexion de cette page, restée au hub après une coupure, ne compte pas', async () => {
    const minuterie = global.setTimeout;
    await salleDeLea('Coupure', async ({ presence, abonne, topic, message }) => {
        await presence('a1');
        FakeHub.abonnements[topic] = { subscriptions: [abonne('a1'), abonne('a2')], lastEventID: null };
        global.setTimeout = (f, ms, ...r) => minuterie(f, ms === 1000 ? 5 : ms, ...r);   // reconnexion sans attendre 1 s
        try {
            FakeHub.ouvertes(topic)[0].couper();
            await attendre(120);
        } finally {
            global.setTimeout = minuterie;
        }
        assert.equal(FakeHub.ouvertes(topic).length, 1, 'reconnectée');
        assert.equal(message(), null, 'a1 est l’ancienne connexion de cette page');
        await presence('c1');                       // un vrai deuxième appareil est toujours vu
        await attendre(60);
        assert.notEqual(message(), null);
    });
});

test('même joueur sur deux appareils (#838) : partie quittée pendant le délai, le minuteur s’arrête', async () => {
    await salleDeLea('Quittee', async ({ partie, presence }) => {
        await presence('a1');
        await presence('a2');
        await partie.quitter();
        const changements = [];
        partie.onChange((e) => changements.push(e.etape));
        await attendre(60);
        assert.deepEqual(changements, []);
        assert.equal(partie.etat().autreAppareil, false);
    });
});
