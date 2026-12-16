/**
 * Côté admin de l'éditeur dédié d'un interactif (#411) : assets/admin/editeur.js (module de l'admin, sans dépendance),
 * testé ici avec la librairie qui parle le même protocole.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const NavinumAPI = require(path.join(__dirname, '..', 'dist', 'navinum-api.js'));

const admin = () => import(pathToFileURL(path.join(__dirname, '..', '..', '..', 'admin', 'editeur.js')).href);
const ORIGINE = 'http://interactif.localhost:8002';

function montage(options = {}) {
    const ecouteurs = new Set();
    const recus = [];
    const contentWindow = { postMessage: (message, origine) => recus.push({ message, origine }) };
    const fenetre = { addEventListener: (t, e) => ecouteurs.add(e), removeEventListener: (t, e) => ecouteurs.delete(e) };
    const envoyer = (data, { origin = ORIGINE, source = contentWindow } = {}) => Promise.all([...ecouteurs].map((e) => e({ data, origin, source })));
    return { iframe: { contentWindow }, fenetre, recus, envoyer, ecouteurs, ...options };
}

test('éditeur (admin) : même protocole que la librairie', async () => {
    const { PROTOCOLE } = await admin();
    assert.equal(PROTOCOLE, 'navinum-editeur');
    // La librairie marque ses messages du même protocole
    const envoyes = [];
    const f = { location: { href: 'http://i/e.html?admin=http%3A%2F%2Flocalhost%3A8002' }, parent: { postMessage: (m) => envoyes.push(m) }, addEventListener() {}, removeEventListener() {} };
    const ed = new NavinumAPI.Editeur({ fenetre: f, delai: 0 });
    ed.lire();
    assert.equal(envoyes[0].protocole, PROTOCOLE);
});

test('éditeur (admin) : seuls les messages de l’iframe, sur l’origine des interactifs, sont traités ; réponse vers cette origine', async () => {
    const { brancherEditeur } = await admin();
    const m = montage();
    let lu = 0;
    const lien = brancherEditeur({ iframe: m.iframe, origine: ORIGINE, fenetre: m.fenetre, lire: () => { lu += 1; return { config: { a: 1 } }; }, proposer: () => ({ erreurs: [] }), choisirMedia: async () => null });
    const demande = { protocole: 'navinum-editeur', type: 'lire', id: 1 };
    await m.envoyer(demande, { origin: 'http://localhost:8002' }); // l'admin lui-même ou un autre site
    await m.envoyer(demande, { origin: 'http://evil.example' });
    await m.envoyer(demande, { source: {} }); // autre fenêtre (autre interactif ouvert dans un onglet) de même origine
    await m.envoyer({ ...demande, protocole: 'autre' });
    await m.envoyer({ ...demande, id: 'x' });
    assert.equal(lu, 0);
    assert.equal(m.recus.length, 0);
    await m.envoyer(demande);
    assert.equal(lu, 1);
    assert.deepEqual(m.recus[0], { message: { protocole: 'navinum-editeur', type: 'reponse', id: 1, resultat: { config: { a: 1 } } }, origine: ORIGINE });
    lien.annoncer(['x']);
    assert.deepEqual(m.recus[1].message, { protocole: 'navinum-editeur', type: 'erreurs', erreurs: ['x'] });
    lien.arreter();
    assert.equal(m.ecouteurs.size, 0);
});

test('éditeur (admin) : proposition reportée et vérifiée, configuration non objet ou demande inconnue refusées', async () => {
    const { brancherEditeur } = await admin();
    const m = montage();
    const proposees = [];
    brancherEditeur({
        iframe: m.iframe, origine: ORIGINE, fenetre: m.fenetre, lire: () => ({}),
        proposer: (c) => { proposees.push(c); return { erreurs: c.nb > 5 ? ['Partie · « Nombre » : Doit être ≤ 5'] : [] }; },
        choisirMedia: async (actuel) => ({ valeur: '/medias/b.jpg', adresse: 'http://localhost:8002/medias/b.jpg', actuel }),
    });
    await m.envoyer({ protocole: 'navinum-editeur', type: 'proposer', id: 2, config: { nb: 9 } });
    assert.deepEqual(m.recus.at(-1).message.resultat, { erreurs: ['Partie · « Nombre » : Doit être ≤ 5'] });
    for (const config of [null, [1], 'x']) {
        await m.envoyer({ protocole: 'navinum-editeur', type: 'proposer', id: 3, config });
        assert.equal(m.recus.at(-1).message.code, 'VALIDATION');
    }
    assert.equal(proposees.length, 1, 'une configuration qui n’est pas un objet n’atteint pas les onglets');
    await m.envoyer({ protocole: 'navinum-editeur', type: 'supprimer', id: 4 });
    assert.match(m.recus.at(-1).message.erreur, /Demande inconnue/);
    await m.envoyer({ protocole: 'navinum-editeur', type: 'choisirMedia', id: 5, actuel: { piege: 1 } });
    assert.equal(m.recus.at(-1).message.resultat.actuel, null, 'valeur actuelle non textuelle ignorée');
});
