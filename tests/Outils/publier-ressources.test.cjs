// Tests de bin/publier-ressources (#485) : node --test tests/Outils/ (lancé par la CI, job « Librairie et interactifs construits »)
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const zlib = require('zlib');
const { publier, nomPublie, compresser } = require('../../bin/publier-ressources');

const ID = '0000aaaa-bbbb-4ccc-8ddd-eeeeffff0000';

/** Jeu d'essai dans un dossier temporaire : manifeste source, manifeste du build, deux ressources. */
function jeuEssai() {
    const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'publier-ressources-'));
    const jeu = path.join(racine, 'interactifs/essai');
    fs.mkdirSync(path.join(jeu, 'public'), { recursive: true });
    fs.mkdirSync(path.join(jeu, 'ressources/modeles'), { recursive: true });
    fs.mkdirSync(path.join(racine, 'public/interactifs', ID), { recursive: true });
    const manifeste = { id: ID, libelle: 'Essai', configSchema: { type: 'object', 'x-navinum': { bot: { libelle: 'x' } } } };
    fs.writeFileSync(path.join(jeu, 'public/navinum.json'), JSON.stringify(manifeste));
    fs.writeFileSync(path.join(racine, 'public/interactifs', ID, 'navinum.json'), JSON.stringify(manifeste));
    fs.writeFileSync(path.join(jeu, 'ressources/modeles/port.glb'), 'contenu du port');
    fs.writeFileSync(path.join(jeu, 'ressources/relief.bin'), Buffer.alloc(300, 7));
    return { racine, jeu, cible: path.join(racine, 'public/ressources') };
}

const sha = (contenu) => crypto.createHash('sha256').update(contenu).digest('hex');

test('nom publié : empreinte de 8 caractères avant l’extension', () => {
    assert.equal(nomPublie('modeles/port.glb', 'abcdef0123456789'), 'port-abcdef01.glb');
    assert.equal(nomPublie('LISEZMOI', 'abcdef0123456789'), 'LISEZMOI-abcdef01');
});

test('publier vers un dossier : empreintes, copie sous <cible>/<id>/, manifestes source et build mis à jour', () => {
    const { racine, jeu, cible } = jeuEssai();
    const rapport = publier(jeu, { cible, racine });

    const port = { fichier: `port-${sha('contenu du port').slice(0, 8)}.glb`, taille: 15, sha256: sha('contenu du port') };
    const relief = { fichier: `relief-${sha(Buffer.alloc(300, 7)).slice(0, 8)}.bin`, taille: 300, sha256: sha(Buffer.alloc(300, 7)) };
    assert.deepEqual(rapport.declaration, { 'modeles/port.glb': port, 'relief.bin': relief });
    assert.deepEqual(rapport.copies.sort(), [port.fichier, relief.fichier].sort());
    assert.equal(fs.readFileSync(path.join(cible, ID, port.fichier), 'utf8'), 'contenu du port');

    for (const m of [path.join(jeu, 'public/navinum.json'), path.join(racine, 'public/interactifs', ID, 'navinum.json')]) {
        const manifeste = JSON.parse(fs.readFileSync(m, 'utf8'));
        assert.deepEqual(manifeste.configSchema['x-navinum'].ressources, rapport.declaration);
        assert.deepEqual(manifeste.configSchema['x-navinum'].bot, { libelle: 'x' }, 'le reste du manifeste est gardé');
    }

    // Deuxième publication sans changement : rien à copier. Fichier modifié : nouveau nom, l'ancien reste (retour arrière).
    assert.deepEqual(publier(jeu, { cible, racine }).copies, []);
    fs.writeFileSync(path.join(jeu, 'ressources/modeles/port.glb'), 'port retouché');
    const nouveau = publier(jeu, { cible, racine }).declaration['modeles/port.glb'].fichier;
    assert.notEqual(nouveau, port.fichier);
    assert.ok(fs.existsSync(path.join(cible, ID, nouveau)) && fs.existsSync(path.join(cible, ID, port.fichier)));
});

test('--sec : rien copié ni écrit ; plus de ressource, retrait demandé : déclaration retirée', () => {
    const { racine, jeu, cible } = jeuEssai();
    const avant = fs.readFileSync(path.join(jeu, 'public/navinum.json'), 'utf8');
    assert.equal(Object.keys(publier(jeu, { cible, racine, sec: true }).declaration).length, 2);
    assert.equal(fs.existsSync(cible), false);
    assert.equal(fs.readFileSync(path.join(jeu, 'public/navinum.json'), 'utf8'), avant);

    fs.rmSync(path.join(jeu, 'ressources'), { recursive: true });
    publier(jeu, { cible, racine, retirerAbsents: true });
    const manifeste = JSON.parse(fs.readFileSync(path.join(jeu, 'public/navinum.json'), 'utf8'));
    assert.equal('ressources' in manifeste.configSchema['x-navinum'], false);
});

