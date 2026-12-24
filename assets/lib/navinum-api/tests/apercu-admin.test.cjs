/**
 * Aperçu du jeu à côté du formulaire de l'admin (#580) : `api.apercu` de la librairie, et assets/admin/apercu.js (module de
 * l'admin, sans dépendance), qui parlent le même protocole.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const NavinumAPI = require(path.join(__dirname, '..', 'dist', 'navinum-api.js'));

const module_ = (nom) => import(pathToFileURL(path.join(__dirname, '..', '..', '..', 'admin', nom)).href);
const ADMIN = 'http://localhost:8002';
const JEUX = 'http://interactif.localhost:8002';

/** Page du jeu et admin reliés comme par un iframe ; `recus` : messages arrivés à l'admin. */
function relier() {
    const page = new Set();
    const admin = new Set();
    const cotePage = { postMessage: (data, origine) => origine === JEUX && page.forEach((e) => e({ data, origin: ADMIN, source: parent })) };
    const parent = { postMessage: (data, origine) => origine === ADMIN && admin.forEach((e) => e({ data, origin: JEUX, source: cotePage })) };
    const ecouter = (ecouteurs) => ({ addEventListener: (t, e) => ecouteurs.add(e), removeEventListener: (t, e) => ecouteurs.delete(e) });
    return {
        fenetrePage: { location: { href: `${JEUX}/interactifs/x/apercu.html?admin=${encodeURIComponent(ADMIN)}` }, parent, ...ecouter(page) },
        fenetreAdmin: ecouter(admin),
        iframe: { contentWindow: cotePage },
        versPage: (data, { origin = ADMIN, source = parent } = {}) => page.forEach((e) => e({ data, origin, source })),
        versAdmin: (data, { origin = JEUX, source = cotePage } = {}) => Promise.all([...admin].map((e) => e({ data, origin, source }))),
    };
}

test('aperçu : la page suit la configuration, tout de suite puis à chaque changement, et cesse sur demande', async () => {
    const [{ repondreALaPage }, { PROTOCOLE }] = [await module_('editeur.js'), await module_('apercu.js')];
    const r = relier();
    const lien = repondreALaPage({ iframe: r.iframe, origine: JEUX, protocole: PROTOCOLE, fenetre: r.fenetreAdmin, demandes: { lire: () => ({ config: { a: 1 }, format: 'portrait' }) } });
    const api = new NavinumAPI.Apercu({ fenetre: r.fenetrePage });
    const vus = [];
    const arreter = await api.suivre((etat) => vus.push(etat));
    assert.deepEqual(vus, [{ config: { a: 1 }, medias: {}, champ: null, format: 'portrait', erreurs: [] }]);
    lien.envoyer({ type: 'etat', etat: { config: { a: 2 }, medias: { x: 'http://y' }, champ: 'a', format: 'ecran-inconnu', erreurs: ['« A » : trop grand'] } });
    assert.deepEqual(vus[1], { config: { a: 2 }, medias: { x: 'http://y' }, champ: 'a', format: 'ordinateur', erreurs: ['« A » : trop grand'] });
    // Autre site, autre fenêtre, autre protocole : ignorés
    const piege = { protocole: PROTOCOLE, type: 'etat', etat: { config: { piege: true } } };
    r.versPage(piege, { origin: 'http://evil.example' });
    r.versPage(piege, { source: {} });
    r.versPage({ ...piege, protocole: 'navinum-editeur' });
    assert.equal(vus.length, 2);
    arreter();
    lien.envoyer({ type: 'etat', etat: {} });
    assert.equal(vus.length, 2);
    assert.ok(new NavinumAPI({ baseURL: 'http://localhost' }).apercu instanceof NavinumAPI.Apercu);
});

test('aperçu : hors de l’admin ou admin muet, erreur EDITEUR_HORS_ADMIN et plus rien n’est suivi', async () => {
    const r = relier();
    const seul = new NavinumAPI.Apercu({ fenetre: { ...r.fenetrePage, location: { href: `${JEUX}/apercu.html` } } });
    assert.equal(seul.disponible(), false);
    await assert.rejects(seul.suivre(() => {}), (e) => e.code === 'EDITEUR_HORS_ADMIN' && /Cet aperçu/.test(e.message));
    const muet = new NavinumAPI.Apercu({ fenetre: r.fenetrePage, delai: 10 });
    const vus = [];
    await assert.rejects(muet.suivre((e) => vus.push(e)), (e) => e.code === 'EDITEUR_HORS_ADMIN');
    r.versPage({ protocole: 'navinum-apercu', type: 'etat', etat: {} });
    assert.equal(vus.length, 0);
});

test('aperçu : un réglage changé dans la page est reporté par l’admin ; refus et demandes d’ailleurs', async () => {
    const [{ repondreALaPage }, { PROTOCOLE }] = [await module_('editeur.js'), await module_('apercu.js')];
    const r = relier();
    const changes = [];
    const aides = [];
    repondreALaPage({
        iframe: r.iframe, origine: JEUX, protocole: PROTOCOLE, fenetre: r.fenetreAdmin,
        demandes: {
            changer: ({ champ, valeur }) => {
                if ('code' === champ) throw new Error('réglage secret');
                changes.push([champ, valeur]);
                return { erreurs: [] };
            },
            aide: ({ texte }) => { aides.push(texte); },
        },
    });
    const api = new NavinumAPI.Apercu({ fenetre: r.fenetrePage });
    assert.deepEqual(await api.changer('ecrans.2.reperes', [{ x: 10, y: 87 }]), { erreurs: [] });
    assert.deepEqual(changes, [['ecrans.2.reperes', [{ x: 10, y: 87 }]]]);
    await assert.rejects(api.changer('code', 'x'), (e) => e.code === 'VALIDATION' && e.message === 'réglage secret');
    await api.aide('a'.repeat(400));
    assert.equal(aides[0].length, 300);
    const demande = { protocole: PROTOCOLE, type: 'changer', id: 9, champ: 'a', valeur: 1 };
    await r.versAdmin(demande, { origin: 'http://evil.example' });
    await r.versAdmin(demande, { source: {} });
    await r.versAdmin({ ...demande, protocole: 'navinum-editeur' });
    await r.versAdmin({ ...demande, type: 'constructor' });
    assert.equal(changes.length, 1);
});

