/**
 * Badges des visiteurs (#5), sur le bundle construit (dist/navinum-api.js) : lecteur USB en émulation clavier et Web NFC
 * simulés, activation du badge sur le compte du joueur, passages remis aux jeux (#619) et badges simulés de « Aperçu ».
 *
 *   npm run build:dev && npm test
 */
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const NavinumAPI = require(path.join(__dirname, '..', 'dist', 'navinum-api.js'));

const NUMERO = 'A1B2C3'; // 6 caractères hexadécimaux, comme les badges du musée
const IDENTIFIANT = `nvb1.${'0f'.repeat(16)}`;
const BADGE = '/api/visiteur/moi/badge';
const COMPTE = { id: 'v1', pseudo: 'Léa', anonyme: false, token: 'nvv2.v1' };
const fetchNode = global.fetch;
const consoleNode = console.log;

afterEach(() => { global.fetch = fetchNode; console.log = consoleNode; });

/** Laisse passer les promesses en attente. */
const souffler = () => new Promise((r) => { setTimeout(r, 5); });

/** Web NFC simulé : `presenter()` passe un badge, `ecrits` garde ce qui a été écrit. */
function nfcSimule({ refus = null, ecriture = async () => {} } = {}) {
    const nfc = { lecteurs: [], ecrits: [], ouvertures: 0 };
    nfc.NDEFReader = class {
        constructor() { nfc.lecteurs.push(this); }

        async scan({ signal }) {
            nfc.ouvertures += 1;
            if (refus) throw Object.assign(new Error('refus'), { name: refus });
            this.signal = signal;
        }

        async write(message, options) {
            await ecriture(options.signal);
            nfc.ecrits.push(message);
        }
    };
    nfc.actif = () => nfc.lecteurs.some((l) => l.signal && !l.signal.aborted);
    nfc.presenter = (serialNumber, records = []) => nfc.lecteurs
        .filter((l) => l.signal && !l.signal.aborted).forEach((l) => l.onreading({ serialNumber, message: { records } }));
    nfc.illisible = () => nfc.lecteurs.at(-1).onreadingerror({});
    return nfc;
}

/**
 * Page avec un bouton et un champ ; `souris` : ordinateur ou borne, sinon téléphone. `reponses` : réponses successives
 * de POST /badge.
 */
function page({ souris = true, nfc = null, joueur = COMPTE, reponses = [], options = {} } = {}) {
    const { window } = new JSDOM('<button id="b">Activer</button><input id="champ"><input id="case" type="checkbox"><p id="zone" contenteditable>…</p>', { url: 'https://navinum.test' });
    window.matchMedia = () => ({ matches: souris });
    if (nfc) window.NDEFReader = nfc.NDEFReader;
    const appels = [];
    global.fetch = async (url, init = {}) => {
        const appel = { method: init.method, chemin: new URL(url).pathname, corps: init.body ? JSON.parse(init.body) : null, jeton: init.headers.Authorization };
        appels.push(appel);
        let r = { status: 404, body: { error: 'introuvable', code: 'INTROUVABLE' } };
        if (appel.chemin === BADGE && appel.method === 'GET') r = { status: 200, body: { badge: { depuis: '2026-12-24T10:00:00+00:00' } } };
        if (appel.chemin === BADGE && appel.method === 'DELETE') r = { status: 204, body: '' };
        if (appel.chemin === BADGE && appel.method === 'POST') r = reponses.shift() ?? { status: 200, body: { badge: { depuis: '2026-12-24T11:00:00+00:00' }, identifiant: IDENTIFIANT } };
        if (typeof r === 'function') r = await r();
        return { ok: r.status < 300, status: r.status, headers: { get: () => (r.body ? 'application/json' : null) }, json: async () => r.body, text: async () => JSON.stringify(r.body) };
    };
    const api = new NavinumAPI({ baseURL: 'https://navinum.test', retryAttempts: 1, storage: null, incidents: false, journalTempsReel: false, fenetre: window, ...options });
    api.auth.joueurCourant = joueur;
    const doc = window.document;
    let heure = 1000;
    /** Une touche, `ecart` ms après la précédente ; rend l'événement. */
    const touche = (key, { ecart = 5, cible = doc.body, ...init } = {}) => {
        heure += ecart;
        const e = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, composed: true, ...init });
        Object.defineProperty(e, 'timeStamp', { value: heure });
        cible.dispatchEvent(e);
        return e;
    };
    /** Le lecteur USB tape un numéro puis Entrée ; `ecart` : 5 ms entre deux touches, bien plus pour une personne. */
    const taper = (numero, o = {}) => { [...numero].forEach((c, i) => touche(c, { ...o, ecart: i ? o.ecart : 1000 })); return touche('Enter', o); };
    return { api, window, doc, appels, touche, taper, envois: () => appels.filter((a) => a.method === 'POST').map((a) => a.corps) };
}

