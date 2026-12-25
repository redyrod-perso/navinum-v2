/*
 * Images demandées d'avance (#622, src/affichage/images.js) : celles du tutoriel (place réservée, repères cachés en
 * attendant, écran suivant demandé pendant la lecture).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { app, arrive, demandees, demandes } from './faux-dom-images.js';

const { RATIO_PAR_DEFAUT, placeDansLeCadre, prechargerDansLOrdre } = await import('../src/affichage/images.js');
const { ouvrirTutoriel } = await import('../src/ecrans/tutoriel.js');

const REPERES = [{ x: 10, y: 20 }, { x: 80, y: 60 }];
const ecran = (image, suite = {}) => ({ modele: 'illustration', titre: 'T', texte: 'Le texte', image, reperes: [], zooms: [], cle: 'c', ...suite });
function ouvrir(...ecrans) {
    demandes.length = 0;
    const tutoriel = ouvrirTutoriel({ ecrans: { clavier: ecrans, toucher: ecrans }, appareil: 'clavier', destination: 'D', surFermer() {} });
    return { ...tutoriel, zone: app.querySelector('.wt-tutoriel__ecran'), suivant: () => app.querySelector('.nv-bouton--principal').ecoutes.click() };
}

test('tutoriel : l’image de l’écran, puis celles des suivants, une à la fois, sans attendre le joueur', async () => {
    const t = ouvrir(ecran('a.webp'), ecran('b.webp'), ecran(null), ecran('c.webp'));
    assert.deepEqual(demandees(), ['a.webp']);
    assert.equal(demandes[0].getAttribute('fetchpriority'), 'high', 'avant les modèles 3D');
    await arrive('a.webp', [880, 660]);
    assert.deepEqual(demandees(), ['a.webp', 'b.webp'], 'la suivante, pendant la lecture');
    await arrive('b.webp', [880, 660]);
    assert.deepEqual(demandees(), ['a.webp', 'b.webp', 'c.webp']);
    t.suivant();
    assert.deepEqual(demandees(), ['a.webp', 'b.webp', 'c.webp'], 'jamais deux fois');
    assert.equal(t.zone.querySelector('.wt-tutoriel--attente'), null, 'montrée tout de suite');
    t.fermer();
});

test('tutoriel fermé : plus aucune image demandée', async () => {
    const t = ouvrir(ecran('d.webp'), ecran('e.webp'));
    t.fermer();
    await arrive('d.webp', [880, 660]);
    assert.deepEqual(demandees(), ['d.webp']);
});

test('image en retard : place réservée, qui ne change pas à son arrivée ; repères cachés jusque-là', async () => {
    const t = ouvrir(ecran('zoom.webp', { modele: 'zoom', reperes: REPERES }));
    const cadre = t.zone.querySelector('.wt-tutoriel__cadre');
    const place = cadre.getAttribute('style');
    assert.equal(place, `--wt-ratio: ${RATIO_PAR_DEFAUT}`);
    assert.ok(cadre.classes.includes('wt-tutoriel--attente'));
    await arrive('zoom.webp', [800, 400]);
    assert.equal(cadre.getAttribute('style'), place, 'le texte ne bouge pas');
    assert.ok(!cadre.classes.includes('wt-tutoriel--attente'));
    assert.equal(cadre.tous.filter((e) => e.classes.includes('wt-tutoriel__repere')).length, 2);
    assert.match(t.zone.querySelector('.wt-tutoriel__image').getAttribute('style'), /aspect-ratio: 2$/, 'le support épouse l’image');
    t.fermer();
    // Les règles de styles.css dont dépend ce comportement
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    assert.match(css, /\.wt-tutoriel--attente > \.wt-tutoriel__image \{ visibility: hidden; \}/);
    assert.match(css, /\.wt-tutoriel__cadre \{[^}]*aspect-ratio: var\(--wt-ratio\)/);
});

test('image déjà là : la place a tout de suite ses proportions, sans l’agrandir', async () => {
    const t = ouvrir(ecran(null), ecran('petite.webp'));
    await arrive('petite.webp', [300, 200]);
    t.suivant();
    assert.equal(t.zone.querySelector('.wt-tutoriel__cadre').getAttribute('style'), '--wt-ratio: 1.5; --wt-large: 300px');
    t.fermer();
});

test('image en erreur : ni cadre ni repères, le texte reste ; redemandée à la prochaine ouverture', async () => {
    const zoom = ecran('perdue.webp', { modele: 'zoom', reperes: REPERES });
    const t = ouvrir(zoom, ecran('absente.webp'), ecran('f.webp'));
    await arrive('perdue.webp', null);
    assert.equal(t.zone.querySelector('.wt-tutoriel__repere'), null);
    assert.equal(t.zone.querySelector('.wt-tutoriel__cadre'), null);
    assert.ok(t.zone.textContent.startsWith('Le texte'));
    await arrive('absente.webp', null);
    t.suivant();
    assert.equal(t.zone.querySelector('.wt-tutoriel__cadre'), null, 'échec déjà connu : pas de cadre vide');
    t.fermer();
    ouvrir(zoom).fermer();
    assert.deepEqual(demandees(), ['perdue.webp']);
});

test('portrait en retard : le dessin du personnage reste visible dessous', async () => {
    const t = ouvrir(ecran('ada.webp', { modele: 'portrait', personnage: { nom: 'Ada' } }));
    const photo = t.zone.querySelector('.wt-tutoriel__photo');
    assert.ok(photo.classes.includes('wt-tutoriel--attente'));
    await arrive('ada.webp', [288, 288]);
    assert.ok(!photo.classes.includes('wt-tutoriel--attente'));
    t.fermer();
});

test('place dans le cadre : l’image entière, jamais déformée', () => {
    assert.deepEqual(placeDansLeCadre(4 / 3, { largeur: 800, hauteur: 400 }), { largeur: 100, ratio: 2 });
    assert.deepEqual(placeDansLeCadre(2, { largeur: 500, hauteur: 500 }), { largeur: 50, ratio: 1 });
    assert.deepEqual(placeDansLeCadre(1.5, { largeur: 0, hauteur: 0 }), { largeur: 100, ratio: 1.5 });
});

test('préchargement arrêté en route, adresses vides ignorées', async () => {
    demandes.length = 0;
    let encore = true;
    const fin = prechargerDansLOrdre([null, 'g.webp', 'h.webp'], () => encore);
    encore = false;
    await arrive('g.webp', [1, 1]);
    await fin;
    assert.deepEqual(demandees(), ['g.webp']);
});
