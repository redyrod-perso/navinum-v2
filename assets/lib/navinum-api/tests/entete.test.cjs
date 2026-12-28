/**
 * En-tête commun des interactifs (#704, `api.bandeau.afficher({ entete: true })`) : ordre, nom, XP, compte, confirmation, retour à
 * l'écran d'avant. Exécuté sur le bundle construit ; DOM simulé.
 */
const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const NavinumAPI = require(path.join(__dirname, '..', 'dist', 'navinum-api.js'));

const EXPO = '01a22db2-88a3-70be-88c2-ac12b46156cf';
const FICHE = '/expositions/le-monde-en-1880/voyages/ville-vers-1880';
const LONG = 'Une étape au nom vraiment très long, qui ne tient pas sur une ligne de téléphone';
const passer = async (tours = 20) => { for (let i = 0; i < tours; i += 1) await Promise.resolve(); };

/** En-tête affiché dans une page vide ; `visites` : adresses ouvertes. */
async function monter({ joueur = null, etape = { titre: 'Ville vers 1880', adresse: FICHE }, config = {}, options = { entete: true }, xp = 1240 } = {}) {
    const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://jeu.test/', pretendToBeVisual: true });
    const doc = dom.window.document;
    global.fetch = async (url) => (String(url).endsWith('/progression')
        ? new Response(JSON.stringify({ totalXp: xp, medailles: 1, xpParTypologie: [] }), { status: 200, headers: { 'content-type': 'application/json' } })
        : new Response('{}', { status: 404 }));
    const api = new NavinumAPI({ baseURL: 'http://navinum.test/' });
    api.contexte = { interactif: { id: EXPO, libelle: 'Jeu' }, exposition: { id: EXPO }, etape, config };
    if (joueur) api.auth.joueurCourant = { id: 'v1', pseudo: joueur, token: 'nvt1.x', expiresAt: '2099-01-01T00:00:00Z' };
    const visites = [];
    api.bandeau.naviguer = (url) => visites.push(url);
    api.bandeau.afficher({ document: doc, ...options });
    await new Promise((r) => setTimeout(r, 20));
    const q = (sel) => doc.querySelector(sel);
    const touche = (el, type, plus = {}) => el.dispatchEvent(new dom.window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...plus }));
    const clavier = (el, type, key, repeat = false) => el.dispatchEvent(new dom.window.KeyboardEvent(type, { key, repeat, bubbles: true, cancelable: true }));
    const visible = (sel) => Boolean(q(sel)) && !q(sel).hidden;
    return { api, doc, q, visites, touche, clavier, visible, fin: () => { api.bandeau.masquer(); dom.window.close(); } };
}
/** Partie simulée, à l'étape voulue. */
function partie(etape) {
    const p = { etape, surs: [], etat: () => ({ etape: p.etape, joueurs: [], score: 0 }), quitter: async () => {}, onChange: (f) => { p.surs.push(f); return () => {}; } };
    p.aller = (suivante) => { const avant = p.etat(); p.etape = suivante; p.surs.forEach((f) => f(p.etat(), avant)); };
    return p;
}

test('en-tête : accueil, retour, nom, plein écran, XP, profil, dans cet ordre', async () => {
    const e = await monter({ joueur: 'Léa' });
    const ordre = [...e.q('.nv-tete').querySelectorAll('.nv-coin--portail, .nv-coin--retour, .nv-tete__nom, .nv-coin--plein-ecran, .nv-tete__xp, .nv-coin--avatar')].map((el) => el.className.split(' ').pop());
    assert.deepEqual(ordre, ['nv-coin--portail', 'nv-coin--retour', 'nv-tete__nom', 'nv-coin--plein-ecran', 'nv-tete__xp', 'nv-coin--avatar']);
    assert.equal(e.q('.nv-tete__nom').textContent, 'Ville vers 1880');
    assert.match(e.q('.nv-tete__xp').textContent, /^1\s240 XP$/u);
    assert.ok(e.visible('.nv-coin--avatar') && !e.visible('.nv-tete__connexion'));
    assert.ok(e.doc.body.classList.contains('nv-avec-entete'));
    e.fin();
    assert.equal(e.q('.nv-tete'), null);
    assert.equal(e.doc.body.classList.contains('nv-avec-entete'), false);
});

