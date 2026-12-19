// Tête de l'avatar sur le personnage 3D (#519, partie 3) : réglages de l'avatar → apparence du personnage réaliste.
// Le catalogue vient du vrai module `avatar` de @navinum/api : une coupe ou un accessoire ajouté au catalogue sans
// pièce dans le modèle du joueur fait échouer ces tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { avatar } from '../../../assets/lib/navinum-api/src/modules/avatar/Avatar.js';
import {
    ACCESSOIRES_AVATAR, COIFFURE_PAR_DEFAUT, COUPES, apparenceAvatar, couleurTenue, estCoiffure, pieceDuJoueur, rvb,
    teinteAvatar,
} from '../src/logique/avatar3d.js';

const PERSONNAGES = JSON.parse(readFileSync(new URL('../src/personnages.json', import.meta.url), 'utf8'));
const matieres = Object.keys(PERSONNAGES.personnage.triangles);
const depuis = (reglages) => {
    const r = avatar.reglagesDepuis(reglages);
    return apparenceAvatar(r, avatar.couleurs(r));
};

test('chaque coupe et chaque accessoire du catalogue de l’avatar ont leurs pièces dans le modèle du joueur', () => {
    assert.deepEqual(Object.keys(COUPES).sort(), avatar.valeurs('coupe').sort());
    assert.deepEqual(Object.keys(ACCESSOIRES_AVATAR).sort(), avatar.valeurs('accessoire').sort());
    for (const coiffure of Object.values(COUPES)) assert.ok(matieres.includes(coiffure), `${coiffure} absente de personnage.glb`);
    for (const pieces of Object.values(ACCESSOIRES_AVATAR)) {
        for (const p of pieces) assert.ok(matieres.includes(p), `${p} absent de personnage.glb`);
    }
    // Une matière de cheveux par coupe, sans doublon
    assert.equal(new Set(Object.values(COUPES)).size, Object.keys(COUPES).length);
});

test('sans réglages (invité, joueur sans avatar) : l’apparence par défaut, coupe courte, sans accessoire', () => {
    assert.equal(apparenceAvatar(null, null), null);
    assert.equal(apparenceAvatar({ coupe: 'longs' }, null), null);
    assert.equal(pieceDuJoueur(null, COIFFURE_PAR_DEFAUT), true);
    for (const m of matieres.filter((n) => estCoiffure(n) && n !== COIFFURE_PAR_DEFAUT)) assert.equal(pieceDuJoueur(null, m), false, m);
    for (const m of ['lunettes', 'verres', 'chapeau', 'casquette', 'foulard', 'tablier']) assert.equal(pieceDuJoueur(null, m), false, m);
    for (const m of ['peau', 'vetement', 'pantalon', 'chaussures', 'sac', 'yeux', 'sourcils']) assert.equal(pieceDuJoueur(null, m), true, m);
    assert.equal(teinteAvatar(null, 'peau'), null);
});

test('réglages → apparence : couleurs du catalogue, coupe et accessoire (avatar « soleil »)', () => {
    const a = depuis(avatar.CATALOGUE.modeles.soleil); // hérissés, roux, lunettes de soleil, peau dorée, tenue jaune
    assert.deepEqual(a, {
        peau: rvb('#d6a57b'), cheveux: rvb('#b5532a'), tenue: rvb('#e0b23c'), coiffure: 'cheveux_herisses', accessoires: ['lunettes', 'verres'],
    });
    assert.equal(pieceDuJoueur(a, 'cheveux_herisses'), true);
    assert.equal(pieceDuJoueur(a, 'cheveux'), false);
    assert.equal(pieceDuJoueur(a, 'lunettes') && pieceDuJoueur(a, 'verres'), true);
    assert.equal(pieceDuJoueur(a, 'chapeau'), false);
    assert.equal(pieceDuJoueur(a, 'tablier'), false);
    assert.deepEqual(teinteAvatar(a, 'peau'), [214, 165, 123]);
    for (const m of ['cheveux', 'cheveux_longs', 'sourcils']) assert.deepEqual(teinteAvatar(a, m), [181, 83, 42], m);
    assert.equal(teinteAvatar(a, 'vetement'), null); // le t-shirt : couleurTenue()
});

test('chaque coupe et chaque accessoire montrent leur seule pièce ; lunettes simples sans verres teintés', () => {
    for (const [coupe, coiffure] of Object.entries(COUPES)) {
        const a = depuis({ coupe });
        for (const m of matieres.filter(estCoiffure)) assert.equal(pieceDuJoueur(a, m), m === coiffure, `${coupe} : ${m}`);
    }
    const lunettes = depuis({ accessoire: 'lunettes' });
    assert.equal(pieceDuJoueur(lunettes, 'lunettes'), true);
    assert.equal(pieceDuJoueur(lunettes, 'verres'), false);
    for (const acc of ['chapeau', 'foulard', 'casquette']) {
        const a = depuis({ accessoire: acc });
        assert.deepEqual(a.accessoires, [acc]);
        assert.equal(pieceDuJoueur(a, acc), true);
    }
});

test('deux coéquipiers aux avatars différents ont deux apparences différentes', () => {
    const a = depuis(avatar.CATALOGUE.modeles.vague);
    const b = depuis(avatar.CATALOGUE.modeles.etoile);
    assert.notDeepEqual(a, b);
    assert.equal(a.coiffure, 'cheveux_boucles');
    assert.equal(b.coiffure, 'cheveux_longs');
    assert.deepEqual(b.accessoires, ['foulard']);
});

test('réglages abîmés ou venus d’ailleurs : ramenés au catalogue, jamais d’erreur', () => {
    const a = depuis({ coupe: '__proto__', accessoire: 'constructor', peau: '#c68e5f' });
    assert.equal(a.coiffure, COIFFURE_PAR_DEFAUT);
    assert.deepEqual(a.accessoires, []);
    assert.ok(Array.isArray(a.peau) && a.peau.length === 3);
    assert.equal(apparenceAvatar({ coupe: 'toString', accessoire: 'hasOwnProperty' }, {}).coiffure, COIFFURE_PAR_DEFAUT);
    assert.equal(rvb('rouge'), null);
});

test('t-shirt : la couleur du rang à plusieurs, la tenue de l’avatar seul, celle du menu sans avatar', () => {
    const a = depuis({ tenue: 'vert' });
    assert.deepEqual(couleurTenue(a, { couleurRang: [1, 2, 3], couleurMenu: [4, 5, 6] }), [1, 2, 3]);
    assert.deepEqual(couleurTenue(a, { couleurMenu: [4, 5, 6] }), rvb('#3f9a5a'));
    assert.deepEqual(couleurTenue(null, { couleurMenu: [4, 5, 6] }), [4, 5, 6]);
});
