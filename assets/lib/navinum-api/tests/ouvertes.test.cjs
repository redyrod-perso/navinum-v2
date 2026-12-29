/**
 * Parties ouvertes aux autres visiteurs (#499) : interrupteur de la salle d'attente, arrivée par `?nvouverte=`, liste
 * suivie en direct, panneau « Rejouer avec d'autres ». Exécuté sur le bundle construit ; serveur, hub et DOM simulés.
 */
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const NavinumAPI = require(path.join(__dirname, '..', 'dist', 'navinum-api.js'));

if (globalThis.navigator) Object.defineProperty(globalThis.navigator, 'locks', { value: undefined, configurable: true });

const JEU = 'i-9';
const ID = 'a1b2c3d4e5f6a1b2c3d4e5f6';
const TOPIC = '/navinum/presence';
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const flush = async (n = 6) => { for (let i = 0; i < n; i++) await attendre(0); };

Object.assign(NavinumAPI.PartiesOuvertes, { ATTENTE: 5, ECART: 5 });

let aFermer = [];
afterEach(() => {
    aFermer.forEach((f) => f());
    aFermer = [];
    for (const nom of ['window', 'history', 'document']) delete global[nom];
});

function stockage() {
    const d = new Map();
    return { getItem: (k) => d.get(k) ?? null, setItem: (k, v) => d.set(k, String(v)), removeItem: (k) => d.delete(k) };
}

/**
 * Serveur simulé, commun à tous les joueurs d'un test : profils, liste, parties et hub, avec les règles de
 * SessionController et PartiesOuvertesController.
 */
