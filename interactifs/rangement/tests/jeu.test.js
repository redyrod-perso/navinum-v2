// Entraînement (#346, #348) : tirage des objets, étiquettes, score, réglages ; et le pack voyage (sans aucune réponse).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { jouerAvecCoequipier, melanger, objetsEntrainement, reglages, scoreEntrepot, tableDesZones, tirerLots } from '../src/logique/jeu.js';
import { creerEntrepot, verdictLocal } from '../src/logique/entrepot.js';

const pack = (f, theme = 'voyage') => JSON.parse(readFileSync(new URL(`../src/themes/${theme}/${f}`, import.meta.url)));
const THEMES = ['voyage', 'epices'];

/** Hasard reproductible (suite congruentielle). */
function graine(n) {
    let s = n;
    return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}

test('tirage : objets sans remise, zones toutes différentes dans un entrepôt, étiquettes = zones des objets mélangées', () => {
    const objets = objetsEntrainement(pack('zones.json').zones);
    for (let n = 1; n <= 30; n++) {
        const lots = tirerLots(objets, [3, 4, 5], graine(n));
        assert.ok(lots, `tirage ${n}`);
        assert.deepEqual(lots.map(l => l.elements.length), [3, 4, 5]);
        const tous = lots.flatMap(l => l.elements);
        assert.equal(new Set(tous).size, 12, 'sans remise');
        for (const l of lots) {
            const zones = l.elements.map(r => objets[r].zone);
            assert.equal(new Set(zones).size, zones.length, 'une zone par caisse');
            assert.deepEqual([...l.etiquettes].sort(), [...zones].sort());
        }
    }
    assert.equal(tirerLots([{ zone: 'a' }, { zone: 'a' }], [2]), null, 'objets insuffisants');
});

test('mélange : une permutation de la liste, sans la modifier', () => {
    const liste = [1, 2, 3, 4, 5];
    const m = melanger(liste, graine(3));
    assert.deepEqual([...m].sort(), liste);
    assert.deepEqual(liste, [1, 2, 3, 4, 5]);
});

test('verdict de l\'entraînement : la table élément → zone des caisses d\'entraînement', () => {
    const table = tableDesZones([{ zone: 'chine' }, { zone: 'inde' }]);
    assert.equal(verdictLocal(table, 1, 'inde'), true);
    assert.equal(verdictLocal(table, 1, 'chine'), false);
});

test('score : 100 par caisse fixée, 50 du premier coup, bonus de rapidité si l\'entrepôt est rangé', () => {
    assert.equal(scoreEntrepot({ fixees: [0, 1], erreurs: { 1: 2 } }), 250);
    assert.equal(scoreEntrepot({ fixees: [0], range: true, restant: 61000 }), 180, '61 s restantes : 30 points');
    assert.equal(scoreEntrepot({ fixees: [0], range: false, restant: 61000 }), 150, 'temps écoulé : pas de bonus');
    assert.equal(scoreEntrepot({ fixees: [], range: true, restant: null }), 0);
});

test('réglages : valeurs du jeu par défaut, temps limite et annulations de la configuration', () => {
    assert.deepEqual(reglages({}), {
        difficultes: ['facile', 'moyen', 'difficile'], caisses: [3, 4, 5],
        tempsLimite: { facile: 180, moyen: 300, difficile: 420 }, annulations: 3,
    });
    const r = reglages({ difficultes: ['moyen'], tempsLimite: { moyen: 0 }, annulations: 1 });
    assert.deepEqual([r.caisses, r.tempsLimite.moyen, r.annulations], [[4], 0, 1]);
});

for (const theme of THEMES) test(`pack ${theme} : textes et zones du thème, aucune marchandise (les objets et leurs zones secrètes sont dans la configuration)`, () => {
    const textes = pack('textes.json', theme);
    assert.deepEqual(Object.keys(textes), Object.keys(pack('textes.json')), 'les mêmes textes dans chaque thème');
    assert.deepEqual(Object.keys(textes.lieux), ['facile', 'moyen', 'difficile']);
    for (const cle of ['titre', 'consigne', 'docker', 'caisse', 'entrepot', 'tempsEcoule', 'fausse', 'lourde', 'coincee', 'plancher', 'ordre', 'entrainement']) {
        assert.ok(textes[cle], cle);
    }
    assert.match(textes.ordre, /^L'ordre compte/, 'dit à l\'accueil et à chaque entrepôt (#360)');
    assert.ok(textes.bots.length > 0);
    const zones = pack('zones.json', theme);
    assert.deepEqual(Object.keys(zones), ['zones']);
    assert.equal(new Set(zones.zones.map(z => z.id)).size, zones.zones.length);
    assert.ok(zones.zones.every(z => z.id && z.nom));
});

