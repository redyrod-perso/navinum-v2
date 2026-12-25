/**
 * Écran enregistré du musée (#5), sur le bundle construit (dist/navinum-api.js) : session tenue par le serveur, badges, canal,
 * inactivité, réseau coupé, rien du joueur dans le navigateur.
 *
 *   npm run build:dev && npm test
 */
const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const NavinumAPI = require(path.join(__dirname, '..', 'dist', 'navinum-api.js'));

const LEA = { id: 'v1', pseudo: 'Léa', anonyme: false };
const TOM = { id: 'v2', pseudo: 'Tom', anonyme: false };
const REGLAGES = { delaiPresence: 45, delaiFermeture: 15, lecteurBadge: true, mercure: null };
const fetchNode = global.fetch;
let ouvertes = [];

afterEach(() => {
    ouvertes.forEach((api) => api.poste.arreter());
    ouvertes = [];
    global.fetch = fetchNode;
    mock.timers.reset();
});

const souffler = async () => { for (let i = 0; i < 30; i += 1) await Promise.resolve(); };
const libre = { etat: 'libre' };
const connecte = (visiteur, portee = 'jeu') => ({
    etat: 'connecte', visiteur, portee, token: `nvv2.${visiteur.id}`, expiresAt: new Date(Date.now() + 30 * 60000).toISOString(),
});
const refus = (status, code) => ({ status, body: { error: 'Refusé', code } });
const COUPE = 'coupe';

/** Portail ouvert sur un écran du musée. `serveur` : réponse de chaque action (valeur, ou fonction), modifiable en route. */
function ecran({ session = libre, options = {}, garde = {}, reglages = REGLAGES } = {}) {
    const { window } = new JSDOM('<button id="b">Jeu</button>', { url: 'https://navinum.test' });
    window.matchMedia = () => ({ matches: false }); // écran tactile : le réglage du poste fait foi
    const manettes = [];
    window.navigator.getGamepads = () => manettes;
    const donnees = new Map(Object.entries(garde));
    const storage = { getItem: (k) => donnees.get(k) ?? null, setItem: (k, v) => donnees.set(k, v), removeItem: (k) => donnees.delete(k) };
    const serveur = { session, badge: libre, pseudo: libre, fin: null };
    const appels = [];
    global.fetch = async (url, init = {}) => {
        const chemin = new URL(url).pathname;
        const action = chemin.replace('/api/poste/', '');
        appels.push({ action, corps: init.body ? JSON.parse(init.body) : null });
        let r = serveur[action] === undefined ? refus(404, 'INTROUVABLE') : serveur[action];
        if (typeof r === 'function') r = await r();
        if (r === COUPE) throw new TypeError('fetch failed');
        if (r === null) r = { status: 204, body: '' };
        if (!r.status) r = { status: 200, body: action === 'session' ? { ...r, poste: reglages } : r };
        return { ok: r.status < 300, status: r.status, headers: { get: () => (r.body ? 'application/json' : null) }, json: async () => r.body, text: async () => '' };
    };
    const heure = { ms: 0 };
    const api = new NavinumAPI({
        baseURL: 'https://navinum.test', storage, incidents: false, journalTempsReel: false, poste: true, fenetre: window, horloge: () => heure.ms, ...options,
    });
    ouvertes.push(api);
    const recus = [];
    for (const nom of ['lecture', 'connecte', 'pseudo', 'refuse', 'hors-ligne', 'presence', 'ferme']) api.poste.sur(nom, (d) => recus.push([nom, d]));
    let frappe = 1000;
    const touche = (key) => {
        const e = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        Object.defineProperty(e, 'timeStamp', { value: frappe += 5 });
        window.document.body.dispatchEvent(e);
    };
    return {
        api, window, serveur, appels, recus, donnees, manettes, doc: window.document,
        noms: () => recus.map(([nom]) => nom),
        envois: (action) => appels.filter((a) => a.action === action),
        badge: async (numero = 'A1B2C3') => { frappe += 1000; [...numero].forEach(touche); touche('Enter'); await souffler(); },
        /** Le temps passe : horloge de l'inactivité et minuteurs. */
        passe: async (secondes) => {
            for (let i = 0; i < secondes * 4; i += 1) { heure.ms += 250; mock.timers.tick(250); if (i % 4 === 3) await souffler(); }
        },
    };
}
const horloge = () => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.parse('2026-12-25T10:00:00Z') });

