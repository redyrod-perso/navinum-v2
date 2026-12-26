/**
 * Jeu ouvert sur un écran du musée (#5), sur le bundle construit (dist/navinum-api.js) : joueur de l'écran, badges, « Toujours là ? »,
 * « Terminer », reprise sur un autre écran, réseau coupé.
 *
 *   npm run build:dev && npm test
 */
const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const NavinumAPI = require(path.join(__dirname, '..', 'dist', 'navinum-api.js'));

const LEA = { id: 'v1', pseudo: 'Léa', anonyme: false };
const POSTE = { id: 'p1', nom: 'Entrée', delaiPresence: 45, delaiFermeture: 15, lecteurBadge: true, mercure: null };
const COUPE = 'coupe';
const REVOQUE = { status: 401, body: { error: 'Refusé', code: 'NON_IDENTIFIE' } };
const refus = (status, code) => ({ status, body: { error: 'Refusé', code } });
const fetchNode = global.fetch;
let ouvertes = [];

afterEach(() => {
    ouvertes.forEach((api) => { api.bandeau.masquer(); api.poste.arreter(); });
    ouvertes = [];
    global.fetch = fetchNode;
    mock.timers.reset();
});

const souffler = async () => { for (let i = 0; i < 5; i += 1) await new Promise(setImmediate); };
const session = (visiteur) => ({ visiteur, token: `nvv2.${visiteur.id}`, expiresAt: new Date(Date.now() + 30 * 60000).toISOString() });

/** Jeu lancé. `serveur` : réponse de chaque appel (valeur ou fonction), modifiable en route ; `visiteur` : joueur du lancement. */
async function jeu({ poste = POSTE, visiteur = LEA, config = { modeBorne: true }, options = {}, garde = {} } = {}) {
    mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.parse('2026-12-25T10:00:00Z') });
    const { window } = new JSDOM('<button id="b">Jeu</button>', { url: 'https://jeux.navinum.test/?nv=abc' });
    window.matchMedia = () => ({ matches: false });
    const donnees = new Map(Object.entries(garde));
    const storage = { getItem: (k) => donnees.get(k) ?? null, setItem: (k, v) => donnees.set(k, v), removeItem: (k) => donnees.delete(k) };
    const contexte = { interactif: { id: 'i1' }, config, visiteur, poste, mercure: null };
    const serveur = {
        abc: contexte, joueur: visiteur ? session(visiteur) : REVOQUE, visiteur: contexte, moi: { visiteur }, badge: { etat: 'occupe' }, fin: null,
        invite: session({ id: 'v9', pseudo: 'Nina', anonyme: true }), deconnexion: null,
    };
    const appels = [];
    global.fetch = async (url, init = {}) => {
        const action = new URL(url).pathname.split('/').pop();
        appels.push({ action, corps: init.body ? JSON.parse(init.body) : null });
        let r = serveur[action] === undefined ? refus(404, 'INTROUVABLE') : serveur[action];
        if (typeof r === 'function') r = await r();
        if (r === COUPE) throw new TypeError('fetch failed');
        if (r === null) r = { status: 204, body: '' };
        if (!r.status) r = { status: 200, body: r };
        return { ok: r.status < 300, status: r.status, headers: { get: () => (r.body ? 'application/json' : null) }, json: async () => r.body, text: async () => '' };
    };
    const heure = { ms: 0 };
    const pages = [];
    const api = new NavinumAPI({
        baseURL: 'https://navinum.test', storage, incidents: false, journalTempsReel: false, retryDelay: 1, fenetre: window, horloge: () => heure.ms,
        quitterPour: (url) => pages.push(url), ...options,
    });
    ouvertes.push(api);
    await api.launch('abc');
    let frappe = 1000;
    const touche = (key) => {
        const e = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        Object.defineProperty(e, 'timeStamp', { value: frappe += 5 });
        window.document.body.dispatchEvent(e);
    };
    const doc = window.document;
    const visible = (sel) => { const el = doc.querySelector(sel); return el && !el.hidden ? el.textContent : null; };
    return {
        api, window, doc, serveur, appels, pages, donnees,
        envois: (action) => appels.filter((a) => a.action === action),
        avis: () => visible('.nv-avis'),
        fin: () => visible('.nv-fin-session'),
        question: () => doc.querySelector('.nv-presence'),
        bouton: (texte) => [...doc.querySelectorAll('button')].find((b) => b.textContent === texte),
        badge: async (numero = 'A1B2C3') => { frappe += 1000; [...numero].forEach(touche); touche('Enter'); await souffler(); },
        passe: async (secondes) => {
            for (let i = 0; i < secondes * 4; i += 1) { heure.ms += 250; mock.timers.tick(250); if (i % 4 === 3) await souffler(); }
            await souffler();
        },
    };
}

