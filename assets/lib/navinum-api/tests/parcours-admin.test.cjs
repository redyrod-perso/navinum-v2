/**
 * Page d'un parcours de l'admin (#819) : assets/admin/parcours.js, module de l'admin sans dépendance. Le serveur est remplacé par une
 * fonction ; ses règles : PageDeParcoursTest et ArbreDuMuseeTest.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { JSDOM } = require('jsdom');

const module_ = () => import(pathToFileURL(path.join(__dirname, '..', '..', '..', 'admin', 'parcours.js')).href);
const tour = (ms = 5) => new Promise((r) => { setTimeout(r, ms); });

const etape = (id, titre, plus = {}) => ({
    id, titre, titre_saisi: titre, slug: id, etat: `etat-${id}`, interactif: { id: 'quiz', libelle: 'Quiz' },
    image: null, image_du_jeu: null, minutes: null, duree: null, joueurs: null, lancable: true, sans_borne: [], ...plus,
});
const PAGE = () => ({
    id: 'p', libelle: 'À table', slug: 'a-table', partage: false, successif: false, etat: 'etat-p', place: 'place-p',
    etapes: [etape('un', 'Le quiz du chef', { minutes: 10 }), etape('deux', 'La cuisine', { minutes: 65 }), etape('trois', 'Les épices', { duree: 'De 5 à 10 min' })],
    expositions: [{ id: 'e', libelle: 'Cuisine', slug: 'cuisine', sur_place: false, terminee: false, en_preparation: false, dans_le_portail: true }], expositions_masquees: 0,
});

/** Serveur simulé : `repondre(chemin, donnees, page)` change la page et peut renvoyer un refus. */
async function ouvrir(repondre = () => {}, depart = PAGE(), { bilan = {}, etroit = false, ...options } = {}) {
    const { window } = new JSDOM(`<!DOCTYPE html><body><div data-parcours><div data-regler><div data-page hidden></div></div><section data-voir hidden></section><div data-bascule hidden></div><div data-message></div>
        <dialog data-fenetre></dialog><div data-choix-image><input type="hidden"><button data-choisir></button></div></div></body>`, { url: 'https://exemple.test/admin/parcours/p' });
    Object.assign(window.HTMLDialogElement.prototype, { showModal() { this.open = true; }, close() { this.open = false; } });
    window.HTMLElement.prototype.scrollIntoView = () => {};
    window.matchMedia = () => ({ matches: etroit, addEventListener() {} });
    Object.assign(globalThis, { window, document: window.document });
    const racine = document.querySelector('[data-parcours]');
    const A = '00000000-0000-0000-0000-00000000000a';
    racine.dataset.parcours = JSON.stringify({ jeton: 'J', jetonPlacement: 'JP', page: depart, catalogue: [{ id: 'quiz', libelle: 'Quiz', image: null, texte: 'Des questions' }], cartes: options.cartes, adresses: {
        arbre: '/arbre', musee: '/admin', fiche: '/f', planche: '/qr', apercu: `/apercu/${A}`, reglages: `/r/${A}`, textes: `/t/${A}`, avantDeJouer: `/avant/${A}`, scene: `/s/${A}`, essayer: `/l/${A}`, qr: `/q/${A}`, portail: `/expositions/${A}`,
    } });
    const page = structuredClone(depart);
    const envois = [];
    const { monterParcours } = await module_();
    monterParcours(racine, { ...options, envoyer: async (adresse, donnees) => {
        const chemin = adresse.replace('/arbre', '');
        if (!donnees) return { ok: true, bilan: { libelle: 'Le quiz du chef', etat: 'etat-bilan', rendez_vous: [], ecrans: [], ecrans_masques: 0, ...bilan } };
        const { page: demandee, _token, ...reste } = donnees;
        assert.deepEqual([demandee, _token], ['p', 'J']);
        envois.push([chemin, reste]);
        const refus = repondre(chemin, reste, page);
        return refus ?? { ok: true, page: structuredClone(page), element: { type: 'etape', id: 'neuf' } };
    } });
    const $ = (s) => document.querySelector(s);
    const cle = (c) => [...document.querySelectorAll('[data-cle]')].find((e) => e.dataset.cle === c);
    const touche = (e, key) => e.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const saisir = async (c, valeur) => { const e = cle(c); e.focus(); e.value = valeur; e.dispatchEvent(new window.Event('change', { bubbles: true })); await tour(); };
    const bouton = (texte, dans = document) => [...dans.querySelectorAll('button')].find((b) => b.textContent === texte);
    const titres = () => [...document.querySelectorAll('.adm-ouvre strong')].map((e) => e.textContent);
    const annuler = async () => { $('[data-message] button').click(); await tour(); };
    return { window, envois, page, $, cle, touche, saisir, bouton, titres, annuler };
}