test('poste (#5) : hors d’un écran du musée, rien ne change', async () => {
    const e = ecran({ options: { poste: false } });
    assert.equal(e.api.poste.actif, false);
    assert.deepEqual(e.api.auth.modes(), ['invite', 'compte', 'oauth']);
    assert.equal(await e.api.poste.demarrer(), null);
    await e.api.poste.terminer();
    await e.badge();
    assert.deepEqual(e.appels, []);
    assert.notEqual(e.api.config.storage, null);
});

test('poste : lit la session, rien du joueur dans le navigateur', async () => {
    const e = ecran({ session: connecte(LEA), garde: { 'navinum.visiteur': '{"pseudo":"Ancien","token":"x"}', 'navinum.partie': '{}', autre: '1' } });
    assert.deepEqual([...e.donnees.keys()], ['autre'], 'restes d’avant l’enregistrement effacés');
    const etats = [];
    const joueur = await e.api.poste.demarrer({ surEtat: (s) => etats.push([s.etat, s.joueur?.pseudo]) });
    assert.deepEqual([joueur.pseudo, joueur.mode, joueur.portee], ['Léa', 'rfid', 'jeu']);
    assert.deepEqual(etats, [['connecte', 'Léa']]);
    assert.equal((await e.api.auth.reprendre()).id, 'v1');
    assert.equal(e.envois('session').length, 1, 'le joueur connu n’est pas redemandé');
    assert.equal(e.api.auth.memoriser, false);
    await e.api.auth.deconnecter();
    assert.equal(e.envois('fin').length, 1, 'se déconnecter termine la session de l’écran');
    assert.deepEqual([...e.donnees.keys()], ['autre']);
});

test('poste : invité ou compte, le mode vient de la session', async () => {
    for (const [visiteur, mode] of [[{ ...LEA, anonyme: true }, 'invite'], [LEA, 'compte']]) {
        const e = ecran({ session: connecte(visiteur, 'compte') });
        assert.equal((await e.api.poste.demarrer()).mode, mode);
    }
});

test('poste : badge → « lecture » avant la réponse, puis « connecte » ; le numéro reste dans la librairie', async () => {
    const e = ecran();
    await e.api.poste.demarrer();
    let repondre;
    e.serveur.badge = () => new Promise((r) => { repondre = () => r(connecte(LEA)); });
    await e.badge();
    assert.deepEqual(e.noms(), ['lecture']);
    await e.badge('D4E5F6');
    assert.deepEqual(e.noms(), ['lecture'], 'un envoi à la fois');
    repondre();
    await souffler();
    assert.deepEqual(e.noms(), ['lecture', 'connecte']);
    assert.equal(e.recus[1][1].nouveau, true);
    assert.deepEqual(e.envois('badge').map((a) => a.corps), [{ numero: 'A1B2C3', remplacer: true }]);
    assert.doesNotMatch(JSON.stringify(e.recus), /A1B2C3/);
});

test('poste : badge laissé sur le lecteur, même badge, autre badge', async () => {
    const e = ecran({ session: connecte(LEA) });
    await e.api.poste.demarrer();
    e.serveur.badge = connecte(LEA);
    await e.badge();
    await e.badge();
    assert.equal(e.envois('badge').length, 1, 'relu aussitôt : un seul passage');
    assert.equal(e.recus.at(-1)[1].nouveau, false);
    e.serveur.badge = connecte(TOM);
    await e.badge('D4E5F6');
    assert.deepEqual([e.recus.at(-1)[1].joueur.pseudo, e.recus.at(-1)[1].nouveau], ['Tom', true]);
});

