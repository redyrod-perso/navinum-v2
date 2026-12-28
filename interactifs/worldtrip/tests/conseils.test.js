/*
 * Conseils dans le jeu (#582) : une bulle ne revient pas, revient après « Revoir le tutoriel », et rien ne s'affiche si les
 * conseils sont coupés ; configuration (`tutoriel.bulles`) ; place de la bulle à l'écran (src/logique/conseils.js).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OPTIONS_PAR_DEFAUT, lireMemoire, memoireAEcrire } from '../src/logique/carnet.js';
import { DUREE_CONSEIL, placerConseil, suiviConseils } from '../src/logique/conseils.js';
import { BORNES_TUTORIEL, MOMENTS, lireTutoriel } from '../src/logique/tutoriel.js';

const { configSchema } = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url)));
const reglage = configSchema.properties.tutoriel;
const candidats = (...moments) => moments.map((moment) => ({ moment }));

/** Partie d'essai : `image(moments, reste)` → { montre, finis } après une image de 100 ms. */
function partie(vus = []) {
    const suivi = suiviConseils();
    let maintenant = 0;
    if (vus) suivi.connaitre(vus);
    return {
        suivi,
        image(moments, { libre = true, ms = 100 } = {}) {
            maintenant += ms;
            const { montrer, finis } = suivi.pas({ candidats: candidats(...moments), libre, maintenant });
            return { montre: montrer?.moment ?? null, finis };
        },
    };
}

test('une bulle ne revient pas : « Compris », ou déjà vue à une autre visite', () => {
    const { suivi, image } = partie();
    assert.equal(image(['personnage']).montre, 'personnage');
    assert.equal(suivi.fait('personnage'), true);
    assert.equal(suivi.fait('personnage'), false); // à retenir une seule fois
    assert.equal(image(['personnage']).montre, null);
    assert.equal(partie(['personnage']).image(['personnage']).montre, null);
});

test('« Revoir le tutoriel » : toutes les bulles reviennent', () => {
    const { suivi, image } = partie(['personnage', 'mission', 'objet']);
    assert.equal(image(['mission']).montre, null);
    suivi.oublier();
    for (const moment of Object.keys(MOMENTS)) {
        assert.equal(image([moment]).montre, moment);
        suivi.fait(moment);
    }
    // Demandé avant que la mémoire du joueur ait répondu : la réponse tardive ne les coupe pas
    const tot = partie(null);
    tot.suivi.oublier();
    tot.suivi.connaitre(['mission']);
    assert.equal(tot.image(['mission']).montre, 'mission');
});

test('mémoire du joueur pas encore lue : rien ne se montre ; un geste fait entre-temps compte', () => {
    const { suivi, image } = partie(null);
    assert.equal(image(['personnage', 'mission']).montre, null);
    suivi.fait('personnage');
    suivi.connaitre([]);
    assert.equal(image(['personnage', 'mission']).montre, 'mission');
});

test('jamais deux à la fois : la bulle montrée reste jusqu’à la fin, puis la suivante', () => {
    const { suivi, image } = partie();
    assert.equal(image(['mission']).montre, 'mission');
    assert.equal(image(['objet', 'personnage', 'mission']).montre, 'mission');
    suivi.fait('mission');
    assert.equal(image(['objet', 'personnage', 'mission']).montre, 'objet');
});

test('le joueur s’éloigne du personnage sans lui parler : la bulle revient au suivant ; une étape réussie clôt celle de la mission', () => {
    const { image } = partie();
    assert.equal(image(['personnage']).montre, 'personnage');
    assert.deepEqual(image([]), { montre: null, finis: [] });
    assert.equal(image(['personnage']).montre, 'personnage');
    image([]);
    image(['mission']);
    assert.deepEqual(image([]), { montre: null, finis: ['mission'] });
    // Mission finie sans que sa bulle ait pu se montrer (panneau ouvert) : elle servira à la suivante
    const autre = partie();
    autre.image(['mission'], { libre: false });
    assert.deepEqual(autre.image([]).finis, []);
    assert.equal(autre.image(['mission']).montre, 'mission');
});

test('elle s’efface seule, sans compter les panneaux ouverts ni l’onglet caché', () => {
    const { image } = partie();
    image(['mission']);
    image(['mission'], { ms: DUREE_CONSEIL * 2 }); // onglet caché : une seconde au plus
    for (let i = 0; i < 10; i += 1) assert.equal(image(['mission'], { libre: false, ms: DUREE_CONSEIL }).montre, null);
    let images = 0;
    let fin = image(['mission']);
    while (fin.montre && images < 1000) { fin = image(['mission']); images += 1; }
    assert.deepEqual(fin.finis, ['mission']);
    assert.ok(images > 280 && images < 300, `${images} images de 100 ms`);
    assert.equal(image(['mission']).montre, null);
});

test('conseils coupés : gardé dans les réglages, montrés par défaut (mémoire d’avant)', () => {
    const relire = (options) => lireMemoire(options && memoireAEcrire({ carnet: { lieux: [], objets: [] }, destination: 0, options }), []).options.conseils;
    assert.equal(relire({ ...OPTIONS_PAR_DEFAUT, conseils: false }), false);
    assert.equal(relire(OPTIONS_PAR_DEFAUT), true);
    const { conseils, ...avant } = OPTIONS_PAR_DEFAUT;
    assert.equal(relire(avant), true);
    assert.equal(relire(null), true);
    // Aucun candidat (main.js, majConseil()) : aucune bulle
    assert.equal(partie().image([]).montre, null);
});