const conflit = (code) => ({ status: 409, body: { error: 'Refusé', code } });
const codeDe = (promesse) => promesse.then(() => 'aucune erreur', (e) => NavinumAPI.erreurs.decrire(e).code);

test('badge (#5) : lecteur USB, numéro de 6 caractères tapé vite puis Entrée → enregistré sur le compte', async () => {
    const p = page();
    const etapes = [];
    const activation = p.api.rfid.activer({ surEtape: (e) => etapes.push(e) });
    p.taper('a1b2c3');
    assert.deepEqual(await activation, { badge: { depuis: '2026-12-24T11:00:00+00:00' }, ecrit: null });
    assert.deepEqual(p.appels.map((a) => [a.method, a.chemin, a.corps, a.jeton]), [['POST', BADGE, { numero: NUMERO }, 'Bearer nvv2.v1']]);
    assert.deepEqual(etapes, ['attente', 'envoi']);
});

test('badge : le même numéro quel que soit le réglage du lecteur', async () => {
    const lire = async (jouer) => {
        const p = page();
        const activation = p.api.rfid.activer({ delai: 20 });
        jouer(p);
        await activation.catch(() => {});
        return p.envois()[0]?.numero ?? null;
    };
    assert.equal(await lire((p) => p.taper('A1:B2:C3')), NUMERO);
    assert.equal(await lire((p) => p.taper('a1 b2 c3')), NUMERO);
    assert.equal(await lire((p) => p.taper('a1-b2-c3', { code: 'Minus' })), NUMERO);
    assert.equal(await lire((p) => p.taper('04A2B3C4D5E680')), '04A2B3C4D5E680', 'NFC, 14 caractères');
    assert.equal(await lire((p) => p.taper('0012345678')), '0012345678', 'décimal');
    // Maj tenue pour les majuscules et, en AZERTY, pour les chiffres
    assert.equal(await lire((p) => { [...NUMERO].forEach((c) => { p.touche('Shift'); p.touche(c, { shiftKey: true }); }); p.touche('Enter'); }), NUMERO);
    // Lecteur en clavier américain sur un poste en AZERTY : « q&b-c6 » pour A1B6C6
    const azerty = [['q', 'KeyA'], ['&', 'Digit1'], ['b', 'KeyB'], ['-', 'Digit6'], ['c', 'KeyC'], ['-', 'Digit6']];
    assert.equal(await lire((p) => { azerty.forEach(([k, code]) => p.touche(k, { code })); p.touche('Enter'); }), 'A1B6C6');
});

