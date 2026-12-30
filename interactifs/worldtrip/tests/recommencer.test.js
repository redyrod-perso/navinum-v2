/*
 * « Recommencer cette ville » (#696) : seule la ville ouverte est effacée, jamais à moitié ; confirmation dont « Annuler » a le focus.
 */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { app } from './faux-dom-images.js';

const navinum = { joueur: null, memoire: null, attente: null, appels: [], pannes: {} };
const appel = (nom, faire) => async (...args) => {
    navinum.appels.push(nom);
    if (navinum.pannes[nom]) throw navinum.pannes[nom];
    return faire(...args);
};
Object.assign(window, { NavinumAPI: class {
    constructor() {
        this.poste = { actif: false };
        this.auth = { joueur: () => navinum.joueur };
        this.memoire = {
            lire: appel('lire', () => navinum.memoire),
            ecrire: appel('ecrire', (etat) => { navinum.memoire = navinum.joueur ? structuredClone(etat) : navinum.memoire; return navinum.joueur ? etat : null; }),
            mettreEnAttente: (etat) => { navinum.attente = structuredClone(etat); return true; },
        };
    }
} });
const { etatLocal } = await import('../src/etat.js');
const { remplacerVoyage } = await import('../src/joueur.js');
const { OPTIONS_PAR_DEFAUT, estRecente, lireMemoire, memoireAEcrire, memoireSansLaVille, villeCommencee, villeNeuve } = await import('../src/logique/carnet.js');
const { ouvrirMenu } = await import('../src/ecrans/menu.js');
const { ouvrirRecommencer } = await import('../src/ecrans/recommencer.js');
const { fermerPanneau, panneauOuvert } = await import('../src/ecrans/panneau.js');

const T0 = 1_800_000_000_000;
const ville = (id) => [{ rang: 0, scene: { id, lieux: [{ id: 'port' }] }, points: [{ type: 'objet', id: 'baril' }], missions: [{ id: `m-${id}`, etapes: [{}, {}] }, { id: `n-${id}`, etapes: [{}] }] }];
const [ici, ailleurs] = [ville('ici'), ville('ailleurs')];
const jouee = (voyage) => {
    const id = voyage[0].scene.id;
    return {
        voyage, destination: 0, dernierNiveau: 'long', options: { ...OPTIONS_PAR_DEFAUT, couleur: 5, sons: false },
        carnet: { lieux: [`0/${id}`], objets: [`0/${id}/baril`], decouverts: ['0/port'], nouveaux: ['0/port'] },
        missions: { reussies: [{ id: `m-${id}`, i: 0, e: ['Oui.'], x: 50 }], enCours: { id: `n-${id}`, etape: 0, essais: [], indices: [], e: [], n: 0 } },
    };
};
const avant = memoireAEcrire({ ...jouee(ici), autresVilles: memoireAEcrire(jouee(ailleurs), T0).villes }, T0);
const jeu = () => ({ ...lireMemoire(avant, ici), voyage: ici });

beforeEach(() => {
    Object.assign(navinum, { joueur: { id: 'lea' }, memoire: structuredClone(avant), attente: null, appels: [], pannes: {} });
    etatLocal.config = {};
    fermerPanneau();
});

test('seule la ville ouverte est effacée, tous niveaux compris ; autres villes et réglages intacts, rechargement compris', () => {
    const apres = memoireSansLaVille(jeu());
    assert.deepEqual(Object.keys(apres.villes), ['ailleurs']);
    assert.deepEqual(apres.villes.ailleurs, avant.villes.ailleurs);
    assert.deepEqual(apres.options, avant.options);
    const relu = lireMemoire(JSON.parse(JSON.stringify(apres)), ici);
    assert.deepEqual(relu, villeNeuve(jeu()), 'page rechargée : la même chose que dans le jeu');
    assert.deepEqual([relu.missions, relu.dernierNiveau, relu.carnet.objets], [{ reussies: [], enCours: null }, null, []]);
    assert.equal(estRecente(apres, ici, T0), false, 'première visite, pas une reprise');
    assert.deepEqual(lireMemoire(apres, ailleurs).missions, lireMemoire(avant, ailleurs).missions);
});

test('mission en cours : la partie est quittée avant l’effacement, une fois Navinum joint', async () => {
    const quitter = appel('quitter', () => {});
    await remplacerVoyage(memoireSansLaVille(jeu()), { garde: true, quitter });
    assert.deepEqual(navinum.appels, ['lire', 'quitter', 'ecrire']);
    assert.deepEqual(Object.keys(navinum.memoire.villes), ['ailleurs']);
});

test('échec : rejeté, et la ville reste entière en mémoire', async () => {
    const quitter = appel('quitter', () => {});
    navinum.pannes.lire = Object.assign(new Error('coupé'), { code: 'RESEAU' });
    await assert.rejects(remplacerVoyage(memoireSansLaVille(jeu()), { garde: true, quitter }), { code: 'RESEAU' });
    assert.deepEqual(navinum.appels, ['lire'], 'réseau coupé : la mission n’est pas quittée');
    navinum.pannes = { ecrire: Object.assign(new Error('refusé'), { code: 'SERVEUR' }) };
    await assert.rejects(remplacerVoyage(memoireSansLaVille(jeu()), { garde: true, quitter }), { code: 'SERVEUR' });
    navinum.pannes = {};
    assert.deepEqual(navinum.memoire, avant);
    navinum.joueur = null; // session perdue pendant l'attente : ecrire() rend null
    await assert.rejects(remplacerVoyage(memoireSansLaVille(jeu()), { garde: true, quitter }), /Vérifie ta connexion/);
});

