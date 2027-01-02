/*
 * Fenêtres du jeu (#710) : elles étaient noires, à coins carrés et presque sans bordure, faute de fond dans styles.css (celui du
 * navigateur prenait la place). Toutes passent par ouvrirPanneau(), un volet à trait doré, et se ferment par la croix seule.
 */
import { SCENES, parcours } from './aide-parcours.js';
import { lireVoyage } from '../src/logique/voyage.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { app } from './faux-dom-images.js';

const { ouvrirPanneau, fermerPanneau } = await import('../src/ecrans/panneau.js');
const { ouvrirMenu } = await import('../src/ecrans/menu.js');
const { ouvrirMessage, ouvrirMission } = await import('../src/ecrans/missions.js');
const { ouvrirDialogue, ouvrirFerry, ouvrirFiche, ouvrirSortie } = await import('../src/ecrans/interactions.js');
const { MOTS_FERRY } = await import('../src/logique/ferry.js');
const { MOTS_ALLER_RETOUR } = await import('../src/logique/aller-retour.js');
const { OPTIONS_PAR_DEFAUT } = await import('../src/logique/carnet.js');

const lire = (chemin) => readFileSync(new URL(`../src/${chemin}`, import.meta.url), 'utf8');
const css = lire('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
/** Règles dont un sélecteur désigne la fenêtre elle-même : [sélecteur, déclarations]. */
const regles = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(([, s, d]) => [s.trim(), d])
    .filter(([s]) => s.split(',').some((x) => /\.wt-panneau(--[\w-]+)?(\[open\]|:not\([^)]*\))?$/.test(x.trim())));

test('aucune fenêtre sans fond ni bordure : seules la séquence du photographe et la mission réussie, plein écran, les retirent', () => {
    const commune = regles.find(([s]) => s === '.wt-panneau')[1];
    assert.match(commune, /background: var\(--nv-fond\)/);
    assert.match(commune, /border: var\(--wt-bordure\) solid var\(--nv-or\)/);
    assert.match(commune, /border-radius: var\(--nv-rayon-grand\)/);
    const nues = regles.filter(([, d]) => /(background|border)(-color)?: *(none|0|transparent)/.test(d)).map(([s]) => s);
    assert.deepEqual(nues, ['.wt-panneau--reussite.wt-panneau--grand', '.wt-panneau--sequence']);
});

test('toutes les fenêtres passent par ouvrirPanneau(), sauf le mini-jeu (#850, tout l’écran) ; en grand : carte, mission réussie, photo, tutoriel et séquence seulement', () => {
    const fichiers = readdirSync(new URL('../src/ecrans/', import.meta.url)).map((f) => [f, lire(`ecrans/${f}`)]);
    const contenant = (texte) => fichiers.filter(([, code]) => code.includes(texte)).map(([f]) => f).sort();
    assert.deepEqual(contenant("el('dialog'"), ['mini-jeu.js', 'panneau.js']);
    assert.deepEqual(contenant('wt-panneau--grand wt-'), ['carte.js', 'missions.js', 'photo.js', 'sequence.js', 'tutoriel.js']);
});