test('#362 : chaque thème du manifeste a son pack, un nom lisible dans l\'admin, et « voyage » reste celui par défaut', () => {
    const { theme } = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url))).configSchema.properties;
    assert.deepEqual(theme.enum, THEMES);
    assert.equal(theme.options.enum_titles.length, THEMES.length);
    assert.equal(theme.default, 'voyage');
    const etat = readFileSync(new URL('../src/etat.js', import.meta.url), 'utf8');
    for (const t of THEMES) assert.match(etat, new RegExp(`PACKS = \\{.*\\b${t}: \\{`), `${t} déclaré dans PACKS`);
});

test('objets de l\'entraînement : chaque caisse porte sa zone, assez pour 6 entrepôts difficiles', () => {
    const zones = [{ id: 'chine', nom: 'Chine' }, { id: 'inde', nom: 'Inde' }];
    assert.deepEqual(objetsEntrainement(zones, 2), [
        { nom: 'pour Chine', zone: 'chine' }, { nom: 'pour Inde', zone: 'inde' }, { nom: 'pour Chine', zone: 'chine' }, { nom: 'pour Inde', zone: 'inde' },
    ]);
    for (const theme of THEMES) {
        const objets = objetsEntrainement(pack('zones.json', theme).zones);
        assert.ok(tirerLots(objets, [5, 5, 5, 5, 5, 5]), `${theme} : 30 caisses, zones différentes dans chaque entrepôt`);
    }
});

/** Entrepôt de test à deux dockers : les lignes du bas, complétées par du vide en haut. */
const entrepot = (lignes) => creerEntrepot({ plan: [...Array(11 - lignes.length).fill('........'), ...lignes], nbDockers: 2 });
const position = (e, cle, id) => { const k = e.monde[cle].find(o => o.id === id); return [k.x, k.y]; };

test('coéquipier sur la même case : la caisse lourde avance, le joueur le rejoint', () => {
    const r = jouerAvecCoequipier(entrepot(['.d=.....', 'XXXXXXXX']), 0, 'droite', 1000);
    assert.equal(r.evenement, 'poussee');
    assert.equal(r.pousse, true);
    assert.deepEqual(position(r.entrepot, 'caisses', 0), [3, 9]);
    assert.deepEqual([position(r.entrepot, 'dockers', 0), position(r.entrepot, 'dockers', 1)], [[2, 9], [2, 9]]);
    assert.equal(r.entrepot.historique.length, 1, 'une poussée à annuler');
});

test('coéquipier ailleurs : la caisse lourde ne bouge pas (tentative)', () => {
    const r = jouerAvecCoequipier(entrepot(['.d=...d.', 'XXXXXXXX']), 0, 'droite', 1000);
    assert.equal(r.evenement, 'tentative');
    assert.equal(r.pousse, false);
    assert.deepEqual(position(r.entrepot, 'caisses', 0), [2, 9]);
});

test('bug : une caisse tombée dans la case du coéquipier n\'est pas poussée quand le joueur le rejoint', () => {
    // La caisse posée sur la lourde tombe à sa place quand la lourde part dans le trou : le joueur ne la pousse pas
    const r = jouerAvecCoequipier(entrepot(['..c.....', '.d=.....', '###.....', 'XXXXXXXX']), 0, 'droite', 1000);
    assert.equal(r.pousse, true);
    assert.deepEqual(position(r.entrepot, 'caisses', 1), [3, 9], 'la lourde est tombée');
    assert.deepEqual(position(r.entrepot, 'caisses', 0), [2, 8], 'la caisse du dessus a pris sa place, sans être poussée');
    assert.deepEqual(position(r.entrepot, 'dockers', 0), [1, 8], 'le joueur reste devant');
    assert.deepEqual(position(r.entrepot, 'dockers', 1), [2, 7], 'le coéquipier est posé sur la caisse tombée');
});

test('#360 : le texte « Textes de démonstration, à valider par le musée » n\'apparaît nulle part dans le jeu', () => {
    const js = readdirSync(new URL('../src', import.meta.url), { recursive: true }).filter(f => f.endsWith('.js')).map(f => `src/${f}`);
    assert.ok(js.includes('src/main.js') && js.includes('src/ecrans/jeu.js'), 'toutes les sources, sous-dossiers compris (#370)');
    const sources = [...js, ...THEMES.flatMap(t => [`src/themes/${t}/textes.json`, `src/themes/${t}/zones.json`]), 'index.html', 'public/navinum.json'];
    for (const f of sources) {
        const texte = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
        assert.doesNotMatch(texte, /démonstration|à valider par le musée/i, f);
    }
});
