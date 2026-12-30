/**
 * Page « Réglages d'un jeu » de l'admin (#822) : assets/admin/reglages.js et reglages-modele.js, dessinés d'après un schéma. Le serveur
 * est remplacé par une fonction ; ses règles : ReglagesDEtapeTest.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { JSDOM } = require('jsdom');

const module_ = (nom) => import(pathToFileURL(path.join(__dirname, '..', '..', '..', 'admin', nom)).href);
const tour = (ms = 5) => new Promise((r) => { setTimeout(r, ms); });

const SCHEMA = {
    type: 'object', required: ['duree', 'salles'],
    definitions: { carte: { type: 'object', title: 'Carte', required: ['nom'], properties: { nom: { type: 'string', title: 'Nom' }, suite: { $ref: '#/definitions/carte' } } } },
    properties: {
        joueursMax: { type: 'integer', title: 'Joueurs maximum', minimum: 1, maximum: 8 },
        bandeau: { type: 'boolean', title: 'Bandeau Navinum' },
        duree: { type: 'integer', title: 'Durée', minimum: 0, maximum: 60, description: 'En minutes.' },
        delai: { type: 'integer', title: 'Délai réseau', 'x-navinum': { ui: { avance: true } } },
        mot: { type: 'string', title: 'Mot de passe', 'x-navinum': { secret: true } },
        libre: { title: 'Réglage libre', type: ['string', 'integer'] },
        carte: { $ref: '#/definitions/carte' },
        salles: {
            type: 'array', title: 'Salles', items: {
                type: 'object', title: 'Salle', required: ['id', 'titre', 'objets'], properties: {
                    id: { type: 'string', title: 'Identifiant', pattern: '^[a-z]+$' },
                    titre: { type: 'string', title: 'Titre' },
                    note: { type: 'string', title: 'Note (facultatif)' },
                    objets: {
                        type: 'array', title: 'Objets', items: {
                            type: 'object', title: 'Objet', required: ['phrase', 'choix', 'bon'], properties: {
                                phrase: { type: 'string', title: 'Phrase' },
                                choix: { type: 'array', title: 'Choix', items: { type: 'string', title: 'Choix' } },
                                bon: { type: 'integer', title: 'Bon choix', enum: [0, 1], 'x-navinum': { secret: true, ui: { designe: 'choix' } } },
                                visage: { type: 'string', title: 'Visage', enum: ['ane', 'boeuf'], 'x-navinum': { ui: { images: 'visages/{valeur}.webp', resume: true } } },
                            },
                        },
                    },
                },
            },
        },
    },
};
const CONFIG = () => ({
    joueursMax: 4, bandeau: true, duree: 10, delai: 3, mot: 'sesame', carte: [], salles: [
        { id: 'a', titre: 'Salle rouge', objets: [{ phrase: 'Où est l’âne ?', choix: ['Dehors', 'Dedans'], bon: 1, visage: 'ane' }, { phrase: 'Et le bœuf ?', choix: ['Oui', 'Non'], bon: 0 }] },
        { id: 'b', titre: 'Salle bleue', objets: [] },
    ],
});
const DONNEES = () => ({
    schema: SCHEMA, base: { ...CONFIG(), duree: 15 }, images: 'https://jeux.test/interactifs/x/', medias: [], jeton: 'J', enregistrer: '/enregistrer', jeu: 'Jeu',
    sections: [{ id: 'general', titre: 'Général', champs: ['joueursMax', 'bandeau'] }, { id: 'partie', titre: 'Partie', champs: ['duree', 'delai', 'mot', 'libre', 'carte'] }, { id: 'contenu', titre: 'Contenu', champs: ['salles'] }],
    page: { config: CONFIG(), etape: { titre: '', image: '', slug: 'jeu' }, repli: 'Jeu', etat: 'E1', anciens: [] },
});

async function ouvrir({ repondre = (d) => ({ ok: true, page: { ...DONNEES().page, config: d.config, etape: d.etape, etat: 'E2' } }), etroit = false, hash = '', donnees = DONNEES() } = {}) {
    const { window } = new JSDOM(`<!DOCTYPE html><body><div data-reglages><nav data-plan></nav><section class="adm-regler" data-regler></section><div data-barre hidden></div><div data-message></div>
        <div data-choix-image><input type="hidden"><button data-choisir></button></div></div></body>`, { url: `https://exemple.test/admin/reglages${hash}`, pretendToBeVisual: true });
    window.matchMedia = () => ({ matches: etroit, addEventListener() {} });
    window.confirm = () => true;
    Object.assign(globalThis, { window, document: window.document });
    const envois = [];
    const { monterReglages } = await module_('reglages.js');
    monterReglages(document.querySelector('[data-reglages]'), donnees, {
        envoyer: async (adresse, d) => { const recu = JSON.parse(d.donnees); envois.push({ adresse, jeton: d._token, ...recu }); return repondre(recu); },
        chargerTexte: async () => ({ monter: () => ({ detruire() {} }) }),
    });
    const $ = (s) => document.querySelector(s);
    const champ = (p) => [...document.querySelectorAll('[data-c]')].find((e) => e.dataset.c === p);
    const bouton = (texte, dans = document) => [...dans.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texte));
    const saisir = (p, v) => { const e = champ(p); e.focus(); if ('checkbox' === e.type) e.checked = v; else e.value = v; e.dispatchEvent(new window.Event('input', { bubbles: true })); };
    const chercher = async (t) => { const q = $('[type=search]'); q.value = t; q.dispatchEvent(new window.Event('input', { bubbles: true })); await tour(200); return [...document.querySelectorAll('.adm-trouves button')]; };
    const titre = () => $('[data-titre]')?.textContent;
    const plan = () => [...document.querySelectorAll('.adm-plan-lien span')].map((e) => e.textContent);
    return { window, envois, $, champ, bouton, saisir, chercher, titre, plan };
}

test('sommaire : les réglages du jeu d’abord, les communs, puis l’étape ; l’avancé est replié', async () => {
    const p = await ouvrir();
    assert.deepEqual(p.plan(), ['Partie', 'Carte', 'Contenu', 'Réglages communs', 'Titre, image et adresse']);
    assert.equal(p.titre(), 'Partie');
    assert.equal(p.champ('duree').closest('details'), null);
    assert.ok(p.champ('delai').closest('details'), 'réglage que le jeu dit avancé');
    assert.ok(p.champ('libre').closest('details'), 'facultatif et vide');
    p.bouton('Réglages communs').click();
    assert.ok(p.champ('bandeau').closest('details'));
    assert.equal(p.window.location.hash, encodeURI('#§general'));
});

test('sans aucune indication ni section du jeu, la page marche', async () => {
    const d = DONNEES();
    d.schema = { type: 'object', properties: { c: { type: 'boolean', propertyOrder: 2000 }, a: { type: 'string' }, b: { type: 'array', items: { type: 'array' } } } };
    d.sections = [{ id: 'jeu', titre: 'Jeu', champs: ['c', 'a', 'b'] }];
    d.page.config = { a: 'x', b: [[1]] };
    const p = await ouvrir({ donnees: d });
    assert.deepEqual(p.plan(), ['Réglages du jeu', 'Titre, image et adresse']);
    assert.equal(p.champ('a').value, 'x');
    assert.deepEqual([...document.querySelectorAll('[data-champ]')].map((e) => e.dataset.champ), ['a', 'b', 'c'], 'place demandée par le jeu');
    const json = p.champ('b');
    json.value = '[[2]]';
    json.dispatchEvent(new p.window.Event('change', { bubbles: true }));
    p.bouton('Enregistrer').click(); await tour();
    assert.deepEqual(p.envois[0].config, { a: 'x', b: [[2]] });
});

test('un élément à la fois : nom d’après son contenu, voisins, chemin, retour du navigateur', async () => {
    const p = await ouvrir();
    p.bouton('Contenu').click();
    assert.deepEqual([...document.querySelectorAll('.adm-regler .adm-ouvre strong')].map((e) => e.textContent), ['Salle rouge', 'Salle bleue']);
    p.bouton('Salle rouge', document.querySelector('.adm-regler')).click();
    assert.equal(p.titre(), 'Salle rouge');
    assert.ok(p.champ('salles.0.id').closest('details'), 'identifiant replié');
    p.bouton('Où est l’âne', document.querySelector('.adm-regler')).click();
    assert.equal(p.titre(), 'Où est l’âne ?');
    assert.deepEqual([...document.querySelectorAll('.adm-fil li')].map((e) => e.textContent), ['Contenu', 'Salle rouge']);
    assert.equal(document.activeElement, p.$('[data-titre]'));
    p.bouton('Après').click();
    assert.equal(p.titre(), 'Et le bœuf ?');
    p.window.history.back(); await tour(30);
    assert.equal(p.titre(), 'Où est l’âne ?');
});

test('indications : bonne réponse choisie par son texte, image de chaque choix, résumé sans secret', async () => {
    const p = await ouvrir({ hash: '#salles.0.objets.0' });
    const bon = p.champ('salles.0.objets.0.bon');
    assert.deepEqual([...bon.options].map((o) => o.textContent), ['Dehors', 'Dedans']);
    assert.equal(bon.selectedOptions[0].textContent, 'Dedans');
    p.saisir('salles.0.objets.0.choix.0', 'Dans la cour');
    assert.equal(bon.options[0].textContent, 'Dans la cour');
    assert.equal(p.$('.adm-image img').src, 'https://jeux.test/interactifs/x/visages/ane.webp');
    p.saisir('salles.0.objets.0.visage', '1');
    assert.equal(p.$('.adm-image img').src, 'https://jeux.test/interactifs/x/visages/boeuf.webp');
    p.saisir('salles.0.objets.0.bon', '0');
    p.bouton('Enregistrer').click(); await tour();
    const objet = p.envois[0].config.salles[0].objets[0];
    assert.deepEqual([objet.bon, objet.visage, objet.choix], [0, 'boeuf', ['Dans la cour', 'Dedans']]);
    const { creerModele } = await module_('reglages-modele.js');
    assert.equal(creerModele(DONNEES()).resume('salles.0.objets.0'), 'ane');
});

test('recherche : réglages et textes, sans accent ; jamais la valeur d’un secret', async () => {
    const p = await ouvrir();
    let l = await p.chercher('boeuf');
    assert.equal(l.length, 0, 'œ n’est pas oe');
    l = await p.chercher('DUREE');
    assert.equal(l.length, 1);
    l = await p.chercher('sesame');
    assert.equal(l.length, 0);
    assert.match(p.$('.adm-trouves').textContent, /Aucun réglage/);
    l = await p.chercher('phrase');
    assert.equal(l.length, 1, 'un même réglage de chaque élément : une fois');
    l = await p.chercher('ou est');
    l[0].click();
    assert.equal(p.titre(), 'Où est l’âne ?');
    assert.equal(document.activeElement, p.champ('salles.0.objets.0.phrase'));
    assert.ok(p.$('.adm-trouves').hidden);
});

test('enregistrer envoie tout d’un coup ; rien d’autre ne change', async () => {
    const p = await ouvrir();
    assert.ok(p.$('[data-barre]').hidden);
    p.saisir('duree', '20');
    assert.match(p.$('[data-barre] strong').textContent, /^1 changement pas encore enregistré$/);
    p.bouton('Titre, image').click();
    p.saisir('§etape.titre', 'Mon jeu');
    assert.match(p.$('[data-barre] strong').textContent, /^2 changements/);
    p.bouton('Enregistrer').click(); await tour();
    assert.deepEqual(p.envois, [{ adresse: '/enregistrer', jeton: 'J', config: { ...CONFIG(), duree: 20 }, etape: { titre: 'Mon jeu', image: '', slug: 'jeu' }, etat: 'E1' }]);
    assert.ok(p.$('[data-barre]').hidden);
    p.saisir('§etape.titre', 'Autre');
    p.bouton('Enregistrer').click(); await tour();
    assert.equal(p.envois[1].etat, 'E2');
});

test('refus : les messages, la saisie gardée ; tout annuler', async () => {
    const p = await ouvrir({ repondre: () => ({ ok: false, error: 'Non', erreurs: [{ section: 'contenu', messages: ['« Titre » : obligatoire.'] }] }) });
    p.saisir('duree', '20');
    p.bouton('Enregistrer').click(); await tour();
    assert.match(p.$('[data-refus]').textContent, /« Titre » : obligatoire/);
    assert.equal(p.champ('duree').value, '20');
    p.bouton('Tout annuler').click();
    assert.equal(p.champ('duree').value, '10');
    assert.equal(p.$('[data-refus]'), null);
});

test('hors des bornes : rien ne part ; facultatif vidé : absent ; valeur du jeu remise', async () => {
    const p = await ouvrir();
    p.champ('duree').reportValidity = () => {};
    p.saisir('duree', '99');
    p.bouton('Enregistrer').click(); await tour();
    assert.equal(p.envois.length, 0);
    p.bouton('Remettre la valeur du jeu : 15').click();
    assert.equal(p.champ('duree').value, '15');
    p.saisir('delai', '');
    p.bouton('Carte').click();
    p.saisir('carte.nom', 'As');
    p.bouton('Enregistrer').click(); await tour();
    const { delai: _, ...attendue } = CONFIG();
    assert.deepEqual(p.envois[0].config, { ...attendue, duree: 15, carte: { nom: 'As' } });
});

test('écran étroit : le sommaire d’abord, puis une page et son retour', async () => {
    const p = await ouvrir({ etroit: true });
    assert.equal(p.titre(), undefined);
    p.bouton('Partie').click();
    assert.equal(p.titre(), 'Partie');
    assert.ok(p.$('[data-reglages]').classList.contains('adm-sur-page'));
    p.bouton('Sommaire').click();
    assert.equal(p.titre(), undefined);
});
