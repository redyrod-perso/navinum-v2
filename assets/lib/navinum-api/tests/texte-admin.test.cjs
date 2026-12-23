/**
 * Saisie d'un texte mis en forme dans l'admin (#580) : assets/admin/texte.js (module de l'admin, sans dépendance).
 * Valeur écrite par l'éditeur, longueur sans balises, collage depuis un traitement de texte, secours sans l'éditeur.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { JSDOM } = require('jsdom');

const { window } = new JSDOM('<!DOCTYPE html><body></body>');
globalThis.DOMParser = window.DOMParser;
const admin = () => import(pathToFileURL(path.join(__dirname, '..', '..', '..', 'admin', 'texte.js')).href);
const cas = require(path.join(__dirname, '..', '..', '..', '..', 'tests', 'Fixtures', 'textes-mis-en-forme.json'));

const ID = '0193aaaa-bbbb-7ccc-8ddd-eeeeffff0001';
const t = (text, ...marques) => ({ type: 'text', text, ...(marques.length ? { marks: marques.map((type) => ({ type })) } : {}) });
const p = (...content) => (content.length ? { type: 'paragraph', content } : { type: 'paragraph' });
const li = (...content) => ({ type: 'listItem', content });
const doc = (...content) => ({ type: 'doc', content });

test('texte (admin) : valeur écrite avec les seules balises permises, comme le serveur', async () => {
    const { versTexte } = await admin();
    const attendu = cas.find((c) => c.nom === 'mise en forme permise').attendu;
    assert.equal(versTexte(doc(
        p(t('Un '), t('mot', 'bold'), t(' '), t('penché', 'italic'), { type: 'hardBreak' }, t('suite')),
        { type: 'bulletList', content: [li(p(t('un'))), li(p(t('deux')))] },
        { type: 'orderedList', attrs: { start: 4 }, content: [li(p(t('trois')))] },
    )), attendu);
    assert.equal(versTexte(doc(p(t('Tom & Léa, 2 < 3')))), '<p>Tom &amp; Léa, 2 &lt; 3</p>');
    assert.equal(versTexte(doc(p({ type: 'imageMediatheque', attrs: { media: ID, alt: 'Le "port"' } }))), `<p><img data-media="${ID}" alt="Le &quot;port&quot;"></p>`);
    assert.equal(versTexte(doc(p(t('a', 'bold'), t('b', 'italic', 'bold'), t('c', 'italic')))), '<p><strong>a<em>b</em></strong><em>c</em></p>');
    assert.equal(versTexte(doc({ type: 'bulletList', content: [li(p(t('a')), { type: 'bulletList', content: [li(p(t('b')))] }), li(p(t('c')), p(t('d')))] })),
        '<ul><li>a<ul><li>b</li></ul></li><li><p>c</p><p>d</p></li></ul>');
});

test('texte (admin) : paragraphes vides retirés, document vide = champ vide, bloc inconnu ignoré', async () => {
    const { versTexte } = await admin();
    assert.equal(versTexte(doc(p())), '');
    assert.equal(versTexte(doc(p(), p(t('a')), p(), p(t('b')), p())), '<p>a</p><p>b</p>');
    assert.equal(versTexte(doc({ type: 'heading', content: [t('x')] })), '');
});

test('texte (admin) : longueur mesurée sans les balises, en caractères', async () => {
    const { longueur, validerLongueur } = await admin();
    assert.equal(longueur('été 🎉'), 5);
    assert.equal(longueur('<p>Tom &amp; <strong>Léa</strong></p><script>alert(1)</script>'), 9);
    const schema = { options: { texteMisEnForme: true, longueurMin: 2, longueurMax: 4 } };
    assert.deepEqual(validerLongueur(schema, '<p><strong>abcd</strong></p>', 'root.a'), []);
    assert.deepEqual(validerLongueur(schema, '<p>abcde</p>', 'root.a').map((e) => [e.path, e.property]), [['root.a', 'maxLength']]);
    assert.deepEqual(validerLongueur(schema, '<p>a</p>', 'root.a').map((e) => e.property), ['minLength']);
    assert.deepEqual(validerLongueur({ options: {} }, '<p>abcde</p>', 'root.a'), [], 'autres champs : rien');
});

test('texte (admin) : collage depuis Word, listes à puces et numérotées, titres, gras, images retirées', async () => {
    const { nettoyerCollage } = await admin();
    const puce = (niveau, signe, texte) => `<p class=MsoListParagraph style='margin-left:36.0pt;text-indent:-18.0pt;mso-list:l0 level${niveau} lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>${signe}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span></span><![endif]>${texte}<o:p></o:p></p>`;
    const { html, images } = nettoyerCollage(`<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset=utf-8><style>p.MsoNormal{color:red}</style></head><body lang=FR><!--StartFragment-->
<h1>Le port</h1><p class=MsoNormal style='color:red'><b><span style='font-size:14pt'>Bon</span></b>jour <i>toi</i><o:p></o:p></p><p class=MsoNormal><o:p>&nbsp;</o:p></p>
${puce(1, '·', 'un')}${puce(2, 'o', 'un bis')}${puce(1, '·', 'deux')}<p class=MsoNormal>Puis<img src="file:///C:/x.png"></p>${puce(1, '1.', 'premier')}${puce(1, '2.', 'second')}<!--EndFragment--></body></html>`);
    assert.equal(html.replace(/\s*\n\s*/g, ''), '<p><strong>Le port</strong></p><p><strong>Bon</strong>jour <em>toi</em></p>'
        + '<ul><li>un<ul><li>un bis</li></ul></li><li>deux</li></ul><p>Puis</p><ol><li>premier</li><li>second</li></ol>');
    assert.equal(images, 1);
});

