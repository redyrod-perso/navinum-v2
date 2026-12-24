/**
 * Interface de l'admin (#621) : barre « Enregistrer » (assets/admin/enregistrement.js) et recherche rapide
 * (assets/admin/aller.js), champs adaptés d'un jeu (assets/admin/champs.js), modules de l'admin sans dépendance.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { JSDOM } = require('jsdom');

const module_ = (nom) => import(pathToFileURL(path.join(__dirname, '..', '..', '..', 'admin', nom)).href);
const attendre = (ms) => new Promise((r) => { setTimeout(r, ms); });
const LIEUX = [
    { genre: 'Exposition', titre: 'Les secrets du musée', detail: '', adresse: '/e1', mots: '' },
    { genre: 'Parcours', titre: "L'explorateur", detail: 'Les secrets du musée', adresse: '/p1', mots: '' },
    { genre: 'Étape', titre: 'La faune marine', detail: "Les secrets du musée › L'explorateur", adresse: '/s1', mots: 'Quiz' },
    { genre: 'Interactif', titre: 'Quiz', detail: 'Réglages communs', adresse: '/i1', mots: 'jeu' },
    { genre: 'Page', titre: 'Médiathèque', detail: 'Contenu', adresse: '/m', mots: 'images photos' },
];

function page(html) {
    const { window } = new JSDOM(`<!DOCTYPE html><body>${html}</body>`, { url: 'https://exemple.test/admin' });
    Object.assign(globalThis, { window, document: window.document, FormData: window.FormData, CustomEvent: window.CustomEvent });
    return window;
}

test('barre : champs modifiés, ajoutés, retirés et remis comme avant', async () => {
    const { etatDe, differences, phrase } = await module_('enregistrement.js');
    const avant = etatDe([['titre', 'A'], ['jours', '1'], ['jours', '2'], ['retiré', 'x']]);
    assert.equal(differences(avant, etatDe([['titre', 'A'], ['jours', '1'], ['jours', '2'], ['retiré', 'x']])), 0);
    assert.equal(differences(avant, etatDe([['titre', 'B'], ['jours', '1'], ['nouveau', 'y']])), 4);
    assert.equal(differences(etatDe([['image', { name: '', size: 0 }]]), etatDe([['image', { name: 'a.png', size: 12 }]])), 1);
    assert.equal(phrase(0), '');
    assert.equal(phrase(1), '1 modification pas encore enregistrée');
    assert.equal(phrase(3), '3 modifications pas encore enregistrées');
    assert.match(phrase(0, true), /^Pas enregistré/);
});

test('barre : compte à la frappe, retient la page, se tait quand tout est remis ou envoyé', async () => {
    const window = page('<form data-enregistrer><input name="titre" value="A"><div data-barre><span data-barre-etat></span><a href="/liste" data-barre-annuler>Annuler</a><button data-barre-valider>Enregistrer</button></div></form>');
    const { surveiller } = await module_('enregistrement.js');
    const form = document.querySelector('form');
    surveiller(form);
    const champ = form.querySelector('input');
    const etat = () => form.querySelector('[data-barre-etat]').textContent;
    const ecrire = async (valeur) => {
        champ.dispatchEvent(new window.Event('keydown', { bubbles: true }));
        champ.value = valeur;
        champ.dispatchEvent(new window.Event('input', { bubbles: true }));
        await attendre(80);
    };
    const quitter = () => !window.dispatchEvent(new window.Event('beforeunload', { cancelable: true }));

    assert.equal(quitter(), false);
    await ecrire('B');
    assert.equal(etat(), '1 modification pas encore enregistrée');
    assert.equal(form.querySelector('[data-barre-annuler]').textContent, 'Annuler les modifications');
    assert.equal(quitter(), true);
    await ecrire('A');
    assert.equal(etat(), '');
    assert.equal(quitter(), false);
    await ecrire('C');
    const retenir = (e) => e.preventDefault();
    form.addEventListener('submit', retenir);
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    assert.equal(quitter(), true, 'envoi retenu par la page : toujours pas enregistré');
    form.removeEventListener('submit', retenir);
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    assert.equal(quitter(), false, 'formulaire envoyé');
});

test('recherche rapide : tous les mots, sans accents, le titre avant le reste', async () => {
    const { chercher } = await module_('aller.js');
    const titres = (terme) => chercher(LIEUX, terme).map((l) => l.titre);
    assert.deepEqual(titres('quiz'), ['Quiz', 'La faune marine']);
    assert.deepEqual(titres('MEDIATHEQUE'), ['Médiathèque']);
    assert.deepEqual(titres('photo'), ['Médiathèque']);
    assert.deepEqual(titres('secrets faune'), ['La faune marine']);
    assert.deepEqual(titres('secrets'), ['Les secrets du musée', "L'explorateur", 'La faune marine']);
    assert.deepEqual(titres(''), ['Les secrets du musée', 'Médiathèque']);
    assert.deepEqual(titres('introuvable'), []);
});

test('recherche rapide : clavier, liste annoncée, échec dit clairement', async () => {
    const window = page('<button data-aller hidden></button><dialog data-adresse="/admin/aller"><input><ul></ul><p role="status"></p></dialog>');
    const dialogue = document.querySelector('dialog');
    dialogue.showModal = () => { dialogue.open = true; };
    dialogue.close = () => { dialogue.open = false; };
    window.HTMLElement.prototype.scrollIntoView = () => {};
    let reponse = { ok: false, status: 500 };
    globalThis.fetch = async () => reponse;
    const { brancherAller } = await module_('aller.js');
    brancherAller(dialogue, document.querySelector('button'));
    const champ = dialogue.querySelector('input');
    const touche = (cible, key, options = {}) => cible.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }));

    touche(document.body, 'k', { ctrlKey: true });
    await attendre(5);
    assert.equal(dialogue.open, true);
    assert.match(dialogue.querySelector('[role="status"]').textContent, /pas pu être chargée/);
    dialogue.close();

    reponse = { ok: true, json: async () => ({ lieux: LIEUX }) };
    touche(document.body, '/');
    await attendre(5);
    champ.value = 'secrets';
    champ.dispatchEvent(new window.Event('input'));
    const choisi = () => dialogue.querySelector('[aria-selected="true"]');
    assert.match(choisi().textContent, /Les secrets du musée/);
    touche(champ, 'ArrowDown');
    assert.match(choisi().textContent, /L'explorateur/);
    assert.equal(champ.getAttribute('aria-activedescendant'), choisi().id);
    let suivi = null;
    dialogue.addEventListener('click', (e) => { e.preventDefault(); suivi = e.target.closest('a').getAttribute('href'); });
    touche(champ, 'Enter');
    assert.equal(suivi, '/p1');
    assert.equal(dialogue.open, false);
});

test('champs : oui/non en case, longue liste repliée et résumée, sans toucher à ce que le manifeste règle', async () => {
    const { adapter } = await module_('champs.js');
    const question = { type: 'object', title: 'Question', properties: { id: { type: 'string' }, solution: { type: 'string', 'x-navinum': { secret: true } }, texte: { type: 'string' }, reponses: { type: 'array', items: { type: 'string' } } } };
    const schema = {
        type: 'object',
        properties: {
            type: { type: 'boolean', title: 'Un réglage nommé « type »' },
            choisi: { type: 'boolean', format: 'select' },
            questions: { type: 'array', items: question },
            reglee: { type: 'array', items: { ...question, headerTemplate: 'Moi', options: { collapsed: false } } },
            manifeste: { type: 'array', 'x-navinum': { ui: { replie: false } }, items: question },
            points: { type: 'array', items: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } } } },
        },
    };
    const avant = JSON.stringify(schema);
    const s = adapter(schema).properties;
    assert.equal(JSON.stringify(schema), avant, 'schéma reçu inchangé');
    assert.equal(s.type.format, 'checkbox');
    assert.equal(s.choisi.format, 'select');
    assert.equal(s.questions.items.headerTemplate, 'Question {{ i1 }} · {{ self.texte }}', 'ni identifiant ni secret dans le résumé');
    assert.deepEqual(s.questions.items.options, { collapsed: true });
    assert.equal(s.reglee.items.headerTemplate, 'Moi');
    assert.deepEqual(s.reglee.items.options, { collapsed: false });
    assert.equal(s.manifeste.items.headerTemplate, undefined);
    assert.equal(s.points.items.options, undefined, 'petit élément : ouvert');
});

test('champs : curseur pour un nombre borné, le champ garde la valeur', async () => {
    const { bornes, monterCurseurs } = await module_('champs.js');
    assert.deepEqual(bornes({ type: 'integer', minimum: 5, maximum: 60 }), { min: 5, max: 60, pas: 1 });
    assert.deepEqual(bornes({ type: 'number', minimum: 0, maximum: 1 }), { min: 0, max: 1, pas: 0.01 });
    for (const s of [{ type: 'integer', minimum: 0 }, { type: 'integer', minimum: 0, maximum: 100000 }, { type: 'integer', minimum: 0, maximum: 3, enum: [0, 3] }, { type: 'string' }, undefined]) assert.equal(bornes(s), null);

    const window = page('<div><label for="n">Temps</label><input id="n" value="20"><small></small></div>');
    const input = document.getElementById('n');
    let valeur = 20;
    let changements = 0;
    const editor = { editors: { root: null, 'root.n': { input, schema: { type: 'integer', minimum: 5, maximum: 60 }, getValue: () => valeur, setValue: (v) => { valeur = v; input.value = String(v); }, onChange: () => { changements += 1; } } } };
    monterCurseurs(editor);
    monterCurseurs(editor);
    const curseurs = document.querySelectorAll('input[type="range"]');
    assert.equal(curseurs.length, 1, 'une seule fois');
    assert.equal(curseurs[0].value, '20');
    curseurs[0].value = '35';
    curseurs[0].dispatchEvent(new window.Event('input'));
    assert.strictEqual(valeur, 35, 'un nombre, pas un texte');
    assert.equal(changements, 1);
    valeur = 12;
    monterCurseurs(editor);
    assert.equal(curseurs[0].value, '12', 'suit une valeur changée ailleurs');
    assert.equal(curseurs[0].name, '', 'jamais envoyé au serveur');
});