test('noms refusés et dossier sans manifeste', () => {
    const { racine, jeu, cible } = jeuEssai();
    fs.writeFileSync(path.join(jeu, 'ressources/mauvais nom.glb'), 'x');
    assert.throws(() => publier(jeu, { cible, racine }), /mauvais nom\.glb : nom refusé/);
    assert.throws(() => publier(path.join(racine, 'vide'), { cible, racine }), /introuvable/);
});

test('ligne de commande : usage, --cible r2 sans réglages refusé sans rien écrire', () => {
    const script = path.join(__dirname, '../../bin/publier-ressources');
    assert.throws(() => execFileSync(script, [], { stdio: 'pipe' }), (e) => e.status === 1 && /Usage/.test(e.stderr));
    const { jeu } = jeuEssai();
    const env = { PATH: process.env.PATH };
    assert.throws(() => execFileSync(script, [jeu, '--cible', 'r2'], { stdio: 'pipe', env }),
        (e) => e.status === 1 && /R2_ENDPOINT/.test(e.stderr));
    assert.equal(fs.readFileSync(path.join(jeu, 'public/navinum.json'), 'utf8').includes('ressources'), false);
});

test('fichier déclaré absent du dossier local : refus avec la liste, rien copié ni écrit (#568)', () => {
    const { racine, jeu, cible } = jeuEssai();
    const { declaration } = publier(jeu, { cible, racine });
    const manifestes = [path.join(jeu, 'public/navinum.json'), path.join(racine, 'public/interactifs', ID, 'navinum.json')];
    const avant = manifestes.map((m) => fs.readFileSync(m, 'utf8'));
    const publies = fs.readdirSync(path.join(cible, ID)).sort();

    fs.rmSync(path.join(jeu, 'ressources/relief.bin'));
    fs.rmSync(path.join(cible, ID, declaration['relief.bin'].fichier));
    fs.rmSync(path.join(jeu, 'ressources/modeles/port.glb'));
    fs.writeFileSync(path.join(jeu, 'ressources/nouveau.bin'), 'nouveau');
    assert.throws(() => publier(jeu, { cible, racine }), (e) => {
        assert.match(e.message, /Refusé : 2 fichier\(s\)/);
        // Copie encore publiée en local : son chemin est donné ; sinon, son adresse chez l'hôte des ressources
        assert.match(e.message, new RegExp(`modeles/port\\.glb : copie publiée dans .*${declaration['modeles/port.glb'].fichier}`));
        assert.ok(e.message.includes(`relief.bin : publié sous <RESSOURCES_URL>/${ID}/${declaration['relief.bin'].fichier}`));
        assert.match(e.message, /--retirer-absents/);
        assert.doesNotMatch(e.message, /nouveau/);
        return true;
    });
    assert.deepEqual(manifestes.map((m) => fs.readFileSync(m, 'utf8')), avant);
    assert.deepEqual(fs.readdirSync(path.join(cible, ID)).sort(),
        publies.filter((f) => f !== declaration['relief.bin'].fichier), 'le nouveau fichier n’est pas copié');

    // Avec l'option : retirés des deux manifestes, le nouveau fichier est publié
    const rapport = publier(jeu, { cible, racine, retirerAbsents: true });
    assert.deepEqual(rapport.absents.map((a) => a.chemin), ['modeles/port.glb', 'relief.bin']);
    for (const m of manifestes) {
        const { ressources } = JSON.parse(fs.readFileSync(m, 'utf8')).configSchema['x-navinum'];
        assert.deepEqual(Object.keys(ressources), ['nouveau.bin']);
    }
});

test('fichier déclaré par le seul manifeste du build : refusé aussi (#568)', () => {
    const { racine, jeu, cible } = jeuEssai();
    const build = path.join(racine, 'public/interactifs', ID, 'navinum.json');
    const manifeste = JSON.parse(fs.readFileSync(build, 'utf8'));
    manifeste.configSchema['x-navinum'].ressources = { 'sons/vent.mp3': { fichier: 'vent-00000000.mp3', taille: 1, sha256: '0' } };
    fs.writeFileSync(build, JSON.stringify(manifeste));
    assert.throws(() => publier(jeu, { cible, racine }), /sons\/vent\.mp3/);
});