test('poste : cède la place à un jeu qui écoute et à une activation', async () => {
    const e = ecran({ session: connecte(LEA, 'compte') });
    await e.api.poste.demarrer();
    const arreter = e.api.rfid.surBadge(() => {});
    await e.badge();
    arreter();
    e.api.rfid.activer().catch(() => {});
    await e.badge('D4E5F6');
    assert.equal(e.envois('badge').length, 0);
    assert.deepEqual(e.recus, []);
});

test('poste : lecture NFC ouverte seule si elle a déjà été permise ici, sinon sur un geste', async () => {
    for (const [state, ouvertures] of [['granted', 1], ['prompt', 0]]) {
        const e = ecran();
        const lecteurs = [];
        e.window.NDEFReader = class { constructor() { lecteurs.push(this); } async scan() {} };
        e.window.navigator.permissions = { query: async () => ({ state }) };
        e.serveur.badge = connecte(LEA);
        await e.api.poste.demarrer();
        await souffler();
        assert.equal(lecteurs.length, ouvertures, state);
        if (state === 'prompt') await e.api.rfid.ouvrirNfc();
        lecteurs[0].onreading({ serialNumber: 'a1:b2:c3', message: { records: [] } });
        await souffler();
        assert.deepEqual(e.noms(), ['lecture', 'connecte']);
    }
});

test('poste sans lecteur de badges : aucun badge lu', async () => {
    const e = ecran({ reglages: { ...REGLAGES, lecteurBadge: false } });
    await e.api.poste.demarrer();
    await e.badge();
    assert.deepEqual(e.recus, []);
});

test('poste : badge refusé, réseau coupé, serveur en panne ; le joueur en place reste', async () => {
    const e = ecran({ session: connecte(LEA) });
    await e.api.poste.demarrer();
    e.serveur.badge = refus(404, 'BADGE_INCONNU');
    await e.badge('AAAAAA');
    assert.equal(e.recus.at(-1)[0], 'refuse');
    assert.equal(e.recus.at(-1)[1].code, 'BADGE_INCONNU');
    e.serveur.badge = COUPE;
    await e.badge('BBBBBB');
    assert.equal(e.recus.at(-1)[0], 'hors-ligne');
    e.serveur.badge = refus(503, null);
    await e.badge('CCCCCC');
    assert.equal(e.recus.at(-1)[0], 'hors-ligne');
    assert.equal(e.envois('badge').length, 3, 'rien n’est renvoyé tout seul');
    assert.equal(e.api.auth.joueur().pseudo, 'Léa');
});

test('poste : sans réponse, « hors-ligne » après 5 s', async () => {
    horloge();
    const e = ecran();
    await e.api.poste.demarrer();
    const { fetch } = global;
    global.fetch = (url, init) => (url.endsWith('/badge')
        ? new Promise((_, non) => { init.signal.addEventListener('abort', () => non(Object.assign(new Error(), { name: 'AbortError' }))); })
        : fetch(url, init));
    await e.badge();
    await e.passe(4);
    assert.deepEqual(e.noms(), ['lecture']);
    await e.passe(2);
    assert.deepEqual(e.noms(), ['lecture', 'hors-ligne']);
});

test('poste : premier passage, pseudo choisi ; trop tard, le badge est à repasser', async () => {
    const e = ecran({ session: connecte(TOM) });
    await e.api.poste.demarrer();
    e.serveur.badge = { etat: 'pseudo' };
    await e.badge();
    assert.deepEqual(e.recus.at(-1), ['pseudo', { precedent: true }]);
    assert.equal(e.api.auth.joueur(), null, 'le joueur précédent n’est plus là');
    e.serveur.pseudo = refus(400, 'VALIDATION');
    await assert.rejects(e.api.poste.choisirPseudo('x'));
    assert.equal(e.api.poste.etat, 'pseudo');
    e.serveur.pseudo = refus(409, 'BADGE_A_REPASSER');
    await assert.rejects(e.api.poste.choisirPseudo('Léa'));
    assert.equal(e.api.poste.etat, 'libre');
    e.serveur.pseudo = connecte(LEA);
    assert.equal((await e.api.poste.choisirPseudo('Léa')).pseudo, 'Léa');
    assert.equal(e.recus.at(-1)[0], 'connecte');
});