test('badge : ce qui n’est pas un badge n’est pas lu, et reste à la page', async () => {
    const cas = {
        'saisie humaine': (p) => p.taper(NUMERO, { ecart: 90 }),
        'une seule hésitation': (p) => { p.taper('a1b'); p.touche('2', { ecart: 200 }); p.touche('c'); return p.touche('Enter'); },
        'Entrée longtemps après': (p) => { [...NUMERO].forEach((c) => p.touche(c)); return p.touche('Enter', { ecart: 400 }); },
        'trop court': (p) => p.taper('A1B2C'),
        'trop long': (p) => p.taper('A'.repeat(33)),
        'code-barres d’un livre': (p) => p.taper('ISBN978X12'),
        'touche gardée enfoncée': (p) => { p.touche('5', { ecart: 500 }); for (let i = 0; i < 9; i += 1) p.touche('5', { ecart: 33, repeat: true }); return p.touche('Enter', { ecart: 30 }); },
        'raccourci clavier': (p) => { [...NUMERO].forEach((c) => p.touche(c, { ctrlKey: true })); return p.touche('Enter'); },
        'Entrée seule': (p) => p.touche('Enter'),
        'dans un champ': (p) => p.taper(NUMERO, { cible: p.doc.getElementById('champ') }),
        'dans un texte modifiable': (p) => p.taper(NUMERO, { cible: p.doc.getElementById('zone') }),
    };
    for (const [nom, jouer] of Object.entries(cas)) {
        const p = page();
        const activation = p.api.rfid.activer({ delai: 10 });
        assert.equal(jouer(p).defaultPrevented, false, `${nom} : Entrée laissée à la page`);
        assert.equal(await codeDe(activation), 'BADGE_NON_LU', nom);
        assert.equal(p.appels.length, 0, nom);
    }
});

test('badge : l’Entrée du lecteur n’active ni le bouton qui a le focus, ni une touche d’action', async () => {
    const p = page();
    const vues = [];
    p.window.addEventListener('keydown', (e) => vues.push(e.key));
    const activation = p.api.rfid.activer();
    const cible = p.doc.getElementById('b');
    assert.equal(p.taper(NUMERO, { cible }).defaultPrevented, true);
    assert.equal(p.touche('Enter', { cible }).defaultPrevented, true, 'seconde fin de ligne du lecteur');
    assert.equal(p.touche('Enter', { cible, ecart: 300 }).defaultPrevented, false, 'la suivante est celle du visiteur');
    assert.equal(vues.filter((k) => k === 'Enter').length, 1);
    await activation;
    const caseACocher = page();
    const autre = caseACocher.api.rfid.activer();
    caseACocher.taper(NUMERO, { cible: caseACocher.doc.getElementById('case') });
    assert.ok(await autre, 'une case à cocher n’est pas un champ de texte');
});

test('badge : le clavier n’est écouté que pendant une activation', async () => {
    const p = page();
    assert.equal(p.taper(NUMERO).defaultPrevented, false);
    const activation = p.api.rfid.activer();
    p.api.rfid.annuler();
    assert.equal(await activation, null);
    assert.equal(p.taper(NUMERO).defaultPrevented, false);
    assert.equal(p.appels.length, 0);
});

test('badge : un autre badge est actif, remplacé seulement après confirmation, sans le repasser', async () => {
    const p = page({ reponses: [conflit('BADGE_DEJA_ENREGISTRE')] });
    const activation = p.api.rfid.activer({ confirmer: async () => true });
    p.taper(NUMERO);
    assert.ok(await activation);
    assert.deepEqual(p.envois(), [{ numero: NUMERO }, { numero: NUMERO, remplacer: true }]);

    const garde = page({ reponses: [conflit('BADGE_DEJA_ENREGISTRE')] });
    const refus = garde.api.rfid.activer({ confirmer: () => false });
    garde.taper(NUMERO);
    assert.equal(await refus, null);
    assert.equal(garde.envois().length, 1);

    const sans = page({ reponses: [conflit('BADGE_DEJA_ENREGISTRE')] });
    const erreur = codeDe(sans.api.rfid.activer());
    sans.taper(NUMERO);
    assert.equal(await erreur, 'BADGE_DEJA_ENREGISTRE');
});

