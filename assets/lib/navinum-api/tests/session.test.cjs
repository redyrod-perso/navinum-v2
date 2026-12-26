/**
 * Session expirée pendant un jeu (#671), sur le bundle construit : reprise en silence, un seul nouvel essai, jamais sur un
 * appareil partagé ni après un départ ; reprise refusée : le joueur se reconnecte ou continue.
 *
 *   npm run build:dev && npm test
 */
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const NavinumAPI = require(path.join(__dirname, '..', 'dist', 'navinum-api.js'));

const fetchNode = global.fetch;
const maintenant = Date.now;
afterEach(() => { global.fetch = fetchNode; Date.now = maintenant; });

const MIN = 60 * 1000;
const dans = (minutes) => new Date(Date.now() + minutes * MIN).toISOString();
const passer = (minutes) => { const n = Date.now() + minutes * MIN; Date.now = () => n; };
const attendre = () => new Promise((r) => setTimeout(r, 5));

/**
 * Jeu ouvert par Léa, dont la session se termine dans 30 min. Le serveur ne connaît que les jetons de `valables` ;
 * `reprendre` : sa réponse à la reprise (par défaut, un nouveau jeton).
 */
function jeu({ joueur = {}, options = {}, reprendre } = {}) {
    const { window } = new JSDOM('<p>Jeu</p>', { url: 'https://jeux.navinum.test/interactifs/quiz/' });
    window.matchMedia = () => ({ matches: false });
    const boite = new Map();
    const storage = { getItem: (k) => boite.get(k) ?? null, setItem: (k, v) => boite.set(k, String(v)), removeItem: (k) => boite.delete(k) };
    const appels = [];
    const valables = new Set(['nvv2.lea.0']);
    let reprises = 0;
    const serveur = {
        appels, valables, refuserTout: false,
        reprendre: reprendre ?? (() => {
            const token = `nvv2.lea.${++reprises}`;
            valables.add(token);
            return [200, { visiteur: { id: 'lea', pseudo: 'Léa', anonyme: true }, token, expiresAt: dans(30) }];
        }),
    };
    global.fetch = async (url, init) => {
        const chemin = new URL(url).pathname;
        const jeton = init.headers.Authorization?.slice(7) ?? null;
        appels.push({ chemin, jeton, corps: init.body ? JSON.parse(init.body) : null });
        await new Promise((r) => setTimeout(r, 1));
        let reponse = [200, { ok: true }];
        if (chemin === '/api/visiteur/reprendre') reponse = serveur.reprendre();
        else if (chemin === '/api/session/create') reponse = [201, { sessionId: 'g1', session: { id: 'g1', status: 'lobby', players: [{ name: 'Léa', isLeader: true }] }, playerIndex: 0 }];
        if (reponse instanceof Error) throw reponse;
        if (jeton && (serveur.refuserTout || !valables.has(jeton))) reponse = [401, { error: 'Identifie-toi pour jouer.', code: 'NON_IDENTIFIE' }];
        const [status, corps] = reponse;
        return { ok: status < 300, status, headers: { get: () => 'application/json' }, json: async () => corps, text: async () => '' };
    };
    const api = new NavinumAPI({ baseURL: 'https://navinum.test', incidents: false, journalTempsReel: false, presence: false, retryAttempts: 1, storage, fenetre: window, ...options });
    api.auth.joueurCourant = { id: 'lea', pseudo: 'Léa', anonyme: true, mode: 'invite', token: 'nvv2.lea.0', expiresAt: dans(30), appareil: 'nva1.lea', ...joueur };
    api.auth.stockage.ecrire(api.auth.joueurCourant);
    const departs = [];
    api.auth.allerSeConnecter = (o) => departs.push(o);
    const expirer = () => { passer(180); valables.clear(); };
    const geste = () => window.dispatchEvent(new window.MouseEvent('pointerdown'));
    const nombre = (chemin) => appels.filter((a) => a.chemin === chemin).length;
    const lire = () => api.visiteurs.profil(api.auth.joueur().token);
    return { api, window, serveur, departs, expirer, geste, nombre, lire, panneau: () => window.document.querySelector('.nv-presence') };
}
const REPRISE = '/api/visiteur/reprendre';
const PROFIL = '/api/visiteur/moi/profil';
const refuse = (e) => NavinumAPI.erreurs.est(e, 'NON_IDENTIFIE');
const revoque = () => [401, { error: 'Visiteur non reconnu', code: 'NON_IDENTIFIE' }];

test('page restée ouverte des heures : la partie se crée sans message, avec le même joueur', async () => {
    const j = jeu();
    j.expirer();
    j.geste();
    const partie = j.api.multijoueur.partie({ interactif: 'i1' });
    await partie.creer('Léa');
    assert.equal(partie.etat().etape, 'lobby');
    assert.deepEqual(j.serveur.appels[0].corps, { pseudo: 'Léa', appareil: 'nva1.lea' }, 'reprise avant l’appel : l’expiration est connue');
    assert.equal(j.serveur.appels[1].jeton, 'nvv2.lea.1');
    assert.equal(j.api.auth.joueur().id, 'lea');
    assert.equal(j.api.auth.stockage.lire().token, 'nvv2.lea.1');
    assert.equal(j.panneau(), null);
    await partie.quitter();
});

