import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REFLET, TAILLE_ECUME, TAILLE_VAGUES, carteEcume, carteVagues, dansLeReflet, decalageVagues, hauteurVagues, niveauDuMiroir, reglagesEau } from '../src/logique/eau.js';
import { CRANS, cran } from '../src/logique/qualite.js';

test('eau riche (reflets, vagues, écume) en cran « haute » seulement ; vagues figées en mouvements réduits', () => {
    assert.deepEqual(CRANS.filter((c) => reglagesEau(c).riche).map((c) => c.nom), ['haute']);
    assert.deepEqual(reglagesEau(cran('haute'), true), { riche: true, animee: false });
    assert.deepEqual(reglagesEau(cran('basse'), false), { riche: false, animee: false });
});

test('reflet (#593) : borné à sa portée, un grand maillage qui y entre en partie se reflète encore', () => {
    assert.equal(dansLeReflet(REFLET.portee - 1, 0), true);
    assert.equal(dansLeReflet(REFLET.portee + 50, 60), true);
    assert.equal(dansLeReflet(REFLET.portee + 60, 50), false);
    // Le reflet d'en face, dans le port (300 m), est gardé ; la vue porte bien plus loin
    assert.ok(REFLET.portee >= 300 && REFLET.portee < cran('haute').distance * 7);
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

test('miroir à deux hauteurs d\'eau (#717) : la nappe toute proche, sinon la mer ; une seule hauteur : rien ne change', () => {
    const mer = { hauteur: 0.05, min: [-3000, 0], max: [400, 3000] };
    const bassin = { hauteur: 4.85, min: [152, 124], max: [296, 233] };
    assert.equal(niveauDuMiroir([], { x: 0, z: 0 }), null);
    assert.equal(niveauDuMiroir([mer, bassin], { x: 140, z: 190 }), 4.85, 'au bord du bassin');
    assert.equal(niveauDuMiroir([bassin, mer], { x: 140, z: 190 }), 4.85, 'peu importe l\'ordre d\'arrivée');
    assert.equal(niveauDuMiroir([mer, bassin], { x: -150, z: 300 }), 0.05, 'loin du bassin, le chenal');
    assert.equal(niveauDuMiroir([mer, { ...mer, hauteur: 0.3 }], { x: 9e4, z: 9e4 }), 0.3, 'presque à la même hauteur : la dernière arrivée, comme avant');
});