test('badge : panneau fermé pendant la question → rien n’est remplacé, une nouvelle activation est possible', async () => {
    const p = page({ reponses: [conflit('BADGE_DEJA_ENREGISTRE')] });
    const premiere = p.api.rfid.activer({ confirmer: () => new Promise(() => {}) });
    p.taper(NUMERO);
    await souffler();
    p.taper('D4E5F6'); // pendant la question : à personne
    p.api.rfid.annuler();
    assert.equal(await premiere, null);
    const seconde = p.api.rfid.activer();
    p.taper('D4E5F6');
    assert.ok(await seconde);
    assert.deepEqual(p.envois(), [{ numero: NUMERO }, { numero: 'D4E5F6' }]);
});

test('badge : un double clic n’ouvre qu’une activation ; un second passage pendant l’envoi est ignoré', async () => {
    let repondre;
    const p = page({ reponses: [() => new Promise((r) => { repondre = () => r({ status: 200, body: { badge: { depuis: 'x' }, identifiant: null } }); })] });
    const activation = p.api.rfid.activer();
    assert.equal(p.api.rfid.activer(), activation);
    p.taper(NUMERO);
    p.taper(NUMERO);
    await souffler();
    p.taper(NUMERO);
    repondre();
    await activation;
    assert.equal(p.envois().length, 1);
});

test('badge : refus du serveur rendus tels quels, joueur absent, invité ou changé en route', async () => {
    for (const code of ['BADGE_DEJA_UTILISE', 'BADGE_DESACTIVE', 'BADGE_RESERVE']) {
        const p = page({ reponses: [conflit(code)] });
        const erreur = codeDe(p.api.rfid.activer({ confirmer: () => assert.fail('pas de question') }));
        p.taper(NUMERO);
        assert.equal(await erreur, code);
    }
    for (const [joueur, code] of [[null, 'NON_IDENTIFIE'], [{ ...COMPTE, anonyme: true }, 'NON_AUTORISE']]) {
        const { api, appels } = page({ joueur });
        assert.equal(await codeDe(api.rfid.activer()), code);
        assert.equal(await codeDe(api.rfid.etat()), code);
        assert.equal(await codeDe(api.rfid.retirer()), code);
        assert.equal(appels.length, 0);
    }
    const p = page();
    const erreur = codeDe(p.api.rfid.activer());
    p.api.auth.joueurCourant = { ...COMPTE, id: 'v2', token: 'nvv2.v2' };
    p.taper(NUMERO);
    assert.equal(await erreur, 'NON_IDENTIFIE', 'jamais rattaché au joueur suivant');
    assert.equal(p.appels.length, 0);
});

test('badge : état et retrait', async () => {
    const { api, appels } = page();
    assert.deepEqual(await api.rfid.etat(), { depuis: '2026-12-24T10:00:00+00:00' });
    assert.equal(await api.rfid.retirer(), undefined);
    assert.deepEqual(appels.map((a) => a.method), ['GET', 'DELETE']);
});

test('badge : disponible() selon l’appareil, ou selon l’option lecteurBadge', () => {
    const sources = (o) => page(o).api.rfid.sources();
    assert.deepEqual(sources({ souris: true }), ['usb']);
    assert.deepEqual(sources({ souris: false }), []);
    assert.deepEqual(sources({ souris: false, nfc: nfcSimule() }), ['nfc']);
    assert.deepEqual(sources({ souris: false, options: { lecteurBadge: true } }), ['usb']);
    assert.deepEqual(sources({ nfc: nfcSimule(), options: { lecteurBadge: false } }), []);
    assert.equal(page({ souris: false }).api.rfid.disponible(), false);
    assert.equal(page().api.rfid.disponible(), true);
    assert.equal(new NavinumAPI({ baseURL: 'https://navinum.test', storage: null }).rfid.disponible(), false, 'sans navigateur');
});

