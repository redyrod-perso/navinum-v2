// Vue « en carte » du portail (#874) : calcul des places, du tour, de la caméra et des noms, sans écran.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { ranger, seTouchent } from '../../assets/portail/carte/etiquettes.js';
import { placer, placerFixe, projeterEnKm, situer } from '../../assets/portail/carte/geo.js';
import { actionDuJeu, dernierLieu, etatDuLieu, intitule, jeuConseille, texteDuLieu } from '../../assets/portail/carte/lieux.js';
import { aplanir, hauteur, lireRelief, surface } from '../../assets/portail/carte/relief.js';
import { surfaceDesReperes } from '../../assets/portail/carte/reperes.js';
import { large } from '../../assets/portail/carte/scene.js';
import { ECART_MIN, GROS, avancerTrajet, cameraDuTour, dureeDuTrajet, grossir, preparerTour, tailleChoisie } from '../../assets/portail/carte/tour.js';
import { projeter, regarder } from '../../assets/portail/carte/vue.js';

const racine = new URL('../../public/cartes/', import.meta.url);
const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, racine), 'utf8'));
const FONDS = readdirSync(new URL('fonds/', racine)).map((cle) => lire(`fonds/${cle}/carte.json`));

test('projection : valeurs de référence de Lambert-93', () => {
    const projection = { parallele1: 44, parallele2: 49, latitude0: 46.5, longitude0: 3, x0: 700, y0: 6600 };
    for (const [latitude, longitude, x, y] of [[46.5, 3, 700, 6600], [48.8566, 2.3522, 652.47, 6862.04]]) {
        const p = projeterEnKm(latitude, longitude, projection);
        assert.ok(Math.hypot(p.x - x, p.y - y) < 0.1, `${p.x} ${p.y}`);
    }
});

test('un point touché redonne la même place, dans les deux hémisphères', () => {
    const sud = { projection: { parallele1: -20, parallele2: -24, latitude0: -22, longitude0: 166, x0: 400, y0: 300 }, x0: 100, y1: 600, cote: 600, fixe: { x0: 100, y1: 600, cote: 600 } };
    for (const [carte, lieux] of [[FONDS[0], [[43.3, 5.37], [48.39, -4.49]]], [sud, [[-22.27, 166.44], [-20.9, 165.2]]]]) {
        for (const [latitude, longitude] of lieux) {
            const ici = situer(placerFixe(placer(latitude, longitude, carte), carte), carte);
            assert.ok(Math.abs(ici.latitude - latitude) < 1e-5 && Math.abs(ici.longitude - longitude) < 1e-5, JSON.stringify(ici));
        }
    }
});

test('fonds livrés : tout leur cadre tient sur la maquette, le nord en haut et l\'ouest à gauche', () => {
    for (const fond of FONDS) {
        const { sud, nord, ouest, est } = fond.bornes, demi = fond.cote / 200;
        for (const latitude of [sud, nord]) for (const longitude of [ouest, est]) {
            const p = placer(latitude, longitude, fond);
            assert.ok(Math.abs(p.x) < demi && Math.abs(p.z) < demi, `${fond.libelle} ${latitude} ${longitude}`);
        }
        assert.ok(placer(nord, ouest, fond).z < placer(sud, ouest, fond).z && placer(nord, ouest, fond).x < placer(nord, est, fond).x);
    }
});

// Des lieux quelconques, tirés au sort mais toujours les mêmes, dans le cadre du fond
const CARTE = FONDS[0];
function desLieux(nombre) {
    let graine = 11;
    const hasard = () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647; };
    return Array.from({ length: nombre }, (_, i) => ({ id: `l${i}`, latitude: 43.5 + hasard() * 6, longitude: -1 + hasard() * 7 }));
}
const lelong = (fin, f) => { for (let v = 0; v <= fin + 1e-9; v += 0.01) f(v); };

test('1, 2, 15 et 20 lieux : un tour complet, dans l\'ordre donné, sans valeur impossible', () => {
    for (const nombre of [1, 2, 15, 20]) {
        const t = preparerTour(desLieux(nombre), CARTE);
        assert.deepEqual(t.lieux.map((l) => l.id), desLieux(nombre).map((l) => l.id));
        assert.deepEqual([t.fin, t.lignes.length], [nombre - 1, nombre - 1]);
        assert.ok(t.points.every((p) => p.v >= 0 && p.v <= t.fin));
        lelong(t.fin, (v) => { const c = cameraDuTour(t, v); for (const k of ['x', 'z', 'cap', 'recul', 'site']) assert.ok(Number.isFinite(c[k]), `${nombre} lieux, ${k} à ${v}`); });
        t.lieux.forEach((l, i) => { const c = cameraDuTour(t, i); assert.ok(Math.hypot(c.x - l.x, c.z - l.z) < 1e-9 && c.proche === i, 'la caméra est devant chaque lieu'); });
    }
});