test('jeu hors d’un écran du musée (#5) : rien ne change', async () => {
    const e = await jeu({ poste: null });
    assert.equal(e.api.poste.actif, false);
    assert.equal(await e.api.auth.joueurDeBorne(), null);
    await e.api.poste.terminer();
    await e.badge();
    await e.passe(120);
    assert.deepEqual([e.pages, e.envois('badge'), e.envois('fin'), e.envois('joueur')], [[], [], [], []]);
    assert.equal(e.doc.querySelector('.nv-avis, .nv-fin-session, .nv-presence'), null);
    assert.notEqual(e.api.config.storage, null);
});

test('joueurDeBorne : le joueur de l’écran, en mode borne aussi ; null s’il n’y en a pas', async () => {
    const e = await jeu();
    const joueur = await e.api.auth.joueurDeBorne();
    assert.deepEqual([joueur.pseudo, joueur.rattache], ['Léa', true]);
    assert.equal((await e.api.auth.joueurDeBorne()).id, 'v1');
    assert.equal(e.envois('joueur').length, 1, 'remis une seule fois');
    assert.deepEqual([...e.donnees.keys()], []);

    mock.timers.reset();
    const libre = await jeu({ visiteur: null });
    assert.equal(await libre.api.auth.joueurDeBorne(), null);

    mock.timers.reset();
    const recharge = await jeu();
    recharge.serveur.joueur = REVOQUE; // page rechargée : déjà remis
    assert.equal(await recharge.api.auth.joueurDeBorne(), null);
});

test('« Terminer » : jeu prévenu, session fermée, puis /poste ; une seule fois', async () => {
    const e = await jeu();
    await e.api.auth.joueurDeBorne();
    const ordre = [];
    e.serveur.fin = () => { ordre.push('fin'); return null; };
    e.api.poste.surFermeture(async ({ motif }) => {
        e.api.poste.terminer(); // rappelé par le jeu : sans effet de plus
        ordre.push(`${motif}:${e.api.auth.joueur()?.pseudo}`);
    });
    e.api.poste.surFermeture(() => { throw new Error('jeu en erreur'); });
    mock.method(console, 'error', () => {});
    e.api.poste.terminer();
    assert.equal(e.fin(), 'À bientôt\u00a0!', 'écran couvert tout de suite');
    await e.passe(1);
    console.error.mock.restore();
    assert.deepEqual(ordre, ['terminee:Léa', 'fin']);
    assert.deepEqual(e.pages, ['https://navinum.test/poste']);
    assert.equal(e.api.auth.joueur(), null);
});

test('jeu qui ne finit pas de s’arrêter : 2 s au plus', async () => {
    const e = await jeu();
    await e.api.auth.joueurDeBorne();
    e.api.poste.surFermeture(() => new Promise(() => {}));
    e.api.poste.terminer();
    await e.passe(1);
    assert.equal(e.envois('fin').length, 0);
    await e.passe(2);
    assert.equal(e.pages.length, 1);
});

test('réseau coupé : l’écran est couvert, la page n’est quittée qu’une fois la session fermée', async () => {
    const e = await jeu();
    await e.api.auth.joueurDeBorne();
    e.serveur.fin = COUPE;
    e.api.poste.terminer();
    await e.passe(8);
    assert.deepEqual([e.pages, e.api.auth.joueur()], [[], null]);
    assert.ok(e.envois('fin').length >= 2);
    e.serveur.fin = null;
    await e.passe(6);
    assert.equal(e.pages.length, 1);
});