test('badge : appareil sans lecteur → LECTEUR_INDISPONIBLE tout de suite', async () => {
    assert.equal(await codeDe(page({ souris: false }).api.rfid.activer()), 'LECTEUR_INDISPONIBLE');
});

test('badge : Web NFC, badge lu puis identifiant écrit dessus ; la lecture se ferme à la fin', async () => {
    const nfc = nfcSimule();
    const p = page({ souris: false, nfc });
    const etapes = [];
    const activation = p.api.rfid.activer({ surEtape: (e) => etapes.push(e) });
    assert.equal(nfc.ouvertures, 1, 'ouvert pendant le geste du visiteur');
    await souffler();
    nfc.illisible();
    nfc.presenter('');
    nfc.presenter('a1:b2:c3');
    assert.deepEqual(await activation, { badge: { depuis: '2026-12-24T11:00:00+00:00' }, ecrit: true });
    assert.deepEqual(etapes, ['attente', 'illisible', 'illisible', 'envoi', 'ecriture']);
    assert.deepEqual(p.envois(), [{ numero: NUMERO }]);
    const [{ records: [ecrit] }] = nfc.ecrits;
    assert.equal(ecrit.recordType, 'mime');
    assert.equal(new TextDecoder().decode(ecrit.data), IDENTIFIANT);
    assert.equal(nfc.actif(), false);
});

test('badge : NFC, écriture impossible ou autre badge présenté → badge enregistré, `ecrit` false', async () => {
    const perdu = nfcSimule({ ecriture: async () => { throw new Error('badge éloigné'); } });
    const p = page({ souris: false, nfc: perdu });
    const activation = p.api.rfid.activer();
    await souffler();
    perdu.presenter(NUMERO);
    assert.equal((await activation).ecrit, false);

    const jusquALArret = (signal) => new Promise((_, rejeter) => { signal.addEventListener('abort', () => rejeter(new Error('arrêt'))); });
    const autre = nfcSimule({ ecriture: jusquALArret });
    const q = page({ souris: false, nfc: autre });
    const seconde = q.api.rfid.activer();
    await souffler();
    autre.presenter(NUMERO);
    await souffler();
    autre.presenter('D4:E5:F6');
    assert.equal((await seconde).ecrit, false);
    assert.equal(autre.ecrits.length, 0, 'rien d’écrit sur l’autre badge');

    const deja = nfcSimule();
    const r = page({ souris: false, nfc: deja, reponses: [{ status: 200, body: { badge: { depuis: 'x' }, identifiant: null } }] });
    const troisieme = r.api.rfid.activer();
    await souffler();
    deja.presenter(NUMERO);
    assert.equal((await troisieme).ecrit, null, 'badge déjà le sien : rien à écrire');
});

test('badge : NFC refusé → erreur sur un téléphone, le lecteur USB reste écouté ailleurs', async () => {
    const telephone = page({ souris: false, nfc: nfcSimule({ refus: 'NotAllowedError' }) });
    const erreur = await telephone.api.rfid.activer().catch((e) => NavinumAPI.erreurs.decrire(e));
    assert.equal(erreur.code, 'LECTEUR_INDISPONIBLE');
    assert.match(erreur.message, /Autorise/);

    const nfc = nfcSimule({ refus: 'NotSupportedError' });
    const borne = page({ nfc });
    const activation = borne.api.rfid.activer();
    await souffler();
    borne.taper(NUMERO);
    assert.equal((await activation).ecrit, null, 'lu en USB : rien à écrire');
    const nouvelle = borne.api.rfid.activer();
    assert.equal(nfc.ouvertures, 2, 'nouvel essai possible');
    borne.api.rfid.annuler();
    await nouvelle;
});