function serveur() {
    const s = { profils: {}, parties: [], appels: [], connexions: [], total: 0, parEtape: {}, session: null, autreEtape: false, refus: null };
    const ok = (body) => ({ status: 200, body });
    const non = (status, code, autres = {}) => ({ status, body: { error: `Refus ${code}`, code, ...autres } });
    const entree = () => ok({ sessionId: s.session.id, session: JSON.parse(JSON.stringify(s.session)), mercure: null });
    const lobby = (nom, ouverte) => ({ id: '#K7P2', code: 'K7P2', nom: 'Les Castors', prive: true, interactif: JEU, status: 'lobby', maxPlayers: 4, ouverte: ouverte ? { id: ID, depuis: 1 } : null, players: [{ name: nom, score: 0, isLeader: true }] });
    s.lobby = lobby;
    s.publier = (type, donnees) => s.connexions.filter((c) => c.topic === TOPIC && !c.ferme)
        .forEach((c) => c.flux.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ id: `urn:${Math.random()}`, type, version: 1, date: '', donnees })}\n\n`)));
    const repondre = (methode, chemin, params, corps, qui) => {
        const montre = s.profils[qui];
        if (chemin === '/api/visiteur/moi/profil') {
            if (methode === 'PATCH') s.profils[qui] = corps.montrerAuxAutres;
            return ok({ id: qui, pseudo: qui, montrerAuxAutres: s.profils[qui] === true });
        }
        if (chemin === '/api/portail/parties-ouvertes') {
            if (montre === undefined) return non(401, 'NON_IDENTIFIE');
            return montre ? ok({ total: s.parties.length, parties: s.parties }) : non(403, 'PROFIL_CACHE', { total: s.parties.length, parEtape: s.parEtape });
        }
        if (chemin === '/api/portail/presence') return ok({ disponible: true, musee: 5, expositions: {}, interactifs: {}, parties: s.total, partiesParEtape: s.parEtape });
        if (chemin === '/api/portail/presence/abonnement') return ok({ mercure: { hub: 'http://navinum.test/.well-known/mercure', jeton: 'j', expire: '', topic: TOPIC } });
        if (chemin === '/api/session/create') {
            if (corps.ouverte && !montre) return non(409, 'PROFIL_CACHE');
            s.session = lobby(corps.playerName, corps.ouverte);
            return entree();
        }
        const ouverte = /^\/api\/session\/ouverte\/(.+)\/join$/.exec(chemin);
        if (ouverte) {
            if (!montre) return non(403, 'PROFIL_CACHE');
            if (s.refus) return s.refus;
            if (!s.session || !s.session.ouverte || s.session.ouverte.id !== ouverte[1]) return non(404, 'SESSION_INTROUVABLE');
            if (s.autreEtape && corps.launchToken !== 'bon') return non(409, 'AUTRE_ETAPE', { lancement: { url: 'https://jeux.test/i/index.html?nv=bon', expiresAt: '' } });
            s.session.players.push({ name: corps.playerName, score: 0, isLeader: false, ouverte: true });
            return entree();
        }
        const parCode = /^\/api\/session\/code\/(.+)\/join$/.exec(chemin);
        if (parCode) {
            if (s.refus) return s.refus;
            if (!s.session || s.session.code !== parCode[1]) return non(404, 'SESSION_INTROUVABLE');
            s.session.players.push({ name: corps.playerName, score: 0, isLeader: false });
            return entree();
        }
        if (chemin.endsWith('/reglages')) {
            if (corps.ouverte && !montre) return non(409, 'PROFIL_CACHE');
            if ('ouverte' in corps) s.session.ouverte = corps.ouverte ? { id: ID, depuis: 1 } : null;
            return entree();
        }
        if (chemin.endsWith('/exclure')) {
            s.session.players = s.session.players.filter((j) => j.name !== corps.joueur);
            s.session.exclusions = [corps.joueur];
            return entree();
        }
        if (chemin.endsWith('/leave')) return ok({ status: 'ok' });
        return s.session && methode === 'GET' ? ok({ session: s.session }) : non(404, 'SESSION_INTROUVABLE');
    };
    global.fetch = async (url, init = {}) => {
        const u = new URL(url);
        if (u.pathname === '/.well-known/mercure') {
            const c = { topic: u.searchParams.get('topic'), ferme: false };
            const body = new ReadableStream({ start: (f) => { c.flux = f; } });
            init.signal?.addEventListener('abort', () => { c.ferme = true; try { c.flux.error(new Error('AbortError')); } catch { /* fermé */ } });
            s.connexions.push(c);
            return { ok: true, status: 200, body };
        }
        const chemin = decodeURIComponent(u.pathname);
        const corps = init.body ? JSON.parse(init.body) : null;
        const qui = String((init.headers || {}).Authorization || '').replace('Bearer nvv2.', '') || null;
        const methode = init.method || 'GET';
        s.appels.push({ methode, chemin, params: u.searchParams, corps, qui });
        const r = repondre(methode, chemin, u.searchParams, corps, qui);
        return { ok: r.status < 300, status: r.status, headers: { get: () => 'application/json' }, json: async () => r.body, text: async () => JSON.stringify(r.body) };
    };
    s.lectures = () => s.appels.filter((a) => a.chemin === '/api/portail/parties-ouvertes').length;
    return s;
}

/** Page d'un joueur. `montre` : true, false (compte caché) ou null (invité, sans compte). */
function page(s, pseudo, { montre = true, adresse = null, options = {}, storage = stockage() } = {}) {
    if (adresse) {
        const w = { location: { href: adresse, replace: (url) => w.allees.push(url) }, allees: [], addEventListener() {}, removeEventListener() {} };
        global.window = w;
        global.history = { state: null, replaceState: (_, __, url) => { w.location.href = url; } };
    }
    if (montre !== null) s.profils[pseudo] = montre;
    const api = new NavinumAPI({ baseURL: 'http://navinum.test', retryAttempts: 1, incidents: false, storage, ...options });
    api.auth.joueurCourant = { id: `v-${pseudo}`, pseudo, anonyme: montre === null, token: `nvv2.${pseudo}`, expiresAt: new Date(Date.now() + 3600e3).toISOString() };
    api.configuration.manifest = { id: JEU, libelle: 'Jeu test' };
    const nv = adresse && new URL(adresse).searchParams.get('nv');
    api.contexte = nv ? { token: nv, interactif: { id: JEU } } : null;
    const partie = api.multijoueur.partie({ interactif: JEU });
    aFermer.push(() => { if (partie.etat().etape !== 'hors') partie.sortir(); });
    return { api, partie, fenetre: global.window };
}
const entreeDe = (p, options = {}) => {
    const e = p.api.multijoueur.entree(p.partie, options);
    aFermer.push(() => e.detruire());
    return e;
};
const partieDe = (pseudo, autres = {}) => ({ id: ID, interactif: JEU, etape: 'e1', exposition: null, jeu: 'Jeu test', titre: 'Jeu test', hote: { pseudo, avatar: null }, joueurs: 2, max: 4, depuis: '2026-12-24T01:00:00+00:00', lien: null, ...autres });

// --- Partie ------------------------------------------------------------------------------------

test('partie ouverte : fermée par défaut, ouverte à la création ou par regler(), refusée à un compte caché', async () => {
    const s = serveur();
    const { partie } = page(s, 'Malo');
    assert.equal(partie.etat().ouverte, false);
    await partie.creer('Malo');
    assert.equal('ouverte' in s.appels.find((a) => a.chemin === '/api/session/create').corps, false, 'rien demandé : rien envoyé');
    assert.equal(partie.etat().ouverte, false);
    assert.equal((await partie.regler({ ouverte: true })).ouverte, true);
    assert.deepEqual(s.appels.at(-1).corps, { ouverte: true });
    assert.equal((await partie.regler({ ouverte: false })).ouverte, false);
    await partie.quitter();
    assert.equal((await partie.creer('Malo', { ouverte: true })).ouverte, true);

    const cache = page(s, 'Nour', { montre: false });
    await assert.rejects(cache.partie.creer('Nour', { ouverte: true }), (e) => NavinumAPI.erreurs.est(e, 'PROFIL_CACHE'));
    assert.equal(cache.partie.etat().etape, 'hors');
});

test('partie ouverte : rejointe par son identifiant, sans code ; identifiant mal formé : aucun appel', async () => {
    const s = serveur();
    s.session = s.lobby('Malo', true);
    const { partie } = page(s, 'Nour');
    const avant = s.appels.length;
    for (const id of ['', 'K7P2', '../create', null]) await assert.rejects(partie.rejoindreOuverte(id, 'Nour'), (e) => NavinumAPI.erreurs.est(e, 'SESSION_INTROUVABLE'));
    assert.equal(s.appels.length, avant);
    const etat = await partie.rejoindreOuverte(ID, 'Nour');
    assert.deepEqual([etat.etape, etat.leader, etat.joueurs.map((j) => [j.nom, j.ouverte])], ['lobby', false, [['Malo', false], ['Nour', true]]]);
});

test('arrivée par ?nvouverte= : reprendre() entre dans la partie, avant une partie gardée, et une seule fois', async () => {
    const s = serveur();
    s.session = s.lobby('Malo', true);
    const storage = stockage();
    const cles = [];
    const garde = { ...storage, setItem: (k, v) => { cles.push(k); storage.setItem(k, v); } };
    const { partie, api, fenetre } = page(s, 'Nour', { adresse: `https://jeux.test/i/?nv=bon&nvouverte=${ID}`, storage: garde });
    partie.reprise.ecrire({ code: 'ZZZZ', nom: 'Nour', interactif: JEU, visiteur: 'v-Nour', delai: 120, vu: Date.now(), parti: Date.now() });
    assert.equal(api.multijoueur.idPartieOuverte(), ID);
    const etat = await partie.reprendre();
    assert.deepEqual([etat.etape, etat.code], ['lobby', 'K7P2']);
    assert.equal(s.appels.some((a) => a.chemin.includes('ZZZZ')), false, 'la partie gardée ne passe pas devant');
    assert.equal(fenetre.location.href, 'https://jeux.test/i/?nv=bon', 'un rechargement revient par la reprise, pas par le lien');
    assert.equal(api.multijoueur.idPartieOuverte(), null);
    assert.ok(!partie.lienInvitation(`https://jeux.test/i/?nvouverte=${ID}`).includes('nvouverte'), 'jamais dans le lien partagé');
});

