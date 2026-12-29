/*
 * « Nouvelle partie » : seul ou à plusieurs (#786). Rien n'est perdu tant que le joueur n'est pas entré dans une autre partie ; la partie en
 * réserve elle-même est testée dans la librairie (tests/ouvertes.test.cjs). L'essai à deux se fait au navigateur.
 */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { app } from './faux-dom-images.js';

const { ouvrirNouvellePartie } = await import('../src/ecrans/nouvelle-partie.js');
const { fermerPanneau, panneauOuvert } = await import('../src/ecrans/panneau.js');
const lire = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const [main, groupe] = [lire('main.js'), lire('groupe.js')];
/** Corps de la fonction `nom` ; `cadre` : exécuté avec ces seules variables. */
const executer = (source, nom, cadre, ...args) => {
    const [, params, corps] = source.match(new RegExp(`\\nfunction ${nom}\\((.*?)\\) \\{\\n([\\s\\S]*?)\\n\\}\\n`));
    return new Function(...Object.keys(cadre), ...params.split(',').filter(Boolean), corps)(...Object.values(cadre), ...args);
};
const bouton = (texte) => app.tous.find((n) => n.nom === 'button' && n.textContent.startsWith(texte));
const clic = (texte) => (bouton(texte).ecoutes.click ?? bouton(texte).onclick)();

beforeEach(() => fermerPanneau());

const ouvrir = (mission = null) => {
    const appels = [];
    const noter = (nom) => () => appels.push([nom, panneauOuvert()]);
    ouvrirNouvellePartie({ mission, seul: noter('seul'), plusieurs: noter('plusieurs') });
    return appels;
};

test('trois choix : chacun agit une fois le panneau fermé ; « Annuler » et la croix ne font rien', () => {
    let appels = ouvrir();
    clic('Jouer seul');
    assert.deepEqual(appels, [['seul', false]]);
    appels = ouvrir();
    clic('Jouer à plusieurs');
    assert.deepEqual(appels, [['plusieurs', false]]);
    appels = ouvrir();
    clic('Annuler');
    assert.deepEqual([appels, panneauOuvert()], [[], false]);
    appels = ouvrir();
    const croix = app.querySelector('.wt-panneau__croix');
    (croix.ecoutes.click ?? croix.onclick)();
    assert.deepEqual([appels, panneauOuvert()], [[], false]);
});

test('mission en cours : son titre et ce qu’elle devient, avant de choisir ; sinon rien', () => {
    ouvrir('Le savon');
    assert.match(bouton('Jouer à plusieurs').textContent, /Rien n’est effacé.*«\u00a0Le savon\u00a0» s’arrête.*au début/);
    assert.doesNotMatch(bouton('Jouer seul').textContent, /savon/);
    ouvrir();
    assert.doesNotMatch(app.textContent, /mission en cours/);
});

test('non connecté, borne ou appareil partagé : pas de choix, comme avant', () => {
    const regle = main.match(/const plusieursPossible = \(\) => (.*);/)[1];
    const possible = (garde, modeBorne, partage) => new Function('jeu', 'etatLocal', 'appareilPartage', `return ${regle}`)({ garde }, { config: { modeBorne } }, () => partage);
    assert.deepEqual([possible(true, false, false), possible(false, false, false), possible(true, true, false), possible(true, false, true)], [true, false, false, false]);
    const essai = (oui) => {
        const appels = [];
        executer(main, 'nouvellePartie', {
            jeu: { choix: {} }, plusieursPossible: () => oui, titreEnCours: () => 'Le savon', entrerEnSalle: () => appels.push('salle'),
            recommencerSeul: () => appels.push('seul'), ouvrirNouvellePartie: ({ mission, plusieurs }) => { appels.push(mission); plusieurs(); },
        });
        return appels;
    };
    assert.deepEqual([essai(false), essai(true)], [['seul'], ['Le savon', 'salle']]);
});

test('« Jouer seul » des écrans communs : la mission continue si sa partie est là ; entré ailleurs entre-temps, elle est à reprendre', () => {
    const corps = main.match(/\n {4}seul: \(\) => \{\n([\s\S]*?)\n {4}\},\n/)[1];
    const essai = (enCours, partieLa) => {
        const appels = [];
        new Function('jeu', 'partieEnCours', 'interrompreMission', 'sauver', 'chargerDestination', corps)(
            { missions: { enCours } }, () => partieLa, () => appels.push('interrompue'), () => appels.push('sauver'), () => appels.push('charger'));
        return appels;
    };
    assert.deepEqual(essai({ id: 'savon' }, true), ['charger']);
    assert.deepEqual(essai({ id: 'savon' }, false), ['interrompue', 'sauver', 'charger']);
    assert.deepEqual(essai(null, false), ['charger']);
});

test('depuis le jeu : la mission est mise en réserve, le lien d’arrivée ne compte plus, « Jouer seul » y revient', () => {
    const afficher = groupe.match(/export function afficherEntree\([\s\S]*?\n\}\n/)[0];
    assert.match(afficher, /seulChoisi: \(\) => \{\s+retirerEntree\(\);\s+mettreEnReserve\(false\);\s+seul\(\);/);
    assert.match(afficher, /if \(depuisLeJeu\) \{\s+mettreEnReserve\(true\);\s+groupe\.entree\.retour\(\);/);
    assert.match(afficher, /if \(!depuisLeJeu\) groupe\.entree\.demarrer\(\)/);
});

test('décor préparé derrière l’écran : arrêté et libéré, prêt ou pas encore ; la ville suivante attend', async () => {
    const quitter = (monde) => {
        const appels = [];
        const choix = { quitte: false, quitter: () => appels.push('quitter'), fini: Promise.resolve('fini'), monde: monde ? { arreter: () => appels.push('arreter'), liberer: () => appels.push('liberer') } : null };
        const jeu = { choix, arret: null };
        executer(main, 'quitterLeChargement', { jeu, api: { boutons: { image: async () => {} } } });
        return { appels, choix, jeu };
    };
    const pret = quitter(true);
    await pret.jeu.arret;
    assert.deepEqual([pret.appels, pret.choix.quitte, pret.jeu.choix], [['quitter', 'arreter', 'liberer'], true, null]);
    const enRoute = quitter(false);
    assert.deepEqual([enRoute.appels, await enRoute.jeu.arret], [['quitter'], 'fini']);
    assert.match(main, /if \(choix\.quitte\) \{\s+monde\.arreter\(\);\s+monde\.liberer\(\);\s+return;/);
    assert.match(main, /presse: \(\) => choix\.entre \|\| choix\.quitte/);
    assert.match(lire('scene/monde.js'), /await choisi\.catch\(\(e\) => \{\s+engine\.dispose\(\);/);
});