test('aperçu (admin) : configuration comme le jeu la recevrait, sans secrets, images en adresse absolue', async () => {
    const { pourLeJeu } = await module_('apercu.js');
    const { contientSecret } = await module_('schema.js');
    const image = { type: 'string', 'x-navinum': { media: true } };
    const secret = { type: 'string', 'x-navinum': { secret: true } };
    const schema = { properties: {
        titre: { type: 'string' },
        code: secret,
        logo: image,
        ecrans: { type: 'array', items: { properties: { image, solution: secret, reperes: { type: 'array', items: { properties: { x: {} } } } } } },
        codes: { type: 'array', items: secret },
    } };
    const images = { adresses: { '/medias/a.webp': `${ADMIN}/medias/a.webp` }, dossier: `${JEUX}/interactifs/x/` };
    const saisie = {
        titre: '/medias/a.webp', code: 'sesame', logo: 'images/logo.webp', horsSchema: 1, codes: ['un'],
        ecrans: [{ image: '/medias/a.webp', solution: 's', reperes: [{ x: 1 }] }, { image: '' }, { image: 'https://ailleurs.example/i.png' }],
    };
    const copie = structuredClone(saisie);
    assert.deepEqual(pourLeJeu(schema, saisie, images), {
        titre: '/medias/a.webp', logo: `${JEUX}/interactifs/x/images/logo.webp`, horsSchema: 1, codes: [null],
        ecrans: [{ image: `${ADMIN}/medias/a.webp`, reperes: [{ x: 1 }] }, { image: '' }, { image: 'https://ailleurs.example/i.png' }],
    });
    assert.deepEqual(saisie, copie, 'la saisie n’est pas modifiée');
    assert.equal(contientSecret(schema.properties.ecrans), true);
    assert.equal(contientSecret(schema.properties.ecrans.items.properties.reperes), false);
    assert.equal(contientSecret(schema.properties.codes), true);
    assert.equal(contientSecret(undefined), false);
});

test('aperçu (admin) : champ de json-editor, échelle de l’écran simulé', async () => {
    const { FORMATS, champDe, echelle } = await module_('apercu.js');
    assert.equal(champDe('root.ecrans.2.titre'), 'ecrans.2.titre');
    assert.equal(champDe('root'), null);
    assert.equal(champDe(undefined), null);
    assert.equal(echelle(FORMATS.portrait, 750, 406), 0.5);
    assert.equal(echelle(FORMATS.ordinateur, 640, 5000), 0.5);
    assert.equal(echelle(FORMATS.portrait, 5000, 5000), 1, 'jamais agrandi');
});

// Mêmes formes de déclaration que le serveur (tests/Unit/Service/ParcoursSchemaTest.php, #589) : `$ref`, clés libres, rangs…
for (const { nom, schema, config } of require('../../../../tests/Fixtures/parcours-schema.json')) {
    test(`aperçu (admin) : secret jamais donné au jeu ni changé, ${nom}`, async () => {
        const [{ pourLeJeu }, { contientSecret, toucheUnSecret }] = [await module_('apercu.js'), await module_('schema.js')];
        const texte = JSON.stringify(pourLeJeu(schema, config, { adresses: {}, dossier: null }));
        assert.ok(!texte.includes('"S"'), texte);
        assert.equal(contientSecret(schema), true);
        const chemins = (v, chemin = []) => ('S' === v ? [chemin] : null !== v && 'object' === typeof v ? Object.entries(v).flatMap(([k, x]) => chemins(x, [...chemin, k])) : []);
        for (const chemin of chemins(config)) {
            if (chemin.length) assert.equal(toucheUnSecret(schema, chemin.join('.')), true, chemin.join('.'));
        }
    });
}

test('aperçu (admin) : image déclarée par une $ref, définition récursive sans secret', async () => {
    const [{ pourLeJeu }, { contientSecret, toucheUnSecret }] = [await module_('apercu.js'), await module_('schema.js')];
    const schema = {
        properties: { logo: { $ref: '#/definitions/image' }, arbre: { $ref: '#/definitions/noeud' } },
        definitions: {
            image: { type: 'string', 'x-navinum': { media: true } },
            noeud: { type: 'object', properties: { nom: { type: 'string' }, enfants: { type: 'array', items: { $ref: '#/definitions/noeud' } } } },
        },
    };
    const arbre = { nom: 'a', enfants: [{ nom: 'b' }] };
    assert.deepEqual(pourLeJeu(schema, { logo: 'i.webp', arbre }, { adresses: {}, dossier: `${JEUX}/interactifs/x/` }), { logo: `${JEUX}/interactifs/x/i.webp`, arbre });
    assert.equal(contientSecret(schema), false);
    assert.equal(toucheUnSecret(schema, 'arbre.enfants.0.nom'), false);
});