test('arrivée par ?nvouverte= : sans joueur connecté, l’identifiant reste dans l’adresse ; mal formé, il est ignoré', async () => {
    const s = serveur();
    s.session = s.lobby('Malo', true);
    const { partie, api, fenetre } = page(s, 'Nour', { adresse: `https://jeux.test/i/?nvouverte=${ID}` });
    const joueur = api.auth.joueurCourant;
    api.auth.joueurCourant = null;
    assert.equal(await partie.reprendre(), null);
    assert.ok(fenetre.location.href.includes(ID), 'gardé pour après la connexion');
    api.auth.joueurCourant = joueur;
    assert.equal((await partie.reprendre()).etape, 'lobby');

    const mauvais = page(s, 'Jade', { adresse: 'https://jeux.test/i/?nvouverte=K7P2' });
    assert.equal(mauvais.api.multijoueur.idPartieOuverte(), null);
    assert.equal(await mauvais.partie.reprendre(), null);
});

test('arrivée par ?nvouverte= depuis une autre étape (#591) : page conduite une fois dans la bonne, puis entrée', async () => {
    const s = serveur();
    s.session = s.lobby('Malo', true);
    s.autreEtape = true;
    const a = page(s, 'Nour', { adresse: `https://jeux.test/i/?nv=autre&nvouverte=${ID}` });
    let fini = false;
    a.partie.reprendre().then(() => { fini = true; });
    await flush();
    assert.deepEqual([a.fenetre.allees.length, fini], [1, false], 'aucun écran entre les deux pages');
    const cible = new URL(a.fenetre.allees[0]);
    assert.deepEqual([cible.searchParams.get('nv'), cible.searchParams.get('nventree'), cible.searchParams.get('nvouverte')], ['bon', `ouverte:${ID}`, null]);
    const b = page(s, 'Nour', { adresse: cible.href });
    assert.equal((await b.partie.reprendre()).etape, 'lobby');
    assert.deepEqual(b.fenetre.allees, []);
});

// --- Écrans communs ----------------------------------------------------------------------------

test('salle du créateur : interrupteur éteint par défaut, allumé, partie complète, joueur arrivé ainsi retiré', async () => {
    const s = serveur();
    const p = page(s, 'Malo');
    const entree = entreeDe(p);
    await entree.creer();
    await flush();
    let o = entree.modele().ouverte;
    assert.deepEqual([o.active, o.etat], [false, '']);

    const bascule = entree.ouvrir(true);
    assert.equal(entree.modele().ouverte.active, true, 'suit le doigt sans attendre le serveur');
    await bascule;
    o = entree.modele().ouverte;
    assert.deepEqual([o.active, o.etat], [true, 'Affichée dans le portail · 3 places libres']);
    assert.match(entree.modele().aideLancer, /Au lancement, la partie quitte la liste du portail\.$/);

    s.session.players.push({ name: 'Nour', score: 0, isLeader: false, ouverte: true }, { name: 'Jade', score: 0, isLeader: false });
    p.partie.recevoir(JSON.parse(JSON.stringify(s.session)));
    assert.deepEqual(entree.modele().joueurs.map((j) => [j.pseudo, j.etat, j.retirable]), [
        ['Malo', 'Crée la partie', false], ['Nour', 'Par les parties ouvertes', true], ['Jade', 'Dans la partie', false],
    ]);
    assert.equal(entree.modele().ouverte.etat, 'Affichée dans le portail · 1 place libre');
    p.partie.recevoir({ ...JSON.parse(JSON.stringify(s.session)), maxPlayers: 3 });
    assert.equal(entree.modele().ouverte.etat, 'Complète : elle n\'est plus affichée');

    await entree.retirerJoueur('Nour');
    assert.deepEqual(entree.modele().joueurs.map((j) => j.pseudo), ['Malo', 'Jade']);
    await entree.ouvrir(false);
    assert.deepEqual([entree.modele().ouverte.active, p.partie.etat().ouverte], [false, false]);
});

test('salle du créateur : compte caché → « Me montrer aux autres » ; invité et borne → rien', async () => {
    const s = serveur();
    const entree = entreeDe(page(s, 'Malo', { montre: false }));
    await entree.creer();
    await flush();
    assert.equal(entree.modele().ouverte.cache, true);
    assert.match(entree.modele().ouverte.texte, /verront ton pseudo et ton avatar/, 'ce que cela montre est dit avant');
    assert.equal(s.profils.Malo, false, 'jamais sans geste du joueur');
    await entree.seMontrer();
    assert.deepEqual([s.profils.Malo, entree.modele().ouverte.active], [true, false], 'interrupteur proposé, toujours éteint');

    const invite = entreeDe(page(s, 'Zoé', { montre: null }));
    await invite.creer();
    await flush();
    assert.equal(invite.modele().ouverte, null);
    const surBorne = page(s, 'Tom');
    surBorne.api.auth.memoriser = false;
    const borne = entreeDe(surBorne);
    await borne.creer();
    await flush();
    assert.equal(borne.modele().ouverte, null);
});

test('salle du créateur : profil caché entre-temps, l’interrupteur laisse place à « Me montrer aux autres »', async () => {
    const s = serveur();
    const entree = entreeDe(page(s, 'Malo'));
    await entree.creer();
    await flush();
    s.profils.Malo = false;
    await entree.ouvrir(true);
    assert.equal(entree.modele().ouverte.cache, true);
    assert.ok(entree.modele().erreur);
});