test('configuration : un texte par appareil ; bulle décochée, vide ou tutoriel coupé : rien', () => {
    const { bulles } = lireTutoriel(reglage.default);
    assert.deepEqual(Object.keys(bulles), Object.keys(MOMENTS));
    assert.match(bulles.personnage.clavier, /\{personnage\}.*appuie sur E/);
    assert.match(bulles.objet.toucher, /\{objet\}.*touche ce bouton/);
    const vide = { clavier: '', toucher: '' };
    assert.deepEqual(lireTutoriel({ bulles: { mission: { active: false, clavier: '<p>x</p>', toucher: '<p>x</p>' } } }).bulles.mission, vide);
    assert.deepEqual(lireTutoriel({ bulles: { mission: { clavier: '<p></p>', toucher: '<p>x</p>' } } }).bulles.mission, { clavier: '', toucher: '<p>x</p>' });
    assert.deepEqual(lireTutoriel({ ...reglage.default, actif: false }).bulles.objet, vide);
    for (const absent of [undefined, null, { bulles: 'x' }, { bulles: { mission: 7 } }]) assert.deepEqual(lireTutoriel(absent).bulles.mission, vide);
});

test('schéma : textes nettoyés par le serveur, assez courts, avec les mots variables du jeu', () => {
    for (const [moment, bulle] of Object.entries(reglage.properties.bulles.properties)) {
        for (const appareil of ['toucher', 'clavier']) {
            const champ = bulle.properties[appareil];
            assert.equal(champ.format, 'navinum-texte');
            assert.equal(champ.maxLength, BORNES_TUTORIEL.bulle);
            assert.ok(champ.default.replace(/<[^>]*>/g, '').length <= BORNES_TUTORIEL.bulle);
            assert.deepEqual(Object.keys(champ['x-navinum']?.variables ?? {}), moment === 'boussole' ? [] : [moment]);
        }
    }
});

test('place : dans l’écran, à côté de la cible, sans recouvrir les autres boutons', () => {
    const ecran = { largeur: 375, hauteur: 812 };
    const bulle = { largeur: 300, hauteur: 110 };
    const r = (gauche, haut, largeur, hauteur) => ({ gauche, haut, droite: gauche + largeur, bas: haut + hauteur });
    // Bouton d'action en bas à gauche : bulle au-dessus, ramenée dans l'écran, flèche vers le bouton
    assert.deepEqual(placerConseil({ cible: r(12, 600, 180, 56), bulle, ecran, cotes: ['dessus'] }), { x: 8, y: 476, cote: 'dessus', fleche: 94 });
    // Boutons en colonne : la place sous « Carnet » est prise par « Menu », la bulle passe à gauche
    const carnet = r(323, 150, 44, 44);
    const menu = r(323, 198, 44, 44);
    const p = placerConseil({ cible: carnet, bulle: { largeur: 260, hauteur: 110 }, ecran, obstacles: [menu], cotes: ['dessous', 'gauche'] });
    assert.deepEqual(p, { x: 49, y: 117, cote: 'gauche', fleche: 55 });
    // Une mission en cours au-dessus : la bulle glisse vers le bas, la flèche montre toujours « Carnet »
    const mission = r(8, 60, 307, 80);
    const q = placerConseil({ cible: carnet, bulle: { largeur: 260, hauteur: 110 }, ecran, obstacles: [menu, mission], cotes: ['dessous', 'gauche'] });
    assert.deepEqual(q, { x: 49, y: 152, cote: 'gauche', fleche: 20 });
    // Boutons en ligne : dessous, calée au bord ; la flèche suit
    const large = placerConseil({ cible: r(1200, 8, 90, 44), bulle, ecran: { largeur: 1366, hauteur: 768 }, cotes: ['dessous', 'gauche'] });
    assert.deepEqual(large, { x: 1058, y: 66, cote: 'dessous', fleche: 187 });
    // À deux sur un petit téléphone en paysage : les consignes d'équipe prennent la place sous la mission ; la bulle se pose à
    // côté d'elles, jamais sur le bouton d'action
    const paysage = { largeur: 640, hauteur: 360 };
    const genes = [r(218, 8, 356, 44), r(60, 57, 150, 150), r(128, 296, 330, 56), r(8, 240, 112, 112), r(588, 134, 44, 92)];
    const libre = placerConseil({ cible: r(60, 8, 150, 44), bulle: { largeur: 320, hauteur: 129 }, ecran: paysage, obstacles: genes, cotes: ['dessous'] });
    assert.deepEqual(libre, { x: 218, y: 60, cote: null, fleche: null });
    // Aucune place libre : la moins gênante, toujours dans l'écran
    const serre = placerConseil({ cible: r(0, 0, 375, 700), bulle, ecran, cotes: ['dessous'] });
    assert.equal(serre.y, 812 - 110 - 8);
});