test('partie à plusieurs : la place est rendue, avec le lancement pour preuve', async () => {
    const e = await jeu();
    await e.api.auth.joueurDeBorne();
    const ordre = [];
    e.api.bandeau.suivrePartie({ etat: () => ({ etape: 'en_cours' }), onChange: () => () => {}, quitter: async () => { ordre.push('quitter'); } });
    e.api.bandeau.suivrePartie({ etat: () => ({ etape: 'hors' }), onChange: () => () => {}, quitter: async () => { ordre.push('hors'); } });
    e.serveur.fin = () => { ordre.push('fin'); return null; };
    await Promise.all([e.api.poste.terminer(), e.passe(1)]);
    assert.deepEqual(ordre, ['quitter', 'fin']);

    const partie = e.api.multijoueur.partie();
    partie.courant = { ...partie.courant, etape: 'en_cours', groupe: '#ABCD', moi: 'Léa' };
    e.serveur.leave = { status: 'ok' };
    await partie.quitter();
    assert.deepEqual(e.envois('leave')[0].corps, { playerName: 'Léa', launchToken: 'abc' });
});

test('autre badge en pleine partie : « Je continue » ne change rien', async () => {
    const e = await jeu();
    await e.api.auth.joueurDeBorne();
    await e.badge();
    assert.deepEqual(e.envois('badge').map((a) => a.corps), [{ numero: 'A1B2C3', remplacer: false }]);
    assert.match(e.question().textContent, /Un autre badge vient de passer.*10 secondes/);
    assert.doesNotMatch(e.doc.body.textContent, /Léa|A1B2C3/, 'aucun pseudo, aucun numéro');
    await e.passe(4);
    e.bouton('Je continue').click();
    await e.passe(12);
    assert.deepEqual([e.question(), e.pages, e.envois('badge').length], [null, [], 1]);
    assert.equal(e.api.auth.joueur().pseudo, 'Léa');
});

test('autre badge : place laissée sur réponse, ou sans réponse après 10 s', async () => {
    for (const reponse of ['Laisser la place', null]) {
        const e = await jeu();
        await e.api.auth.joueurDeBorne();
        const motifs = [];
        e.api.poste.surFermeture(({ motif }) => { motifs.push([motif, e.envois('badge').length]); });
        await e.badge();
        e.serveur.badge = { etat: 'connecte' };
        if (reponse) e.bouton(reponse).click();
        else { await e.passe(9); assert.equal(e.envois('badge').length, 1); }
        await e.passe(2);
        assert.deepEqual(motifs, [['autre_badge', 1]], 'jeu prévenu avant le changement de session');
        assert.deepEqual(e.envois('badge')[1].corps, { numero: 'A1B2C3', remplacer: true });
        assert.deepEqual([e.pages.length, e.envois('fin').length], [1, 0]);
        mock.timers.reset();
    }
});

test('place laissée mais changement refusé : la session est au moins fermée', async () => {
    const e = await jeu();
    await e.api.auth.joueurDeBorne();
    await e.badge();
    e.serveur.badge = refus(404, 'BADGE_INCONNU');
    e.bouton('Laisser la place').click();
    await e.passe(1);
    assert.deepEqual([e.envois('fin').length, e.pages.length], [1, 1]);
});

test('badge du joueur, inconnu, réseau coupé, lancement périmé', async () => {
    const e = await jeu();
    await e.api.auth.joueurDeBorne();
    for (const [badge, avis] of [
        [{ etat: 'connecte' }, /Tu joues déjà, Léa/], [refus(404, 'BADGE_INCONNU'), /pas reconnu. Demande à l’accueil/], [COUPE, /Repasse ton badge/],
    ]) {
        e.serveur.badge = badge;
        await e.badge(`AB${100000 + e.appels.length}`);
        await e.passe(1);
        assert.match(e.avis(), avis);
    }
    await e.passe(7);
    assert.deepEqual([e.avis(), e.pages], [null, []]);
    e.serveur.badge = refus(403, 'POSTE_REQUIS');
    await e.badge('FEDCBA');
    await e.passe(1);
    assert.equal(e.pages.length, 1);
});

test('« connecte » alors que la session du joueur est fermée : un autre a pris l’écran', async () => {
    const e = await jeu();
    await e.api.auth.joueurDeBorne();
    e.serveur.badge = { etat: 'connecte' };
    e.serveur.moi = REVOQUE;
    await e.badge();
    await e.passe(1);
    assert.equal(e.pages.length, 1);
});