test('badge : le numéro n’apparaît ni dans la console (mode debug), ni dans le résultat, ni dans l’erreur', async () => {
    const lignes = [];
    console.log = (...args) => lignes.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
    const p = page({ options: { debug: true }, reponses: [conflit('BADGE_DEJA_ENREGISTRE')] });
    const activation = p.api.rfid.activer({ confirmer: () => true });
    p.taper(NUMERO);
    const resultat = await activation;
    const q = page({ options: { debug: true }, reponses: [conflit('BADGE_DEJA_UTILISE')] });
    const refus = q.api.rfid.activer().catch((e) => e);
    q.taper(NUMERO);
    const erreur = await refus;
    console.log = consoleNode;
    assert.ok(lignes.some((l) => l.includes(BADGE)), 'la requête est bien journalisée');
    assert.doesNotMatch(lignes.join('\n') + JSON.stringify(resultat) + JSON.stringify(erreur) + erreur.message, /a1b2c3/i);
});

// --- Badge lu par un jeu (#619)

const AUTRE = 'D4E5F6';
/** Écoute d'un jeu : `recus` garde les événements. */
function ecouter(p, options) {
    const recus = [];
    return { recus, arreter: p.api.rfid.surBadge((e) => recus.push(e), options) };
}

test('badge lu (#619) : événement opaque, le même badge reconnu, deux badges distingués, joueur inchangé', () => {
    const p = page();
    const { recus } = ecouter(p, { antiRebond: 0 });
    p.taper('a1b2c3');
    p.taper('A1:B2:C3');
    p.taper(AUTRE);
    const [un, deux, trois] = recus;
    assert.deepEqual(Object.keys(un).sort(), ['badge', 'premier', 'source']);
    assert.match(un.badge, /^badge-[0-9a-f]{16}$/);
    assert.deepEqual([un.source, un.premier, deux.premier, trois.premier], ['usb', true, false, true]);
    assert.equal(deux.badge, un.badge);
    assert.notEqual(trois.badge, un.badge);
    assert.equal(p.appels.length, 0, 'rien n’est envoyé au serveur');
    assert.equal(p.api.auth.joueur().id, 'v1');

    const ailleurs = page();
    const autrePage = ecouter(ailleurs);
    ailleurs.taper(NUMERO);
    assert.notEqual(autrePage.recus[0].badge, un.badge, 'autre page, autre identifiant');
});

test('badge lu : un badge laissé sur le lecteur ne compte qu’une fois, puis de nouveau une fois retiré', async () => {
    const p = page();
    const court = ecouter(p, { antiRebond: 200 });
    const defaut = ecouter(p);
    for (let i = 0; i < 5; i += 1) {
        p.taper(NUMERO);
        await new Promise((r) => { setTimeout(r, 50); }); // 250 ms en tout, plus que l'anti-rebond : relu sans cesse
    }
    p.taper(AUTRE);
    assert.equal(court.recus.length, 2, 'un autre badge compte tout de suite');
    await new Promise((r) => { setTimeout(r, 260); });
    p.taper(NUMERO);
    assert.equal(court.recus.length, 3);
    assert.equal(court.recus[2].premier, false);
    assert.equal(defaut.recus.length, 2, 'délai par défaut plus long');
    const invalide = page();
    const parDefaut = ecouter(invalide, { antiRebond: -5 });
    invalide.taper(NUMERO);
    invalide.taper(NUMERO);
    assert.equal(parDefaut.recus.length, 1, 'délai invalide : celui par défaut');
});