test('sans joueur : le voyage en attente dans l’onglet est remplacé ; joueur dont la mémoire n’a pas été lue : refusé', async () => {
    navinum.joueur = null;
    navinum.attente = avant;
    const sansPartie = { garde: false, quitter: assert.fail };
    await remplacerVoyage(memoireSansLaVille(jeu()), sansPartie);
    assert.deepEqual([Object.keys(navinum.attente.villes), navinum.appels], [['ailleurs'], []]);
    navinum.joueur = { id: 'lea' };
    await assert.rejects(remplacerVoyage(memoireSansLaVille(jeu()), sansPartie), /Recharge la page/);
});

const bouton = (texte) => app.tous.find((n) => n.nom === 'button' && n.textContent === texte);
const clic = (texte) => (bouton(texte).ecoutes.click ?? bouton(texte).onclick)();
const ouvrir = (plus) => {
    const fermetures = [];
    ouvrirRecommencer({ nom: 'Marseille', mission: 'Le savon', joueur: true, effacer: assert.fail, dire: (e) => e.message, surFermer: (fait) => fermetures.push(fait), ...plus });
    return fermetures;
};

test('confirmation : nomme la ville et la mission, dit ce qui part et ce qui reste ; « Annuler » a le focus et n’efface rien', () => {
    const fermetures = ouvrir();
    assert.match(app.textContent, /Recommencer Marseille \?.*missions.*objets.*monuments.*« Le savon » s’arrête.*XP.*médailles.*autres voyages.*réglages.*pseudo/s);
    assert.equal(document.activeElement, bouton('Annuler'));
    clic('Annuler');
    assert.deepEqual([fermetures, panneauOuvert()], [[false], false]);
    ouvrir({ mission: null, joueur: false });
    assert.doesNotMatch(app.textContent, /s’arrête|XP/);
});

test('confirmation : un seul envoi, fermeture impossible pendant ce temps ; un échec se lit et se réessaie', async () => {
    let [envois, finir] = [0, null];
    const effacer = () => { envois += 1; return new Promise((oui, non) => { finir = { oui, non }; }); };
    const fermetures = ouvrir({ effacer });
    const attendre = () => new Promise((r) => { setImmediate(r); });
    clic('Effacer et recommencer');
    clic('Effacer et recommencer');
    clic('Annuler');
    let retenu = false;
    app.querySelector('dialog').ecoutes.cancel({ preventDefault: () => { retenu = true; } });
    assert.deepEqual([envois, fermetures, retenu], [1, [], true]);
    finir.non(new Error('Réseau coupé.'));
    await attendre();
    assert.match(app.textContent, /Réseau coupé\./);
    assert.equal(panneauOuvert(), true);
    clic('Effacer et recommencer');
    finir.oui();
    await attendre();
    assert.deepEqual([envois, fermetures], [2, [true]]);
});

test('menu : bouton seulement si le jeu le propose ; absent à plusieurs et sur un appareil partagé', () => {
    const menu = (recommencer) => ouvrirMenu(OPTIONS_PAR_DEFAUT, { surChanger() {}, surFermer() {}, recommencer, retour: 'ville' });
    menu(null);
    assert.equal(bouton('Recommencer cette ville'), undefined);
    let ouvert = 0;
    menu({ texte: 'Recommencer cette ville', ouvrir: () => { ouvert += 1; } });
    assert.equal(document.activeElement, bouton('Recommencer cette ville'), 'focus rendu au retour de la confirmation');
    clic('Recommencer cette ville');
    assert.deepEqual([ouvert, panneauOuvert()], [1, false]);
    assert.match(readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'), /function villeARecommencer\(\) \{\n\s+if \(enGroupe\(\) \|\| appareilPartage\(\)/);
});

test('main.js (#698) : ville effacée, rien n’est réécrit avant que le jeu soit reparti de zéro', () => {
    const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
    const corps = (nom) => main.match(new RegExp(`function ${nom}\\(\\w*\\) \\{\\n([\\s\\S]*?)\\n\\}`))[1];
    const [avantEchec, echec] = corps('effacerLaVille').split('} catch (e) {');
    assert.doesNotMatch(avantEchec, /remise = false/);
    assert.match(echec, /remise = false;[\s\S]*throw e;/);
    assert.doesNotMatch(echec.split('throw e;')[1], /remise = false/, 'réussi : sauver() attend encore');
    assert.match(corps('remettreANeuf'), /villeNeuve\(jeu\), \{\s+remise: false/);
    assert.match(corps('remettreANeuf'), /conseilVehicule = suiviVehicule\(\);\s+jeu\.signal = suiviSignal\(\);/, 'véhicule et objet proposés de nouveau (#811)');
    assert.match(corps('villeRecommencee'), /remettreANeuf\(\);/);
    // « Nouvelle partie » à l'entrée efface vraiment : objets et missions compris, pas seulement la position
    assert.match(corps('recommencerSeul'), /demanderARecommencer[\s\S]*remettreANeuf\(\);[\s\S]*entrerAuNiveau\(\);/);
    assert.match(corps('demanderARecommencer'), /effacer: effacerLaVille/);
});

test('à l’entrée, « Continuer » et « Nouvelle partie » dès qu’il reste quelque chose de la ville, et plus rien après l’effacement', () => {
    assert.equal(villeCommencee(jeu()), true);
    assert.equal(villeCommencee(villeNeuve(jeu())), false);
    const neuve = { ...villeNeuve(jeu()) };
    assert.equal(villeCommencee({ ...neuve, carnet: { ...neuve.carnet, objets: ['0/ici/baril'] } }), true, 'un objet suffit, même sans position');
    assert.equal(villeCommencee({ ...neuve, position: { x: 0, z: 0 } }), true);
});
