import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TAILLE_ECUME, TAILLE_VAGUES, carteEcume, carteVagues, decalageVagues, hauteurVagues, reglagesEau } from '../src/logique/eau.js';
import { CRANS, cran } from '../src/logique/qualite.js';

test('eau riche (reflets, vagues, écume) en cran « haute » seulement ; vagues figées en mouvements réduits', () => {
    assert.deepEqual(CRANS.filter((c) => reglagesEau(c).riche).map((c) => c.nom), ['haute']);
    assert.deepEqual(reglagesEau(cran('haute'), true), { riche: true, animee: false });
    assert.deepEqual(reglagesEau(cran('basse'), false), { riche: false, animee: false });
});

test('vagues : carte de normales périodique (pas de couture), normales vers le haut', () => {
    for (const [u, v] of [[0, 0.3], [0.7, 0], [0.25, 0.25]]) {
        assert.ok(Math.abs(hauteurVagues(u, v) - hauteurVagues(u + 1, v)) < 1e-9);
        assert.ok(Math.abs(hauteurVagues(u, v) - hauteurVagues(u, v + 1)) < 1e-9);
    }
    const px = carteVagues();
    assert.equal(px.length, TAILLE_VAGUES * TAILLE_VAGUES * 4);
    let min = 255;
    for (let k = 2; k < px.length; k += 4) min = Math.min(min, px[k]);
    assert.ok(min > 160, 'le bleu (vers le haut) domine partout');
    assert.deepEqual(carteVagues(), px, 'mêmes octets à chaque chargement');
});

test('écume : pleine contre le mur, nulle au large', () => {
    const px = carteEcume();
    const alpha = (x, y) => px[(y * TAILLE_ECUME + x) * 4 + 3];
    let pres = 0;
    let loin = 0;
    for (let x = 0; x < TAILLE_ECUME; x++) {
        pres += alpha(x, 0);
        loin += alpha(x, TAILLE_ECUME - 1);
    }
    assert.ok(pres / TAILLE_ECUME > 150);
    assert.equal(loin, 0);
});

test('les vagues avancent avec le temps, décalage borné', () => {
    assert.deepEqual(decalageVagues(0), [0, 0]);
    const [u, v] = decalageVagues(10);
    assert.ok(u > 0 && u < 1 && v > 0 && v < 1);
});
