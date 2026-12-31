// Une partie garde ses réglages du début à la fin (#821) : page rechargée, et configuration enregistrée pendant la partie.
const test = require('node:test');
const assert = require('node:assert/strict');
const NavinumAPI = require('../dist/navinum-api.js');

const CLE = 'c'.repeat(32);
const CODE = 'R7T4UV';
const pause = () => new Promise((r) => { setTimeout(r, 5); });

function stockage(gardee) {
    const m = new Map(gardee ? [['navinum.partie', JSON.stringify(gardee)]] : []);
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

/** Navinum simulé : la clé ne vaut que tant que la partie est en cours. */
function navinum({ status = 'playing' } = {}) {
    const etat = { status, appels: [], titre: 'Après', refus: null };
    const session = () => ({
        id: `#${CODE}`, nom: 'Les Castors', prive: true, code: CODE, interactif: 'i-7', status: etat.status, maxPlayers: 4, retour: { delai: 90 },
        ...(etat.status === 'lobby' ? {} : { reglages: CLE }), revision: (etat.revision = (etat.revision || 0) + 1),
        players: [{ name: 'Léa', score: 0, isLeader: true }],
        ...(etat.status === 'lobby' ? {} : { epreuve: { cle: '/enigmes', total: 1, debut: 1, fin: etat.status === 'finished' ? 2 : null, resolus: {} } }),
    });
    const lire = (url) => {
        const cle = url.searchParams.get('reglages');
        const garde = cle === CLE && etat.status === 'playing';
        return { interactif: { id: 'i-7', libelle: 'Jeu' }, config: { titre: garde ? 'Avant' : etat.titre }, medias: { image: garde ? 'avant' : 'apres' }, reglages: garde ? CLE : null };
    };
    global.fetch = async (adresse, options = {}) => {
        const url = new URL(adresse);
        const chemin = decodeURIComponent(url.pathname);
        etat.appels.push(`${options.method || 'GET'} ${chemin}${url.search}`);
        const rendre = (code, corps) => new Response(JSON.stringify(corps), { status: code, headers: { 'Content-Type': 'application/json' } });
        if (chemin.endsWith('navinum.json')) return rendre(200, { id: 'i-7', configSchema: { type: 'object', properties: { son: { default: true } } } });
        if (chemin === '/api/launch/abc') return rendre(200, lire(url));
        if (chemin === '/api/interactifs/i-7/configuration') return rendre(200, lire(url));
        if (chemin.endsWith('/join') || chemin.endsWith('/create')) {
            return etat.refus ? rendre(404, { error: 'Finie', code: etat.refus }) : rendre(200, { sessionId: `#${CODE}`, session: session() });
        }
        if (chemin.startsWith('/api/session/')) return rendre(200, { status: 'ok', session: session() });
        return rendre(404, { error: 'Inconnu', code: 'INTROUVABLE' });
    };
    return { etat, session, lectures: () => etat.appels.filter((a) => a.includes('/api/launch/') || a.includes('/configuration')) };
}

function page(garde) {
    const api = new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, storage: garde, presence: false });
    api.auth.joueurCourant = { id: 'v1', pseudo: 'Léa', token: 'nvv2.lea' };
    return api;
}

const gardee = (plus = {}) => ({ code: CODE, nom: 'Léa', interactif: 'i-7', visiteur: 'v1', delai: 90, vu: Date.now(), reglages: CLE, ...plus });
const charger = (api, jeton = 'abc') => api.configuration.charger({ manifeste: 'http://navinum.test/jeu/navinum.json', jeton });