test('personne en place : un badge prend l’écran sans question', async () => {
    for (const etat of ['connecte', 'pseudo']) {
        const e = await jeu({ visiteur: null });
        e.serveur.badge = { etat };
        await e.badge();
        await e.passe(1);
        assert.deepEqual([e.envois('badge')[0].corps.remplacer, e.question(), e.pages.length], [true, null, 1]);
        mock.timers.reset();
    }
});

test('jeu qui écoute les badges : ils sont pour lui, et comptent comme une action', async () => {
    const e = await jeu();
    await e.api.auth.joueurDeBorne();
    const recus = [];
    const arreter = e.api.rfid.surBadge(({ badge }) => recus.push(badge));
    await e.passe(40);
    e.api.rfid.lecteur.remettre('surBadge', { source: 'nfc', numero: 'A1B2C3', identifiant: null });
    await e.passe(10);
    assert.deepEqual([recus.length, e.envois('badge').length, e.question()], [1, 0, null]);
    arreter();
    await e.badge('D4E5F6');
    assert.equal(e.envois('badge').length, 1);
});

test('« Toujours là ? » dans un jeu, puis fin ; signalerActivite l’évite', async () => {
    const e = await jeu();
    await e.api.auth.joueurDeBorne();
    await e.passe(30);
    e.api.poste.signalerActivite();
    await e.passe(44);
    assert.equal(e.question(), null);
    await e.passe(2);
    assert.match(e.question().textContent, /Toujours là/);
    await e.passe(15);
    assert.deepEqual([e.envois('fin').length, e.pages.length], [1, 1]);
});

test('écran de fin d’un invité déconnecté : quitté aussi, sans question ; accueil jamais touché : laissé', async () => {
    const e = await jeu({ visiteur: null });
    await e.passe(120);
    assert.deepEqual(e.pages, [], 'personne n’y a touché');
    await e.api.auth.connecter({ pseudo: 'Nina', memoriser: false });
    await e.api.auth.deconnecter();
    await e.passe(50);
    assert.equal(e.question(), null);
    await e.passe(11);
    assert.equal(e.pages.length, 1);
});

test('session fermée ailleurs, sans hub : relue toutes les 20 s, réseau coupé sans effet', async () => {
    const e = await jeu();
    await e.api.auth.joueurDeBorne();
    e.serveur.moi = COUPE;
    await e.passe(21);
    assert.deepEqual(e.pages, []);
    e.serveur.moi = REVOQUE;
    await e.passe(22);
    assert.deepEqual([e.pages.length, e.envois('fin').length], [1, 0]);
});

test('repris sur un autre écran : message 4 s, puis /poste', async () => {
    const e = await jeu({ poste: { ...POSTE, mercure: { hub: 'https://hub.test/', jeton: 'j', topic: '/navinum/poste/p1' } } });
    let suivi;
    e.api.tempsReel.suivre = (mercure, rappels) => { suivi = { mercure, rappels }; return () => {}; };
    assert.equal(suivi, undefined, 'pas d’écoute sans joueur');
    await e.api.auth.joueurDeBorne();
    assert.deepEqual(suivi.mercure.topics, { poste: '/navinum/poste/p1' });
    assert.equal((await suivi.rappels.renouveler()).topic, '/navinum/poste/p1');
    suivi.rappels.onEvenement({ type: 'session.fermee', donnees: { motif: 'autre_ecran' } });
    assert.equal(e.fin(), 'Tu joues maintenant sur un autre écran.');
    await e.passe(3);
    assert.deepEqual(e.pages, []);
    await e.passe(2);
    assert.deepEqual([e.pages.length, e.envois('fin').length], [1, 0]);
});

test('« Retour » du navigateur : une page ressortie de la mémoire va à /poste', async () => {
    const e = await jeu();
    const revenir = (persisted) => e.window.dispatchEvent(Object.assign(new e.window.Event('pageshow'), { persisted }));
    revenir(false);
    assert.deepEqual(e.pages, []);
    revenir(true);
    assert.deepEqual(e.pages, ['https://navinum.test/poste']);
});