test('caméra : le nord toujours en haut, sans saut, même si le tour descend vers le sud', () => {
    for (const nombre of [2, 15, 20]) {
        const t = preparerTour(desLieux(nombre), CARTE);
        let avant = null;
        lelong(t.fin, (v) => {
            const c = cameraDuTour(t, v);
            assert.equal(c.cap, 0);
            if (avant) assert.ok(Math.hypot(c.x - avant.x, c.z - avant.z) < 0.25 && Math.abs(c.recul - avant.recul) < 0.4, `${nombre} lieux, à ${v}`);
            avant = c;
        });
    }
});

test('vue : l\'horizon reste droit, et le lieu au milieu de la place libre, debout et couché', () => {
    const t = preparerTour(desLieux(15), CARTE);
    for (const ecran of [{ largeur: 390, hauteur: 844, libre: { x: 0, y: 120, l: 390, h: 520 } }, { largeur: 844, hauteur: 390, libre: { x: 300, y: 50, l: 544, h: 330 } }]) {
        lelong(t.fin, (v) => {
            const c = { ...cameraDuTour(t, v), y: 0 }, vue = regarder(c, ecran);
            const loin = (a) => projeter(vue, vue.oeil.x + Math.sin(c.cap + a) * 1e6, vue.oeil.y, vue.oeil.z - Math.cos(c.cap + a) * 1e6).y;
            assert.ok(Math.abs(loin(-0.3) - loin(0.3)) < 0.5, `horizon à ${v}`);
            const centre = projeter(vue, c.x, 0, c.z), { x, y, l, h } = ecran.libre;
            assert.ok(Math.abs(centre.x - x - l / 2) < 1 && Math.abs(centre.y - y - h * 0.56) < 1);
        });
    }
});

test('lieux très proches, ou au même endroit : écartés, chacun se voit ; les autres ne bougent pas', () => {
    const [a, b] = desLieux(2);
    const t = preparerTour([a, { ...a, id: 'meme' }, { ...a, id: 'pres', longitude: a.longitude + 0.01 }, b], CARTE);
    t.lieux.forEach((p, i) => t.lieux.slice(i + 1).forEach((q) => assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > ECART_MIN * 0.95)));
    const seul = placer(b.latitude, b.longitude, CARTE);
    assert.deepEqual([t.lieux[3].x, t.lieux[3].z], [seul.x, seul.z]);
});

test('le lieu où l\'on est grossit, à peine plus que prévu en route ; moins si un voisin est tout près', () => {
    const lieux = [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: ECART_MIN }];
    assert.deepEqual([0, 1, 2].map((i) => tailleChoisie(lieux, i)), [GROS.taille, 1, 1]);
    assert.equal(tailleChoisie([lieux[0]], 0), GROS.taille, 'seul sur la carte');
    assert.deepEqual([grossir(0, GROS.taille), grossir(1, GROS.taille)].map((t) => +t.toFixed(9)), [1, GROS.taille]);
    for (let g = 0; g <= 1; g += 0.01) assert.ok(grossir(g, GROS.taille) >= 1 - 1e-9 && grossir(g, GROS.taille) < GROS.taille * 1.05, `à ${g}`);
});

test('noms : jamais l\'un sur l\'autre ni sur une place réservée, même très serrés ; le premier passe d\'abord', () => {
    const noms = Array.from({ length: 12 }, (_, i) => ({ i, x: 60 + (i % 4) * 55, y: 80 + Math.floor(i / 4) * 30, l: 90, h: 20, r: 12, haut: 14 }));
    const ou = [...ranger(noms, [{ x: 0, y: 0, l: 390, h: 50 }], { l: 390, h: 300 })];
    assert.ok(ou.length >= 4 && ou[0][0] === 0);
    const r = ou.map(([, p]) => ({ x: p.x, y: p.y, l: 90, h: 20 }));
    r.forEach((p, i) => { assert.ok(p.y >= 50); r.slice(i + 1).forEach((q) => assert.ok(!seTouchent(p, q, 0))); });
});

