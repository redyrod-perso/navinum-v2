/*
 * Bouton d'action rond et fenêtre « Nouvelle mission » (#780) : un symbole par verbe, le nom au-dessus du point, le texte de la mission.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { app, arrive } from './faux-dom-images.js';
import { MOTS_FERRY } from '../src/logique/ferry.js';
import { MOTS_LIGNE } from '../src/logique/ligne.js';
import { titreDesEtapes } from '../src/logique/missions.js';
import { versLEcran } from '../src/logique/vue.js';

const { actionPour, nomCourt, symbole } = await import('../src/ecrans/interactions.js');
const { ouvrirMission } = await import('../src/ecrans/missions.js');
const { fermerPanneau } = await import('../src/ecrans/panneau.js');
const icones = readFileSync(new URL('../src/affichage/icones.js', import.meta.url), 'utf8');

const pnj = { type: 'pnj', donnees: { nom: 'Ada', metier: 'gardienne du phare', apparence: 'ancien' } };

test('un symbole par action, dessiné, et une main pour un verbe inconnu', () => {
    const points = [pnj, { type: 'objet', donnees: { nom: 'Une clé' } }, { type: 'sortie', libelle: 'Le quai' }, { type: 'ferry', libelle: 'Le passeur', verbe: MOTS_FERRY.monter },
        { type: 'ferry', libelle: 'Le conducteur', verbe: MOTS_LIGNE.monter }, { type: 'sortie', libelle: 'La maison', verbe: 'Entrer' }, { type: 'objet', donnees: { nom: 'Un orgue' }, verbe: 'Jouer' }];
    const symboles = points.map(symbole);
    assert.deepEqual(symboles, ['bulle', 'loupe', 'partir', 'bateau', 'voiture', 'porte', 'main']);
    for (const s of symboles) assert.match(icones, new RegExp(`^    ${s}: '`, 'm'), s);
    assert.equal(symbole({ type: 'pnj', verbe: 'constructor', donnees: {} }), 'main');
});

test('le nom court au-dessus du personnage, le nom complet dans le bouton', () => {
    assert.equal(nomCourt(pnj), 'Ada');
    assert.deepEqual(actionPour(pnj), { verbe: 'Parler', symbole: 'bulle', nom: 'Ada, gardienne du phare' });
    assert.equal(nomCourt({ type: 'ferry', libelle: 'Le passeur' }), 'Le passeur');
});

test('le nom du point à portée reste entier à l’écran, sous le haut du jeu, même quand le point en sort', () => {
    const ecran = { largeur: 390, hauteur: 844 };
    const nom = { largeur: 100, hauteur: 24 };
    assert.deepEqual(versLEcran({ x: 200, haut: 300, ...nom }, ecran, 120), { gauche: 150, haut: 300, droite: 250, bas: 324 });
    assert.deepEqual(versLEcran({ x: 500, haut: 20, ...nom }, ecran, 120), { gauche: 286, haut: 124, droite: 386, bas: 148 });
    assert.deepEqual(versLEcran({ x: -80, haut: 2000, ...nom }, ecran, 120), { gauche: 4, haut: 816, droite: 104, bas: 840 });
    assert.equal(versLEcran({ x: 50, haut: 0, largeur: 600, hauteur: 24 }, ecran).gauche, 4, 'plus large que l’écran : son début se lit');
});

test('nombre d’étapes de la mission, singulier compris', () => {
    assert.equal(titreDesEtapes(4), 'Ta mission en 4 étapes');
    assert.equal(titreDesEtapes(1), 'Ta mission en 1 étape');
});

test('« Nouvelle mission » : qui parle, puis ce qu’il y a à faire ; visage livré avec le jeu, un symbole à défaut', async () => {
    const mission = { titre: 'Le feu', introduction: 'Aide-moi !', etapes: [{ consigne: 'Trouve la clé' }, { consigne: 'Monte' }] };
    const ouvrir = (point) => ouvrirMission(point, mission, { faites: [{ type: 'objet' }, null], surAccepter() {}, surFermer() {} }).panneau.racine;
    const racine = ouvrir(pnj);
    assert.equal(racine.querySelector('.wt-panneau__titre').textContent, 'Nouvelle mission : Le feu');
    assert.equal(racine.querySelector('.wt-parole__bulle').textContent, 'Ada, gardienne du phare : Aide-moi !');
    assert.equal(racine.querySelector('.wt-mission__cadre').textContent, 'Ta mission en 2 étapesTrouve la clé · déjà trouvéMonte');
    assert.equal(racine.tous.filter((n) => n.classes.includes('wt-mission__etat')).length, 2);
    const visage = racine.querySelector('.wt-parole__visage');
    assert.equal(visage.querySelectorAll('img').length, 0, 'le symbole en attendant');
    await arrive('images/portraits/ancien.webp', [288, 288]);
    assert.equal(visage.querySelector('img').getAttribute('src'), 'images/portraits/ancien.webp');
    fermerPanneau();
    const sans = ouvrir({ type: 'pnj', donnees: { nom: 'Ada', metier: '' } }).querySelector('.wt-parole__visage');
    assert.equal(sans.querySelectorAll('img').length + sans.querySelectorAll('svg').length, 1);
    fermerPanneau();
    assert.equal(app.querySelectorAll('dialog').length, 0);
});