test('volet : du bas debout, de la droite couché, sans glisser avec les mouvements réduits', () => {
    assert.match(css, /@keyframes wt-volet-bas \{ from \{ translate: 0 100%; \} \}/);
    assert.match(css, /@media \(orientation: landscape\) \{\s*\.wt-panneau:not\(\.wt-panneau--grand\) \{[^}]*margin: 0 0 0 auto;[^}]*animation-name: wt-volet-droite/);
    assert.match(css, /#app:has\(> \.wt-jeu--reduit\) > \.wt-panneau, #app:has\(> \.wt-jeu--reduit\) \.wt-panneau__corps--suite \{ animation: none; \}/);
    assert.match(css, /prefers-reduced-motion: reduce\) \{ #app > \.wt-panneau, #app \.wt-panneau__corps--suite \{ animation: none; \} \}/);
});

test('une seule façon de fermer à l’écran : la croix ; les vraies actions restent', () => {
    const boutons = () => app.tous.filter((n) => n.nom === 'button').map((n) => n.getAttribute('aria-label') ?? n.textContent);
    const pnj = { type: 'pnj', donnees: { nom: 'Ada', metier: '', replique: 'Bonjour.', dialogue: [{ choix: 'Salut', reponse: 'À bientôt.' }] } };
    const objet = { type: 'objet', donnees: { nom: 'Une clé', texte: 'Vieille clé.', forme: 'cle' } };
    const quai = { type: 'ferry', libelle: 'Le passeur' };
    const ferry = { passeur: 'Le passeur', duree: 30, mots: MOTS_FERRY };
    const nacelle = { ...ferry, mots: MOTS_ALLER_RETOUR, allerRetour: true, bout: 'la colline' }; // #866
    const mission = { titre: 'M', introduction: 'I', etapes: [{ consigne: 'C' }] };
    const f = { surFermer() {} };
    const cas = [
        [() => ouvrirMessage('Titre', 'Texte', f), []],
        [() => ouvrirDialogue(pnj, f), ['Salut']],
        [() => ouvrirFiche(objet, f), ['Mettre dans le carnet']],
        [() => ouvrirSortie(quai, { titre: 'Ailleurs' }, f), ['Partir']],
        [() => ouvrirFerry(quai, { ferry, vers: { nom: 'En face' }, ...f }), ['Monter à bord']],
        [() => ouvrirFerry(quai, { ferry, ferme: { nom: 'Quartier', mission }, ...f }), []],
        [() => ouvrirFerry(quai, { ferry: nacelle, vers: { nom: 'Ici' }, ...f }), ['Monter']],
        [() => ouvrirFerry(quai, { ferry: nacelle, vers: { nom: 'Ici' }, verrou: mission, ...f }), []],
        [() => ouvrirMission(pnj, mission, f), ['Accepter la mission']],
        [() => ouvrirMission(pnj, mission, { ...f, bloque: 'Une autre mission est en cours.' }), []],
        [() => ouvrirMenu(OPTIONS_PAR_DEFAUT, { ...f, surChanger() {} }), []],
    ];
    for (const [ouvrir, attendus] of cas) {
        ouvrir();
        assert.deepEqual(boutons(), ['Fermer', ...attendus]);
        fermerPanneau();
    }
});

test('sans autre commande, la croix prend le focus', () => {
    ouvrirPanneau({ titre: 'Message' });
    assert.equal(document.activeElement.getAttribute('aria-label'), 'Fermer');
    fermerPanneau();
});

test('« Le savais-tu ? » sous un dialogue (#828) : facultatif, là dès l’ouverture et après la réponse, hors de la bouche du personnage', () => {
    const lu = (plus) => lireVoyage({ destinations: [{ scene: 'marche', titre: 'M', pnj: [{ emplacement: 'marche/etal-poissons', nom: 'Ada', apparence: 'marchande', replique: 'Bonjour !', choix: ['Salut', 'Non'], reponses: ['Oui.', 'Ah.'], ...plus }], objets: [] }] }, SCENES)[0].points.find((p) => p.type === 'pnj');
    ouvrirDialogue(lu({}), { surFermer() {} });
    assert.doesNotMatch(app.textContent, /savais-tu/);
    fermerPanneau();
    ouvrirDialogue(lu({ saviez: 'Un fait daté : 1881 !' }), { surFermer() {} });
    assert.ok(app.textContent.includes('Bonjour\u00a0!'), 'jamais de « ! » seul à la ligne');
    const encart = () => app.tous.find((n) => n.getAttribute('class') === 'wt-etape__savais');
    assert.equal(encart().textContent, 'Le savais-tu ?Un fait daté\u00a0: 1881\u00a0!');
    const salut = app.tous.find((n) => n.nom === 'button' && n.textContent === 'Salut');
    (salut.ecoutes.click ?? salut.onclick)();
    assert.ok(encart());
    fermerPanneau();
});

test('Louise (#828) : elle dit que son marché est en plein air ; la date de la halle est sous le dialogue, jamais dite par elle', () => {
    const louise = parcours.flatMap(({ d }) => d.points).find((p) => p.donnees?.nom === 'Louise').donnees;
    assert.match(louise.replique.split('!')[0], /plein air/);
    assert.doesNotMatch(JSON.stringify([louise.replique, louise.dialogue]), /188\d/);
    assert.match(louise.saviez, /plein air.*1881/);
});