test('poste : connecter({ mode: "rfid" }) attend le badge', async () => {
    const e = ecran();
    await e.api.poste.demarrer();
    assert.ok(e.api.auth.modes().includes('rfid'));
    e.serveur.badge = refus(404, 'BADGE_INCONNU');
    const refusee = e.api.auth.connecter({ mode: 'rfid' }).catch((err) => NavinumAPI.erreurs.decrire(err).code);
    await souffler();
    await e.badge('AAAAAA');
    assert.equal(await refusee, 'BADGE_INCONNU');
    e.serveur.badge = connecte(LEA);
    const attente = e.api.auth.connecter({ mode: 'rfid' });
    await souffler();
    await e.badge();
    const joueur = await attente;
    assert.deepEqual([joueur.pseudo, joueur.mode], ['Léa', 'rfid']);
});

test('poste : « Toujours là ? » après 45 s, réponse, puis fermeture à 60 s', async () => {
    horloge();
    const e = ecran({ session: connecte(LEA) });
    await e.api.poste.demarrer();
    await e.passe(44);
    assert.equal(e.doc.querySelector('.nv-presence'), null);
    await e.passe(2);
    const vue = e.doc.querySelector('.nv-presence');
    assert.match(vue.textContent, /Toujours là \?.*1[45] secondes/s);
    e.window.dispatchEvent(new e.window.Event('pointermove'));
    assert.ok(e.doc.querySelector('.nv-presence'), 'un frôlement ne répond pas');
    vue.querySelector('button').click();
    assert.equal(e.doc.querySelector('.nv-presence'), null);
    assert.deepEqual(e.recus.at(-1), ['presence', { reste: null }]);
    await e.passe(59);
    assert.ok(!e.noms().includes('ferme'));
    await e.passe(2);
    assert.equal(e.recus.at(-1)[1].motif, 'inactivite');
    assert.equal(e.doc.querySelector('.nv-presence'), null);
    assert.equal(e.api.auth.joueur(), null);
    assert.equal(e.envois('fin').length, 1);
});

test('poste : toucher, clavier, manette et signalerActivite() comptent ; le réseau, non', async () => {
    horloge();
    const e = ecran({ session: connecte(LEA) });
    await e.api.poste.demarrer();
    const manette = { buttons: [{ pressed: false }], axes: [0, 0] };
    e.manettes.push(null, manette);
    const actions = [
        () => e.window.dispatchEvent(new e.window.Event('pointerdown')),
        () => e.window.dispatchEvent(new e.window.KeyboardEvent('keydown', { key: 'ArrowUp' })),
        async () => { manette.buttons[0].pressed = true; await e.passe(1); manette.buttons[0].pressed = false; },
        () => e.api.poste.signalerActivite(),
    ];
    for (const agir of actions) { await e.passe(40); await agir(); }
    await e.passe(40);
    assert.ok(!e.noms().includes('presence'));
    assert.ok(e.envois('session').length > 5, 'la session a été relue pendant ce temps');
    await e.passe(6);
    assert.ok(e.noms().includes('presence'));
});

test('poste libre : un formulaire laissé ouvert est vidé, un écran que personne n’a touché ne bouge pas', async () => {
    horloge();
    const e = ecran();
    await e.api.poste.demarrer();
    await e.passe(120);
    assert.deepEqual(e.recus, []);
    e.window.dispatchEvent(new e.window.Event('pointerdown'));
    await e.passe(61);
    assert.deepEqual(e.noms(), ['ferme'], 'sans « Toujours là ? » : personne ne joue');
});

