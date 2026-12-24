/**
 * Outil des parties automatiques et de l'essai de charge (#449) : adresses permises, limites par adresse IP, arrêt
 * automatique, étapes et appareils. Aucune partie n'est jouée, aucun appel réseau, aucune dépendance à installer.
 * Lancer : node --test tests/Outils/parties-test.test.cjs
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const RACINE = path.resolve(__dirname, '../..');
const lib = (nom) => import(path.join(RACINE, 'tests/parties/lib', nom));
const REEL = { NAVINUM_OPTION_SERVEUR_REEL: '1', NAVINUM_SERVEUR_REEL: 'https://musee.example', NAVINUM_INTERACTIFS_URL: 'https://jeux.musee.example' };

test('adresses : locales ou de test seulement, sans option', async () => {
    const { controlerAdresses } = await lib('adresses.js');
    assert.deepEqual(controlerAdresses({}), { navinum: 'http://localhost:8012', interactifs: 'http://interactif.localhost:8012', reel: false });
    assert.equal(controlerAdresses({ NAVINUM_URL: 'http://navinum.test/' }).navinum, 'http://navinum.test');
    for (const NAVINUM_URL of ['https://musee.example', 'http://localhost.musee.example', 'http://musee.example/localhost', 'http://localhost@musee.example']) {
        assert.throws(() => controlerAdresses({ NAVINUM_URL }), /Adresse refusée/, NAVINUM_URL);
    }
    // L'adresse réelle connue ne suffit pas : l'option est obligatoire
    assert.throws(() => controlerAdresses({ NAVINUM_URL: 'https://musee.example', NAVINUM_SERVEUR_REEL: 'https://musee.example' }), /Adresse refusée/);
    assert.equal(controlerAdresses({ NAVINUM_SERVEUR_REEL: 'https://musee.example' }).navinum, 'http://localhost:8012');
});

test('adresses : serveur réel avec l\'option et l\'adresse exacte', async () => {
    const { controlerAdresses } = await lib('adresses.js');
    assert.deepEqual(controlerAdresses(REEL), { navinum: 'https://musee.example', interactifs: 'https://jeux.musee.example', reel: true });
    assert.throws(() => controlerAdresses({ ...REEL, NAVINUM_SERVEUR_REEL: '' }), /NAVINUM_SERVEUR_REEL/);
    assert.throws(() => controlerAdresses({ ...REEL, NAVINUM_INTERACTIFS_URL: '' }), /NAVINUM_INTERACTIFS_URL/);
    assert.throws(() => controlerAdresses({ ...REEL, NAVINUM_URL: 'https://autre.example' }), /ne correspond pas/);
    assert.throws(() => controlerAdresses({ ...REEL, NAVINUM_SERVEUR_REEL: 'https://musee.example/admin' }), /exacte/);
    assert.throws(() => controlerAdresses({ ...REEL, NAVINUM_SERVEUR_REEL: 'https://moi:secret@musee.example' }), /exacte/);
    assert.throws(() => controlerAdresses({ ...REEL, NAVINUM_SERVEUR_REEL: 'http://musee.example' }), /https/);
    assert.throws(() => controlerAdresses({ ...REEL, NAVINUM_INTERACTIFS_URL: 'http://jeux.musee.example' }), /https/);
    // Répétition en local avec les règles du serveur réel
    assert.equal(controlerAdresses({ NAVINUM_OPTION_SERVEUR_REEL: '1', NAVINUM_SERVEUR_REEL: 'http://localhost:8012', NAVINUM_INTERACTIFS_URL: 'http://interactif.localhost:8012' }).reel, true);
});

test('bin/parties-test : demandes refusées avant tout appel (code 2)', () => {
    const lancer = (args, env = {}) => {
        const propre = Object.fromEntries(Object.entries(process.env).filter(([c]) => !c.startsWith('NAVINUM_')));
        const r = spawnSync(path.join(RACINE, 'bin/parties-test'), args, { env: { ...propre, ...env }, encoding: 'utf8', timeout: 20_000 });
        return { code: r.status, erreur: r.stderr };
    };
    const refuse = (args, env, motif) => {
        const { code, erreur } = lancer(args, env);
        assert.equal(code, 2, `${args.join(' ')} : ${erreur}`);
        assert.match(erreur, motif);
    };
    const { NAVINUM_SERVEUR_REEL, NAVINUM_INTERACTIFS_URL } = REEL;
    refuse(['quiz'], { NAVINUM_URL: 'https://musee.example' }, /Adresse refusée/);
    refuse(['--charge'], { NAVINUM_URL: 'https://musee.example', NAVINUM_SERVEUR_REEL }, /Adresse refusée/);
    // La variable interne posée à la main ne remplace pas l'option
    refuse(['--charge'], { NAVINUM_URL: 'https://musee.example', ...REEL }, /Adresse refusée/);
    refuse(['--charge', '--serveur-reel'], {}, /NAVINUM_SERVEUR_REEL/);
    refuse(['--etapes', '--serveur-reel'], { NAVINUM_SERVEUR_REEL }, /NAVINUM_INTERACTIFS_URL/);
    refuse(['--serveur-reel', 'quiz'], { NAVINUM_SERVEUR_REEL, NAVINUM_INTERACTIFS_URL }, /seulement avec --etapes/);
    refuse(['--ensemble', '--serveur-reel'], { NAVINUM_SERVEUR_REEL, NAVINUM_INTERACTIFS_URL, NAVINUM_CONTENEUR: 'x' }, /aucun jeu de données/);
    refuse(['--etapes', '--charge'], {}, /Une seule façon/);
    refuse(['--inconnue'], {}, /Option inconnue/);
});

test('étaleur : jamais plus que la limite par minute, même demandé en même temps', async () => {
    const { Etaleur } = await lib('mesures.js');
    let t = 0;
    const attentes = [];
    const e = new Etaleur(50, { maintenant: () => t, attendre: async (ms) => { attentes.push(ms); } });
    await Promise.all(Array.from({ length: 5 }, () => e.passer()));
    assert.deepEqual(attentes, [1200, 2400, 3600, 4800]);
    t = 60_000;
    await e.passer();
    assert.equal(attentes.length, 4); // libre depuis longtemps : tout de suite
});

test('mesures : séries, routes sans valeurs, 429 et conflits à part', async () => {
    const { serie, route, nature, manques } = await lib('mesures.js');
    assert.deepEqual(serie([5, 1, 3, 2, 100]), { n: 5, mediane: 3, p95: 100, max: 100 });
    assert.deepEqual(serie([]), { n: 0, mediane: null, p95: null, max: null });
    assert.equal(route('/api/session/%23AB12/signal?x=1'), '/api/session/…/signal');
    assert.equal(route('/api/session/code/AB12/join'), '/api/session/code/…/join');
    assert.equal(route('/api/session/create'), '/api/session/create');
    assert.equal(route('/api/portail/etapes/12/lancer'), '/api/portail/etapes/…/lancer');
    assert.equal(route('/api/launch/0123456789abcdef0123456789abcdef'), '/api/launch/…');
    assert.deepEqual([200, 409, 429, 404, 503, null].map(nature), ['ok', 'conflit', 'limite', 'refus', 'serveur', 'sans-reponse']);
    const ev = (id, t) => ({ id, t });
    // 2 manque chez B, 3 chez A ; 9 est au bord de la fenêtre : encore en route
    assert.deepEqual(manques([ev(1, 5000), ev(2, 6000), ev(9, 9900)], [ev(1, 5010), ev(3, 6000)], 0, 10_000), { a: 1, b: 1 });
});

test('garde-fou : arrêt sur deux sondes ratées de suite ou plus de 5 % d\'erreurs, jamais sur des 429', async () => {
    const { Garde } = await lib('garde.js');
    let g = new Garde();
    g.sonde(null); g.sonde(120); g.sonde(null);
    assert.equal(g.arret, null);
    g.sonde(null);
    assert.match(g.arret, /pas répondu 2 fois/);

    g = new Garde();
    for (let n = 0; n < 200; n++) g.reponse(n % 2 ? 429 : 202, n);
    for (let n = 0; n < 10; n++) g.reponse(503, 300);
    assert.equal(g.arret, null); // 10 sur 210
    g.reponse(null, 300);
    assert.match(g.arret, /11 réponses en erreur sur 211/);

    g = new Garde();
    for (let n = 0; n < 10; n++) g.reponse(500, n); // trop peu de réponses pour conclure
    assert.equal(g.arret, null);
    for (let n = 0; n < 60; n++) g.reponse(200, 100_000 + n); // les erreurs d'il y a plus d'une minute sont oubliées
    g.reponse(500, 100_100);
    assert.equal(g.arret, null);
});

test('étapes : reconnues à leur interactif, jamais celles des jeux de données de test', async () => {
    const { JEUX, trouverEtape } = await lib('jeux.js');
    const etape = (jeu, titre) => ({ id: titre, titre, interactif: { id: JEUX[jeu].interactif } });
    const catalogue = { expositions: [
        { libelle: 'Parties de test', parcours: [{ libelle: 'Parties automatiques', etapes: [etape('malle', 'Malle (parties de test)')] }] },
        { libelle: 'Musée', parcours: [
            { libelle: 'Bordeaux vers 1880', etapes: [etape('bordeaux', 'Voyage')] },
            { libelle: 'Marseille vers 1880', etapes: [etape('marseille', 'Voyage'), etape('sept-differences', 'En équipe'), etape('sept-differences', 'La course')] },
        ] },
    ] };
    assert.equal(trouverEtape(catalogue, 'marseille').parcours, 'Marseille vers 1880');
    assert.equal(trouverEtape(catalogue, 'bordeaux').parcours, 'Bordeaux vers 1880');
    assert.equal(trouverEtape(catalogue, 'sept-differences').titre, 'La course');
    assert.equal(trouverEtape(catalogue, 'malle'), null);
    assert.equal(trouverEtape({ expositions: [] }, 'bordeaux'), null);
});

test('appareils : en deux tours, chaque jeu sur ordinateur, iPhone et Android', async () => {
    const { appareil, appareilsDe } = await lib('appareils.js');
    const famille = (a) => (a.telephone ? (a.modele.startsWith('iPhone') ? 'iphone' : 'android') : 'ordinateur');
    for (let rang = 0; rang < 7; rang++) {
        const vus = new Set([1, 2].flatMap((tour) => appareilsDe(rang, { tour }).map(famille)));
        assert.deepEqual([...vus].sort(), ['android', 'iphone', 'ordinateur'], `jeu ${rang}`);
    }
    assert.equal(appareil('pixel-paysage').modele, 'Pixel 10 landscape');
    assert.equal(appareil('ordinateur', { paysage: true }).modele, undefined);
    assert.deepEqual(appareilsDe(0, { choix: 'galaxy, portable,iphone' }).map((a) => a.nom), ['galaxy', 'portable', 'iphone']);
    assert.throws(() => appareil('ordinateur-paysage'), /Appareil inconnu/);
    assert.throws(() => appareilsDe(0, { choix: 'pixel' }), /au moins deux/);
});

test('rapport : un tableau par appareil, les mêmes appareils à la suite', async () => {
    const { tableAppareils } = await lib('rapport.js');
    assert.deepEqual(tableAppareils([]), []);
    const lignes = tableAppareils([
        { appareil: 'Pixel 10', jeu: 'quiz', chargement: 900, images: 60, reception: 12, erreurs: 0, boutons: [] },
        { appareil: 'iPhone 17', jeu: 'quiz', chargement: 800, images: null, reception: null, erreurs: 1, boutons: ['Entrer (iphone, jeu)'] },
        { appareil: 'Pixel 10', jeu: 'malle', chargement: 700, images: 58, reception: 20, erreurs: 0, boutons: [] },
    ]).filter((l) => /^\| (Pixel|iPhone)/.test(l));
    assert.deepEqual(lignes, [
        '| iPhone 17 | quiz | 800 ms | — | — ms | 1 | Entrer (iphone, jeu) |',
        '| Pixel 10 | malle | 700 ms | 58 | 20 ms | 0 | aucun |',
        '| Pixel 10 | quiz | 900 ms | 60 | 12 ms | 0 | aucun |',
    ]);
});

test('charge du PC : l\'essai et ses navigateurs, sans les autres programmes', async () => {
    const { tempsDeLArbre } = await lib('pc.js');
    const stat = (pid, nom, parent, utilisateur, systeme) => `${pid} (${nom}) S ${parent} 1 1 0 -1 0 0 0 0 0 ${utilisateur} ${systeme} 0 0`;
    const lignes = [stat(1, 'init', 0, 900, 0), stat(10, 'node', 1, 100, 50), stat(11, 'chrome (3D) x', 10, 200, 0), stat(12, 'chrome', 11, 30, 20), stat(20, 'blender', 1, 5000, 0)];
    assert.equal(tempsDeLArbre(lignes, 10), 4);
    assert.equal(tempsDeLArbre(lignes, 99), 0);
});
