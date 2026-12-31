/**
 * Page « Réglages d'un jeu » de l'admin (#822 à #824) : assets/admin/reglages.js et reglages-modele.js, dessinés d'après un schéma. Le serveur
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
    schema: SCHEMA, base: { ...CONFIG(), duree: 15 }, images: 'https://jeux.test/interactifs/x/', medias: [], jeton: 'J', enregistrer: '/enregistrer', verifier: '/verifier', essayer: '/essayer', jeu: 'Jeu',
    sections: [{ id: 'general', titre: 'Général', champs: ['joueursMax', 'bandeau'] }, { id: 'partie', titre: 'Partie', champs: ['duree', 'delai', 'mot', 'libre', 'carte'] }, { id: 'contenu', titre: 'Contenu', champs: ['salles'] }],
    page: { config: CONFIG(), etape: { titre: '', image: '', slug: 'jeu' }, repli: 'Jeu', etat: 'E1', anciens: [] },
});

const OUTILS = `<div data-reglages-outils><button data-apercu-bascule="jeu" hidden><span data-libelle></span></button><button data-ouvrir-editeur></button><form data-essai></form>
    <details data-plus><summary>Plus</summary><button data-choix="importer"></button><button data-choix="json"></button><button data-choix="remettre"></button></details><input type="file" data-fichier></div>`;

async function ouvrir({ repondre = (d) => ({ ok: true, page: { ...DONNEES().page, config: d.config, etape: d.etape, etat: 'E2' } }), etroit = false, hash = '', donnees = DONNEES(), Sortable = null, delai, pages = '' } = {}) {
    const { window } = new JSDOM(`<!DOCTYPE html><body>${OUTILS}<div data-reglages><nav data-plan></nav><section class="adm-regler" data-regler></section><div data-barre hidden></div><div data-message></div>
        <div data-choix-image><input type="hidden"><button data-choisir></button></div><div data-ajout-image><input type="hidden"><button data-choisir></button></div>${pages}</div></body>`, { url: `https://exemple.test/admin/reglages${hash}`, pretendToBeVisual: true });
    window.matchMedia = () => ({ matches: etroit, addEventListener() {} });
    window.confirm = () => true;
    Object.assign(window.HTMLDialogElement.prototype, { showModal() { this.open = true; }, close() { this.open = false; } });
    Object.assign(globalThis, { window, document: window.document });
    const envois = [];
    const { monterReglages } = await module_('reglages.js');
    monterReglages(document.querySelector('[data-reglages]'), donnees, {
        Sortable, delai, envoyer: async (adresse, d) => { const recu = JSON.parse(d.donnees); envois.push({ adresse, jeton: d._token, ...recu }); return repondre(recu); },
        chargerTexte: async () => ({ monter: () => ({ detruire() {} }) }),
    });
    const $ = (s) => document.querySelector(s);
    const champ = (p) => [...document.querySelectorAll('[data-c]')].find((e) => e.dataset.c === p);
    const bouton = (texte, dans = document) => [...dans.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texte));
    const saisir = (p, v) => { const e = champ(p); e.focus(); if ('checkbox' === e.type) e.checked = v; else e.value = v; e.dispatchEvent(new window.Event('input', { bubbles: true })); };
    const chercher = async (t) => { const q = $('[type=search]'); q.value = t; q.dispatchEvent(new window.Event('input', { bubbles: true })); await tour(200); return [...document.querySelectorAll('.adm-trouves button')]; };
    const titre = () => $('[data-titre]')?.textContent;
    const plan = () => [...document.querySelectorAll('.adm-plan-lien span')].map((e) => e.textContent);
    const cle = (c) => [...document.querySelectorAll('[data-cle]')].find((e) => e.dataset.cle === c);
    const noms = () => [...document.querySelectorAll('.adm-regler .adm-ouvre strong')].map((e) => e.textContent);
    const enregistrer = async () => { bouton('Enregistrer').click(); await tour(); return envois.at(-1)?.config; };
    const message = () => $('[data-message] span')?.textContent;
    const annuler = () => bouton('Annuler', $('[data-message]')).click();
    const touche = (e, key) => e.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const cocher = (i) => { const e = document.querySelectorAll('[data-juste]')[i]; e.checked = true; e.dispatchEvent(new window.Event('input', { bubbles: true })); };
    const compte = () => ($('[data-barre]').hidden ? 0 : Number.parseInt($('[data-barre] strong').textContent, 10));
    return { cle, noms, enregistrer, message, annuler, touche, cocher, compte, window, envois, $, champ, bouton, saisir, chercher, titre, plan };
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

test('bonne réponse cochée à côté du texte, image choisie en vignette, résumé sans secret', async () => {
    const p = await ouvrir({ hash: '#salles.0.objets.0' });
    assert.equal(p.champ('salles.0.objets.0.bon'), undefined, 'pas de champ à part');
    const coches = [...document.querySelectorAll('[data-juste]')];
    assert.deepEqual(coches.map((e) => [e.type, e.checked, e.getAttribute('aria-label')]), [['radio', false, 'Bon choix : Dehors'], ['radio', true, 'Bon choix : Dedans']]);
    p.cocher(0);
    assert.equal(p.compte(), 1);
    assert.equal(p.$('.adm-image img').src, 'https://jeux.test/interactifs/x/visages/ane.webp');
    p.champ('salles.0.objets.0.visage').click();
    assert.ok(p.$('dialog').open);
    assert.deepEqual([...document.querySelectorAll('dialog [aria-pressed]')].map((e) => [e.textContent, e.getAttribute('aria-pressed'), e.querySelector('img').src.split('/').at(-1)]), [['ane', 'true', 'ane.webp'], ['boeuf', 'false', 'boeuf.webp']]);
    p.bouton('boeuf', p.$('dialog')).click();
    assert.equal(p.$('dialog').open, false);
    assert.equal(p.$('.adm-image img').src, 'https://jeux.test/interactifs/x/visages/boeuf.webp');
    assert.equal(document.activeElement, p.champ('salles.0.objets.0.visage'));
    const objet = (await p.enregistrer()).salles[0].objets[0];
    assert.deepEqual([objet.bon, objet.visage], [0, 'boeuf']);
    const { creerModele } = await module_('reglages-modele.js');
    assert.equal(creerModele(DONNEES()).resume('salles.0.objets.0'), 'ane');
});

test('liste : flèches de la poignée, le focus suit, « Annuler » remet l’ordre', async () => {
    const p = await ouvrir({ hash: '#§contenu' });
    p.touche(p.cle('poignee:salles.0'), 'ArrowDown');
    assert.deepEqual(p.noms(), ['Salle bleue', 'Salle rouge']);
    assert.equal(document.activeElement, p.cle('poignee:salles.1'));
    assert.match(p.message(), /Salle rouge.*place 2 sur 2/);
    assert.equal(p.compte(), 1, 'un seul changement : l’ordre');
    p.touche(p.cle('poignee:salles.1'), 'ArrowDown');
    assert.equal(p.message(), 'Déjà en dernier.');
    p.touche(p.cle('poignee:salles.1'), 'ArrowUp');
    p.annuler();
    assert.deepEqual(p.noms(), ['Salle bleue', 'Salle rouge']);
    assert.deepEqual((await p.enregistrer()).salles.map((x) => x.id), ['b', 'a']);
    assert.equal(p.compte(), 0);
});

test('un élément déplacé garde ses changements, et chacun se compare à lui-même', async () => {
    const p = await ouvrir({ hash: '#salles.0' });
    p.saisir('salles.0.titre', 'Salle verte');
    p.cle('descendre').click();
    assert.equal(p.titre(), 'Salle verte');
    assert.equal(decodeURI(p.window.location.hash), '#salles.1');
    assert.equal(p.compte(), 2, 'le titre et l’ordre');
    p.bouton('Annuler le changement').click();
    assert.equal(p.champ('salles.1.titre').value, 'Salle rouge', 'sa valeur d’avant, pas celle de l’autre');
    assert.equal(p.compte(), 1);
});

test('supprimer : la bonne réponse suit son élément ; supprimée, aucune autre ne prend sa place', async () => {
    const p = await ouvrir({ hash: '#salles.0.objets.0' });
    const choix = 'salles.0.objets.0.choix';
    p.touche(p.cle(`poignee:${choix}.1`), 'ArrowUp');
    assert.deepEqual([...document.querySelectorAll('[data-juste]')].map((e) => e.checked), [true, false]);
    assert.equal(p.compte(), 1, 'la bonne réponse a suivi : pas un changement de plus');
    p.annuler();
    assert.equal(p.compte(), 0);
    p.cle(`retirer:${choix}.0`).click();
    assert.deepEqual([...document.querySelectorAll('[data-juste]')].map((e) => e.checked), [true]);
    p.cle(`retirer:${choix}.0`).click();
    p.annuler();
    assert.deepEqual([...document.querySelectorAll('[data-juste]')].map((e) => e.checked), [true], '« Annuler » la recoche');
    p.bouton('Ajouter : choix').click();
    assert.equal(document.activeElement, p.champ(`${choix}.1`));
    p.saisir(`${choix}.1`, 'Ailleurs');
    p.cle(`retirer:${choix}.0`).click();
    assert.match(document.querySelector('.adm-regler').textContent, /À cocher : bon choix\./);
    p.bouton('Enregistrer').click(); await tour();
    assert.equal(p.envois.length, 0, 'il faut d’abord la choisir');
    p.cocher(0);
    const objet = (await p.enregistrer()).salles[0].objets[0];
    assert.deepEqual([objet.choix, objet.bon], [['Ailleurs'], 0]);
});

test('dupliquer : juste en dessous, identifiant libre ; ajouter ouvre l’élément ; supprimer depuis sa page', async () => {
    const p = await ouvrir({ hash: '#§contenu' });
    p.cle('copier:salles.0').click();
    assert.deepEqual(p.noms(), ['Salle rouge', 'Salle rouge', 'Salle bleue']);
    assert.equal(p.compte(), 1);
    p.bouton('Ajouter : salle').click();
    assert.equal(p.titre(), 'Salle 4 (à remplir)');
    p.saisir('salles.3.titre', 'Salle neuve');
    assert.equal(p.compte(), 2);
    p.window.history.back(); await tour(30);
    p.bouton('Salle bleue', document.querySelector('.adm-regler')).click();
    p.cle('retirer:salles.2').click();
    assert.equal(p.titre(), 'Contenu');
    p.annuler();
    assert.equal(p.titre(), 'Salle bleue', '« Annuler » rouvre ce qui était supprimé');
    p.cle('retirer:salles.2').click();
    const { salles } = await p.enregistrer();
    assert.deepEqual(salles.map((x) => x.titre), ['Salle rouge', 'Salle rouge', 'Salle neuve']);
    assert.notEqual(salles[1].id, salles[0].id);
    assert.deepEqual(salles[1].objets, salles[0].objets);
    assert.deepEqual(salles[2].objets, []);
});

test('ajouter depuis la page d’un élément : plusieurs de suite, même seul dans sa liste, jusqu’au maximum', async () => {
    const d = DONNEES();
    d.schema = structuredClone(SCHEMA);
    d.schema.properties.salles.items.properties.objets.maxItems = 3;
    const objets = 'salles.1.objets';
    const p = await ouvrir({ donnees: d, hash: '#salles.1' });
    p.cle(`ajouter:${objets}`).click();
    assert.equal(document.querySelector('.adm-voisins'), null, 'seul dans sa liste : ni avant, ni après');
    p.saisir(`${objets}.0.phrase`, 'Un');
    p.cle(`ajouter:${objets}`).click();
    assert.equal(window.location.hash, `#${objets}.1`, 'sa page s’ouvre');
    assert.ok(document.querySelector('.adm-voisins'));
    p.saisir(`${objets}.1.phrase`, 'Deux');
    p.cle(`ajouter:${objets}`).click();
    assert.equal(window.location.hash, `#${objets}.2`);
    assert.ok(p.cle(`ajouter:${objets}`).disabled, 'maximum atteint');
    p.annuler();
    assert.equal(window.location.hash, `#${objets}.1`, '« Annuler » revient à la page d’avant');
    assert.equal(p.cle(`ajouter:${objets}`).disabled, false);
});

test('nombre imposé : pas d’ajout sur la page d’un élément', async () => {
    const d = DONNEES();
    d.schema = structuredClone(SCHEMA);
    Object.assign(d.schema.properties.salles, { minItems: 2, maxItems: 2 });
    const p = await ouvrir({ donnees: d, hash: '#salles.0' });
    assert.ok(document.querySelector('.adm-voisins'));
    assert.equal(p.cle('ajouter:salles'), undefined);
});

test('nombres au moins et au plus : boutons coupés ; nombre imposé : ni ajout, ni retrait', async () => {
    const d = DONNEES();
    d.schema = structuredClone(SCHEMA);
    const objet = d.schema.properties.salles.items.properties.objets.items.properties;
    Object.assign(objet.choix, { minItems: 2, maxItems: 2 });
    Object.assign(d.schema.properties.salles, { minItems: 2, maxItems: 3 });
    const p = await ouvrir({ donnees: d, hash: '#§contenu' });
    assert.ok(p.cle('retirer:salles.0').disabled);
    p.cle('copier:salles.0').click();
    assert.equal(p.cle('retirer:salles.0').disabled, false);
    assert.ok(p.cle('ajouter:salles').disabled && p.cle('copier:salles.0').disabled);
    p.bouton('Salle rouge', document.querySelector('.adm-regler')).click();
    p.bouton('Où est', document.querySelector('.adm-regler')).click();
    assert.equal(p.cle('ajouter:salles.0.objets.0.choix'), undefined);
    assert.equal(p.cle('retirer:salles.0.objets.0.choix.0'), undefined);
    assert.equal(document.querySelectorAll('[data-juste]').length, 2);
});

test('glisser : la place montrée devient celle de l’élément', async () => {
    const tris = [];
    const p = await ouvrir({ hash: '#§contenu', Sortable: { create: (element, o) => { const t = { element, o, destroy() {} }; tris.push(t); return t; } } });
    const { element, o } = tris.at(-1);
    const item = element.children[1];
    element.prepend(item);
    o.onEnd({ item });
    assert.deepEqual(p.noms(), ['Salle bleue', 'Salle rouge']);
    assert.deepEqual((await p.enregistrer()).salles.map((x) => x.id), ['b', 'a']);
});

test('images de la médiathèque : miniatures, recherche, retrait, image ajoutée ; plusieurs bonnes réponses ; longue liste', async () => {
    const d = DONNEES();
    const lieux = Array.from({ length: 20 }, (_, i) => `l${i}`);
    d.schema = { type: 'object', required: ['photo'], properties: {
        photo: { type: 'string', title: 'Photo', enum: ['', 'images/a.webp', '/medias/b.webp'], options: { enum_titles: ['— Aucune image —', 'Image livrée avec le jeu : images/a.webp', 'Baleine'] }, 'x-navinum': { media: true } },
        lieu: { type: 'string', title: 'Lieu', enum: lieux, options: { enum_titles: lieux.map((x, i) => `${i < 10 ? 'Nord' : 'Sud'} · Quai ${i}`) } },
        quiz: { type: 'object', title: 'Quiz', properties: { mots: { type: 'array', title: 'Mots', items: { type: 'string', title: 'Mot' } }, bons: { type: 'array', title: 'Mots justes', items: { type: 'string' }, 'x-navinum': { ui: { designe: 'mots', depart: 1 } } } } },
    } };
    d.sections = [{ id: 'jeu', titre: 'Jeu', champs: ['photo', 'lieu', 'quiz'] }];
    d.page.config = { photo: '/medias/b.webp', lieu: 'l12', quiz: { mots: ['un', 'deux', 'trois'], bons: ['1', '3'] } };
    d.miniatures = { '/medias/b.webp': '/medias/mini-b.webp' };
    const p = await ouvrir({ donnees: d });
    assert.match(p.$('.adm-image img').src, /mini-b\.webp$/);
    p.champ('photo').click();
    assert.deepEqual([...document.querySelectorAll('dialog h3')].map((e) => e.textContent), ['Médiathèque 1', 'Livrées avec le jeu 1']);
    const q = p.$('dialog [type=search]');
    q.value = 'BALEINE'; q.dispatchEvent(new p.window.Event('input', { bubbles: true }));
    assert.deepEqual([...document.querySelectorAll('dialog [aria-pressed]')].map((e) => e.textContent), ['Baleine']);
    let ouverte = 0;
    p.$('[data-ajout-image] [data-choisir]').addEventListener('click', () => { ouverte++; });
    p.bouton('Ajouter une image', p.$('dialog')).click();
    assert.equal(ouverte, 1);
    const ajout = p.$('[data-ajout-image] input');
    ajout.value = '/medias/c.webp'; ajout.dataset.titre = 'Phare';
    ajout.dispatchEvent(new p.window.Event('change', { bubbles: true }));
    assert.match(p.$('.adm-image').textContent, /Phare/);
    p.champ('lieu').click();
    assert.equal(document.querySelector('dialog h3').textContent, 'Sud 10', 'le groupe du choix actuel d’abord');
    p.bouton('Quai 3', p.$('dialog')).click();
    assert.deepEqual([...document.querySelectorAll('[data-juste]')].map((e) => [e.type, e.checked]), [['checkbox', true], ['checkbox', false], ['checkbox', true]]);
    p.touche(p.cle('poignee:quiz.mots.0'), 'ArrowDown');
    assert.deepEqual(await p.enregistrer(), { photo: '/medias/c.webp', lieu: 'l3', quiz: { mots: ['deux', 'un', 'trois'], bons: ['2', '3'] } });
    p.bouton('Retirer').click();
    assert.equal((await p.enregistrer()).photo, '');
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

const REFUS = (erreurs) => () => ({ ok: false, error: 'Non', erreurs });
const lignes = () => [...document.querySelectorAll('.adm-journal li')].map((e) => [...e.querySelectorAll('strong, del, ins')].map((x) => x.textContent.replaceAll('\u00a0', ' ')).join(' | '));
const annulerLigne = (i) => document.querySelectorAll('.adm-journal li')[i].querySelector('button').click();

test('refus : écrit à côté du réglage en cause, sur sa page ; il s’efface quand le réglage change', async () => {
    const p = await ouvrir({ repondre: REFUS([
        { section: 'contenu', message: '« Phrase » (Salle 1 › Objet 2) : valeur obligatoire.', chemin: ['salles', '0', 'objets', '1', 'phrase'] },
        { section: 'partie', message: '« Durée » : trop long.', chemin: ['duree'] },
        { section: 'etape', message: 'Adresse déjà prise.', chemin: ['slug'] },
    ]) });
    p.saisir('duree', '20');
    p.bouton('Enregistrer').click(); await tour();
    assert.equal(p.titre(), 'Et le bœuf ?', 'la première erreur s’ouvre');
    assert.equal(p.$('[data-faute]').textContent, 'Valeur obligatoire.');
    assert.equal(document.activeElement, p.champ('salles.0.objets.1.phrase'));
    assert.equal(p.champ('salles.0.objets.1.phrase').getAttribute('aria-invalid'), 'true');
    assert.equal(p.$('[data-barre] strong').textContent, 'Pas enregistré : 3 points à corriger');
    assert.equal(p.$('[data-refus]'), null);
    // Il suit son élément, et s’efface à la saisie
    p.cle('monter').click();
    assert.equal(p.$('[data-faute]').textContent, 'Valeur obligatoire.');
    p.saisir('salles.0.objets.0.phrase', 'Et lui ?');
    assert.equal(p.$('[data-faute]'), null);
    assert.equal(p.champ('salles.0.objets.0.phrase').getAttribute('aria-invalid'), null);
    p.bouton('Voir l’erreur').click();
    assert.equal(document.activeElement, p.champ('duree'));
    assert.equal(p.champ('duree').value, '20');
    p.saisir('duree', '21');
    p.bouton('Voir l’erreur').click();
    assert.equal(p.$('[data-faute]').textContent, 'Adresse déjà prise.');
});

test('refus sans réglage nommé : dit en haut de la page ; élément supprimé : son refus avec lui', async () => {
    const p = await ouvrir({ repondre: REFUS([{ section: 'contenu', message: 'Trop de salles.', chemin: null }, { section: 'contenu', message: 'x', chemin: ['salles', '1', 'titre'] }]) });
    p.saisir('duree', '20');
    p.bouton('Enregistrer').click(); await tour();
    assert.match(p.$('[data-refus]').textContent, /Trop de salles/);
    assert.equal(p.titre(), 'Salle bleue');
    p.cle('retirer:salles.1').click();
    assert.match(p.$('[data-barre] strong').textContent, /un point à corriger/);
    const q = await ouvrir({ repondre: () => ({ ok: false, error: 'Recharge la page.' }) });
    q.saisir('duree', '20');
    q.bouton('Enregistrer').click(); await tour();
    assert.match(q.$('[data-refus]').textContent, /Recharge la page/);
});

test('liste des changements : chacun se dit et s’annule, sans toucher aux autres', async () => {
    const p = await ouvrir();
    p.saisir('duree', '20');
    p.bouton('Contenu').click();
    p.touche(p.cle('poignee:salles.0'), 'ArrowDown');
    p.cle('ouvrir:salles.1').click(); // la salle rouge, déplacée
    p.cle('ouvrir:salles.1.objets.0').click();
    p.saisir('salles.1.objets.0.phrase', 'Où dort l’âne ?');
    p.cocher(0);
    p.bouton('Voir ou annuler').click();
    assert.deepEqual(lignes(), ['Durée | 10 | 20', 'Phrase | Où est l’âne ? | Où dort l’âne ?', 'Bon choix | Dedans | Dehors', 'Salles : ordre changé']);
    annulerLigne(3);
    assert.equal(p.titre(), 'Où dort l’âne ?', 'la page suit son élément');
    annulerLigne(2);
    assert.deepEqual(lignes(), ['Durée | 10 | 20', 'Phrase | Où est l’âne ? | Où dort l’âne ?']);
    annulerLigne(0);
    annulerLigne(0);
    assert.equal(p.compte(), 0);
    assert.equal(p.$('dialog').open, false);
});

test('liste des changements : un élément supprimé revient à sa place, avec la bonne réponse ; un ajouté s’en va', async () => {
    const p = await ouvrir({ hash: '#salles.0' });
    p.cle('retirer:salles.0.objets.0').click();
    p.bouton('Voir ou annuler').click();
    assert.deepEqual(lignes(), ['« Où est l’âne ? » : supprimé']);
    annulerLigne(0);
    assert.equal(p.compte(), 0);
    assert.deepEqual(p.noms(), ['Où est l’âne ?', 'Et le bœuf ?']);
    p.cle('ajouter:salles.0.objets').click();
    assert.equal(p.compte(), 1);
    p.bouton('Voir ou annuler').click();
    annulerLigne(0);
    assert.equal(p.compte(), 0);
    // La bonne réponse et l'ordre des choix ont changé : chacun revient seul
    const { creerModele } = await module_('reglages-modele.js');
    const m = creerModele(DONNEES());
    const o = 'salles.0.objets.0';
    m.ecrire(`${o}.choix`, ['Dedans', 'Dehors']);
    m.ecrire(`${o}.bon`, 1); // « Dehors »
    assert.equal(m.direAvant(`${o}.bon`), 'Dedans');
    assert.ok(m.annulerUn({ p: `${o}.bon`, sorte: 'valeur' }));
    assert.equal(m.lire(`${o}.bon`), 0, 'toujours « Dedans », à sa nouvelle place');
});

test('tout annuler se rattrape', async () => {
    const p = await ouvrir();
    p.saisir('duree', '20');
    p.bouton('Voir ou annuler').click();
    p.bouton('Tout annuler').click();
    assert.equal(p.champ('duree').value, '10');
    p.annuler();
    assert.equal(p.champ('duree').value, '20');
});

test('essayer : sans changement, le jeu enregistré ; sinon au choix, et rien n’est enregistré', async () => {
    const p = await ouvrir({ repondre: (d) => (99 === d.config.duree ? { ok: false, erreurs: [{ section: 'partie', message: '« Durée » : trop long.', chemin: ['duree'] }] } : { ok: true, adresse: 'https://jeux.test/?nv=x' }) });
    const envoyer = () => { const e = new window.Event('submit', { cancelable: true }); p.$('[data-essai]').dispatchEvent(e); return e.defaultPrevented; };
    assert.equal(envoyer(), false);
    const onglets = [];
    window.open = () => { const o = { ferme: false, close() { this.ferme = true; }, location: { replace(a) { o.adresse = a; } } }; onglets.push(o); return o; };
    p.saisir('duree', '20');
    assert.equal(envoyer(), true);
    p.bouton('Essayer avec mes changements').click(); await tour();
    assert.deepEqual([p.envois[0].adresse, p.envois[0].config.duree, p.envois[0].etape], ['/essayer', 20, undefined]);
    assert.deepEqual([onglets[0].adresse, onglets[0].opener], ['https://jeux.test/?nv=x', null]);
    assert.equal(p.compte(), 1, 'toujours pas enregistré');
    p.champ('duree').max = '';
    p.saisir('duree', '99');
    envoyer();
    p.bouton('Essayer avec mes changements').click(); await tour();
    assert.ok(onglets[1].ferme);
    assert.match(p.$('[data-barre] strong').textContent, /^Pas lancé : un point/);
    assert.equal(p.$('[data-faute]').textContent, 'Trop long.');
});

test('fichier et JSON : dans la page, rien n’est enregistré ; secret masqué gardé, inconnu laissé de côté, mauvaise forme refusée', async () => {
    const p = await ouvrir();
    const importer = async (texte) => {
        const e = p.$('[data-fichier]');
        Object.defineProperty(e, 'files', { configurable: true, value: [{ size: texte.length, text: async () => texte }] });
        e.dispatchEvent(new window.Event('change')); await tour();
    };
    await importer(JSON.stringify({ ...CONFIG(), duree: 30, mot: '•••', autre: 1 }));
    assert.match(p.message(), /Fichier importé.*inconnu du jeu : autre/);
    assert.equal(p.compte(), 1);
    assert.equal(p.champ('mot').value, 'sesame');
    assert.equal(p.envois.length, 0);
    p.annuler();
    assert.equal(p.compte(), 0);
    for (const [texte, message] of [['{', /ne se lit pas/], ['[1]', /objet est attendu/], ['{"salles":"x"}', /« Salles » n’a pas la bonne forme/], ['{"salles":[{"objets":[3]}]}', /« Objets »/]]) {
        await importer(texte);
        assert.match(p.$('dialog').textContent, message);
        assert.equal(p.compte(), 0);
    }
    p.$('[data-choix="json"]').click();
    const zone = p.$('dialog textarea');
    assert.ok(!zone.value.includes('sesame'));
    zone.value = zone.value.replace('"duree": 10', '"duree": 40');
    p.bouton('Appliquer').click();
    assert.equal((await p.enregistrer()).duree, 40);
    assert.equal(p.envois[0].config.mot, 'sesame');
});

test('tout remettre comme le jeu : les valeurs reprises, l’étape garde son titre', async () => {
    const p = await ouvrir();
    p.bouton('Titre, image').click();
    p.saisir('§etape.titre', 'Mon jeu');
    p.$('[data-choix="remettre"]').click();
    p.bouton('Tout remettre').click();
    assert.equal(p.compte(), 2);
    await p.enregistrer();
    assert.deepEqual([p.envois[0].config.duree, p.envois[0].etape.titre], [15, 'Mon jeu']);
});

test('éditeur du jeu : lit sans les secrets, sa proposition arrive dans la page et le serveur la vérifie', async () => {
    const donnees = { ...DONNEES(), editeur: { origine: 'https://jeux.test', secrets: false, medias: [], schema: SCHEMA } };
    const p = await ouvrir({ donnees, pages: '<dialog data-editeur-jeu><iframe data-src="about:blank"></iframe><button data-clore></button></dialog>', repondre: () => ({ ok: true, erreurs: [{ section: 'partie', message: '« Durée » : trop long.', chemin: ['duree'] }] }) });
    const recus = [];
    const cadre = p.$('iframe').contentWindow;
    cadre.postMessage = (m) => recus.push(m);
    const demander = async (m) => { window.dispatchEvent(new window.MessageEvent('message', { origin: 'https://jeux.test', source: cadre, data: { protocole: 'navinum-editeur', ...m } })); await tour(); return recus.find((x) => x.id === m.id); };
    const { resultat } = await demander({ type: 'lire', id: 1 });
    assert.equal(resultat.config.mot, '•••');
    const rendu = await demander({ type: 'proposer', id: 2, config: { ...resultat.config, duree: 50 } });
    assert.deepEqual(rendu.resultat.erreurs, ['« Durée » : trop long.']);
    assert.deepEqual([p.envois[0].adresse, p.envois[0].config.duree, p.envois[0].config.mot], ['/verifier', 50, 'sesame']);
    assert.equal(p.champ('duree').value, '50');
    assert.match(p.$('[data-barre] strong').textContent, /^À vérifier/);
    assert.match((await demander({ type: 'proposer', id: 3, config: { salles: 'x' } })).erreur, /bonne forme/);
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