test('refus du serveur avant l’heure prévue : reprise, puis l’appel est rejoué', async () => {
    const j = jeu();
    j.serveur.valables.clear();
    assert.deepEqual(await j.lire(), { ok: true });
    assert.deepEqual(j.serveur.appels.map((a) => a.chemin), [PROFIL, REPRISE, PROFIL]);
});

test('appels simultanés : une seule reprise ; un appel préparé avant part avec le nouveau jeton', async () => {
    for (const connue of [true, false]) {
        const j = jeu();
        const ancien = j.api.auth.joueur().token;
        if (connue) j.expirer(); else j.serveur.valables.clear();
        j.geste();
        await Promise.all([j.lire(), j.lire(), j.lire()]);
        assert.equal(j.nombre(REPRISE), 1);
        await j.api.visiteurs.profil(ancien);
        assert.equal(j.serveur.appels.at(-1).jeton, 'nvv2.lea.1');
        assert.equal(j.nombre(REPRISE), 1);
    }
});

test('un seul nouvel essai : toujours refusé, l’erreur arrive au jeu', async () => {
    const j = jeu();
    j.serveur.refuserTout = true;
    await assert.rejects(j.lire, refuse);
    assert.equal(j.nombre(PROFIL), 2);
    assert.equal(j.nombre(REPRISE), 1);
});

test('reprise refusée : plus de joueur, « Me reconnecter » ou « Continuer la visite »', async () => {
    const j = jeu({ reprendre: revoque });
    const moments = [];
    let joueur = 'inchangé';
    j.api.auth.onChange((v) => { joueur = v; });
    j.api.auth.surSessionPerdue({ perdue: () => moments.push(['perdue', j.api.auth.joueur()]), continuer: () => moments.push('continuer') });
    j.expirer();
    j.geste();
    await assert.rejects(() => Promise.all([j.lire(), j.lire()]), refuse);
    await attendre();
    assert.equal(joueur, null);
    assert.equal(j.api.auth.stockage.lire(), null);
    assert.equal(j.nombre(REPRISE), 1);
    assert.match(j.panneau().textContent, /Ta session a expiré.*Me reconnecter.*Continuer la visite/);
    assert.equal(j.window.document.querySelectorAll('.nv-presence').length, 1);
    const [, continuer] = j.panneau().querySelectorAll('button');
    continuer.click();
    assert.equal(j.panneau(), null);
    assert.deepEqual(moments, [['perdue', null], 'continuer']);
    assert.deepEqual(j.departs, []);
});

test('« Me reconnecter » : le jeu garde ce qu’il peut, puis la connexion du portail, une seule fois', async () => {
    for (const [anonyme, rubrique] of [[true, undefined], [false, 'compte']]) {
        const j = jeu({ joueur: { anonyme }, reprendre: revoque });
        let garde = 0;
        j.api.bandeau.avantConnexion = () => { garde += 1; };
        j.serveur.valables.clear();
        await assert.rejects(j.lire, refuse);
        const [reconnecter, continuer] = j.panneau().querySelectorAll('button');
        reconnecter.click();
        reconnecter.click();
        continuer.click();
        await attendre();
        assert.equal(garde, 1);
        assert.deepEqual(j.departs, [{ rubrique }]);
    }
});

test('session perdue en pleine partie : la partie reste gardée pour son joueur, jusqu’à ce qu’il se reconnecte', async () => {
    const j = jeu({ reprendre: revoque });
    global.window = j.window;
    try {
        const partie = j.api.multijoueur.partie({ interactif: 'i1' });
        j.serveur.valables.add('nvv2.lea.0');
        await partie.creer('Léa');
        partie.courant = { ...partie.courant, code: 'K7P2' };
        partie.garderPourRevenir();
        assert.equal(partie.reprise.lire().visiteur, 'lea');
        j.serveur.valables.clear();
        await assert.rejects(j.lire, refuse);
        j.window.dispatchEvent(new j.window.Event('pagehide'));
        assert.equal(partie.reprise.lire().visiteur, 'lea');
    } finally { delete global.window; }
});

test('réseau coupé pendant la reprise : le joueur reste, la reprise se refait au prochain appel', async () => {
    const j = jeu();
    const { reprendre } = j.serveur;
    j.serveur.reprendre = () => new TypeError('Failed to fetch');
    j.expirer();
    j.geste();
    await assert.rejects(j.lire, (e) => NavinumAPI.erreurs.est(e, 'RESEAU'));
    assert.equal(j.api.auth.joueur().id, 'lea');
    assert.equal(j.panneau(), null);
    j.serveur.reprendre = reprendre;
    assert.deepEqual(await j.lire(), { ok: true });
});