test('mer : fonce sans saut de la côte vers le large', () => {
    const { pixels, largeur } = large((x) => -x * 100, 14); // côte au milieu, mer à l'est
    const ligne = Array.from({ length: largeur }, (_, j) => pixels[(120 * largeur + j) * 4]);
    assert.ok(ligne[0] === 0 && ligne.at(-1) > 240);
    ligne.slice(1).forEach((v, j) => assert.ok(v >= ligne[j] && v - ligne[j] < 40));
});

test('relief : lu, aplani sous un lieu, et la mer sans surface', () => {
    const mailles = 20, carte = { mailles, cote: 200, pasAltitude: 10, exageration: 5 };
    const altitudes = Int16Array.from({ length: mailles ** 2 }, (_, k) => (k % mailles ? 1 : 0)); // chaque ligne monte d'un pas par maille
    const relief = lireRelief(altitudes.buffer, carte);
    assert.ok(hauteur(relief, 0.9, 0) > hauteur(relief, -0.9, 0));
    const lieu = { x: 0, z: 0 };
    aplanir(relief, [lieu], 0.3);
    assert.ok(Math.abs(hauteur(relief, 0.15, 0.15) - lieu.y) < 1e-6);
    assert.equal(surface(relief, () => true).indices.length, 0);
    assert.equal(surface(relief, () => false).indices.length, 6 * (mailles - 1) ** 2);
});

test('repères livrés : chacun se construit ; une clé inconnue ou une pièce inconnue ne casse rien', () => {
    const reperes = Object.fromEntries(readdirSync(new URL('reperes/', racine)).map((f) => [f.replace('.json', ''), lire(`reperes/${f}`).formes]));
    const lieu = (repere) => [{ i: 0, x: 0, y: 0, z: 0, face: 0, repere, ouvert: true }];
    const nu = surfaceDesReperes(lieu('vide'), { vide: [] }, 1).indices.length;
    for (const cle of Object.keys(reperes)) {
        const { position, indices } = surfaceDesReperes(lieu(cle), reperes, 1);
        assert.ok(indices.length > nu && position.every(Number.isFinite), cle);
    }
    assert.equal(surfaceDesReperes(lieu('inconnu'), reperes, 1).indices.length, surfaceDesReperes(lieu('maisons'), reperes, 1).indices.length);
    assert.equal(surfaceDesReperes(lieu('x'), { x: [['constructor', 1], ['dragon', 2]] }, 1).indices.length, nu);
});

test('état d\'un lieu, en mots du chemin ; jeu conseillé', () => {
    for (const [etats, etat, texte, rang] of [
        [['dispo'], 'dispo', '', 0], [['termine'], 'termine', 'Exploré', 0], [['en_cours'], 'en_cours', 'En cours', 0], [['verrou'], 'bientot', 'Bientôt disponible', -1], [[], 'bientot', 'Bientôt', -1],
        [['termine', 'dispo', 'dispo'], 'en_cours', '1 sur 3 explorés', 1], [['termine', 'en_cours', 'apres'], 'en_cours', '1 sur 3 explorés', 1], [['termine', 'termine'], 'termine', 'Exploré', 0],
        [['dispo', 'apres'], 'dispo', '', 0], [['termine', 'verrou'], 'termine', '1 sur 2 explorés', 0],
    ]) assert.deepEqual([etatDuLieu(etats), texteDuLieu(etats), jeuConseille(etats)], [etat, texte, rang], JSON.stringify(etats));
    assert.deepEqual(['dispo', 'en_cours', 'termine', 'verrou', 'apres'].map((etat) => actionDuJeu(etat)), ['Partir', 'Reprendre', 'Rejouer', 'Découvrir', 'Découvrir']);
    // Jeu déjà fini, relancé puis interrompu (#882) : il se reprend, et c'est lui qu'on conseille
    assert.deepEqual([actionDuJeu('termine', true), jeuConseille(['termine', 'termine', 'dispo'], 1)], ['Reprendre', 1]);
    assert.equal(intitule('Le port', 2, 15, 'Exploré'), 'Le port, 3 sur 15, exploré');
    assert.equal(intitule('Le port', 0, 1, ''), 'Le port, 1 sur 1');
    assert.equal(intitule('Le phare', 15, 15, 'Bientôt'), 'Le phare, bientôt', 'pas compté parmi les lieux ouverts');
});

