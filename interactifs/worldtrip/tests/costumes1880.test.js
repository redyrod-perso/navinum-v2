// Costumes de 1880 de la photo souvenir (#653) : chaque avatar du vrai catalogue a son visage, ses yeux, sa bouche et sa
// coupe dans les modèles. src/costumes1880.json est écrit par outils/blender/costumes1880.py ; les modèles, hors du build,
// ne sont relus que s'ils sont générés sur cette machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { avatar } from '../../../assets/lib/navinum-api/src/modules/avatar/Avatar.js';
import {
    COUPES, FORMES_VISAGE, apparenceAvatar, estCoiffure, formesVisage, pieceDuCostume, rvb, teinteCostume,
} from '../src/logique/avatar3d.js';

const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, import.meta.url), 'utf8'));
const COSTUMES = lire('../src/costumes1880.json');
const REGLAGES = lire('../outils/blender/costumes1880.json');
const JOUEURS = ['costume', 'jupe'];
const depuis = (reglages) => {
    const r = avatar.reglagesDepuis(reglages);
    return apparenceAvatar(r, avatar.couleurs(r));
};

test('chaque visage, chaque paire d’yeux et chaque bouche du catalogue ont leur forme dans les trois modèles', () => {
    for (const [cle, formes] of Object.entries(FORMES_VISAGE)) {
        assert.deepEqual(Object.keys(formes).sort(), avatar.valeurs(cle).sort(), cle);
        const noms = Object.values(formes);
        assert.equal(new Set(noms).size, noms.length, `${cle} : deux valeurs ont le même visage`);
        for (const [nom, { formes: duModele }] of Object.entries(COSTUMES)) {
            for (const f of noms.filter(Boolean)) assert.ok(duModele.includes(f), `${f} absente de ${nom}`);
        }
    }
    assert.deepEqual(Object.keys(COSTUMES).sort(), Object.keys(REGLAGES.costumes).sort());
});

test('réglages → formes : une par réglage ; sans avatar ou réglages abîmés, un visage quand même', () => {
    assert.deepEqual(formesVisage(avatar.reglagesDepuis(avatar.CATALOGUE.modeles.vague)), ['visage_rond', 'yeux_rieurs', 'bouche_rire']);
    assert.deepEqual(formesVisage(avatar.reglagesDepuis({ visage: 'ovale', yeux: 'ronds', bouche: 'neutre' })), ['yeux_ronds', 'bouche_neutre']);
    for (const absent of [null, undefined, 'vague']) assert.deepEqual(formesVisage(absent), ['bouche_sourire']);
    assert.deepEqual(formesVisage({ visage: 'constructor', yeux: 3, bouche: null }), []);
});

test('les deux costumes des joueurs portent toutes les coupes et les lunettes ; une seule coupe montrée', () => {
    for (const nom of JOUEURS) {
        const matieres = Object.keys(COSTUMES[nom].triangles);
        for (const m of [...Object.values(COUPES), 'chignon', 'lunettes', 'verres', 'coiffe', 'ruban', 'dents', 'bouche']) {
            assert.ok(matieres.includes(m), `${m} absente de ${nom}`);
        }
        for (const coupe of avatar.valeurs('coupe')) {
            const a = depuis({ coupe });
            assert.deepEqual(matieres.filter((m) => estCoiffure(m) && pieceDuCostume(a, m)), [COUPES[coupe]], coupe);
            assert.equal(pieceDuCostume(a, 'chignon'), coupe === 'chignon', coupe);
        }
    }
    assert.equal(pieceDuCostume(null, 'cheveux'), true);
    for (const m of ['cheveux_longs', 'chignon', 'lunettes', 'verres']) assert.equal(pieceDuCostume(null, m), false, m);
    // La coiffe du costume reste, quel que soit l'accessoire de l'avatar ; lunettes simples sans verres teintés
    for (const accessoire of avatar.valeurs('accessoire')) assert.equal(pieceDuCostume(depuis({ accessoire }), 'coiffe'), true);
    assert.equal(pieceDuCostume(depuis({ accessoire: 'lunettes' }), 'lunettes'), true);
    assert.equal(pieceDuCostume(depuis({ accessoire: 'lunettes' }), 'verres'), false);
});

test('Lou a sa coupe, son gilet et sa casquette, sans avatar', () => {
    const matieres = Object.keys(COSTUMES.casquette.triangles);
    assert.deepEqual(matieres.filter(estCoiffure), ['cheveux']);
    for (const m of ['gilet', 'coiffe']) assert.ok(matieres.includes(m), m);
    assert.ok(COSTUMES.casquette.hauteur < COSTUMES.jupe.hauteur);
});

test('couleurs : peau, cheveux (chignon compris) et ruban suivent l’avatar, le reste garde celles du modèle', () => {
    const a = depuis(avatar.CATALOGUE.modeles.feuille);
    const { peau, cheveux, tenue } = avatar.couleurs(avatar.CATALOGUE.modeles.feuille);
    assert.deepEqual(teinteCostume(a, 'peau'), rvb(peau));
    for (const m of ['chignon', 'cheveux_chignon', 'sourcils']) assert.deepEqual(teinteCostume(a, m), rvb(cheveux), m);
    assert.deepEqual(teinteCostume(a, 'ruban'), rvb(tenue));
    for (const m of ['vetement', 'jupe', 'coiffe', 'dents', 'yeux']) assert.equal(teinteCostume(a, m), null, m);
    for (const m of ['peau', 'ruban', 'chignon']) assert.equal(teinteCostume(null, m), null, m);
});

test('budget : moins de 5 Mo et de 35 000 triangles par modèle ; les fichiers générés ont les formes et la pose', () => {
    for (const [nom, c] of Object.entries(COSTUMES)) {
        assert.ok(c.poids < 5_000_000, `${nom} : ${c.poids} octets`);
        assert.ok(Object.values(c.triangles).reduce((a, b) => a + b, 0) < 35_000, nom);
        const chemin = new URL(`../ressources/${c.fichier}`, import.meta.url);
        if (!existsSync(chemin)) continue;
        const glb = readFileSync(chemin);
        const gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
        assert.equal(glb.length, c.poids, nom);
        assert.deepEqual(gltf.animations.map((a) => a.name), ['pose'], nom);
        const corps = gltf.meshes.find((m) => m.extras?.targetNames);
        assert.deepEqual([...corps.extras.targetNames].sort(), [...c.formes].sort(), nom);
    }
});