test('bandeau : « Terminer » avec un joueur, ni profil ni « Ce n’est pas moi » ; ailleurs, comme avant', async () => {
    const e = await jeu({ visiteur: null });
    e.api.bandeau.afficher({ document: e.doc });
    const terminer = e.doc.querySelector('.nv-coin--terminer');
    const cache = (sel) => e.doc.querySelector(sel).hidden;
    assert.equal(terminer.hidden, true, 'personne en place');
    const actions = () => [...e.doc.querySelectorAll('.nv-profil__action')].map((b) => b.hidden);
    assert.deepEqual(actions(), [true, true, true], 'ni pseudo, ni connexion, ni compte sur l’écran (#677)');
    await e.api.auth.connecter({ pseudo: 'Nina', memoriser: false });
    assert.deepEqual([terminer.hidden, cache('.nv-profil__pas-moi'), cache('.nv-profil__lien'), cache('.nv-profil__credits')], [false, true, true, true]);
    assert.deepEqual(actions(), [true, true, true]);
    e.api.bandeau.profil(true);
    assert.equal(e.api.bandeau.etat().profilOuvert, false);
    terminer.click();
    await e.passe(1);
    assert.equal(e.pages.length, 1);

    mock.timers.reset();
    const o = await jeu({ poste: null, config: {} });
    await o.api.auth.reprendre();
    o.api.bandeau.afficher({ document: o.doc });
    const montre = (sel) => !o.doc.querySelector(sel).hidden;
    assert.deepEqual(['.nv-coin--terminer', '.nv-profil__pas-moi', '.nv-profil__lien', '.nv-profil__credits'].map(montre), [false, true, true, true]);
});

const GARDE = { 'navinum.visiteur': JSON.stringify({ id: 'v0', pseudo: 'Ancien', appareil: 'nva1.x' }), 'navinum.partie': '{}', autre: '1' };

test('écran enregistré après avoir servi : le joueur gardé avant par un jeu est effacé du navigateur', async () => {
    assert.deepEqual([...(await jeu({ visiteur: null, garde: GARDE })).donnees.keys()], ['autre']);
});

test('appareil ordinaire : le joueur gardé par un jeu reste dans le navigateur', async () => {
    assert.equal((await jeu({ poste: null, visiteur: null, garde: GARDE })).donnees.size, 3);
});

test('« Terminer » juste après la fin : la session attend les gains en cours d’envoi', async () => {
    const e = await jeu();
    await e.api.auth.joueurDeBorne();
    let repondre;
    e.serveur.events = () => new Promise((suite) => { repondre = () => suite({ rattache: true, gamification: { xp: [], medailles: [] } }); });
    const gains = e.api.gamification.evenement('jeu.termine', { score: 3 });
    e.api.poste.terminer();
    await e.passe(1);
    assert.equal(e.envois('fin').length, 0, 'gains pas encore reçus');
    repondre();
    await e.passe(1);
    assert.ok(await gains);
    assert.deepEqual([e.envois('fin').length, e.pages.length], [1, 1]);
});

test('gains en cours d’envoi, serveur muet : l’écran est rendu après 2 s', async () => {
    const lent = await jeu();
    await lent.api.auth.joueurDeBorne();
    lent.serveur.events = () => new Promise(() => {});
    lent.api.gamification.evenement('jeu.termine', { score: 3 });
    lent.api.poste.terminer();
    await lent.passe(4);
    assert.deepEqual([lent.envois('fin').length, lent.pages.length], [1, 1]);
});

for (const poste of [POSTE, null]) {
    test(`invitations et joueurs présents (#5) : ${poste ? 'rien sur un écran du musée, réservé au compte' : 'inchangés sur un appareil ordinaire'}`, async () => {
        const e = await jeu({ poste });
        if (poste) await e.api.auth.joueurDeBorne();
        else e.api.auth.placer({ ...LEA, token: 'nvv2.v1' });
        assert.equal(e.api.auth.joueur().token, 'nvv2.v1');
        const recues = [];
        e.api.multijoueur.invitations.suivre({}, (liste) => recues.push(liste))();
        await souffler();
        const entree = e.api.multijoueur.entree(e.api.multijoueur.partie({ interactif: 'i1' }), { nom: 'Léa' });
        assert.equal(entree.estCompte(), !poste);
        assert.equal(Boolean(e.api.multijoueur.ouvertes.jetonCompte()), !poste);
        assert.equal(e.envois('invitations').length, poste ? 0 : 1);
        if (poste) assert.deepEqual(recues, [[]]);
    });
}