test('texte (admin) : collage depuis Google Docs et LibreOffice, styles lus, faux gras et contenu actif retirés', async () => {
    const { nettoyerCollage } = await admin();
    const google = nettoyerCollage('<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr" style="line-height:1.4"><span style="font-weight:700;color:#000">Gras</span><span style="font-weight:400;font-style:italic"> penché</span></p><br><p><a href="javascript:alert(1)" onclick="alert(1)"><span style="font-weight:400">lien</span></a></p></b>').html;
    assert.equal(google, '<p><strong>Gras</strong><em> penché</em></p><p>lien</p>');
    const libre = nettoyerCollage('<style>p{margin:0}</style><ul><li><p style="margin:0"><font face="Arial"><b>un</b></font></p></li></ul><script>alert(1)</script>').html;
    assert.equal(libre, '<ul><li><p><strong>un</strong></p></li></ul>');
    const interne = '<p data-pm-slice="1 1 []">a</p>';
    assert.equal(nettoyerCollage(interne).html, interne);
});

test('texte (admin) : éditeur non chargé, la zone de texte reste avec un mot d’explication ; rien n’est changé', async () => {
    const { brancherTextes } = await admin();
    globalThis.document = window.document;
    class Chaine {
        constructor() { this.input = window.document.createElement('textarea'); this.input.value = '<p>Gardé</p>'; window.document.body.append(this.input); }
        afterInputReady() {}
        getTitle() { return 'Accueil'; }
    }
    const JSONEditor = { defaults: { editors: { string: Chaine }, resolvers: [], custom_validators: [] } };
    const erreurs = console.error;
    console.error = () => {};
    try {
        brancherTextes(JSONEditor, { medias: [], dialogue: null, charger: () => Promise.reject(new Error('hors ligne')) });
        assert.equal(JSONEditor.defaults.resolvers[0]({ options: { texteMisEnForme: true } }), 'navinumTexte');
        assert.equal(JSONEditor.defaults.resolvers[0]({}), undefined);
        const champ = new JSONEditor.defaults.editors.navinumTexte();
        champ.afterInputReady();
        await new Promise((r) => setTimeout(r));
        assert.equal(champ.input.value, '<p>Gardé</p>');
        assert.ok(!champ.input.classList.contains('d-none'));
        assert.match(champ.input.nextElementSibling.textContent, /n’a pas pu se charger/);
    } finally {
        console.error = erreurs;
    }
});