test('arrivée par ?nvouverte= sans se montrer : dit pourquoi, puis « Me montrer aux autres et rejoindre »', async () => {
    const s = serveur();
    s.session = s.lobby('Malo', true);
    const entree = entreeDe(page(s, 'Nour', { montre: false, adresse: `https://jeux.test/i/?nvouverte=${ID}` }));
    assert.equal(await entree.demarrer(), false);
    let m = entree.modele();
    assert.deepEqual([m.ecran, m.montrer], ['choix', true]);
    assert.match(m.erreur, /montre-toi aux autres/);
    await entree.seMontrerEtRejoindre();
    m = entree.modele();
    assert.deepEqual([m.ecran, m.createur, s.profils.Nour], ['salle', false, true]);

    // Invité : pas de bouton, il lui faut un compte ou le code
    const invite = entreeDe(page(s, 'Zoé', { montre: null, adresse: `https://jeux.test/i/?nvouverte=${ID}` }));
    await invite.demarrer();
    assert.equal(invite.modele().montrer, false);
    assert.match(invite.modele().erreur, /ont un compte/);

    // Partie commencée entre-temps : message, sans bouton, et refusEntree() donne l'identifiant une fois à un jeu
    s.session = null;
    const tard = page(s, 'Jade', { adresse: `https://jeux.test/i/?nvouverte=${ID}` });
    assert.equal(await tard.partie.reprendre(), null);
    const refus = tard.partie.refusEntree();
    assert.deepEqual([refus.code, refus.ouverte, tard.partie.refusEntree()], ['SESSION_INTROUVABLE', ID, null]);
});

test('joueur retiré par le créateur : l’écran du choix le dit', async () => {
    const s = serveur();
    s.session = s.lobby('Malo', true);
    const p = page(s, 'Nour');
    const entree = entreeDe(p);
    await p.partie.rejoindreOuverte(ID, 'Nour');
    p.partie.recevoir({ ...s.lobby('Malo', true), exclusions: ['Nour'] });
    assert.deepEqual([entree.modele().ecran, entree.modele().erreur], ['choix', 'Le créateur t\'a retiré de cette partie.']);
});

// --- Liste -------------------------------------------------------------------------------------

test('liste : parties pour un compte qui se montre, nombre seulement pour les autres, sans erreur', async () => {
    const s = serveur();
    s.parties = [partieDe('Malo'), { id: 12 }, partieDe('Inès', { joueurs: 3, etape: null })];
    s.total = 7;
    s.parEtape = { e1: 2, e2: 0 };
    const { api } = page(s, 'Nour');
    const l = await api.multijoueur.ouvertes.lister({ interactif: JEU });
    assert.equal(s.appels.at(-1).params.get('interactif'), JEU);
    assert.deepEqual(l.parEtape, { e1: 1 }, 'comptées par étape');
    assert.deepEqual([l.acces, l.parties.map((p) => [p.hote.pseudo, p.places])], ['ouvert', [['Malo', 2], ['Inès', 1]]], 'entrée illisible ignorée');
    assert.deepEqual(await page(s, 'Tom', { montre: false }).api.multijoueur.ouvertes.lister(), { acces: 'cache', total: 3, parEtape: { e1: 2 }, parties: [] });
    const avant = s.lectures();
    assert.deepEqual(await page(s, 'Zoé', { montre: null }).api.multijoueur.ouvertes.lister(), { acces: 'invite', total: 7, parEtape: { e1: 2 }, parties: [] });
    assert.equal(s.lectures(), avant, 'pas d’appel voué au refus pour un invité');
});

test('liste : où se joue la partie, son lien et l’avatar dessiné de l’hôte ; null si le serveur ne les donne pas', async () => {
    const s = serveur();
    const avatarReglages = { coupe: 'boucles' };
    const lien = 'https://musee.test/expositions/x/p/e?nvouverte=' + ID;
    s.parties = [partieDe('Malo', { exposition: 'x1', lien, hote: { pseudo: 'Malo', avatar: null, avatarReglages } }), partieDe('Inès', { etape: null, hote: { pseudo: 'Inès', avatar: 'etoile', avatarReglages: 'illisible' } })];
    const [malo, ines] = (await page(s, 'Nour').api.multijoueur.ouvertes.lister()).parties;
    assert.deepEqual([malo.etape, malo.exposition, malo.lien, malo.hote], ['e1', 'x1', lien, { pseudo: 'Malo', avatar: null, avatarReglages }]);
    assert.deepEqual([ines.etape, ines.exposition, ines.lien, ines.hote.avatarReglages], [null, null, null, null]);
});

test('liste suivie en direct : une seule connexion de présence, relue pour ce jeu seulement, une rafale = une lecture', async () => {
    const s = serveur();
    const { api } = page(s, 'Nour');
    aFermer.push(api.presence.suivre({ interactif: JEU })); // comme api.configuration.charger()
    const recues = [];
    const arret = api.multijoueur.ouvertes.suivre({ interactif: JEU }, (l) => recues.push(l.total));
    aFermer.push(arret);
    await flush();
    assert.deepEqual(recues, [0]);
    assert.equal(s.connexions.filter((c) => c.topic === TOPIC).length, 1);
    s.parties = [partieDe('Malo')];
    s.publier('partie.ouverte', { interactif: 'autre-jeu', exposition: null });
    await attendre(30);
    assert.equal(s.lectures(), 1, 'un autre jeu : rien à relire');
    for (let i = 0; i < 5; i++) s.publier('partie.ouverte', { interactif: JEU, exposition: null });
    await attendre(40);
    assert.deepEqual([s.lectures(), recues], [2, [0, 1]]);
    arret();
    s.publier('partie.fermee', { interactif: JEU, exposition: null });
    await attendre(30);
    assert.equal(s.lectures(), 2, 'arrêtée');
});

test('liste suivie : ouvre la présence si la page ne la suit pas, et la referme ; jamais avec presence: false', async () => {
    const s = serveur();
    const arret = page(s, 'Nour').api.multijoueur.ouvertes.suivre({ interactif: JEU });
    await flush();
    assert.equal(s.connexions.filter((c) => !c.ferme).length, 1);
    arret();
    assert.equal(s.connexions.filter((c) => !c.ferme).length, 0);
    aFermer.push(page(s, 'Tom', { options: { presence: false } }).api.multijoueur.ouvertes.suivre({ interactif: JEU }));
    await flush();
    assert.equal(s.connexions.filter((c) => !c.ferme).length, 0, 'la page ne doit pas compter');
    assert.equal(s.lectures(), 2, 'la liste est lue quand même');
});