test('appareil partagé (écran du musée, mode borne, rien de mémorisé) : jamais de reprise ni de panneau', async () => {
    for (const partager of [
        (api) => { api.contexte = { poste: { id: 'p1' }, config: {} }; },
        (api) => { api.contexte = { config: { modeBorne: true } }; },
        (api) => { api.auth.memoriser = false; },
    ]) {
        const j = jeu();
        partager(j.api);
        j.expirer();
        j.geste();
        await assert.rejects(j.lire, refuse);
        assert.equal(j.nombre(REPRISE), 0);
        assert.equal(j.panneau(), null);
    }
});

test('déconnexion ou « Ce n’est pas moi » : aucune reprise, même pour un appel en route ou depuis un autre onglet', async () => {
    let j = jeu();
    j.serveur.valables.clear();
    const { token } = j.api.auth.joueur();
    await j.api.auth.deconnecter();
    await assert.rejects(() => j.api.visiteurs.profil(token), refuse);
    assert.equal(j.nombre(REPRISE), 0);

    // Parti pendant la reprise : la session n'est pas rouverte
    j = jeu();
    j.serveur.valables.clear();
    const { reprendre } = j.serveur;
    j.serveur.reprendre = () => { j.api.auth.oublier(); return reprendre(); };
    await assert.rejects(j.lire, refuse);
    assert.equal(j.api.auth.joueur(), null);
    assert.equal(j.api.auth.stockage.lire(), null);
    assert.equal(j.panneau(), null);

    // Autre onglet : parti, ou un autre joueur à sa place (gardé)
    for (const garde of [null, { id: 'tom', pseudo: 'Tom', token: 'nvv2.tom', expiresAt: dans(30), appareil: 'nva1.tom' }]) {
        j = jeu();
        j.serveur.valables.clear();
        if (garde) j.api.auth.stockage.ecrire(garde); else j.api.auth.stockage.effacer();
        await assert.rejects(j.lire, refuse);
        assert.equal(j.nombre(REPRISE), 0);
        assert.equal(j.api.auth.stockage.lire()?.id, garde?.id);
        assert.ok(j.panneau());
    }
});

test('session déjà reprise par un autre onglet : son jeton sert, sans nouvelle reprise', async () => {
    const j = jeu();
    j.expirer();
    j.geste();
    j.serveur.valables.add('nvv2.lea.onglet');
    j.api.auth.stockage.ecrire({ ...j.api.auth.stockage.lire(), token: 'nvv2.lea.onglet', expiresAt: dans(30) });
    await j.lire();
    assert.equal(j.nombre(REPRISE), 0);
    assert.equal(j.api.auth.joueur().token, 'nvv2.lea.onglet');
});

test('page oubliée : un appel de fond ne prolonge rien et ne montre rien ; l’abonnement reprend au premier geste', async () => {
    const j = jeu();
    j.expirer();
    await assert.rejects(j.lire, refuse);
    assert.equal(j.nombre(REPRISE), 0);
    assert.equal(j.panneau(), null);
    let recu = null;
    j.api.auth.session.auRetourDuJoueur(j.lire).then((r) => { recu = r; });
    await attendre();
    assert.equal(recu, null);
    j.geste();
    await attendre(); await attendre();
    assert.deepEqual(recu, { ok: true });
    assert.equal(j.nombre(REPRISE), 1);
});

test('retour sur l’onglet : session vérifiée, reprise seulement si elle a expiré', async () => {
    const j = jeu();
    const revenir = () => { j.window.document.dispatchEvent(new j.window.Event('visibilitychange')); return attendre(); };
    Object.defineProperty(j.window.document, 'visibilityState', { value: 'visible', configurable: true });
    await revenir();
    assert.equal(j.serveur.appels.length, 0);
    j.expirer();
    await revenir();
    assert.equal(j.api.auth.joueur().token, 'nvv2.lea.1');
});

test('horloge de l’appareil en avance : pas de reprise à chaque appel', async () => {
    const j = jeu();
    const { reprendre } = j.serveur;
    j.serveur.reprendre = () => { const [s, c] = reprendre(); return [s, { ...c, expiresAt: dans(-60) }]; };
    j.expirer();
    j.geste();
    await j.lire(); await j.lire(); await j.lire();
    assert.equal(j.nombre(REPRISE), 1);
});

test('page quittée (keepalive) : l’appel part aussitôt, sans reprise', async () => {
    const j = jeu();
    j.expirer();
    j.geste();
    const envoi = j.api.client.post('/api/x', {}, { keepalive: true, headers: { Authorization: 'Bearer nvv2.lea.0' } });
    assert.equal(j.serveur.appels.length, 0);
    await Promise.resolve();
    assert.equal(j.nombre('/api/x'), 1);
    await assert.rejects(envoi, refuse);
    assert.equal(j.nombre(REPRISE), 0);
});

test('pages du portail : reprise en silence, mais pas de panneau par-dessus leurs écrans', async () => {
    const j = jeu({ options: { poste: false }, reprendre: revoque });
    j.serveur.valables.clear();
    await assert.rejects(j.lire, refuse);
    assert.equal(j.panneau(), null);
    assert.equal(j.api.auth.joueur(), null);
});