test('la page s\'ouvre sur la partie en cours, sinon le dernier lieu joué, sinon le premier', () => {
    const lieux = [['a'], ['b', 'c'], ['d']];
    assert.equal(dernierLieu(lieux, null), 0);
    assert.equal(dernierLieu(lieux, { etapes: {}, reprendre: null }), 0);
    const etapes = { b: { derniereFois: '2026-12-01T10:00:00+00:00' }, d: { derniereFois: '2026-12-02T10:00:00+00:00' }, ailleurs: { derniereFois: '2026-12-30T10:00:00+00:00' } };
    assert.equal(dernierLieu(lieux, { etapes, reprendre: null }), 2);
    assert.equal(dernierLieu(lieux, { etapes, reprendre: { etape: 'c' } }), 1);
    assert.equal(dernierLieu(lieux, { etapes, reprendre: { etape: 'ailleurs' } }), 2);
});

test('aucun nom de lieu, de fond ou de repère dans le code : ce sont des données', () => {
    const code = new URL('../../', import.meta.url), dossier = 'assets/portail/carte/';
    const fichiers = [...readdirSync(new URL(dossier, code)).map((nom) => dossier + nom), 'assets/controllers/portail/carte_controller.js', 'assets/styles/portail-carte.css', 'templates/portail/carte.html.twig', 'src/Portail/Cartes.php'];
    const cles = [...readdirSync(new URL('fonds/', racine)), ...readdirSync(new URL('reperes/', racine)).map((nom) => nom.replace('.json', ''))].filter((cle) => cle !== 'maisons');
    const interdits = [...FONDS.map(({ libelle }) => libelle), ...cles, 'Paris', 'Lyon', 'Marseille', 'Bordeaux', 'Nantes', 'WorldTrip'];
    for (const fichier of fichiers) {
        const texte = readFileSync(new URL(fichier, code), 'utf8');
        for (const mot of interdits) assert.ok(!new RegExp(`(?<![\\p{L}-])${mot}(?![\\p{L}-])`, 'iu').test(texte), `${fichier} : ${mot}`);
    }
});

test('lieu touché : la caméra passe par chaque lieu du tour, sans reculer, et arrive juste', () => {
    for (const [de, a] of [[0, 5], [5, 0], [1.4, 2], [0, 19]]) {
        let avant = de;
        for (let part = 0; part <= 1; part += 0.01) {
            const v = avancerTrajet({ de, a }, part);
            assert.ok((v - avant) * Math.sign(a - de) >= 0 && Math.abs(v - avant) < 0.02 * Math.abs(a - de), `${de} → ${a} : ${avant} puis ${v}`);
            avant = v;
        }
        assert.equal(avancerTrajet({ de, a }, 1.2), a);
        assert.ok(dureeDuTrajet(de, a) <= 2.8);
    }
    assert.ok(dureeDuTrajet(0, 1) < dureeDuTrajet(0, 3));
});

test('« Partir » touché en route : le lieu de ce jeu est noté avant la plongée, on y revient à la fermeture', async () => {
    registerHooks({ resolve: (nom, contexte, suite) => (nom === '@hotwired/stimulus' ? { url: 'data:text/javascript,export class Controller {}', shortCircuit: true } : suite(nom, contexte)) });
    const gardes = { window: globalThis.window, document: globalThis.document };
    const history = { state: { lieu: 'a' }, replaceState(etat) { this.state = etat; } };
    const bouchon = new Proxy(class {}, { get: (c, nom) => (nom === 'prototype' ? c.prototype : bouchon), construct: () => bouchon, apply: () => bouchon });
    globalThis.window = { history, NavinumAPI: bouchon, addEventListener() {} };
    globalThis.document = { documentElement: { style: {}, dataset: {} }, body: { dataset: {} }, querySelector: () => null, getElementById: () => null, addEventListener() {} };
    try {
        const { default: Carte } = await import('../../assets/controllers/portail/carte_controller.js');
        const page = Object.create(Carte.prototype);
        const faux = {
            lieux: [{ id: 'a', etapes: ['jeu-a'] }, { id: 'b', etapes: ['jeu-b'] }], courant: 0, sceneTargets: [], rappelTargets: [], ecouteur: new AbortController(),
            maquette: { sens: 0, plonger: async () => { assert.equal(history.state.lieu, 'b'); return false; } },
        };
        for (const [cle, value] of Object.entries(faux)) Object.defineProperty(page, cle, { value, writable: true });
        await page.partir({ currentTarget: { dataset: { etapeId: 'jeu-b' } }, preventDefault() {}, stopImmediatePropagation() {} });
        assert.equal(history.state.lieu, 'b');
    } finally {
        Object.assign(globalThis, gardes);
    }
});