test('en-tête : un vrai lancement donne le nom de l’étape et l’adresse de sa page', async () => {
    const etape = { id: EXPO, titre: 'Ville vers 1880', adresse: FICHE };
    global.fetch = async () => new Response(JSON.stringify({ interactif: { id: EXPO, libelle: 'Jeu' }, etape, config: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
    const api = new NavinumAPI({ baseURL: 'http://navinum.test/' });
    const contexte = await api.launch('a'.repeat(48));
    assert.deepEqual(contexte.etape, etape);
    assert.equal(api.bandeau.nom(), 'Ville vers 1880');
    assert.equal(api.bandeau.urlFiche(), `http://navinum.test${FICHE}`);
    contexte.close?.();
});

test('en-tête : nom de l’étape entier (coupé à l’œil seulement), nom donné par le jeu, sinon celui de l’interactif', async () => {
    const e = await monter({ etape: { titre: LONG, adresse: FICHE } });
    assert.equal(e.q('.nv-tete__nom').textContent, LONG);
    e.api.bandeau.ecran({ nom: 'Port' });
    assert.equal(e.q('.nv-tete__nom').textContent, 'Port');
    e.api.bandeau.ecran({ nom: null });
    assert.equal(e.q('.nv-tete__nom').textContent, LONG);
    e.fin();
    const sans = await monter({ etape: null });
    assert.equal(sans.q('.nv-tete__nom').textContent, 'Jeu');
    sans.fin();
});

test('en-tête : « Se connecter » sans joueur ouvre le panneau ; rien de tel sur une borne', async () => {
    const e = await monter();
    assert.ok(e.visible('.nv-tete__connexion') && !e.visible('.nv-coin--avatar') && !e.visible('.nv-tete__xp'));
    e.q('.nv-tete__connexion').click();
    assert.ok(e.visible('.nv-profil') && e.visible('.nv-profil__credits'));
    e.clavier(e.doc.body, 'keydown', 'Escape');
    assert.equal(e.visible('.nv-profil'), false);
    assert.equal(e.doc.activeElement, e.q('.nv-tete__connexion'), 'le focus revient au bouton visible');
    e.fin();
    const borne = await monter({ config: { modeBorne: true } });
    borne.api.memoire.partage = () => true;
    borne.api.bandeau.proposerPseudo(null);
    assert.ok(!borne.visible('.nv-tete__connexion') && borne.visible('.nv-coin--avatar'));
    borne.fin();
});

test('hors partie, un simple appui suffit : retour à la page du jeu, accueil du portail', async () => {
    for (const [bouton, adresse] of [['.nv-coin--retour', `http://navinum.test${FICHE}`], ['.nv-coin--portail', 'http://navinum.test/']]) {
        const e = await monter();
        e.api.bandeau.ecran({ enPartie: false });
        assert.equal(e.q('.nv-coin--retour').getAttribute('aria-label'), 'Retour');
        e.touche(e.q(bouton), 'pointerdown');
        e.touche(e.q(bouton), 'pointerup');
        e.q(bouton).click();
        await passer();
        assert.deepEqual(e.visites, [adresse]);
        e.fin();
    }
});

test('adresse de l’étape absente ou douteuse : la page de l’exposition', async () => {
    for (const adresse of [null, 'https://ailleurs.test/a', '//ailleurs.test/a/b/c', '/expositions/../admin/x']) {
        const e = await monter({ etape: { titre: 'X', adresse } });
        assert.equal(e.api.bandeau.urlFiche(), `http://navinum.test/expositions/${EXPO}`, String(adresse));
        e.fin();
    }
});

test('en partie, accueil et retour demandent un appui maintenu, au doigt comme au clavier', async () => {
    const e = await monter();
    const p = partie('hors');
    e.api.bandeau.suivrePartie(p);
    assert.equal(e.api.bandeau.etat().confirmer, false, 'pas encore en partie');
    p.aller('en_cours');
    const retour = e.q('.nv-coin--retour');
    assert.equal(retour.getAttribute('aria-label'), 'Retour : maintenir le bouton appuyé');
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
        e.touche(retour, 'pointerdown');
        mock.timers.tick(1000);
        e.touche(retour, 'pointerup');
        retour.click();
        mock.timers.tick(2000);
        await passer();
        assert.deepEqual(e.visites, [], 'appui trop bref');
        assert.match(e.q('p[aria-live]').textContent, /Maintiens/);
        e.clavier(retour, 'keydown', 'Enter');
        e.clavier(retour, 'keydown', 'Enter', true);
        mock.timers.tick(1500);
        await passer();
        assert.deepEqual(e.visites, [`http://navinum.test${FICHE}`]);
    } finally { mock.timers.reset(); }
    p.aller('terminee');
    assert.equal(e.api.bandeau.etat().confirmer, false, 'partie finie');
    e.fin();
});

test('retour propre au jeu : appelé une seule fois, même si l’écran d’avant ne demande plus de confirmation', async () => {
    const e = await monter();
    let appels = 0;
    const retour = e.q('.nv-coin--retour');
    e.api.bandeau.ecran({ enPartie: true, retour: () => { appels += 1; e.api.bandeau.ecran({ enPartie: false, retour: null }); } });
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
        e.touche(retour, 'pointerdown');
        mock.timers.tick(1500);
        e.touche(retour, 'pointerup');
        retour.click(); // le doigt se lève sur le nouvel écran
    } finally { mock.timers.reset(); }
    await passer();
    assert.deepEqual([appels, e.visites], [1, []]);
    e.touche(retour, 'pointerdown');
    retour.click();
    await passer();
    assert.deepEqual([appels, e.visites.length], [1, 1], 'puis la page du jeu');
    e.fin();
});

test('sans partie connue ni indication du jeu : confirmation, par prudence', async () => {
    const e = await monter();
    assert.equal(e.api.bandeau.etat().confirmer, true);
    e.fin();
});

test('écran d’entrée en partie : le retour de l’en-tête est celui de l’écran, puis la page du jeu', async () => {
    const e = await monter({ joueur: 'Léa' });
    const partieJeu = e.api.multijoueur.partie({ interactif: EXPO });
    const entree = e.api.multijoueur.entree(partieJeu, { jeu: 'Jeu' });
    const boite = e.doc.createElement('div');
    e.doc.body.append(boite);
    entree.afficher(boite);
    assert.equal(e.api.bandeau.retourEntree, null, 'premier choix');
    entree.ecranLocal = 'rejoindre';
    entree.notifier();
    e.q('.nv-coin--retour').click();
    assert.equal(entree.modele().ecran, 'choix');
    assert.deepEqual([e.api.bandeau.retourEntree, e.visites], [null, []]);
    entree.detruire?.();
    e.fin();
});

test('jeu construit avant (sans l’option) : les deux coins, inchangés, toujours à maintenir', async () => {
    const e = await monter({ joueur: 'Léa', options: {} });
    assert.equal(e.q('.nv-tete'), null);
    assert.equal(e.q('.nv-coin--retour'), null);
    assert.equal(e.doc.body.classList.contains('nv-avec-entete'), false);
    assert.deepEqual([...e.q('.nv-coins--gauche').children].map((b) => b.className), ['nv-coin nv-coin--portail', 'nv-coin nv-coin--terminer', 'nv-coin nv-coin--plein-ecran']);
    assert.ok(e.q('.nv-coin--portail .nv-coin__icone'));
    e.api.bandeau.ecran({ enPartie: false });
    e.q('.nv-coin--portail').click();
    await passer();
    assert.deepEqual(e.visites, [], 'un clic seul ne fait rien');
    e.fin();
});

test('écran du musée : « Terminer » reste dans l’en-tête', async () => {
    const e = await monter({ joueur: 'Léa' });
    e.api.poste = { actif: true, terminer() { this.fini = true; } };
    e.api.bandeau.majJoueur(e.api.auth.joueur());
    assert.ok(e.visible('.nv-tete .nv-coin--terminer'));
    e.q('.nv-coin--terminer').click();
    assert.equal(e.api.poste.fini, true);
    e.fin();
});

test('thème : debout, le plein écran reste dans la barre, sauf à côté de « Terminer »', () => {
    const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../../../public/theme/navinum.css'), 'utf8');
    const regles = css.split('\n').filter((l) => l.includes('.nv-coin--plein-ecran') && l.includes('.nv-tete') && /display: none/.test(l));
    assert.ok(regles.length > 0);
    for (const r of regles) assert.match(r, /\.nv-coin--terminer:not\(\[hidden\]\) ~/);
});
