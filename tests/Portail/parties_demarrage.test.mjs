/** Contrôle au démarrage des parties automatiques (#626) : les fichiers du portail sont servis, sinon un message clair. */
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { fichiersDeLaPage, verifierPortail } from '../parties/lib/portail-servi.js';

const PAGE = `<html><head>
<link rel="icon" href="/theme/logo.svg">
<link rel="stylesheet" href="/theme/navinum.css">
<link rel="stylesheet" href="/assets/styles/portail-UyyNe6v.css">
<script type="importmap" data-turbo-track="reload">
{ "imports": { "portail": "/assets/portail-YV9IfGW.js", "/assets/x.css": "data:application/javascript,", "ailleurs": "https://exemple.test/x.js" } }
</script>
<link rel="modulepreload" href="/assets/portail-YV9IfGW.js">
</head><body><script src="/build/navinum-api.js"></script><script type="module">import 'portail';</script></body></html>`;

/** Serveur d'essai : `servis(chemin)` dit quoi répondre à un fichier. */
let servis;
const serveur = http.createServer((req, res) => {
    if (req.url === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end(PAGE);
    const { statut = 200, type = 'text/javascript' } = servis(req.url);
    res.writeHead(statut, { 'Content-Type': type }).end('');
});
let adresse;
before(() => new Promise((pret) => { serveur.listen(0, '127.0.0.1', () => { adresse = `http://127.0.0.1:${serveur.address().port}`; pret(); }); }));
after(() => serveur.close());

test('fichiers de la page : styles, scripts et importmap du même serveur, une fois chacun', () => {
    assert.deepEqual(fichiersDeLaPage(PAGE, 'http://localhost:8012'), [
        'http://localhost:8012/theme/navinum.css',
        'http://localhost:8012/assets/styles/portail-UyyNe6v.css',
        'http://localhost:8012/build/navinum-api.js',
        'http://localhost:8012/assets/portail-YV9IfGW.js',
    ]);
});

test('tout est servi : la partie peut commencer', async () => {
    servis = () => ({});
    assert.equal(await verifierPortail(adresse), 4);
});

test('fichiers non compilés : arrêt, avec la commande à lancer', async () => {
    servis = (chemin) => (chemin.startsWith('/assets/') ? { statut: 404, type: 'text/html' } : {});
    await assert.rejects(verifierPortail(adresse), (e) => {
        assert.match(e.message, /2 sur 4/);
        assert.match(e.message, /portail-YV9IfGW\.js \(404\)/);
        assert.match(e.message, /asset-map:compile/);
        return true;
    });
});

test('une page HTML à la place d\'un script est refusée', async () => {
    servis = (chemin) => (chemin === '/build/navinum-api.js' ? { type: 'text/html; charset=UTF-8' } : {});
    await assert.rejects(verifierPortail(adresse), /1 sur 4[\s\S]*navinum-api\.js \(page HTML/);
});

test('serveur éteint : dit simplement', async () => {
    await assert.rejects(verifierPortail('http://127.0.0.1:1'), /ne répond pas/);
});
