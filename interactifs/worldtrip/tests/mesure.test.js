/*
 * Outil de mesure `?perf=1` (#520) : statistiques des images (src/logique/mesure.js) et absence de l'outil sans le
 * paramètre.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creerMesure, memoireTextures, statistiques, texteMesure } from '../src/logique/mesure.js';

test('mesure : images par seconde moyennes et 99e centile de la durée d’une image', () => {
    assert.equal(statistiques([]), null);
    // 99 images de 16 ms et une de 50 ms : moyenne ≈ 59,6 i/s, 1 % lent = 50 ms
    const durees = [...Array(99).fill(16), 50];
    const s = statistiques(durees);
    assert.ok(Math.abs(s.ips - 100000 / (99 * 16 + 50)) < 1e-9);
    assert.equal(s.lent1, 50);
    // 200 images : les deux plus lentes forment le 1 %, le centile prend la moins lente des deux
    const s2 = statistiques([...Array(198).fill(20), 40, 60]);
    assert.equal(s2.lent1, 40);
    assert.equal(statistiques([33]).lent1, 33);
});

test('mesure : fenêtre glissante, temps processeur et carte moyens, reprise après une pause', () => {
    const m = creerMesure({ fenetre: 1000 });
    assert.equal(m.resume(), null);
    m.image(0, { cpu: 4, gpu: null });
    assert.equal(m.resume(), null, 'une seule image : pas encore de durée');
    for (let t = 20; t <= 2000; t += 20) m.image(t, { cpu: 5, gpu: 8 });
    const r = m.resume();
    assert.ok(Math.abs(r.ips - 50) < 1e-9);
    assert.equal(r.lent1, 20);
    assert.equal(r.cpu, 5);
    assert.equal(r.gpu, 8);
    assert.ok(r.images <= 51, 'seule la dernière seconde compte');
    // Onglet caché 10 s : la pause ne compte pas comme une image lente
    m.reprendre();
    m.image(12000);
    m.image(12020, { cpu: 3 });
    const apres = m.resume();
    assert.equal(apres.images, 1);
    assert.equal(apres.lent1, 20);
    assert.equal(apres.gpu, null, 'carte graphique inconnue : null, pas 0');
});

test('mesure : mémoire des textures (RGBA, niveaux de détail, cube) et texte affiché', () => {
    assert.equal(memoireTextures([{ largeur: 128, hauteur: 128, mipmaps: false }]), 65536);
    assert.equal(memoireTextures([{ largeur: 128, hauteur: 128, mipmaps: true }]), Math.round((65536 * 4) / 3));
    assert.equal(memoireTextures([{ largeur: 64, hauteur: 64, cube: true }]), 64 * 64 * 4 * 6);
    // Copies d'un modèle (PNJ) : une texture de la carte graphique partagée ne compte qu'une fois
    const gpu = {};
    const copie = { largeur: 128, hauteur: 128, mipmaps: false, source: gpu };
    assert.equal(memoireTextures([copie, { ...copie }, { ...copie }]), 65536);
    assert.equal(memoireTextures([copie, { ...copie, source: {} }]), 2 * 65536);
    const texte = texteMesure({ ips: 59.6, lent1: 21.04, cpu: 3.2, gpu: null }, { cran: 'haute', appels: 312, triangles: 412345, textures: 3 * 1048576 });
    assert.match(texte, /60 i\/s · 1 % lent 21\.0 ms · haute/);
    assert.match(texte, /carte – ms/);
    assert.match(texte, /312 appels de dessin · 412 k triangles · textures 3\.0 Mo/);
});

test('mesure : l’outil n’est chargé qu’avec ?perf=1 (absent en temps normal)', () => {
    const etat = readFileSync(new URL('../src/etat.js', import.meta.url), 'utf8');
    assert.match(etat, /perf: parametres\.get\('perf'\) === '1'/);
    const monde = readFileSync(new URL('../src/scene/monde.js', import.meta.url), 'utf8');
    // Seul accès aux instruments : un import() à la demande, sous la condition du paramètre
    assert.match(monde, /avecPerf \? \(await import\('\.\/perf\.js'\)\)/);
    assert.doesNotMatch(monde, /^import .*perf\.js/m);
    assert.doesNotMatch(monde, /Instrumentation/);
});

test('mesure : un dépassement du budget du cran est annoncé en tête', () => {
    const texte = texteMesure(null, { cran: 'basse', appels: 300, triangles: 1000, textures: 0 }, ['appels']);
    assert.match(texte.split('\n')[0], /hors budget du cran : appels/);
});