test('ligne de commande : refus en code 1, --sec compris, avant tout envoi ; --retirer-absents accepté (#568)', () => {
    const script = path.join(__dirname, '../../bin/publier-ressources');
    const { racine, jeu, cible } = jeuEssai();
    publier(jeu, { cible, racine });
    fs.rmSync(path.join(jeu, 'ressources/relief.bin'));
    const manifeste = path.join(jeu, 'public/navinum.json');
    const avant = fs.readFileSync(manifeste, 'utf8');
    const refus = (e) => e.status === 1 && /relief\.bin/.test(e.stderr) && /--retirer-absents/.test(e.stderr);
    const env = { PATH: process.env.PATH };

    assert.throws(() => execFileSync(script, [jeu, '--cible', cible], { stdio: 'pipe', env }), refus);
    assert.throws(() => execFileSync(script, [jeu, '--cible', cible, '--sec'], { stdio: 'pipe', env }),
        (e) => refus(e) && /modeles\/port\.glb →/.test(e.stdout));
    // Stockage objet : le refus passe avant les réglages et l'envoi
    assert.throws(() => execFileSync(script, [jeu, '--cible', 'r2'], { stdio: 'pipe', env }), refus);
    assert.equal(fs.readFileSync(manifeste, 'utf8'), avant);

    const sec = execFileSync(script, [jeu, '--cible', cible, '--sec', '--retirer-absents'], { encoding: 'utf8', env });
    assert.match(sec, /À retirer du manifeste : relief\.bin/);
    assert.equal(fs.readFileSync(manifeste, 'utf8'), avant);
    const sortie = execFileSync(script, [jeu, '--retirer-absents', '--cible', cible], { encoding: 'utf8', env });
    assert.match(sortie, /Retiré\(s\) du manifeste : relief\.bin/);
    assert.equal(fs.readFileSync(manifeste, 'utf8').includes('relief.bin'), false);
});

/** Dossier publié : un modèle, un relief, une image. */
function dossierPublie() {
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'compresser-ressources-'));
    fs.mkdirSync(path.join(dossier, ID));
    const modele = path.join(dossier, ID, 'port-1a2b3c4d.glb');
    fs.writeFileSync(modele, 'sommet '.repeat(500));
    fs.writeFileSync(path.join(dossier, ID, 'relief-1a2b3c4d.bin'), Buffer.alloc(900, 3));
    fs.writeFileSync(path.join(dossier, ID, 'plan-1a2b3c4d.webp'), Buffer.alloc(900, 3));
    return { dossier, modele };
}
const VERSIONS = zlib.zstdCompress ? ['.br', '.zst'] : ['.br'];

test('versions compressées (#622) : à côté du fichier, contenu identique, rien pour une image, rien à refaire ensuite', async () => {
    const { dossier, modele } = dossierPublie();
    const { ecrites } = await compresser(dossier);
    assert.deepEqual(ecrites, ['port-1a2b3c4d.glb', 'relief-1a2b3c4d.bin'].flatMap((f) => VERSIONS.map((v) => `${ID}/${f}${v}`)));
    assert.deepEqual(zlib.brotliDecompressSync(fs.readFileSync(`${modele}.br`)), fs.readFileSync(modele));
    if (zlib.zstdCompress) assert.deepEqual(zlib.zstdDecompressSync(fs.readFileSync(`${modele}.zst`)), fs.readFileSync(modele));
    assert.equal(fs.readdirSync(path.join(dossier, ID)).filter((f) => f.startsWith('.')).length, 0, 'aucun fichier provisoire');
    assert.deepEqual(await compresser(dossier), { ecrites: [], retirees: [] });
});

test('versions compressées (#622) : seulement les fichiers demandés ; pas gardées si elles ne gagnent rien', async () => {
    const { dossier, modele } = dossierPublie();
    fs.writeFileSync(path.join(dossier, ID, 'bruit-1a2b3c4d.bin'), crypto.randomBytes(400));
    const { ecrites } = await compresser(dossier, [`${ID}/port-1a2b3c4d.glb`, `${ID}/bruit-1a2b3c4d.bin`, `${ID}/absent-1a2b3c4d.glb`]);
    assert.deepEqual(ecrites, VERSIONS.map((v) => `${ID}/${path.basename(modele)}${v}`));
});

test('versions compressées (#622) : refaites si le fichier est plus récent, retirées avec lui', async () => {
    const { dossier, modele } = dossierPublie();
    await compresser(dossier);
    fs.writeFileSync(modele, 'autre '.repeat(500));
    const demain = new Date(Date.now() + 86_400_000);
    fs.utimesSync(modele, demain, demain);
    await compresser(dossier);
    assert.equal(zlib.brotliDecompressSync(fs.readFileSync(`${modele}.br`)).toString(), 'autre '.repeat(500));
    fs.rmSync(modele);
    const { retirees } = await compresser(dossier, []);
    assert.deepEqual(retirees, VERSIONS.map((v) => `${ID}/${path.basename(modele)}${v}`));
    assert.ok(!fs.existsSync(`${modele}.br`));
});

test('publication qui remplace un fichier : ses anciennes versions compressées sont retirées (#622)', () => {
    const { racine, jeu, cible } = jeuEssai();
    const { fichier } = publier(jeu, { cible, racine }).declaration['modeles/port.glb'];
    const publie = path.join(cible, ID, fichier);
    fs.writeFileSync(publie, 'copie coupée'); // autre taille : recopié
    for (const s of ['.br', '.zst']) fs.writeFileSync(publie + s, 'périmé');
    assert.deepEqual(publier(jeu, { cible, racine }).copies, [fichier]);
    for (const s of ['.br', '.zst']) assert.ok(!fs.existsSync(publie + s), s);
});