// --- Panneau « Rejouer avec d'autres » -----------------------------------------------------------

function panneau(p, options = {}) {
    const dom = new JSDOM('<main><div id="suite"></div></main>');
    const element = dom.window.document.querySelector('#suite');
    const r = p.api.multijoueur.rejouerAvecDautres({ partie: p.partie, element, ...options });
    aFermer.push(() => r.detruire());
    const bouton = (cle) => element.querySelector(`[data-cle="${cle}"]`);
    return { r, element, bouton, dom };
}

test('panneau : parties ouvertes du jeu, rejoindre, puis il laisse la place à la salle d’attente', async () => {
    const s = serveur();
    s.session = s.lobby('Malo', true);
    s.parties = [partieDe('Malo'), partieDe('<b>Inès</b>', { id: 'b'.repeat(24), joueurs: 3, titre: 'Ville A' }), partieDe('Plein', { id: 'c'.repeat(24), joueurs: 4 })];
    const seul = [];
    const rejointes = [];
    const { element, bouton } = panneau(page(s, 'Nour'), { texte: 'À plusieurs, c’est mieux.', seul: () => seul.push(1), rejointe: (e) => rejointes.push(e.etape) });
    assert.match(element.textContent, /Recherche des parties ouvertes/);
    await flush();
    const lignes = [...element.querySelectorAll('li')].map((li) => li.textContent);
    assert.equal(lignes.length, 2, 'une partie complète n’est pas proposée');
    assert.match(lignes[0], /Partie de Malo.*2 places libres.*Rejoindre la partie de Malo/);
    assert.ok(!lignes[0].includes('Jeu test'), 'le nom du jeu n’est pas répété');
    assert.match(lignes[1], /Partie de <b>Inès<\/b>.*Ville A.*1 place libre/, 'pseudo inséré comme texte ; étape dite si elle a son nom');
    assert.equal(element.querySelector('b'), null);
    assert.equal(bouton('creer').textContent, 'Créer une partie ouverte');
    assert.equal(bouton('retour').textContent, 'Retour à l’accueil', 'sans exposition');
    bouton('seul').click();
    assert.equal(seul.length, 1);

    bouton(ID).click();
    assert.equal(bouton(ID).getAttribute('aria-busy'), 'true');
    await flush();
    assert.deepEqual([rejointes, element.hidden, element.children.length], [['lobby'], true, 0]);
});