test('durée totale, en clair ; échelle de l’aperçu', async () => {
    const { dureeTotale, enHeures, echelleApercu } = await module_();
    assert.deepEqual(dureeTotale([{ minutes: 10 }, { minutes: null }, { minutes: 65 }]), { total: 75, sans: 1 });
    assert.deepEqual([5, 60, 75, 125].map(enHeures), ['5 min', '1 h', '1 h 15', '2 h 05']);
    assert.equal(echelleApercu({ largeur: 2000, hauteur: 2000 }, [390, 844]), 1, 'jamais agrandi');
    assert.equal(echelleApercu({ largeur: 720, hauteur: 900 }, [1440, 900]), 0.5);
    assert.equal(echelleApercu({ largeur: 800, hauteur: 250 }, [390, 844]), 0.62, 'peu de place : le milieu de l’écran, lisible');
});

test('les jeux dans l’ordre, avec leur titre, leur durée et la durée totale', async () => {
    const { $, titres } = await ouvrir();
    assert.deepEqual(titres(), ['Le quiz du chef', 'La cuisine', 'Les épices']);
    assert.deepEqual([...document.querySelectorAll('.adm-ouvre small')].map((e) => e.textContent), ['Quiz · 10 min', 'Quiz · 1 h 05', 'Quiz · De 5 à 10 min']);
    assert.match($('.adm-total').textContent, /environ 1 h 15sans compter 1 jeu/);
    assert.equal($('iframe').getAttribute('src'), '/apercu/e?v=0#jeu-un');
});

test('titre et durée : enregistrés en quittant le champ, « Annuler » remet l’ancien', async () => {
    const { envois, cle, saisir, annuler, $ } = await ouvrir((chemin, d, page) => {
        const e = page.etapes[0];
        if (chemin.endsWith('/renommer')) { e.titre_saisi = d.nom; e.titre = d.nom || 'Quiz'; } else e.minutes = Number(d.valeur) || null;
        e.etat += '+';
    });
    cle('ouvre:un').click();
    await saisir('titre:un', 'Chef !');
    assert.deepEqual(envois, [['/etape/un/renommer', { nom: 'Chef !', etat: 'etat-un' }]]);
    assert.equal(cle('ouvre:un').querySelector('strong').textContent, 'Chef !');
    await annuler();
    assert.deepEqual(envois[1], ['/etape/un/renommer', { nom: 'Le quiz du chef', etat: 'etat-un+' }], 'avec l’état laissé par la première');
    assert.equal($('[data-message] button'), null, 'une annulation ne s’annule pas');
    await saisir('minutes:un', '20');
    assert.deepEqual(envois[2], ['/etape/un/modifier', { champ: 'minutes', valeur: '20', etat: 'etat-un++' }]);
    assert.match($('.adm-total').textContent, /1 h 25/);
});

test('refus : l’ancienne valeur revient, le message est sous le champ', async () => {
    const { cle, saisir } = await ouvrir(() => ({ ok: false, error: 'Indique une durée de 1 à 240 minutes.' }));
    cle('ouvre:un').click();
    await saisir('minutes:un', '999');
    assert.equal(cle('minutes:un').value, '10');
    assert.equal(cle('minutes:un').getAttribute('aria-invalid'), 'true');
    assert.match(cle('minutes:un').closest('.adm-champ').querySelector('[role=alert]').textContent, /240/);
});

test('une saisie commencée pendant un enregistrement est gardée', async () => {
    const { cle } = await ouvrir(() => {});
    cle('ouvre:un').click();
    const titre = cle('titre:un');
    titre.value = 'Neuf';
    titre.dispatchEvent(new window.Event('change'));
    cle('minutes:un').focus();
    cle('minutes:un').value = '3';
    await tour();
    assert.equal(document.activeElement, cle('minutes:un'));
    assert.equal(cle('minutes:un').value, '3');
});