test('page rechargée en pleine partie : réglages de la partie, puis ceux du moment à sa fin', async () => {
    const serveur = navinum();
    const api = page(stockage(gardee()));
    const { config, ctx } = await charger(api);
    assert.deepEqual(config, { son: true, titre: 'Avant' });
    assert.deepEqual(serveur.lectures(), [`GET /api/launch/abc?reglages=${CLE}`]);
    const recues = [];
    ctx.onConfigChange((c) => recues.push([c.titre, ctx.medias.image]));

    const partie = api.multijoueur.partie();
    assert.equal((await partie.reprendre()).etape, 'en_cours');
    await pause();
    assert.deepEqual([recues, serveur.lectures().length], [[], 1], 'rien ne change pendant la partie');

    serveur.etat.status = 'finished';
    partie.recevoir(serveur.session());
    await pause();
    assert.equal(partie.etat().etape, 'terminee');
    assert.deepEqual(recues, [['Après', 'apres']]);
    assert.deepEqual([api.configuration.config, api.texte.medias], [{ son: true, titre: 'Après' }, { image: 'apres' }]);
    assert.equal(serveur.lectures().at(-1), 'GET /api/launch/abc', 'sans la clé');
    await partie.quitter();
    await pause();
    assert.deepEqual([recues.length, serveur.lectures().length], [1, 2], 'relus une seule fois');
});

test('mode autonome : même règle, sans lancement', async () => {
    const serveur = navinum();
    const api = page(stockage(gardee()));
    assert.equal((await charger(api, null)).config.titre, 'Avant');
    assert.deepEqual(serveur.lectures(), [`GET /api/interactifs/i-7/configuration?reglages=${CLE}`]);
    const partie = api.multijoueur.partie({ interactif: 'i-7' });
    await partie.reprendre();
    await partie.quitter();
    await pause();
    assert.equal(api.configuration.config.titre, 'Après');
});

test('partie gardée qui n’est plus reprenable : la page repasse aux réglages du moment', async () => {
    for (const cas of ['refusée', 'autre joueur', 'abandonnée']) {
        const serveur = navinum();
        const api = page(stockage(gardee(cas === 'autre joueur' ? { visiteur: 'v2' } : cas === 'abandonnée' ? { vu: Date.now() - 60000 } : {})));
        const { ctx, config } = await charger(api);
        assert.equal(config.titre, 'Avant');
        const recues = [];
        ctx.onConfigChange((c) => recues.push(c.titre));
        const partie = api.multijoueur.partie();
        if (cas === 'refusée') serveur.etat.refus = 'SESSION_INTROUVABLE';
        assert.equal(await partie.reprendre(), null, cas);
        if (cas === 'abandonnée') {
            await pause();
            assert.deepEqual(recues, [], '« Reprendre » encore possible : rien ne change');
            await partie.abandonnerReprise();
        }
        await pause();
        assert.deepEqual(recues, ['Après'], cas);
    }
});

test('réglages enregistrés dans l’admin pendant la partie : remis au jeu à sa fin, seulement les derniers', async () => {
    const serveur = navinum({ status: 'lobby' });
    const api = page(stockage());
    await charger(api);
    assert.deepEqual(serveur.lectures(), ['GET /api/launch/abc'], 'aucune partie gardée : aucun paramètre');
    const recues = [];
    const { recevoir, arreter } = api.configuration.suivre((c) => recues.push(c.titre));
    const partie = api.multijoueur.partie();
    await partie.creer('Léa');
    recevoir({ titre: 'lobby' }, {});
    assert.deepEqual(recues, ['lobby'], 'dans la salle d’attente : tout de suite');

    serveur.etat.status = 'playing';
    partie.recevoir(serveur.session());
    recevoir({ titre: 'un' }, {});
    recevoir({ titre: 'deux' }, {});
    await pause();
    assert.deepEqual(recues, ['lobby']);
    assert.equal(partie.reprise.lire().reglages, CLE, 'clé notée tout de suite sur l’appareil');

    serveur.etat.status = 'finished';
    partie.recevoir(serveur.session());
    await pause();
    assert.deepEqual(recues, ['lobby', 'deux']);
    assert.equal(serveur.lectures().length, 1, 'page déjà à jour : pas de nouvelle lecture');

    arreter();
    recevoir({ titre: 'trois' }, {});
    assert.equal(recues.length, 2, 'désabonné');
    await partie.quitter();
});