test('panneau : créer une partie ouverte ; partie commencée entre-temps : message et liste relue', async () => {
    const s = serveur();
    s.parties = [partieDe('Malo')];
    const p = page(s, 'Nour');
    const { element, bouton } = panneau(p, { creer: { options: { niveau: 2 } }, retour: false });
    await flush();
    assert.equal(bouton('seul'), null, 'sans l’option seul');
    assert.equal(bouton('retour'), null);
    s.parties = [];
    bouton(ID).focus();
    bouton(ID).click();
    await flush();
    assert.match(element.querySelector('[role=alert]').textContent, /vient de commencer/);
    assert.equal(element.querySelectorAll('li').length, 0);
    assert.equal(element.ownerDocument.activeElement.tagName, 'H2', 'le focus reste dans le panneau');
    assert.match(element.textContent, /Aucune partie n'attend/);
    bouton('creer').click();
    await flush();
    const creation = s.appels.find((a) => a.chemin === '/api/session/create');
    assert.equal(creation.corps.ouverte, true);
    assert.equal(s.appels.some((a) => a.chemin.endsWith('/reglages') && a.corps.options.niveau === 2), true);
    assert.equal(p.partie.etat().ouverte && element.hidden, true);
});

test('panneau : compte caché → nombre et « Me montrer aux autres » ; invité et borne → nombre et partie avec un code', async () => {
    const s = serveur();
    s.parties = [partieDe('Malo'), partieDe('Inès', { id: 'b'.repeat(24) })];
    s.total = 1;
    const cache = panneau(page(s, 'Tom', { montre: false }));
    await flush();
    assert.match(cache.element.textContent, /2 parties attendent des joueurs\. Pour voir.*montre-toi/);
    assert.deepEqual([cache.element.querySelectorAll('li').length, cache.bouton('creer').textContent], [0, 'Créer une partie']);
    cache.bouton('montrer').click();
    await flush();
    assert.deepEqual([s.profils.Tom, cache.element.querySelectorAll('li').length, cache.bouton('montrer')], [true, 2, null]);

    const p = page(s, 'Zoé', { montre: null });
    const invite = panneau(p);
    await flush();
    assert.match(invite.element.textContent, /1 partie ouverte au musée en ce moment/);
    assert.equal(invite.bouton('montrer'), null);
    invite.bouton('creer').click();
    await flush();
    assert.deepEqual([p.partie.etat().etape, p.partie.etat().ouverte], ['lobby', false]);

    const b = page(s, 'Jade');
    b.api.auth.memoriser = false;
    const borne = panneau(b);
    await flush();
    assert.deepEqual([borne.r.modele().acces, borne.bouton('retour')], ['invite', null]);
});

test('panneau : « Rejoindre avec un code », sur place ; code inconnu ou partie complète : la saisie reste', async () => {
    const s = serveur();
    s.session = s.lobby('Malo', false);
    s.parties = [partieDe('Zed')];
    const rejointes = [];
    const p = page(s, 'Nour');
    const { element, bouton, dom, r } = panneau(p, { seul: () => {}, rejointe: (e) => rejointes.push(e.code) });
    const actif = () => dom.window.document.activeElement.getAttribute('data-cle');
    const saisir = (texte) => {
        bouton('code').value = texte;
        bouton('code').dispatchEvent(new dom.window.Event('input'));
    };
    const envoyer = async () => {
        element.querySelector('form').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
        await flush();
    };
    await flush();
    assert.equal(r.modele().saisie, null);
    bouton('par-code').focus();
    bouton('par-code').click();
    assert.equal(actif(), 'code', 'le clavier s’ouvre sur la saisie');
    assert.equal(element.querySelectorAll('li').length, 0, 'la saisie remplace la liste');
    bouton('annuler-code').focus();
    bouton('annuler-code').click();
    assert.deepEqual([actif(), element.querySelectorAll('li').length], ['par-code', 1]);

    bouton('par-code').click();
    const champ = bouton('code');
    saisir('k7-');
    assert.deepEqual([champ.value, bouton('valider').disabled], ['K7', true]);
    assert.match(element.textContent, /Encore 2 caractères/);
    await envoyer();
    s.parties = [];
    s.publier('partie.ouverte', {}); // la liste change pendant la frappe
    await attendre(40);
    assert.equal(bouton('code'), champ, 'même champ : le clavier du téléphone ne se referme pas');
    assert.equal(s.appels.some((a) => a.chemin.startsWith('/api/session/code/')), false, 'code incomplet : rien n’est envoyé');

    saisir('ZZZZ');
    await envoyer();
    assert.match(element.querySelector('[role=status]').textContent, /Aucune partie en attente avec ce code/);
    saisir('K7P2');
    s.refus = { status: 409, body: { error: 'Complète', code: 'GROUPE_COMPLET' } };
    await envoyer();
    assert.deepEqual([bouton('code'), element.hidden, rejointes], [champ, false, []]);
    assert.ok(element.querySelector('.nv-entree__etat--erreur').textContent);
    s.refus = null;
    await envoyer();
    assert.deepEqual([rejointes, element.hidden, element.children.length, p.partie.etat().etape], [['K7P2'], true, 0, 'lobby']);
});

test('panneau : code refusé depuis une partie finie, elle n’est pas quittée ; accepté, elle l’est après', async () => {
    const s = serveur();
    const p = page(s, 'Nour');
    await p.partie.creer('Nour');
    p.partie.changer({ ...p.partie.courant, etape: 'terminee', groupe: '#FINI' });
    s.session = s.lobby('Malo', false); // la partie d'un autre, à rejoindre par son code
    const etapes = [];
    p.partie.onChange((e, avant) => { if (e.etape !== avant.etape) etapes.push(e.etape); });
    const { r } = panneau(p);
    r.demanderCode();
    r.saisirCode('ZZZZ');
    await r.rejoindreParCode();
    assert.deepEqual([p.partie.etat().etape, etapes], ['terminee', []], 'le jeu garde son écran de fin');
    assert.equal(s.appels.some((a) => a.chemin.endsWith('/leave')), false);
    r.saisirCode('K7P2');
    await r.rejoindreParCode();
    await flush();
    assert.deepEqual(etapes, ['hors', 'lobby']);
    assert.equal(s.appels.filter((a) => a.chemin.endsWith('/leave')).length, 1);
});

test('panneau : au-delà de quatre parties, dit combien il en reste ; masqué pendant une partie, partie obligatoire', async () => {
    const s = serveur();
    s.parties = Array.from({ length: 6 }, (_, i) => partieDe(`J${i}`, { id: String(i).repeat(24) }));
    const p = page(s, 'Nour');
    const { element, r } = panneau(p);
    await flush();
    assert.equal(element.querySelectorAll('li').length, 4);
    assert.match(element.textContent, /Et 2 autres parties ouvertes\./);
    await p.partie.creer('Nour');
    assert.equal(r.modele().visible, false);
    assert.throws(() => p.api.multijoueur.rejouerAvecDautres({}), (e) => NavinumAPI.erreurs.est(e, 'VALIDATION'));
});

test('écrans rendus : interrupteur accessible, joueur à retirer nommé, bouton « Me montrer aux autres »', async () => {
    const s = serveur();
    const p = page(s, 'Malo');
    const entree = entreeDe(p);
    const dom = new JSDOM('<div id="e"></div>');
    const element = dom.window.document.querySelector('#e');
    aFermer.push(entree.afficher(element));
    await entree.creer();
    await flush();
    const interrupteur = () => element.querySelector('input[role=switch]');
    assert.deepEqual([interrupteur().checked, interrupteur().getAttribute('aria-label')], [false, 'Partie ouverte']);
    interrupteur().focus();
    interrupteur().click();
    await flush();
    assert.equal(interrupteur().checked, true);
    assert.equal(dom.window.document.activeElement, interrupteur(), 'focus gardé');
    assert.match(element.querySelector('.nv-entree__ouverte-etat').textContent, /Affichée dans le portail/);
    s.session.players.push({ name: 'Nour', score: 0, isLeader: false, ouverte: true });
    p.partie.recevoir(JSON.parse(JSON.stringify(s.session)));
    const retirer = element.querySelector('[data-cle="retirer-Nour"]');
    assert.equal(retirer.textContent, 'Retirer Nour de la partie');
    retirer.click();
    await flush();
    assert.equal(element.querySelectorAll('.nv-entree__joueur').length, 1);
});

test('partie d’un rendez-vous (#501) : titre et heure dans la liste ; le panneau l’annonce tant que personne n’est arrivé', async () => {
    const s = serveur();
    const rendezVous = { titre: 'Défi du soir', heure: '2026-12-24T18:00:00+01:00' };
    s.parties = [
        partieDe('x', { hote: null, joueurs: 0, rendezVous }), partieDe('Tom', { id: 'b'.repeat(24), joueurs: 1, rendezVous }),
        partieDe('Malo', { id: 'c'.repeat(24) }), partieDe('Inès', { id: 'd'.repeat(24), rendezVous: { titre: 'Sans heure' } }),
    ];
    const joueur = page(s, 'Nour');
    const { parties } = await joueur.api.multijoueur.ouvertes.lister();
    assert.deepEqual(parties.map((p) => p.rendezVous), [rendezVous, rendezVous, null, null]);
    assert.deepEqual([parties[0].hote.pseudo, parties[0].joueurs, parties[0].places], ['un visiteur', 0, 4]);
    const { element } = panneau(joueur);
    await flush();
    const lignes = [...element.querySelectorAll('li')].map((li) => li.textContent);
    assert.match(lignes[0], /^DDéfi du soir4 places libresRejoindre : Défi du soir$/);
    assert.match(lignes[1], /Partie de Tom.*Rejoindre la partie de Tom/);
});

test('panneau : « Partie d\'Élio », élision devant une voyelle', async () => {
    const s = serveur();
    s.parties = [partieDe('Élio')];
    const { element } = panneau(page(s, 'Nour'));
    await flush();
    assert.match(element.querySelector('li').textContent, /Partie d'Élio.*Rejoindre la partie d'Élio/);
});

test('depuis une partie finie (#503) : refus → l’écran de fin et le message restent ; réussite → l’ancienne est quittée après', async () => {
    const s = serveur();
    const p = page(s, 'Nour');
    await p.partie.creer('Nour');
    p.partie.changer({ ...p.partie.courant, groupe: '#FINI', etape: 'terminee' });
    const etapes = [];
    p.partie.onChange((e, avant) => { if (e.etape !== avant.etape) etapes.push(e.etape); });
    const departs = () => s.appels.filter((a) => a.chemin.endsWith('/leave')).map((a) => a.chemin);
    s.parties = [partieDe('Malo')];
    s.refus = { status: 409, body: { error: 'Partie complète', code: 'GROUPE_COMPLET' } };
    const { element, bouton } = panneau(p);
    await flush();
    bouton(ID).click();
    await flush();
    assert.deepEqual([p.partie.etat().etape, etapes, departs()], ['terminee', [], []], 'rien n’a bougé');
    assert.equal(element.hidden, false);
    assert.notEqual(element.querySelector('[role=alert]').textContent, '');

    bouton('creer').click();
    await flush();
    assert.deepEqual([etapes, departs()], [['hors', 'lobby'], ['/api/session/#FINI/leave']]);
    const appels = s.appels.map((a) => a.chemin);
    assert.ok(appels.lastIndexOf('/api/session/create') < appels.indexOf('/api/session/#FINI/leave'));
    assert.equal(p.partie.etat().groupe, '#K7P2');
});

/** Joueur au milieu d'une partie jouée seul, mise en réserve, devant les écrans communs. */
async function enReserve(s) {
    const p = page(s, 'Nour');
    await p.partie.creer('Nour');
    p.partie.changer({ ...p.partie.courant, etape: 'en_cours', groupe: '#SEUL', code: 'SEUL' });
    assert.equal(p.partie.mettreEnReserve(), true);
    const entree = entreeDe(p);
    const etapes = [];
    p.partie.onChange((e, avant) => { if (e.etape !== avant.etape) etapes.push(e.etape); });
    const departs = () => s.appels.filter((a) => a.chemin.endsWith('/leave')).map((a) => a.chemin);
    return { ...p, entree, etapes, departs };
}

test('partie en réserve (#786) : les écrans montrent le choix ; création refusée, code faux ou groupe complet, elle continue', async () => {
    const s = serveur();
    const { partie, entree, etapes, departs } = await enReserve(s);
    assert.deepEqual([entree.modele().ecran, partie.etat().enReserve], ['choix', true]);
    s.session = null;
    entree.choisirRejoindre();
    entree.saisir('ZZZZ');
    await entree.rejoindre();
    assert.match(entree.modele().erreur, /Aucune partie en attente/);
    s.refus = { status: 409, body: { error: 'Partie complète', code: 'GROUPE_COMPLET' } };
    await entree.rejoindre();
    assert.equal(entree.modele().ecran, 'rejoindre');
    entree.retour();
    partie.api.sessions.create = async () => { throw NavinumAPI.erreurs.creer('RESEAU'); };
    await entree.creer();
    assert.ok(entree.modele().erreur);
    await assert.rejects(partie.rejoindre('Classe', 'Nour'));
    await assert.rejects(partie.accepterInvitation('inv-1', 'Nour'));
    assert.deepEqual([partie.etat().etape, partie.etat().groupe, etapes, departs()], ['en_cours', '#SEUL', [], []]);

    assert.equal(partie.mettreEnReserve(false), false);
    assert.deepEqual([entree.modele().ecran, partie.etat().etape], [null, 'en_cours'], 'le joueur y revient');
});

test('partie en réserve (#786) : quittée une fois entré dans une autre, qui n’est pas en réserve ; « Autres jeux » ne la quitte pas', async () => {
    const s = serveur();
    const { partie, entree, etapes, departs } = await enReserve(s);
    partie.api.bandeau.retourPortail = () => 'portail';
    assert.equal(await entree.versPortail(), 'portail');
    assert.deepEqual(departs(), []);
    await entree.creer();
    await flush();
    assert.deepEqual([etapes, departs()], [['hors', 'lobby'], ['/api/session/#SEUL/leave']]);
    assert.deepEqual([partie.etat().groupe, partie.etat().enReserve, entree.modele().ecran], ['#K7P2', false, 'salle']);
    const appels = s.appels.map((a) => a.chemin);
    assert.ok(appels.lastIndexOf('/api/session/create') < appels.indexOf('/api/session/#SEUL/leave'));
    await partie.quitter();
    assert.equal(partie.mettreEnReserve(), false, 'hors d’une partie : sans effet');
    assert.equal(partie.etat().enReserve, false);
});

test('équipe : joueeSeul() ne compte pas les bots ; faux à plusieurs et hors d’une partie', () => {
    const { joueeSeul } = NavinumAPI.equipe;
    const [moi, bot, autre] = [{ nom: 'Nour' }, { nom: 'Pixel', bot: true }, { nom: 'Tom', parti: true }];
    assert.deepEqual([[moi], [moi, bot], [moi, autre], []].map((joueurs) => joueeSeul({ joueurs })), [true, true, false, false]);
    assert.equal(joueeSeul(null), false);
});

// --- Code refusé : en saisir un autre (#790) ---------------------------------------------------------

/** Champ du code manié comme par un navigateur : au curseur, sans dépasser `maxlength`, touche avant la saisie. */
function clavier(dom, champ) {
    const { Event, KeyboardEvent } = dom.window;
    const annoncer = () => champ.dispatchEvent(new Event('beforeinput', { bubbles: true, cancelable: true }));
    const inserer = (texte) => {
        annoncer();
        const [debut, fin] = [champ.selectionStart, champ.selectionEnd];
        const place = Number(champ.getAttribute('maxlength')) - (champ.value.length - (fin - debut));
        champ.setRangeText(texte.slice(0, Math.max(0, place)), debut, fin, 'end');
        champ.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const touche = (key) => champ.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    return {
        coller: inserer,
        reecrire: (valeur) => {
            annoncer();
            champ.value = valeur;
            champ.dispatchEvent(new Event('input', { bubbles: true }));
        },
        taper: (texte) => [...texte].forEach((c) => { touche(c); inserer(c); }),
        effacer: () => {
            touche('Backspace');
            const [debut, fin] = [champ.selectionStart, champ.selectionEnd];
            if (debut === fin && debut === 0) return;
            annoncer();
            champ.setRangeText('', debut === fin ? debut - 1 : debut, fin, 'end');
            champ.dispatchEvent(new Event('input', { bubbles: true }));
        },
        toucher: (position) => {
            champ.focus();
            champ.setSelectionRange(position, position);
            champ.click();
        },
    };
}

/** La saisie du code, ouverte : écrans d'entrée, écrans d'entrée avec une partie en réserve (#786), ou panneau. */
const SAISIES = {
    'écrans d’entrée': async (s) => {
        const p = page(s, 'Nour');
        return ouvrirEntree(entreeDe(p));
    },
    'écrans d’entrée, partie en réserve': async (s) => ouvrirEntree((await enReserve(s)).entree),
    'panneau « Rejouer avec d’autres »': async (s) => {
        const { element, dom, bouton } = panneau(page(s, 'Nour'));
        await flush();
        bouton('par-code').click();
        return { element, dom, rouvrir: () => { bouton('annuler-code').click(); bouton('par-code').click(); } };
    },
};
function ouvrirEntree(entree) {
    const dom = new JSDOM('<div id="e"></div>');
    const element = dom.window.document.querySelector('#e');
    aFermer.push(entree.afficher(element));
    entree.choisirRejoindre();
    return { element, dom, rouvrir: () => { entree.retour(); entree.choisirRejoindre(); } };
}

for (const [ou, ouvrir] of Object.entries(SAISIES)) {
    test(`code refusé (#790), ${ou} : un autre se saisit tout de suite, au clavier ou collé`, async () => {
        const s = serveur();
        const { element, dom, rouvrir } = await ouvrir(s);
        s.session = null; // aucun code n'est bon
        const champ = element.querySelector('[data-cle="code"]');
        const k = clavier(dom, champ);
        const cases = () => [...element.querySelectorAll('.nv-entree__case')].map((c) => c.textContent).join('');
        const active = () => [...element.querySelectorAll('.nv-entree__case')].findIndex((c) => c.classList.contains('nv-entree__case--active'));
        const etat = () => element.querySelector('[role=status].nv-entree__etat').textContent;
        const vu = (code, message) => {
            assert.deepEqual([cases(), champ.value], [code, code], 'le champ ne garde que ce que montrent les cases');
            assert.equal(champ.selectionStart, champ.value.length, 'curseur à la fin');
            assert.match(etat(), message);
        };
        const refuser = async () => {
            const valider = element.querySelector('[data-cle="valider"]');
            valider.focus();
            element.querySelector('form').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
            valider.blur(); // bouton désactivé pendant l'appel : le navigateur lui retire le focus
            await flush();
            assert.match(etat(), /Aucune partie en attente/);
        };
        const refus = /Aucune partie en attente/;

        k.taper('ZZZZ');
        k.taper('KKKKKK');
        vu('ZZZZ', /^$/); // en trop avant l'envoi : rien ne s'accumule, un seul effacement suffit
        k.effacer();
        vu('ZZZ', /Encore 1 caractère\./);
        k.taper('Z');

        await refuser();
        vu('ZZZZ', refus);
        assert.equal(dom.window.document.activeElement, champ, 'le focus revient au champ');
        assert.equal(active(), 0, 'la case du prochain caractère est montrée');
        k.taper('0');
        vu('ZZZZ', refus); // caractère qui n'existe pas dans un code
        k.taper('k');
        vu('K', /Encore 3 caractères/);
        assert.equal(active(), 1);
        k.taper('7qm');
        vu('K7QM', /^$/);

        await refuser();
        k.toucher(0); // toucher la gauche des cases
        k.effacer();
        vu('K7Q', /Encore 1 caractère\./);
        k.taper('M');

        for (const position of [4, 0, 2]) {
            await refuser();
            champ.setSelectionRange(position, position); // appui long : pas de clic
            k.coller(' ab-23 ');
            vu('AB23', /^$/);
            k.coller('K7QM');
            vu('K7QM', /^$/);
        }
        await refuser();
        champ.select();
        k.taper('B');
        vu('B', /Encore 3 caractères/);
        k.taper('BBB');
        await refuser();
        // Clavier Android : la composition réécrit tout le mot, sélection comprise
        champ.setSelectionRange(0, 4);
        k.reecrire('BBBBm');
        vu('M', /Encore 3 caractères/);
        k.effacer();
        k.taper('B');

        k.taper('BBB');
        await refuser();
        rouvrir();
        assert.deepEqual([cases(), element.querySelector('[data-cle="code"]').value], ['', ''], 'saisie rouverte : vide');
    });
}