test('ordre : flèches sur la poignée, le clavier y reste ; « Annuler » remet à sa place', async () => {
    const ranger = (chemin, d, page) => { const id = chemin.split('/')[2]; const e = page.etapes.find((x) => x.id === id); page.etapes = page.etapes.filter((x) => x !== e); page.etapes.splice(d.position, 0, e); page.place += '+'; };
    const { envois, cle, touche, titres, annuler, $ } = await ouvrir(ranger);
    cle('poignee:un').focus();
    touche(cle('poignee:un'), 'ArrowUp');
    assert.match($('[data-message]').textContent, /Déjà en premier/);
    touche(cle('poignee:un'), 'ArrowDown');
    await tour();
    assert.deepEqual(envois, [['/etape/un/deplacer', { vers: 'p', position: 1, etat: 'etat-un', place_depart: 'place-p', place_arrivee: 'place-p' }]]);
    assert.deepEqual(titres(), ['La cuisine', 'Le quiz du chef', 'Les épices']);
    assert.equal(document.activeElement, cle('poignee:un'));
    await annuler();
    assert.deepEqual(titres(), ['Le quiz du chef', 'La cuisine', 'Les épices']);
});

test('l’un après l’autre : dit entre les jeux', async () => {
    const { envois, cle } = await ouvrir((chemin, d, page) => { page.successif = '1' === d.valeur; });
    assert.equal(document.querySelectorAll('.adm-attend').length, 0);
    cle('ordre:1').checked = true;
    cle('ordre:1').dispatchEvent(new window.Event('change'));
    await tour();
    assert.deepEqual(envois, [['/parcours/p/modifier', { champ: 'successif', valeur: '1', etat: 'etat-p' }]]);
    assert.deepEqual([...document.querySelectorAll('.adm-attend')].map((e) => e.textContent), ['s’ouvre quand « Le quiz du chef » est fini', 's’ouvre quand « La cuisine » est fini']);
    assert.equal(cle('ordre:1').checked, true);
});

test('retirer : caché tout de suite, envoyé après le délai ; « Annuler » le garde sans rien envoyer', async () => {
    const { envois, cle, bouton, titres, annuler } = await ouvrir((chemin, d, page) => { page.etapes = page.etapes.filter((e) => e.id !== 'un'); }, PAGE(), { delai: 40 });
    cle('ouvre:un').click();
    bouton('Retirer du parcours').click();
    await tour();
    assert.deepEqual(titres(), ['La cuisine', 'Les épices']);
    await annuler();
    await tour(60);
    assert.deepEqual([titres().length, envois], [3, []]);
    cle('ouvre:un').click();
    bouton('Retirer du parcours').click();
    await tour(80);
    assert.deepEqual(envois, [['/etape/un/supprimer', { etat: 'etat-bilan' }]]);
    assert.deepEqual(titres(), ['La cuisine', 'Les épices']);
});

test('retirer un jeu qui a un rendez-vous ou un écran : on le dit, et on demande', async () => {
    const { envois, cle, bouton, titres, $ } = await ouvrir(undefined, PAGE(), { bilan: { rendez_vous: [{ id: 'r', titre: 'Mercredi' }], ecrans_masques: 1 } });
    cle('ouvre:un').click();
    bouton('Retirer du parcours').click();
    await tour();
    assert.match($('dialog').textContent, /1 rendez-vous supprimé : «.Mercredi.»/);
    assert.match($('dialog').textContent, /1 écran du musée ouvrira la page/);
    bouton('Garder', $('dialog')).click();
    assert.deepEqual([titres().length, envois], [3, []]);
});

test('retrait en attente : envoyé si on quitte la page', async () => {
    const { envois, cle, bouton, window } = await ouvrir();
    cle('ouvre:un').click();
    bouton('Retirer du parcours').click();
    await tour();
    window.dispatchEvent(new window.Event('pagehide'));
    await tour();
    assert.equal(envois[0][0], '/etape/un/supprimer');
});

test('ajouter un jeu du catalogue : à la fin, ouvert ; textes jamais lus comme du HTML', async () => {
    const { envois, cle, $, titres } = await ouvrir((chemin, d, page) => { page.etapes.push(etape('neuf', '<img src=x>')); });
    cle('ajouter').click();
    $('dialog .adm-choix-jeu button').click();
    await tour();
    assert.deepEqual(envois, [['/parcours/p/etape', { interactif: 'quiz', place: 'place-p' }]]);
    assert.equal(titres().at(-1), '<img src=x>');
    assert.equal(cle('ouvre:neuf').getAttribute('aria-expanded'), 'true');
    assert.equal(document.activeElement, cle('ouvre:neuf'));
});

