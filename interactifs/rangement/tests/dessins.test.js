// Dessins embarqués des thèmes « voyage » (#361) et « epices » (#362) : chaque marchandise et chaque zone du jeu de données a le sien, aucun
// ne charge de ressource en ligne, et le docker se prête à l'animation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dessinDocker, dessinMarchandise, dessinZone, MARCHANDISES, ZONES } from '../src/affichage/dessins.js';

const THEMES = ['voyage', 'epices'];
// Les deux thèmes sont dans le même jeu de données, un parcours chacun : seule la partie du parcours est lue
const PARCOURS = { voyage: 'entrepots-du-port', epices: 'entrepots-du-rialto' };
const jeuDeDonnees = readFileSync(new URL('../../../data/jeux/rangement-voyage/jeu.yaml', import.meta.url), 'utf8');
const jeu = (theme) => jeuDeDonnees.slice(jeuDeDonnees.indexOf('\nparcours:\n')).split(/\n(?= {2}[a-z0-9-]+:\n)/)
    .find(partie => partie.startsWith(`  ${PARCOURS[theme]}:\n`)) ?? '';
const zonesDuPack = (theme) => JSON.parse(readFileSync(new URL(`../src/themes/${theme}/zones.json`, import.meta.url), 'utf8')).zones;
const iconesDuJeu = (theme) => [...jeu(theme).matchAll(/^\s*icone:\s*(\S+)\s*$/gm)].map(m => m[1]);
const tous = [...Object.values(MARCHANDISES), ...Object.values(ZONES), dessinDocker(false), dessinDocker(true)];

test('#361 : chaque marchandise du jeu de données a son dessin', () => {
    for (const theme of THEMES) {
        const icones = iconesDuJeu(theme);
        assert.equal(icones.length, 15, `${theme} : icônes lues dans jeu.yaml`);
        for (const icone of icones) assert.ok(dessinMarchandise(icone), `${theme} : dessin pour ${icone}`);
        assert.equal(new Set(icones.map(dessinMarchandise)).size, 15, `${theme} : deux marchandises n'ont jamais le même dessin`);
    }
    // Avec ou sans sélecteur de variante (☁️ / ☁)
    assert.equal(dessinMarchandise('☁'), dessinMarchandise('☁️'));
    // Emoji inconnu ou absent : pas de dessin (l'emoji reste affiché)
    assert.equal(dessinMarchandise('🦄'), null);
    assert.equal(dessinMarchandise(undefined), null);
});

test('#361 : chaque zone du pack et du jeu de données a son drapeau ou son emblème', () => {
    // Les zones du jeu de données sont celles du pack (zones.json)
    assert.equal(zonesDuPack('voyage').length, 12);
    assert.equal(zonesDuPack('epices').length, 8);
    for (const theme of THEMES) {
        const duPack = zonesDuPack(theme);
        for (const { id } of duPack) assert.ok(dessinZone(id), `${theme} : dessin pour ${id}`);
        const duJeu = [...jeu(theme).matchAll(/^\s*- \{ id: ([a-z-]+), nom: (.+) \}$/gm)].map(m => ({ id: m[1], nom: m[2] }));
        assert.equal(duJeu.length, 8, `${theme} : zones lues dans jeu.yaml`);
        for (const z of duJeu) assert.deepEqual(duPack.find(p => p.id === z.id), z, `${theme} : ${z.id} dans le pack, au même nom`);
    }
    assert.equal(dessinZone('atlantide'), null);
});

test('#362 : vers 1490, aucun drapeau : chaque zone du thème « epices » a un emblème dans un cartouche', () => {
    const voyage = new Set(zonesDuPack('voyage').map(z => z.id));
    for (const { id } of zonesDuPack('epices')) {
        assert.match(dessinZone(id), /^<svg [^>]*><rect [^>]*rx="4"/, id);
        assert.ok(!voyage.has(id), `${id} : un identifiant commun reprendrait le drapeau de 1880`);
    }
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