test('badge lu : plusieurs écoutes, erreur de l’une sans effet sur les autres, arrêt', () => {
    const p = page();
    const erreurs = [];
    const consoleErreur = console.error;
    console.error = (...args) => erreurs.push(args);
    try {
        const premiere = ecouter(p, { antiRebond: 0 });
        const arreterFautive = p.api.rfid.surBadge(() => { throw new Error('jeu en panne'); });
        const seconde = ecouter(p, { antiRebond: 0 });
        p.taper(NUMERO);
        assert.deepEqual([premiere.recus.length, seconde.recus.length, erreurs.length], [1, 1, 1]);
        assert.deepEqual(premiere.recus, seconde.recus);
        premiere.arreter();
        premiere.arreter();
        arreterFautive();
        p.taper(AUTRE);
        assert.deepEqual([premiere.recus.length, seconde.recus.length], [1, 2]);
        seconde.arreter();
        assert.equal(p.taper(NUMERO).defaultPrevented, false, 'clavier plus écouté');
        assert.equal(seconde.recus.length, 2);

        const recus = [];
        let arreterVoisine = null;
        p.api.rfid.surBadge(() => arreterVoisine(), { antiRebond: 0 });
        arreterVoisine = p.api.rfid.surBadge((e) => recus.push(e), { antiRebond: 0 });
        p.taper(NUMERO);
        assert.equal(recus.length, 0, 'arrêtée par sa voisine pendant le même passage');
    } finally { console.error = consoleErreur; }
});

test('badge lu : frappe humaine et saisie dans un champ ignorées ; sans fonction ou sans lecteur déclaré, rien', () => {
    const p = page();
    const { recus } = ecouter(p);
    p.taper(NUMERO, { ecart: 90 });
    p.taper(NUMERO, { cible: p.doc.getElementById('champ') });
    assert.equal(recus.length, 0);
    assert.doesNotThrow(() => page().api.rfid.surBadge()());
    const sans = page({ options: { lecteurBadge: false } });
    const ecoute = ecouter(sans);
    assert.equal(sans.taper(NUMERO).defaultPrevented, false);
    assert.equal(ecoute.recus.length, 0);
    ecoute.arreter();
});

test('badge lu : pendant une activation, le jeu ne reçoit rien, même si le badge reste sur le lecteur ensuite', async () => {
    const p = page();
    const { recus } = ecouter(p);
    const activation = p.api.rfid.activer();
    p.taper(NUMERO);
    await activation;
    p.taper(NUMERO); // toujours sur le lecteur
    assert.equal(recus.length, 0);
    p.taper(AUTRE);
    assert.equal(recus.length, 1, 'le jeu écoute de nouveau');
    assert.equal(p.envois().length, 1);
});

test('badge lu : Web NFC ouvert sur un geste, refusé ou absent sans bloquer, fermé avec la dernière écoute', async () => {
    const nfc = nfcSimule();
    const p = page({ souris: false, nfc });
    const { recus, arreter } = ecouter(p, { antiRebond: 0 });
    assert.equal(nfc.ouvertures, 0, 'jamais sans geste');
    const ouverture = p.api.rfid.ouvrirNfc();
    assert.equal(nfc.ouvertures, 1, 'ouvert pendant le geste');
    await ouverture;
    nfc.presenter('a1:b2:c3');
    assert.equal(recus[0].source, 'nfc');
    p.taper(NUMERO);
    assert.equal(recus[1].badge, recus[0].badge, 'même numéro, même badge, quel que soit le lecteur');
    arreter();
    assert.equal(nfc.actif(), false);

    const refus = page({ souris: false, nfc: nfcSimule({ refus: 'NotAllowedError' }) });
    const jeu = ecouter(refus);
    const erreur = await refus.api.rfid.ouvrirNfc().catch((e) => NavinumAPI.erreurs.decrire(e));
    assert.equal(erreur.code, 'LECTEUR_INDISPONIBLE');
    assert.match(erreur.message, /Autorise/);
    refus.taper(NUMERO);
    assert.equal(jeu.recus.length, 1, 'l’écoute continue');
    assert.equal(await codeDe(page().api.rfid.ouvrirNfc()), 'LECTEUR_INDISPONIBLE', 'appareil sans NFC');
    const parti = page({ souris: false, nfc: nfcSimule({ refus: 'AbortError' }) });
    assert.equal(await parti.api.rfid.ouvrirNfc(), undefined, 'écran quitté pendant la demande d’accord');
});