test('poste : « Terminer » sans réseau vide l’écran tout de suite, puis ferme la session dès que possible', async () => {
    horloge();
    const e = ecran({ session: connecte(LEA) });
    await e.api.poste.demarrer();
    e.serveur.fin = COUPE;
    let pret = false;
    e.api.poste.sur('ferme', (d) => { d.pret.then(() => { pret = true; }); });
    const fin = e.api.poste.terminer();
    assert.equal(e.api.poste.terminer(), fin, 'une seule fin');
    assert.equal(e.api.auth.joueur(), null);
    assert.deepEqual(e.noms(), ['ferme']);
    await e.passe(6);
    assert.equal(pret, false);
    e.serveur.fin = null;
    await e.passe(6);
    assert.equal(pret, true);
    await e.badge();
    assert.deepEqual(e.noms(), ['ferme'], 'la page est à quitter : plus aucun badge lu');
});

test('poste sans canal : joueur parti ailleurs, vu en 20 s ; réseau coupé, il reste', async () => {
    horloge();
    const e = ecran({ session: connecte(LEA) });
    await e.api.poste.demarrer();
    e.serveur.session = COUPE;
    await e.passe(21);
    assert.deepEqual(e.recus, []);
    e.serveur.session = libre;
    await e.passe(20);
    assert.deepEqual(e.recus.at(-1)[1].motif, 'terminee');
    assert.equal(e.envois('fin').length, 0, 'rien à fermer');
});

test('poste : canal de l’écran, « session.fermee » et relecture à l’ouverture', async () => {
    const mercure = { hub: 'https://navinum.test/.well-known/mercure', jeton: 'j', topic: '/navinum/poste/p1' };
    const e = ecran({ session: connecte(LEA), reglages: { ...REGLAGES, mercure } });
    let suivi = null;
    let arrets = 0;
    e.api.tempsReel.suivre = (abonnement, options) => { suivi = { abonnement, options }; return () => { arrets += 1; }; };
    await e.api.poste.demarrer();
    assert.deepEqual(suivi.abonnement.topics, { poste: '/navinum/poste/p1' });
    suivi.options.onOpen();
    await souffler();
    assert.equal(e.envois('session').length, 2);
    suivi.options.onEvenement({ type: 'session.fermee', donnees: { motif: 'autre_ecran' } });
    assert.equal(e.recus.at(-1)[1].motif, 'autre_ecran');
    assert.equal(e.api.auth.joueur(), null);
    assert.equal(arrets, 1);
});

test('poste : serveur muet à l’ouverture, le joueur apparaît quand il répond', async () => {
    horloge();
    const e = ecran({ session: COUPE });
    assert.equal(await e.api.poste.demarrer(), null);
    assert.equal(e.api.poste.etat, null);
    e.serveur.session = connecte(LEA);
    await e.passe(21);
    assert.deepEqual([e.noms(), e.recus[0][1].joueur.pseudo], [['connecte'], 'Léa']);
});

test('jeu lancé depuis un écran du musée : joueur gardé en mémoire seulement', async () => {
    const e = ecran({ options: { poste: undefined }, garde: { 'navinum.visiteur': '{"pseudo":"Ancien","token":"x"}' } });
    e.api.contexte = { poste: { id: 'p1' }, visiteur: LEA, recupererJoueur: async () => ({ visiteur: LEA, token: 'nvv2.v1', expiresAt: connecte(LEA).expiresAt }) };
    e.api.poste.surLancement();
    assert.equal(e.api.poste.actif, true);
    assert.equal((await e.api.auth.reprendre()).pseudo, 'Léa');
    e.api.contexte.recupererJoueur = async () => { throw new Error('remis une seule fois'); };
    assert.equal((await e.api.auth.reprendre()).pseudo, 'Léa');
    assert.deepEqual([...e.donnees.values()], [], 'rien d\'écrit, et l\'ancien joueur de l\'appareil est effacé');
});