test('parcours vide, puis parcours supprimé par quelqu’un d’autre', async () => {
    const { $, cle } = await ouvrir(() => ({ ok: false, error: 'x', page: null }), { ...PAGE(), etapes: [] });
    assert.match($('.adm-parcours-vide').textContent, /Aucun jeu/);
    assert.match($('.adm-voir-absent').textContent, /n’y est pas encore/);
    assert.equal($('iframe').getAttribute('src'), null);
    cle('renommer').click();
    cle('nom').value = 'Autre';
    cle('nom').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));
    await tour();
    assert.match($('[data-page]').textContent, /n’est plus là/);
});

test('aperçu : téléphone, couché, ordinateur ; pas de borne', async () => {
    await ouvrir();
    assert.deepEqual([...document.querySelectorAll('[aria-label="Appareil montré"] button')].map((e) => e.textContent), ['Téléphone', 'Couché', 'Ordinateur']);
});

test('un jeu touché dans l’aperçu s’ouvre ; un message venu d’ailleurs est ignoré', async () => {
    const { window, cle, $ } = await ouvrir();
    const envoyer = (source, origin, id) => window.dispatchEvent(new window.MessageEvent('message', { source, origin, data: { type: 'navinum:apercu-touche', etape: id } }));
    envoyer(window, 'https://exemple.test', 'deux');
    envoyer($('iframe').contentWindow, 'https://ailleurs.test', 'deux');
    assert.equal(cle('ouvre:deux').getAttribute('aria-expanded'), 'false');
    envoyer($('iframe').contentWindow, 'https://exemple.test', 'deux');
    assert.equal(cle('ouvre:deux').getAttribute('aria-expanded'), 'true');
    envoyer($('iframe').contentWindow, 'https://exemple.test', 'inconnu');
    assert.match($('[data-message]').textContent, /autre parcours/);
});

test('écran étroit : réglages ou aperçu, chargé seulement quand on le montre', async () => {
    const { $, bouton } = await ouvrir(undefined, PAGE(), { etroit: true });
    assert.equal($('iframe').getAttribute('src'), null);
    bouton('Aperçu').click();
    assert.equal(bouton('Aperçu').getAttribute('aria-pressed'), 'true');
    assert.equal($('iframe').getAttribute('src'), '/apercu/e?v=0#jeu-un');
});

const FOND = { libelle: 'Région', projection: { parallele1: 44, parallele2: 49, latitude0: 46.5, longitude0: 3, x0: 700, y0: 6600 }, x0: -110, y1: 7300, cote: 1440, fixe: { x0: 50, y1: 7140, cote: 1200 } };
const EN_CARTE = (plus = {}) => { const page = PAGE(); Object.assign(page, { position: '', phrase: null, repere: null }, plus); Object.assign(page.expositions[0], { fond: 'region', place: '' !== page.position }); return page; };
const cartes = { fonds: { region: { carte: FOND, image: '/fixe.webp' } }, reperes: { phare: 'Phare' } };

test('exposition en carte : toucher la carte donne la place, coller une position aussi ; rien en chemin (#875)', async () => {
    const { $, envois, cle, saisir, window } = await ouvrir((chemin, d, page) => {
        page[d.champ] = d.valeur; page.expositions[0].place = '' !== page.position;
    }, EN_CARTE(), { cartes });
    assert.match($('.adm-plan-carte').previousElementSibling.textContent, /Pas encore placé/);
    $('.adm-plan-carte').getBoundingClientRect = () => ({ left: 10, top: 20, width: 400, height: 400 });
    $('.adm-plan-carte').dispatchEvent(new window.MouseEvent('click', { bubbles: true, clientX: 210, clientY: 220 }));
    await tour();
    const [latitude, longitude] = envois[0][1].valeur.split(', ').map(Number);
    assert.ok(Math.abs(latitude - 46.04) < 0.1 && Math.abs(longitude - 2.35) < 0.1, envois[0][1].valeur);
    const point = $('.adm-plan-point').style;
    assert.ok(Math.abs(parseFloat(point.left) - 50) < 0.1 && Math.abs(parseFloat(point.top) - 50) < 0.1, 'le point est là où l’on a touché');
    await saisir('position', '45, 4');
    await saisir('phrase', 'Au bord de l’eau');
    await saisir('repere', 'phare');
    assert.deepEqual(envois.slice(1).map(([, d]) => [d.champ, d.valeur]), [['position', '45, 4'], ['phrase', 'Au bord de l’eau'], ['repere', 'phare']]);
    assert.equal(cle('repere').value, 'phare');

    assert.equal((await ouvrir(undefined, PAGE(), { cartes })).$('.adm-plan-carte'), null);
});
