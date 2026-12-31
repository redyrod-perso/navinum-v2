/*
 * Carnet (#809) : le livre ouvre le carnet comme avant, chaque compteur (objets, monuments, missions) ouvre son onglet. De vrais boutons,
 * l'un à côté de l'autre : doigt, clavier et lecteur d'écran.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './faux-dom-images.js';

globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
const { ecranExploration } = await import('../src/ecrans/exploration.js');
const onglets = [];
const ecran = ecranExploration({ carnet: (onglet) => onglets.push(onglet) }, { titre: 'Bordeaux', scene: { texte: 'Une ville' } });
const clic = (n) => (n.ecoutes.click ?? n.onclick)({ detail: 1 });
const un = (classe) => ecran.racine.querySelector(`.${classe}`);

test('chaque compteur est un bouton qui ouvre son onglet ; le livre, le carnet comme avant', () => {
    ecran.compteurs({ objets: { faites: 1, total: 3 }, monuments: { faites: 2, total: 5 }, missions: { faites: 0, total: 4 } });
    for (const cle of ['missions', 'monuments', 'objets']) {
        const bouton = un(`wt-score__compteur--${cle}`);
        assert.equal(bouton.nom, 'button');
        clic(bouton);
        assert.equal(onglets.at(-1), cle);
    }
    assert.equal(un('wt-score__compteur--monuments').getAttribute('aria-label'), 'Carnet, 2 monuments sur 5');
    const bloc = un('wt-hud__carnet');
    assert.equal(bloc.nom, 'div', 'jamais un bouton dans un bouton');
    clic(bloc.enfants[0]);
    assert.equal(onglets.at(-1), undefined, 'le livre : l’onglet choisi par le jeu');
    const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
    assert.match(main, /carnet: \(onglet\) => carnet\(\{ onglet \}\)/);
    assert.match(main, /onglet: onglet \?\? \(/);
});

test('44 px sous le doigt', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    assert.match(css, /\.wt-score__compteur \{[^}]*min-width: 44px; min-height: 44px;/);
});

test('même ordre à l’écran et dans le carnet (#828) : objets, missions, monuments', async () => {
    const { ouvrirCarnet } = await import('../src/ecrans/interactions.js');
    ouvrirCarnet({ lieux: [], objets: [], decouverts: [] }, [], {
        garde: true, missions: { destinations: [{ titre: 'Bordeaux', missions: [] }], faites: 0, total: 2 },
        monuments: { faites: 0, total: 1, pages: [{ destination: 0, titre: 'Bordeaux', decouvert: false, faites: 0, total: 1, monument: { id: 'c', nom: 'La porte Cailhau', lieuNom: 'Porte Cailhau', x: 0, z: 0 } }] }, surFermer: () => {},
    });
    const tous = (n, classe) => [...((n.className ?? '').split(' ').includes(classe) ? [n] : []), ...n.enfants.flatMap((e) => tous(e, classe))];
    const ordre = tous(document.getElementById?.('app') ?? document.body, 'wt-onglet').map((n) => n.getAttribute('id').replace('wt-onglet-', ''));
    assert.deepEqual(ordre, ['objets', 'missions', 'monuments']);
    assert.deepEqual(tous(un('wt-score'), 'wt-score__compteur').map((n) => n.className.replace(/.*--/, '')), ordre);
});