test('badge lu : le numéro n’est ni dans l’événement, ni dans la console, ni sur l’appareil', () => {
    const lignes = [];
    const { error, warn, info, debug } = console;
    const noter = (...args) => lignes.push(args.map((a) => (typeof a === 'string' ? a : `${a?.message} ${JSON.stringify(a)}`)).join(' '));
    Object.assign(console, { log: noter, error: noter, warn: noter, info: noter, debug: noter });
    try {
        const p = page({ options: { debug: true } });
        const { recus } = ecouter(p);
        p.api.rfid.surBadge(() => { throw new Error('jeu en panne'); });
        p.taper(NUMERO);
        assert.equal(recus.length, 1);
        assert.ok(lignes.some((l) => l.includes('jeu en panne')));
        const garde = JSON.stringify([p.window.localStorage, p.window.sessionStorage]) + p.doc.cookie;
        assert.doesNotMatch(lignes.join('\n') + JSON.stringify(recus) + garde + p.doc.documentElement.outerHTML, /a1b2c3/i);
    } finally { Object.assign(console, { log: consoleNode, error, warn, info, debug }); }
});

test('badges simulés : seulement dans « Aperçu » de l’admin, et tant qu’un jeu écoute', async () => {
    const panneau = (p) => p.doc.querySelector('.nv-simulateur');
    /** Lance la page comme `api.launch()`, `apercu` venant du serveur. */
    const lancer = (p, apercu) => {
        const fetchPage = global.fetch;
        global.fetch = async (url, init) => (String(url).includes('/api/launch/')
            ? { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({ interactif: { id: 'i' }, config: {}, apercu }), text: async () => '' }
            : fetchPage(url, init));
        return p.api.launch('a'.repeat(48));
    };
    for (const apercu of [false, undefined, 'oui']) {
        const visiteur = page({ souris: false });
        ecouter(visiteur);
        assert.equal((await lancer(visiteur, apercu)).apercu, false);
        assert.equal(panneau(visiteur), null, 'jamais chez un visiteur');
        assert.equal(visiteur.api.rfid.disponible(), false);
    }

    const p = page({ souris: false });
    const { recus, arreter } = ecouter(p, { antiRebond: 0 }); // écoute posée avant ou après le lancement
    assert.equal((await lancer(p, true)).apercu, true);
    assert.equal(p.api.rfid.disponible(), true);
    const [a, b, nouveau] = panneau(p).querySelectorAll('button');
    assert.deepEqual([a, b, nouveau].map((x) => x.textContent), ['Badge A', 'Badge B', 'Nouveau badge']);
    [a, a, b, nouveau, nouveau].forEach((x) => x.click());
    assert.deepEqual(recus.map((e) => [e.source, e.premier]), [['simule', true], ['simule', false], ['simule', true], ['simule', true], ['simule', true]]);
    assert.equal(new Set(recus.map((e) => e.badge)).size, 4);

    // Une activation en cours : un badge inventé n'est jamais envoyé au serveur
    const q = page();
    ecouter(q);
    await lancer(q, true);
    const activation = q.api.rfid.activer({ delai: 10 });
    panneau(q).querySelector('button').click();
    assert.equal(await codeDe(activation), 'BADGE_NON_LU');
    assert.equal(q.envois().length, 0);

    arreter();
    assert.equal(panneau(p), null, 'retiré avec la dernière écoute');
    const reprise = ecouter(p);
    assert.equal(p.doc.querySelectorAll('.nv-simulateur').length, 1);
    reprise.arreter();

    const sans = page({ options: { lecteurBadge: false } });
    ecouter(sans);
    await lancer(sans, true);
    assert.equal(panneau(sans), null, 'pour essayer le jeu sans lecteur');
    assert.equal(sans.api.rfid.disponible(), false);
});
