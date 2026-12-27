/*
 * Tutoriel (#581, src/logique/tutoriel.js) : quels écrans, dans quel ordre, pour qui (appareil, seul ou à plusieurs,
 * messages vocaux, déjà vus) ; configuration relue ; « Commandes au clavier » / « au doigt » ; touches ; textes par défaut.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { DejaVu } from '../../../assets/lib/navinum-api/src/modules/dejaVu/DejaVu.js';
import { OPTIONS_PAR_DEFAUT, TAILLE_MEMOIRE, clesDuVoyage, memoireAEcrire } from '../src/logique/carnet.js';
import { missionsDuVoyage, tailleJson } from '../src/logique/missions.js';
import { APPARENCES } from '../src/logique/voyage.js';
import {
    BORNES_TUTORIEL, CLES, MOMENTS, clesDesEcrans, ecransDuTutoriel, gesteClavier, lireAccueilTutoriel, lireTutoriel, rangAutreAppareil,
} from '../src/logique/tutoriel.js';
import { lireVoyage } from '../src/logique/voyage.js';

const dossier = new URL('../src/scenes/', import.meta.url);
const SCENES = Object.fromEntries(readdirSync(dossier, { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => [d.name, JSON.parse(readFileSync(new URL(`${d.name}/plan.json`, dossier)))]));
const { configSchema } = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url)));
const PAR_DEFAUT = configSchema.properties.tutoriel.default;
const accueil = { modele: 'portrait', appareil: 'tous', titre: 'Ta mission', texte: '<p>Salut</p>', image: '/medias/ada.webp', zooms: [], personnage: { nom: 'Ada', metier: '' }, cle: CLES.lieu('port') };
const titres = (ecrans) => ecrans.map((e) => `${e.titre} (${e.appareil})`);
const ecran = (valeurs) => ({ titre: 'T', modele: 'illustration', texte: '<p>x</p>', ...valeurs });

test('écrans par défaut : « Ta mission » d’abord, puis les commandes de l’appareil ; « À plusieurs » seulement à plusieurs', () => {
    const messages = [];
    const tutoriel = lireTutoriel(PAR_DEFAUT, (m) => messages.push(m));
    assert.deepEqual(messages, []);
    assert.deepEqual(titres(ecransDuTutoriel(tutoriel, { accueil, appareil: 'toucher' })),
        ['Ta mission (tous)', 'Se déplacer (toucher)', 'Parler, carte et carnet (toucher)']);
    assert.deepEqual(titres(ecransDuTutoriel(tutoriel, { accueil, appareil: 'clavier', aPlusieurs: true })),
        ['Ta mission (tous)', 'Se déplacer (clavier)', 'Parler, carte et carnet (clavier)', 'À plusieurs (tous)']);
    assert.deepEqual(titres(ecransDuTutoriel(tutoriel, { appareil: 'clavier' })), ['Se déplacer (clavier)', 'Parler, carte et carnet (clavier)']);
});

test('déjà vu : les commandes une fois pour tout le jeu, « Ta mission » à chaque nouvelle scène, « À plusieurs » à la première partie', () => {
    const t = lireTutoriel(PAR_DEFAUT);
    const montrer = (options) => ecransDuTutoriel(t, { accueil, appareil: 'clavier', ...options });
    const premiers = clesDesEcrans(montrer({}));
    assert.deepEqual(premiers, ['tuto:lieu:port', 'tuto:commandes']);
    assert.deepEqual(montrer({ vus: premiers }), []); // même destination, de nouveau
    assert.deepEqual(montrer({ vus: premiers, appareil: 'toucher' }), []); // autre appareil : les commandes sont déjà vues
    const autre = { ...accueil, cle: CLES.lieu('gare') };
    assert.deepEqual(montrer({ vus: premiers, accueil: autre }), [autre]); // destination suivante : son accueil seul
    assert.deepEqual(titres(montrer({ vus: premiers, aPlusieurs: true })), ['À plusieurs (tous)']);
    assert.deepEqual(clesDesEcrans(montrer({ aPlusieurs: true })), ['tuto:lieu:port', 'tuto:commandes', 'tuto:plusieurs']);
});

test('carnet plein : il reste la place des écrans vus dans la mémoire du joueur', () => {
    // Trois grandes villes, tout visité, toutes les missions réussies avec de longues explications
    const scene = Object.keys(SCENES).reduce((a, b) => (SCENES[a].emplacements.length > SCENES[b].emplacements.length ? a : b));
    const pour = (type) => SCENES[scene].emplacements.filter((e) => e.pour.includes(type)).map((e) => `${scene}/${e.id}`);
    const mission = (n, k) => ({
        id: `mission-${n}-${k}`, pnj: pour('pnj')[0], titre: 'M', introduction: 'I',
        etapes: [{ type: 'quiz', consigne: 'C', texte: 'Q', choix: [{ texte: 'a' }, { texte: 'b' }] }],
    });
    const voyage = lireVoyage({
        destinations: [0, 1, 2].map((n) => ({
            scene, pnj: [{ emplacement: pour('pnj')[0], nom: 'P' }],
            objets: pour('objet').filter((e) => e !== pour('pnj')[0]).slice(0, 8).map((emplacement) => ({ emplacement, nom: 'O', forme: 'panier' })),
            missions: [0, 1, 2].map((k) => mission(n, k)),
        })),
    }, SCENES, { parDefaut: 'marche' });
    const missions = missionsDuVoyage(voyage);
    assert.equal(missions.length, 9);
    const cles = [...Object.keys(SCENES).map(CLES.lieu), CLES.commandes, CLES.plusieurs, ...Object.keys(MOMENTS).map(CLES.bulle)];
    // Des explications de toutes longueurs : la mémoire est remplie jusqu'à sa limite
    for (let longueur = 0; longueur <= 480; longueur += 30) {
        const etat = memoireAEcrire({
            carnet: clesDuVoyage(voyage), destination: 2, options: OPTIONS_PAR_DEFAUT, voyage, dernierNiveau: 'explorateur',
            missions: { reussies: missions.map((m) => ({ id: m.id, i: 3, e: ['é'.repeat(longueur)], x: 100 })), enCours: null },
        });
        assert.ok(tailleJson(etat) <= TAILLE_MEMOIRE, `${tailleJson(etat)} octets`);
        // Ce que la librairie écrit : aucune clé oubliée
        const dejaVu = new DejaVu({});
        cles.forEach((cle) => dejaVu.page(null).attente.add(cle));
        assert.deepEqual(dejaVu.joindre(null, etat).cles, cles, `explications de ${longueur} lettres`);
    }
});

test('portraits et captures livrés avec le jeu : une image par apparence, et celles des écrans par défaut', () => {
    const livree = (image) => existsSync(new URL(`../public/${image}`, import.meta.url));
    for (const apparence of Object.keys(APPARENCES)) assert.ok(livree(`images/portraits/${apparence}.webp`), apparence);
    for (const e of PAR_DEFAUT.ecrans) assert.ok(livree(e.image), `${e.titre} : ${e.image}`);
    for (const e of PAR_DEFAUT.ecrans.filter((x) => x.modele === 'zoom')) assert.equal(e.reperes.length, 4);
});

test('tutoriel coupé par le musée : aucun écran, pas même celui de la destination ; réglage absent : l’accueil seul', () => {
    assert.deepEqual(ecransDuTutoriel(lireTutoriel({ ...PAR_DEFAUT, actif: false }), { accueil, appareil: 'clavier' }), []);
    for (const absent of [undefined, null, [], 'x']) {
        assert.deepEqual(ecransDuTutoriel(lireTutoriel(absent), { accueil, appareil: 'clavier' }), [accueil]);
    }
});

test('ligne sur les messages vocaux : seulement à plusieurs, quand ils sont permis', () => {
    const t = lireTutoriel({ ecrans: [ecran({ texteVoix: '<p>Micro</p>' })] });
    const voix = (options) => ecransDuTutoriel(t, { appareil: 'clavier', ...options })[0].texteVoix;
    assert.equal(voix({ aPlusieurs: true, voix: true }), '<p>Micro</p>');
    assert.equal(voix({ aPlusieurs: true, voix: false }), '');
    assert.equal(voix({ voix: true }), '');
});

test('écran « portrait » parmi les commandes : dit par le personnage qui accueille, son image à défaut d’une autre', () => {
    const t = lireTutoriel({ ecrans: [ecran({ modele: 'portrait' }), ecran({ modele: 'portrait', image: 'images/x.webp' })] });
    const [a, b] = ecransDuTutoriel(t, { accueil, appareil: 'clavier' }).slice(1);
    assert.deepEqual([a.image, a.personnage.nom, b.image], ['/medias/ada.webp', 'Ada', 'images/x.webp']);
    assert.deepEqual(ecransDuTutoriel(t, { appareil: 'clavier' }).map((e) => [e.image, e.personnage]), [[null, null], ['images/x.webp', null]]);
});

test('configuration abîmée : écran ignoré et signalé, valeurs hors bornes écartées', () => {
    const messages = [];
    const { ecrans } = lireTutoriel({
        ecrans: [null, ecran({ modele: 'film' }), ecran({ appareil: 'montre' }), ecran({ titre: ' ' }), ecran({ texte: '<p>&nbsp;</p><p></p>' }),
            ecran({ modele: 'zoom', image: 'javascript:alert(1)', reperes: [{ x: 10, y: 87 }, { x: 101, y: 5 }, { x: '3', y: 4 }, null, { x: 0, y: 100 }] })],
    }, (m) => messages.push(m));
    assert.equal(messages.length, 5);
    assert.equal(ecrans.length, 1);
    assert.equal(ecrans[0].image, null);
    assert.deepEqual(ecrans[0].reperes, [{ x: 10, y: 87 }]); // 4 lus au plus
    assert.equal(lireTutoriel({ ecrans: Array(20).fill(ecran()) }).ecrans.length, BORNES_TUTORIEL.ecrans);
});

test('« Ta mission » : personnage choisi, sinon le premier, tous niveaux confondus ; sans texte, pas d’écran', () => {
    const personnages = [{ emplacement: 'a', nom: 'Ada', metier: 'guide' }, { emplacement: 'b', nom: 'Bob', metier: '' }];
    const lire = (valeur, reste) => lireAccueilTutoriel(valeur, { personnages, titre: 'La ville', ...reste });
    assert.deepEqual(lire({ texte: '<p>Oui</p>', personnage: 'b' }).personnage, { nom: 'Bob', metier: '' });
    assert.equal(lire({ texte: '<p>Oui</p>', personnage: 'zzz' }).personnage.nom, 'Ada');
    assert.equal(lire({ texte: '<p>Oui</p>' }, { personnages: [] }).personnage, null);
    assert.equal(lire({ texte: '<p>Oui</p>' }).titre, 'La ville');
    // Portrait : celui du musée, sinon celui de l'apparence du personnage ; jamais celui d'un autre
    const marin = { personnages: [{ emplacement: 'a', nom: 'Ada', metier: '', apparence: 'passeur' }], scene: 'port' };
    assert.equal(lire({ texte: '<p>Oui</p>' }, marin).image, 'images/portraits/passeur.webp');
    assert.equal(lire({ texte: '<p>Oui</p>', portrait: '/medias/x.webp' }, marin).image, '/medias/x.webp');
    assert.equal(lire({ texte: '<p>Oui</p>' }, { personnages: [] }).image, null);
    assert.equal(lire({ texte: '<p>Oui</p>' }, marin).cle, 'tuto:lieu:port');
    assert.deepEqual(lire({ texte: '<p>Oui</p>', zooms: [{ element: 'radar', legende: 'x' }, { element: 'xp', legende: 'XP' }] }).zooms, [{ element: 'xp', legende: 'XP' }]);
    for (const vide of [undefined, null, {}, { texte: '<p></p>' }, { texte: 7 }]) assert.equal(lire(vide), null);
    // Le personnage du niveau Explorateur accueille aussi le joueur de Découverte : le niveau n'est pas encore choisi
    const pnj = (emplacement, nom, niveaux) => ({ emplacement: `marseille/${emplacement}`, nom, niveaux });
    const [d] = lireVoyage({
        destinations: [{
            scene: 'marseille', titre: 'Marseille', accueilTutoriel: { texte: '<p>Bonjour</p>', personnage: 'marseille/bas-canebiere' },
            pnj: [pnj('devant-facades', 'Honoré', []), pnj('bas-canebiere', 'Baptistin', ['explorateur'])],
        }],
    }, SCENES, { parDefaut: 'marche', niveau: 'decouverte' });
    assert.equal(d.accueilTutoriel.personnage.nom, 'Baptistin');
    assert.ok(!d.points.some((p) => p.donnees?.nom === 'Baptistin'));
});

test('voyage par défaut : accueilli par Marco, sans promettre de mission (il n’y en a pas)', () => {
    const [d] = lireVoyage({ destinations: configSchema.properties.destinations.default }, SCENES, { parDefaut: 'marche' });
    assert.equal(d.accueilTutoriel.personnage.nom, 'Marco');
    assert.equal(d.missions.length, 0);
    assert.doesNotMatch(d.accueilTutoriel.texte, /missions? (réussie|à)|confient/);
    assert.ok(!d.accueilTutoriel.zooms.some((z) => z.element === 'progression'));
});

test('« Commandes au clavier » / « au doigt » : l’écran de même rang parmi ceux propres à un appareil', () => {
    const t = lireTutoriel(PAR_DEFAUT);
    const [doigt, clavier] = ['toucher', 'clavier'].map((appareil) => ecransDuTutoriel(t, { accueil, appareil, aPlusieurs: true }));
    assert.deepEqual([0, 1, 2, 3].map((rang) => rangAutreAppareil(doigt, rang, clavier)), [null, 1, 2, null]);
    assert.equal(rangAutreAppareil(doigt, 2, clavier.slice(0, 2)), 1); // un écran de moins : le dernier
    assert.equal(rangAutreAppareil(doigt, 1, [accueil]), null);
});

test('clavier : flèches et Entrée ; une touche gardée enfoncée ne fait rien ; la flèche ne termine pas', () => {
    const geste = (key, rang = 1, reste = {}) => gesteClavier({ key, ...reste }, rang, 3);
    assert.deepEqual(['ArrowRight', 'ArrowLeft', 'Enter', 'Escape', 'Tab', 'a'].map((k) => geste(k)), ['suivant', 'precedent', 'suivant', null, null, null]);
    assert.equal(geste('ArrowRight', 2), 'ignorer');
    assert.equal(geste('ArrowLeft', 0), 'ignorer');
    assert.equal(geste('Enter', 2), 'suivant'); // « Terminer »
    assert.equal(geste('Enter', 1, { surBouton: true }), null); // « Passer » reste « Passer »
    assert.equal(geste('Enter', 1, { surBouton: true, repeat: true }), 'ignorer');
    assert.equal(geste('ArrowRight', 1, { repeat: true }), 'ignorer');
    assert.equal(geste('ArrowLeft', 1, { modifiee: true }), null); // Alt + flèche : le navigateur
});

test('schéma : textes nettoyés par le serveur (navinum-texte), images de la médiathèque, mots variables connus du jeu', () => {
    const ecrans = configSchema.properties.tutoriel.properties.ecrans.items.properties;
    const mission = configSchema.properties.destinations.items.properties.accueilTutoriel.properties;
    for (const champ of [ecrans.texte, ecrans.texteVoix, mission.texte]) {
        assert.equal(champ.format, 'navinum-texte');
        assert.deepEqual(Object.keys(champ['x-navinum'].variables), ['personnage', 'destination']);
    }
    for (const champ of [ecrans.image, mission.portrait]) assert.equal(champ.format, 'navinum-media');
});
