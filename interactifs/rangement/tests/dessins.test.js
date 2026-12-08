// Dessins embarqués du pack « voyage » (#361) : chaque marchandise et chaque zone du jeu de données a le sien, aucun
// ne charge de ressource en ligne, et le docker se prête à l'animation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dessinDocker, dessinMarchandise, dessinZone, MARCHANDISES, ZONES } from '../src/affichage/dessins.js';

const jeu = readFileSync(new URL('../../../data/jeux/rangement-voyage/jeu.yaml', import.meta.url), 'utf8');
const zonesDuPack = JSON.parse(readFileSync(new URL('../src/themes/voyage/zones.json', import.meta.url), 'utf8')).zones;
const tous = [...Object.values(MARCHANDISES), ...Object.values(ZONES), dessinDocker(false), dessinDocker(true)];

test('#361 : chaque marchandise du jeu de données a son dessin', () => {
    const icones = [...jeu.matchAll(/^\s*icone:\s*(\S+)\s*$/gm)].map(m => m[1]);
    assert.ok(icones.length >= 15, 'icônes lues dans jeu.yaml');
    for (const icone of icones) assert.ok(dessinMarchandise(icone), `dessin pour ${icone}`);
    // Avec ou sans sélecteur de variante (☁️ / ☁)
    assert.equal(dessinMarchandise('☁'), dessinMarchandise('☁️'));
    // Emoji inconnu ou absent : pas de dessin (l'emoji reste affiché)
    assert.equal(dessinMarchandise('🦄'), null);
    assert.equal(dessinMarchandise(undefined), null);
});

test('#361 : chaque zone du pack et du jeu de données a son drapeau ou son emblème', () => {
    // Les zones du jeu de données sont celles du pack (zones.json)
    assert.equal(zonesDuPack.length, 12);
    for (const { id } of zonesDuPack) assert.ok(dessinZone(id), `dessin pour ${id}`);
    assert.equal(dessinZone('atlantide'), null);
});

test('#361 : dessins SVG autonomes, sans ressource en ligne ni script', () => {
    for (const dessin of tous) {
        assert.match(dessin, /^<svg [^>]*viewBox="[\d .]+"[^>]*aria-hidden="true"/);
        assert.ok(dessin.endsWith('</svg>'));
        assert.doesNotMatch(dessin, /https?:|href|<script|<image|<foreignObject|\son[a-z]+=|url\(/i);
    }
});

test('#361 : docker aux couleurs du joueur (currentColor par la feuille de style), bot en marinière', () => {
    assert.match(dessinDocker(false), /en-perso__maillot/);
    assert.doesNotMatch(dessinDocker(false), /en-perso__rayures/);
    assert.match(dessinDocker(true), /en-perso__rayures/);
    // Membres séparés, pour l'animation (marche, échelle, poussée)
    for (const m of ['jambe--g', 'jambe--d', 'bras--g', 'bras--d']) assert.match(dessinDocker(false), new RegExp(`en-perso__${m}`));
});
